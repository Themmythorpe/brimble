# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    python3 make g++ git ca-certificates curl unzip \
  && rm -rf /var/lib/apt/lists/*

COPY apps/api/package.json ./
RUN npm install

COPY apps/api/tsconfig.json ./
COPY apps/api/src ./src
RUN npm run build \
  && npm prune --omit=dev

COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker

ARG TARGETARCH
RUN set -eux; \
  case "$TARGETARCH" in \
    amd64) RARCH=x86_64 ;; \
    arm64) RARCH=arm64 ;; \
    *) echo "unsupported TARGETARCH=$TARGETARCH" && exit 1 ;; \
  esac; \
  curl -fsSL "https://github.com/railwayapp/railpack/releases/download/v0.23.0/railpack-v0.23.0-${RARCH}-unknown-linux-musl.tar.gz" \
    | tar xz -C /usr/local/bin

ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
