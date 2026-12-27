#!/usr/bin/env bash
# Runs the app, and its Cloudflare Tunnel connector when CLOUDFLARE_TUNNEL_TOKEN is set, in one container. Without the
# token the app runs alone, for a proxy in front of it that is not this image's, such as a Tailscale container sharing
# its network.
set -Eeuo pipefail

# A variable as the app reads it, trimmed (src/config.ts).
trimmed() {
	local value=$1
	value=${value#"${value%%[![:space:]]*}"}
	printf '%s' "${value%"${value##*[![:space:]]}"}"
}

# Each check below names the SIGN_IN modes it allows, so a value the two read differently is refused here rather than
# let through.
sign_in=$(trimmed "${SIGN_IN:-}")

if [[ -n "${CLOUDFLARE_TUNNEL_TOKEN:-}" ]]; then
	# Anyone may reach the tunnel, and its connector reaches the app over loopback. The local mode would make them all
	# the owner, and with a header they could name anyone. Behind the tunnel, only Access's signed token counts.
	if [[ "${sign_in}" != access ]]; then
		echo "SIGN_IN must be access with CLOUDFLARE_TUNNEL_TOKEN, got \"${sign_in}\": anyone may reach the tunnel." >&2
		exit 1
	fi
else
	# Without the tunnel the app's port is the way in. Unset, SIGN_IN is the local mode, where every request is the
	# owner's: whoever reached the port would be the owner, so this image needs a way of signing in.
	case "${sign_in}" in
		header) ;;
		access) echo "No CLOUDFLARE_TUNNEL_TOKEN is set, so no tunnel runs: the app is reachable only on its own network." >&2 ;;
		*)
			echo "SIGN_IN must be header or access, got \"${sign_in}\": unset, whoever reached the port would be the owner." >&2
			exit 1
			;;
	esac
fi

children=()
stop() {
	local pid
	((${#children[@]} > 0)) || return 0
	kill -TERM "${children[@]}" 2>/dev/null || true
	for pid in "${children[@]}"; do
		wait "${pid}" 2>/dev/null || true
	done
}
# Set before any work: as PID 1 this script ignores a signal it has no handler for. A stop that was asked for exits 0.
trap 'stop; exit 0' TERM INT

# Only this script runs as root, and only to hand the volume over. A process can read the environment of another of its
# user's, so the app and the connector each have a user of their own. setpriv execs in place, so the PIDs below are the
# processes themselves.
data_dir=${DATA_DIR:-/data}
mkdir -p -- "${data_dir}"
chown -R node:node -- "${data_dir}"
export HOME=/home/node
as_node=(setpriv --reuid=node --regid=node --init-groups --no-new-privs)
as_connector=(setpriv --reuid=cloudflared --regid=cloudflared --init-groups --no-new-privs)

"${as_node[@]}" env -u CLOUDFLARE_TUNNEL_TOKEN -u TUNNEL_TOKEN node dist/server/index.js &
children+=("$!")
running=app

# The connector keeps only the variables it needs, so no provider's key ever reaches it. Unsetting them in a subshell
# that then execs keeps the token off any command line.
if [[ -n "${CLOUDFLARE_TUNNEL_TOKEN:-}" ]]; then
	(
		export TUNNEL_TOKEN=${CLOUDFLARE_TUNNEL_TOKEN}
		for name in $(compgen -e); do
			case "${name}" in
				PATH | TUNNEL_TOKEN) ;;
				*) unset "${name}" 2>/dev/null || true ;;
			esac
		done
		export HOME=/nonexistent
		exec "${as_connector[@]}" cloudflared tunnel --no-autoupdate --metrics 127.0.0.1:9090 run
	) &
	children+=("$!")
	running+=" or tunnel"
fi

# A signal interrupts this wait and runs the trap above, which exits; reaching the next line means one of the children
# ended on its own.
status=0
wait -n "${children[@]}" || status=$?

echo "${running} exited (status ${status}); stopping" >&2
stop
# An unexpected exit is a failure even if the process reported 0, so the container is started again.
exit "$((status == 0 ? 1 : status))"
