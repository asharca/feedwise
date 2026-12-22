import { fork } from "node:child_process";
import path from "node:path";

/** Long enough for a first run that downloads the model and embeds every board. */
const TIMEOUT_MS = 15 * 60_000;

/** Unit-length sentence vectors, in input order. */
export function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    // execArgv is inherited, which is what lets the child run TypeScript under tsx.
    const child = fork(path.resolve("lib/hot/embedding-process.ts"), {
      serialization: "advanced",
      timeout: TIMEOUT_MS,
    });
    child.once("message", (reply: { vectors: number[][] } | { error: string }) => {
      if ("vectors" in reply) resolve(reply.vectors);
      else reject(new Error(reply.error));
    });
    child.once("error", reject);
    // No-op once a reply has settled the promise.
    child.once("exit", (code, signal) =>
      reject(new Error(`向量计算进程异常退出（${signal ?? code}）`)),
    );
    child.send(texts);
  });
}
