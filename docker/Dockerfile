# The image an installation runs: one Node process, one SQLite file, and nothing to configure when it is built. Never
# bake a secret into this file: the keys come from the environment (.env.example).

ARG NODE_VERSION=24.21.0
# The digests that version's bookworm and bookworm-slim tags name, so a rebuild gets the same base images. Bump the
# three together: `docker buildx imagetools inspect node:<version>-bookworm` prints the new ones.
ARG NODE_DIGEST=sha256:3d27e5c11e5786e309ec3e03f93ae536eb36e6e5eb3714d5eb3300a36157add0
ARG NODE_SLIM_DIGEST=sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20

FROM node:${NODE_VERSION}-bookworm@${NODE_DIGEST} AS build
# cloudflared, for the cloudflare way in, pinned by version and checked by digest: bump both together.
ARG CLOUDFLARED_VERSION=2026.10.2
ARG TARGETARCH
RUN case "${TARGETARCH:-amd64}" in \
		amd64) sum=35fbdd2beb378436c7da377d7358cea8e33f9c94a6705d1d8036bf9b0d6d8005 ;; \
		arm64) sum=b7e55b4d9702c2ab5f8348f780bb1db044527fc555367714c78e0595750a4665 ;; \
		*) echo "unsupported TARGETARCH: ${TARGETARCH}" >&2; exit 1 ;; \
	esac \
	&& curl -fsSLo /cloudflared \
		"https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${TARGETARCH:-amd64}" \
	&& echo "${sum}  /cloudflared" | sha256sum -c - \
	&& chmod 0755 /cloudflared

WORKDIR /app

# --ignore-scripts skips the git hooks in `prepare`; nothing else in the tree needs an install script.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json tsconfig.build.json ./
COPY scripts ./scripts
COPY styles ./styles
COPY src ./src
COPY public ./public
# Writes dist/, public/app.css and public/vendor/. Generated files are not in the build context.
RUN npm run build

FROM node:${NODE_VERSION}-bookworm-slim@${NODE_SLIM_DIGEST} AS runtime

# The slim image has neither, and nothing is installed from a mirror that changes: cloudflared, and the certificates it
# trusts, come from the stage above.
COPY --from=build /cloudflared /usr/local/bin/cloudflared
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin cloudflared

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
# The commands of the docs run here from the build: tsx, which runs them from the source, is not in the image.
RUN npm ci --omit=dev --ignore-scripts \
	&& npm cache clean --force \
	&& npm pkg set \
		scripts.doctor="node dist/cli/doctor.js" \
		scripts.generate="node dist/cli/generate.js" \
		scripts.backup="node dist/cli/backup.js"

COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
COPY starter ./starter
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 0755 /usr/local/bin/entrypoint.sh

# compose.yaml narrows HOST to an address only the way in reaches.
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data
VOLUME ["/data"]

# No `USER`: the entrypoint starts as root to give the root-owned volume to `node`, then runs the app as `node` and
# the tunnel's connector as `cloudflared`, a user of its own, so the app cannot read the connector's token.
CMD ["/usr/local/bin/entrypoint.sh"]
