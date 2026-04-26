# syntax=docker/dockerfile:1

FROM node:22-alpine AS web
WORKDIR /w
COPY apps/web/package.json ./
RUN npm install
COPY apps/web/ ./
RUN npm run build

FROM caddy:2.8-alpine
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=web /w/dist /srv
RUN mkdir -p /etc/caddy/dynamic && printf '%s\n%s\n%s\n' 'handle /__caddy_health {' '	respond 204' '}' > /etc/caddy/dynamic/routing.caddy
