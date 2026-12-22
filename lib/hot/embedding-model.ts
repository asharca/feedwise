import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/** intfloat/multilingual-e5-small (MIT), 8-bit ONNX export: 384 dimensions, ~135 MB. */
const REPO = "Xenova/multilingual-e5-small";
const REVISION = "761b726dd34fb83930e26aab4e9ac3899aa1fa78";
const FILES = {
  "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
  "tokenizer_config.json": "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b",
  "onnx/model_quantized.onnx": "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
} as const;
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

/** Stored with every vector, so switching models re-embeds everything. */
export const EMBEDDING_MODEL_ID = `${REPO}@${REVISION}`;

function localPath(file: keyof typeof FILES) {
  return path.resolve(
    process.env.HOT_MODEL_DIR ?? "models/multilingual-e5-small",
    path.basename(file),
  );
}

/** Fetch whatever is missing. Docker images ship the files; elsewhere the first use downloads them. */
export async function ensureEmbeddingModel(): Promise<void> {
  const origin = (process.env.HF_ENDPOINT || "https://huggingface.co").replace(/\/+$/, "");
  for (const [file, sha256] of Object.entries(FILES)) {
    const target = localPath(file as keyof typeof FILES);
    if (await stat(target).catch(() => null)) continue;
    const response = await fetch(`${origin}/${REPO}/resolve/${REVISION}/${file}`, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`下载向量模型失败：${file}（HTTP ${response.status}）`);
    const body = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(body).digest("hex") !== sha256) {
      throw new Error(`向量模型校验失败：${file}`);
    }
    await mkdir(path.dirname(target), { recursive: true });
    // Rename last, so an interrupted download is never mistaken for a complete file.
    const partial = `${target}.${process.pid}.tmp`;
    await writeFile(partial, body);
    await rename(partial, target);
  }
}

export async function readEmbeddingModel() {
  const [tokenizer, tokenizerConfig, weights] = await Promise.all([
    readFile(localPath("tokenizer.json"), "utf8"),
    readFile(localPath("tokenizer_config.json"), "utf8"),
    readFile(localPath("onnx/model_quantized.onnx")),
  ]);
  return {
    tokenizer: JSON.parse(tokenizer),
    tokenizerConfig: JSON.parse(tokenizerConfig),
    weights,
  };
}
