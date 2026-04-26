export type DeploymentStatus =
  | "pending"
  | "building"
  | "deploying"
  | "running"
  | "failed";

export type Deployment = {
  id: string;
  status: DeploymentStatus;
  imageTag: string | null;
  sourceType: "git" | "upload";
  sourceLabel: string;
  liveUrl: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

const base = "";

export async function fetchDeployments(): Promise<Deployment[]> {
  const r = await fetch(`${base}/api/deployments`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function createDeploymentGit(gitUrl: string): Promise<{ id: string }> {
  const r = await fetch(`${base}/api/deployments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sourceType: "git", gitUrl }),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function createDeploymentUpload(file: File): Promise<{ id: string }> {
  const fd = new FormData();
  fd.set("archive", file);
  const r = await fetch(`${base}/api/deployments`, { method: "POST", body: fd });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
