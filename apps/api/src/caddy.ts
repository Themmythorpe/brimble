import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Db } from "./db.js";
import { runningDeployments } from "./db.js";

const execFileAsync = promisify(execFile);

export function buildRoutingSnippet(deploymentIds: string[]) {
  let out = `handle /__caddy_health {\n\trespond 204\n}\n`;
  for (const id of deploymentIds) {
    out += `handle_path /p/${id}/* {\n\treverse_proxy deploy-${id}:3000\n}\n`;
  }
  return out;
}

export async function syncCaddyRoutes(db: Db) {
  const dir = process.env.CADDY_DYNAMIC_DIR ?? "/caddy-dynamic";
  const caddyContainer = process.env.CADDY_CONTAINER_NAME ?? "brimble-caddy";
  const ids = runningDeployments(db).map((r) => r.id);
  const body = buildRoutingSnippet(ids);
  const file = path.join(dir, "routing.caddy");
  await fs.writeFile(file, body, "utf8");
  let lastErr: unknown;
  for (let i = 0; i < 20; i++) {
    try {
      await execFileAsync("docker", [
        "exec",
        caddyContainer,
        "caddy",
        "reload",
        "--config",
        "/etc/caddy/Caddyfile",
        "--adapter",
        "caddyfile",
      ]);
      return;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
