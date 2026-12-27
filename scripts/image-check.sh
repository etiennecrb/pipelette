#!/usr/bin/env bash
# Tries the image an installation runs, `scripts/image-check.sh pipelette:ci`: it refuses to start open to anyone, it
# starts on an empty volume and names the family, its commands work in it, and it stops when it is told to.
set -euo pipefail
image=${1:?usage: scripts/image-check.sh <image>}
name="pipelette-check-$$"
trap 'docker rm -fv "${name}" >/dev/null 2>&1 || true' EXIT

refuses() {
	local status=0
	docker run --rm "$@" "${image}" >/dev/null 2>&1 || status=$?
	if ((status != 1)); then
		echo "The container exited ${status} with '$*': it should refuse with 1." >&2
		exit 1
	fi
}
refuses
refuses -e SIGN_IN=local
refuses -e CLOUDFLARE_TUNNEL_TOKEN=dummy
refuses -e "SIGN_IN=header " -e CLOUDFLARE_TUNNEL_TOKEN=dummy
echo "ok It refuses to start without a sign-in, and behind the tunnel with anything but Access."

docker run -d --name "${name}" -e SIGN_IN=header -e IDENTITY_HEADER=Remote-Email -e TRUSTED_PROXIES=127.0.0.1 \
	-e OWNER_EMAIL=owner@example.com -e FAMILY=alex@example.com -e IMAGES=fake -e REVIEWER=fake "${image}" >/dev/null
docker exec "${name}" node -e '
	const at = "http://127.0.0.1:8080";
	const get = (path, email) => fetch(at + path, { headers: { accept: "text/html", ...(email && { "Remote-Email": email }) } });
	const run = async () => {
		for (let tries = 0; !(await fetch(`${at}/healthz`).then((r) => r.ok, () => false)); tries++) {
			if (tries === 30) throw new Error("the app did not start");
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		for (const [email, status] of [["owner@example.com", 200], ["alex@example.com", 200], ["stranger@example.com", 403], ["", 403]]) {
			const got = (await get("/", email)).status;
			if (got !== status) throw new Error(`${email || "nobody"}: ${got}, not ${status}`);
		}
		const live = await (await get("/live", "alex@example.com")).text();
		for (const [, path] of live.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
			const got = (await get(path, "alex@example.com")).status;
			if (got !== 200) throw new Error(`${path}: ${got}`);
		}
	};
	run().catch((error) => { console.error(error); process.exit(1); });'
echo "ok It starts on an empty volume, lets the family in, and nobody else."

docker exec -u node "${name}" npm run -s doctor
docker exec -u node "${name}" npm run -s backup -- /tmp/backup.sqlite
docker exec "${name}" cloudflared --version

docker stop -t 30 "${name}" >/dev/null
test "$(docker inspect -f '{{.State.ExitCode}}' "${name}")" = 0
echo "ok Its commands work, and it stops when it is told to."
