#!/usr/bin/env bash
# Makes a machine ready to work on Pipelette: Node, the packages and a Chromium for the browser scripts. Safe to run
# twice: it leaves alone what is already there. It needs bash, curl, tar and sha256sum, no root, and no key.
#
# Node goes in ~/.local/share/node-<version>, with links in ~/.local/bin, only when the machine has no Node 24 or later.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

wanted=$(tr -d '[:space:]' < .node-version)
major=${wanted%%.*}
export PATH="${HOME}/.local/bin:${PATH}"

node_major() {
	node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0
}

install_node() {
	local arch os name dir tmp
	case "$(uname -m)" in
		x86_64 | amd64) arch=x64 ;;
		arm64 | aarch64) arch=arm64 ;;
		*) echo "No Node build for $(uname -m): install Node ${wanted} yourself." >&2; exit 1 ;;
	esac
	os=$(uname -s | tr '[:upper:]' '[:lower:]')
	name="node-v${wanted}-${os}-${arch}"
	dir="${HOME}/.local/share/node-${wanted}"
	if [[ ! -x "${dir}/bin/node" ]]; then
		tmp=$(mktemp -d)
		curl -fsSLo "${tmp}/${name}.tar.gz" "https://nodejs.org/dist/v${wanted}/${name}.tar.gz"
		curl -fsSLo "${tmp}/SHASUMS256.txt" "https://nodejs.org/dist/v${wanted}/SHASUMS256.txt"
		(cd "${tmp}" && grep " ${name}.tar.gz\$" SHASUMS256.txt | sha256sum -c - >/dev/null)
		mkdir -p "${dir}"
		tar -xzf "${tmp}/${name}.tar.gz" -C "${dir}" --strip-components=1
		rm -rf "${tmp}"
	fi
	mkdir -p "${HOME}/.local/bin"
	for program in node npm npx; do
		ln -sf "${dir}/bin/${program}" "${HOME}/.local/bin/${program}"
	done
	hash -r
}

if (($(node_major) < major)); then
	echo "Installing Node ${wanted}"
	install_node
fi
echo "Node $(node --version), npm $(npm --version)"

npm ci --no-audit --no-fund

if ! node scripts/browser.mjs; then
	echo "Installing Chromium for Playwright"
	npx playwright install chromium
	node scripts/browser.mjs || echo "Chromium does not start: npx playwright install-deps chromium adds its libraries, as root." >&2
fi

if [[ ":${PATH}:" == *":${HOME}/.local/bin:"* && -x "${HOME}/.local/bin/node" ]]; then
	echo "If a new shell finds another Node, put ${HOME}/.local/bin first in its PATH."
fi
echo "Ready. npm run check:ci is the definition of done, and AGENTS.md says the rest."
