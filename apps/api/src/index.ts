import multipart from "@fastify/multipart";
import Fastify from "fastify";
import type { ServerResponse } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { v4 as uuidv4 } from "uuid";
import {
  appendLogLine,
  getDeployment,
  insertDeployment,
  listDeployments,
  listLogLines,
  openDb,
} from "./db.js";
import { publishLogLine, subscribeLogLines } from "./logBus.js";
import { runPipeline } from "./pipeline.js";
import { syncCaddyRoutes } from "./caddy.js";
import type { DeploymentStatus, SourceType } from "./types.js";

const dataDir = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const publicBase = (process.env.PUBLIC_BASE_URL ?? "http://localhost").replace(/\/$/, "");

const db = openDb(dataDir);

const app = Fastify({ logger: true });

await app.register(multipart, {
  limits: { fileSize: 50 * 1024 * 1024 },
});

function mapDeployment(row: ReturnType<typeof listDeployments>[number]) {
  const liveUrl =
    row.status === "running" ? `${publicBase}/p/${row.id}/` : null;
  return {
    id: row.id,
    status: row.status as DeploymentStatus,
    imageTag: row.image_tag,
    sourceType: row.source_type as SourceType,
    sourceLabel: row.source_label,
    liveUrl,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get("/deployments", async () => {
  return listDeployments(db).map(mapDeployment);
});

app.post("/deployments", async (req, reply) => {
  const ct = req.headers["content-type"] ?? "";
  const id = uuidv4();

  if (ct.includes("application/json")) {
    const body = req.body as { sourceType?: string; gitUrl?: string };
    if (body?.sourceType !== "git" || !body.gitUrl?.trim()) {
      return reply.code(400).send({ error: "Expected { sourceType: 'git', gitUrl }" });
    }
    insertDeployment(db, {
      id,
      status: "pending",
      image_tag: null,
      source_type: "git",
      source_label: body.gitUrl.trim(),
      error: null,
    });
    appendLogLine(db, id, `[pending] queued (git)`);
    publishLogLine(id, `[pending] queued (git)`);
    void runPipeline({
      db,
      deploymentId: id,
      mode: "git",
      gitUrl: body.gitUrl.trim(),
      dataDir,
    });
    return reply.code(201).send({ id });
  }

  if (ct.includes("multipart/form-data")) {
    const mp = await req.file();
    if (!mp || mp.fieldname !== "archive") {
      return reply.code(400).send({ error: 'Expected multipart field "archive" (.zip)' });
    }
    const buf = await mp.toBuffer();
    const zipPath = path.join(dataDir, "uploads", `${id}.zip`);
    await fs.mkdir(path.dirname(zipPath), { recursive: true });
    await fs.writeFile(zipPath, buf);
    insertDeployment(db, {
      id,
      status: "pending",
      image_tag: null,
      source_type: "upload",
      source_label: mp.filename ?? "upload.zip",
      error: null,
    });
    appendLogLine(db, id, `[pending] queued (upload)`);
    publishLogLine(id, `[pending] queued (upload)`);
    void runPipeline({
      db,
      deploymentId: id,
      mode: "upload",
      zipPath,
      dataDir,
    });
    return reply.code(201).send({ id });
  }

  return reply.code(415).send({ error: "Use JSON (git) or multipart (upload)" });
});

function sseWrite(res: ServerResponse, event: string, payload: string) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

app.get("/deployments/:id/logs/stream", async (req, reply) => {
  const id = (req.params as { id: string }).id;
  if (!getDeployment(db, id)) return reply.code(404).send({ error: "not found" });

  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  sseWrite(res, "ready", "");

  for (const row of listLogLines(db, id)) {
    sseWrite(res, "log", row.line);
  }

  const off = subscribeLogLines(id, (line) => {
    sseWrite(res, "log", line);
  });

  const close = () => {
    off();
    try {
      res.end();
    } catch {
      /* ignore */
    }
  };
  req.raw.on("close", close);
});

await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4000) });
void syncCaddyRoutes(db).catch((err) =>
  app.log.warn({ err }, "caddy bootstrap sync skipped (Caddy may not be ready yet)"),
);
