import { useEffect, useRef, useState } from "react";

type Props = { deploymentId: string; title?: string | null };

export function LogStream({ deploymentId, title }: Props) {
  const [lines, setLines] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLines([]);
    const es = new EventSource(`/api/deployments/${deploymentId}/logs/stream`);

    es.addEventListener("log", (ev) => {
      const raw = (ev as MessageEvent<string>).data;
      const data = JSON.parse(raw) as string;
      setLines((prev) => [...prev, data]);
    });

    es.addEventListener("ready", () => setConnected(true));
    es.onerror = () => {
      setConnected(false);
    };

    return () => es.close();
  }, [deploymentId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [lines.length]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 text-xs text-zinc-500">
        <span className="truncate">{title ?? deploymentId}</span>
        <span className={connected ? "text-emerald-400" : "text-amber-400"}>
          {connected ? "up" : "…"}
        </span>
      </div>
      <pre className="flex-1 overflow-auto whitespace-pre-wrap break-all bg-zinc-950/80 p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
        {lines.join("\n")}
        <div ref={bottom} />
      </pre>
    </div>
  );
}
