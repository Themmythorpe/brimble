import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { DeploymentRow, DeploymentStatus, SourceType } from "./types.js";

export function openDb(dataDir: string) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, "app.sqlite");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS deployments (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      image_tag TEXT,
      source_type TEXT NOT NULL,
      source_label TEXT NOT NULL,
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS log_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deployment_id TEXT NOT NULL,
      line TEXT NOT NULL,
      seq INTEGER NOT NULL,
      FOREIGN KEY (deployment_id) REFERENCES deployments(id)
    );
    CREATE INDEX IF NOT EXISTS idx_log_lines_deployment_seq ON log_lines(deployment_id, seq);
  `);
  return db;
}

export type Db = ReturnType<typeof openDb>;

export function insertDeployment(
  db: Db,
  row: Omit<DeploymentRow, "created_at" | "updated_at"> & { created_at?: string; updated_at?: string },
) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO deployments (id, status, image_tag, source_type, source_label, error, created_at, updated_at)
     VALUES (@id, @status, @image_tag, @source_type, @source_label, @error, @created_at, @updated_at)`,
  ).run({
    ...row,
    created_at: row.created_at ?? now,
    updated_at: row.updated_at ?? now,
  });
}

export function updateDeployment(
  db: Db,
  id: string,
  patch: Partial<Pick<DeploymentRow, "status" | "image_tag" | "error">>,
) {
  const keys = Object.keys(patch).filter((k) => patch[k as keyof typeof patch] !== undefined);
  if (keys.length === 0) return;
  const set = keys.map((k) => `${k} = @${k}`).join(", ");
  db.prepare(`UPDATE deployments SET ${set}, updated_at = @updated_at WHERE id = @id`).run({
    ...patch,
    id,
    updated_at: new Date().toISOString(),
  });
}

export function listDeployments(db: Db): DeploymentRow[] {
  return db
    .prepare(
      `SELECT id, status, image_tag, source_type, source_label, error, created_at, updated_at
       FROM deployments ORDER BY datetime(created_at) DESC`,
    )
    .all() as DeploymentRow[];
}

export function getDeployment(db: Db, id: string): DeploymentRow | undefined {
  return db
    .prepare(
      `SELECT id, status, image_tag, source_type, source_label, error, created_at, updated_at
       FROM deployments WHERE id = ?`,
    )
    .get(id) as DeploymentRow | undefined;
}

export function appendLogLine(db: Db, deploymentId: string, line: string) {
  const row = db
    .prepare(`SELECT COALESCE(MAX(seq), -1) + 1 AS next FROM log_lines WHERE deployment_id = ?`)
    .get(deploymentId) as { next: number };
  db.prepare(
    `INSERT INTO log_lines (deployment_id, line, seq) VALUES (?, ?, ?)`,
  ).run(deploymentId, line, row.next);
  return row.next;
}

export function listLogLines(db: Db, deploymentId: string): { line: string; seq: number }[] {
  return db
    .prepare(`SELECT line, seq FROM log_lines WHERE deployment_id = ? ORDER BY seq ASC`)
    .all(deploymentId) as { line: string; seq: number }[];
}

export function runningDeployments(db: Db): { id: string }[] {
  return db
    .prepare(`SELECT id FROM deployments WHERE status = 'running' ORDER BY datetime(created_at) ASC`)
    .all() as { id: string }[];
}

export function imageRefForId(id: string) {
  return `brimble/deploy-${id}:latest`;
}

export function containerNameForId(id: string) {
  return `deploy-${id}`;
}
