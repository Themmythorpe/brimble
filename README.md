# Brimble take-home

`docker compose up --build`, then open http://localhost:8080 unless you overrode `BRIMBLE_HTTP_PORT`.

Stack is boring on purpose: React page, Fastify, SQLite, Railpack → image, Docker run, Caddy in front. Logs use SSE; same lines go into sqlite so a refresh doesn’t wipe what you already saw.

**Zip smoke test** (no public git repo needed): from inside `sample-apps/hello-node`:

```
cd sample-apps/hello-node
zip -r /tmp/hello.zip .
```

Upload that zip. Click the row, watch the log panel. When status is running, open the link (same host, path `/p/<uuid>/…`). Git works too — POST JSON with `sourceType: "git"` and `gitUrl`. I leaned on zips while iterating because repo layouts vary.

**Env:** only thing I’d expect to touch outside compose is `PUBLIC_BASE_URL` if you’re not actually browsing `http://localhost:8080`. Compose already sets BuildKit for Railpack, a shared docker network (`brimble_platform`) so Caddy can talk to `deploy-<id>`, the caddy container name for `docker exec … reload`, and a volume for sqlite + uploads + build dirs.

**Caddy:** serves the Vite build, forwards `/api` to the API (prefix stripped), imports a `routing.caddy` file the API rewrites when deployments hit running — one `handle_path` per id to port 3000 on the app container.

**API:** `GET /deployments`, `POST /deployments` (JSON for git or multipart field `archive` for zip), `GET /deployments/:id/logs/stream` for SSE.

Running web/api with plain `npm run dev` is fine for UI tweaks but you still need Docker + BuildKit on the host if you want builds to work; Caddy reload obviously needs the caddy container.

**Tests:** `cd apps/api && npm test` (small unit test on the Caddy route snippet helper).

**Why this shape:** SQLite because it’s one binary and no extra service. SSE instead of WS because the server only pushes lines one way and EventSource is cheap. Regenerating a fragment + `caddy reload` is crude but easy to reason about for a demo. API talks to the host Docker socket so Railpack/build output lands in the same engine Caddy uses — fine for a laptop, wrong for real multi-tenant.

**What the brief asked for vs outside the repo:** They want a public GitHub link, this compose file, and honest Brimble feedback + a Brimble deploy URL in the actual application — not duplicated here. Fill in rough time / optional Loom in whatever form they give you.

**Bonuses not done:** rollback/redeploy old tag, Railpack cache reuse across deploys, graceful / zero-downtime redeploys.
