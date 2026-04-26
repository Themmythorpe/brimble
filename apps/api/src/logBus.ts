import { EventEmitter } from "node:events";

type LineListener = (line: string) => void;

const emitter = new EventEmitter();
emitter.setMaxListeners(500);

export function logChannel(deploymentId: string) {
  return `log:${deploymentId}`;
}

export function publishLogLine(deploymentId: string, line: string) {
  emitter.emit(logChannel(deploymentId), line);
}

export function subscribeLogLines(deploymentId: string, listener: LineListener) {
  const ch = logChannel(deploymentId);
  emitter.on(ch, listener);
  return () => emitter.off(ch, listener);
}
