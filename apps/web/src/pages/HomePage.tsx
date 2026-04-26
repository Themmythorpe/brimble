import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  createDeploymentGit,
  createDeploymentUpload,
  fetchDeployments,
  type Deployment,
} from "../api";
import { LogStream } from "../components/LogStream";

function statusClass(status: Deployment["status"]) {
  switch (status) {
    case "pending":
      return "bg-zinc-700 text-zinc-200";
    case "building":
    case "deploying":
      return "bg-amber-900/60 text-amber-100";
    case "running":
      return "bg-emerald-900/60 text-emerald-100";
    case "failed":
      return "bg-red-900/60 text-red-100";
    default:
      return "bg-zinc-700";
  }
}

export function HomePage() {
  const qc = useQueryClient();
  const [gitUrl, setGitUrl] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const deployments = useQuery({
    queryKey: ["deployments"],
    queryFn: fetchDeployments,
  });

  const createGit = useMutation({
    mutationFn: () => createDeploymentGit(gitUrl.trim()),
    onSuccess: async (d) => {
      setSelectedId(d.id);
      await qc.invalidateQueries({ queryKey: ["deployments"] });
    },
  });

  const createUpload = useMutation({
    mutationFn: (file: File) => createDeploymentUpload(file),
    onSuccess: async (d) => {
      setSelectedId(d.id);
      await qc.invalidateQueries({ queryKey: ["deployments"] });
    },
  });

  const selected = useMemo(
    () => deployments.data?.find((x) => x.id === selectedId) ?? null,
    [deployments.data, selectedId],
  );

  return (
    <div className="space-y-10">
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="mb-4 text-base font-medium text-zinc-200">Start one</h2>
        <div className="flex flex-col gap-4 md:flex-row md:items-end">
          <label className="block flex-1 space-y-2">
            <span className="text-xs uppercase tracking-wide text-zinc-500">git url</span>
            <input
              className="w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none ring-emerald-500/40 focus:ring-2"
              value={gitUrl}
              onChange={(e) => setGitUrl(e.target.value)}
              placeholder="https://github.com/org/repo.git"
            />
          </label>
          <button
            type="button"
            className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            disabled={createGit.isPending || !gitUrl.trim()}
            onClick={() => createGit.mutate()}
          >
            {createGit.isPending ? "…" : "go (git)"}
          </button>
        </div>
        {(createGit.error || createUpload.error) && (
          <p className="mt-3 text-sm text-red-300">
            {(createGit.error ?? createUpload.error)!.message}
          </p>
        )}
        <div className="mt-6 border-t border-zinc-800 pt-6">
          <label className="block space-y-2">
            <span className="text-xs uppercase tracking-wide text-zinc-500">or zip</span>
            <input
              type="file"
              accept=".zip,application/zip"
              className="block w-full text-sm text-zinc-300 file:mr-4 file:rounded file:border-0 file:bg-zinc-800 file:px-3 file:py-2 file:text-sm file:text-zinc-100"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) createUpload.mutate(f);
                e.target.value = "";
              }}
            />
          </label>
          <p className="mt-2 text-xs text-zinc-500">
            package.json at zip root. sample is{" "}
            <code className="text-zinc-400">sample-apps/hello-node</code>.
          </p>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/40">
          <div className="border-b border-zinc-800 px-4 py-3">
            <h2 className="text-base font-medium text-zinc-200">Recent</h2>
          </div>
          <div className="divide-y divide-zinc-800">
            {deployments.isLoading && (
              <div className="px-4 py-6 text-sm text-zinc-400">Loading…</div>
            )}
            {deployments.error && (
              <div className="px-4 py-6 text-sm text-red-300">
                {String(deployments.error)}
              </div>
            )}
            {deployments.data?.length === 0 && (
              <div className="px-4 py-6 text-sm text-zinc-500">No deployments yet.</div>
            )}
            {deployments.data?.map((d) => (
              <button
                type="button"
                key={d.id}
                onClick={() => setSelectedId(d.id)}
                className={`flex w-full flex-col gap-1 px-4 py-3 text-left text-sm transition hover:bg-zinc-800/60 ${
                  selectedId === d.id ? "bg-zinc-800/40" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-zinc-400">{d.id}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusClass(d.status)}`}
                  >
                    {d.status}
                  </span>
                </div>
                <div className="text-zinc-300">{d.sourceLabel}</div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
                  {d.imageTag && (
                    <span>
                      image: <span className="font-mono text-zinc-400">{d.imageTag}</span>
                    </span>
                  )}
                  {d.liveUrl && (
                    <a
                      className="text-emerald-400 underline"
                      href={d.liveUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      open
                    </a>
                  )}
                </div>
                {d.error && <div className="text-xs text-red-300">{d.error}</div>}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/40">
          <div className="border-b border-zinc-800 px-4 py-3">
            <h2 className="text-base font-medium text-zinc-200">Logs</h2>
            <p className="text-xs text-zinc-500">sse, old lines replay from db</p>
          </div>
          <div className="h-[min(70vh,520px)]">
            {selectedId ? (
              <LogStream deploymentId={selectedId} title={selected?.sourceLabel} />
            ) : (
              <div className="px-4 py-6 text-sm text-zinc-500">
                pick something on the left
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
