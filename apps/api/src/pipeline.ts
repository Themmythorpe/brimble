import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import readline from "node:readline";
import path from "node:path";
import {
  appendLogLine,
  containerNameForId,
  imageRefForId,
  updateDeployment,
  type Db,
} from "./db.js";
import { publishLogLine } from "./logBus.js";
import { syncCaddyRoutes } from "./caddy.js";

function linuxPlatform() {
  return process.arch === "arm64" ? "linux/arm64" : "linux/amd64";
}

function emit(db: Db, deploymentId: string, phase: string, message: string) {
  const line = `[${phase}] ${message}`;
  appendLogLine(db, deploymentId, line);
  publishLogLine(deploymentId, line);
}

function attachLineReader(
  proc: { stdout: NodeJS.ReadableStream | null; stderr: NodeJS.ReadableStream | null },
  onLine: (line: string) => void,
) {
  const attach = (stream: NodeJS.ReadableStream | null) => {
    if (!stream) return;
    const rl = readline.createInterface({ input: stream });
    rl.on("line", onLine);
  };
  attach(proc.stdout);
  attach(proc.stderr);
}

function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv },
  onLine: (line: string) => void,
): Promise<number> {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...opts.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    attachLineReader(proc, onLine);
    proc.on("close", (code) => resolve(code ?? 1));
    proc.on("error", () => resolve(1));
  });
}

async function prepareWorkspaceGit(
  db: Db,
  deploymentId: string,
  gitUrl: string,
  workRoot: string,
) {
  const dest = path.join(workRoot, "src");
  await mkdir(path.dirname(dest), { recursive: true });
  emit(db, deploymentId, "source", `git clone ${gitUrl}`);
  const code = await run(
    "git",
    ["clone", "--depth", "1", gitUrl, dest],
    {},
    (line) => emit(db, deploymentId, "git", line),
  );
  if (code !== 0) throw new Error(`git clone failed with exit ${code}`);
  return dest;
}

async function prepareWorkspaceZip(
  db: Db,
  deploymentId: string,
  zipPath: string,
  workRoot: string,
) {
  const dest = path.join(workRoot, "src");
  await mkdir(dest, { recursive: true });
  emit(db, deploymentId, "source", `unzip archive into workspace`);
  const code = await run(
    "unzip",
    ["-o", zipPath, "-d", dest],
    {},
    (line) => emit(db, deploymentId, "unzip", line),
  );
  if (code !== 0) throw new Error(`unzip failed with exit ${code}`);
  return dest;
}

async function railpackBuild(db: Db, deploymentId: string, contextDir: string) {
  const image = imageRefForId(deploymentId);
  emit(db, deploymentId, "build", `railpack build ${contextDir} -> ${image}`);
  const platform = linuxPlatform();
  const code = await run(
    "railpack",
    ["build", contextDir, "--name", image, "--progress", "plain", "--platform", platform],
    { cwd: contextDir, env: { BUILDKIT_HOST: process.env.BUILDKIT_HOST ?? "" } },
    (line) => emit(db, deploymentId, "build", line),
  );
  if (code !== 0) throw new Error(`railpack build failed with exit ${code}`);
  return image;
}

async function dockerRun(db: Db, deploymentId: string, image: string) {
  const name = containerNameForId(deploymentId);
  const network = process.env.DOCKER_NETWORK ?? "brimble_platform";
  await run("docker", ["rm", "-f", name], {}, () => {});
  emit(db, deploymentId, "deploy", `docker run --name ${name} --network ${network} ${image}`);
  const code = await run(
    "docker",
    [
      "run",
      "-d",
      "--name",
      name,
      "--network",
      network,
      "-e",
      "PORT=3000",
      "--label",
      "brimble-takehome=true",
      image,
    ],
    {},
    (line) => emit(db, deploymentId, "deploy", line),
  );
  if (code !== 0) throw new Error(`docker run failed with exit ${code}`);

  emit(db, deploymentId, "runtime", "container up, tailing logs once");
  await run(
    "docker",
    ["logs", "--tail", "200", name],
    {},
    (line) => emit(db, deploymentId, "runtime", line),
  );
}

export async function runPipeline(opts: {
  db: Db;
  deploymentId: string;
  mode: "git" | "upload";
  gitUrl?: string;
  zipPath?: string;
  dataDir: string;
}) {
  const { db, deploymentId, mode, dataDir } = opts;
  const workRoot = path.join(dataDir, "builds", deploymentId);

  try {
    updateDeployment(db, deploymentId, { status: "building", error: null });
    await rm(workRoot, { recursive: true, force: true });
    await mkdir(workRoot, { recursive: true });

    const contextDir =
      mode === "git"
        ? await prepareWorkspaceGit(db, deploymentId, opts.gitUrl!, workRoot)
        : await prepareWorkspaceZip(db, deploymentId, opts.zipPath!, workRoot);

    const image = await railpackBuild(db, deploymentId, contextDir);
    updateDeployment(db, deploymentId, { image_tag: image });

    updateDeployment(db, deploymentId, { status: "deploying" });
    await dockerRun(db, deploymentId, image);

    await syncCaddyRoutes(db);

    updateDeployment(db, deploymentId, { status: "running" });
  } catch (e) {
    const name = containerNameForId(deploymentId);
    await run("docker", ["rm", "-f", name], {}, () => {});
    const message = e instanceof Error ? e.message : String(e);
    updateDeployment(db, deploymentId, { status: "failed", error: message });
    emit(db, deploymentId, "error", message);
  }
}
