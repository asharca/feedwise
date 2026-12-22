import { availableParallelism } from "node:os";
import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web";
import { ensureEmbeddingModel, readEmbeddingModel } from "./embedding-model";

/**
 * Child process entry, started by embedTexts. Inference blocks its thread and
 * the loaded model holds close to 1 GB, so it lives only as long as one batch.
 */

const BATCH_SIZE = 16;
const MAX_TOKENS = 64;
const PAD_ID = BigInt(1);

async function embed(texts: string[]): Promise<number[][]> {
  await ensureEmbeddingModel();
  const model = await readEmbeddingModel();
  const tokenizer = new Tokenizer(model.tokenizer, model.tokenizerConfig);
  ort.env.wasm.numThreads = Math.min(4, availableParallelism());
  const session = await ort.InferenceSession.create(model.weights);

  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += BATCH_SIZE) {
    // The model was trained with this prefix on both sides of symmetric comparisons.
    const batch = texts
      .slice(start, start + BATCH_SIZE)
      .map((text) => tokenizer.encode(`query: ${text}`).ids.slice(0, MAX_TOKENS));
    const width = Math.max(...batch.map((ids) => ids.length));
    const shape = [batch.length, width];
    const ids = new BigInt64Array(batch.length * width).fill(PAD_ID);
    const mask = new BigInt64Array(batch.length * width);
    batch.forEach((tokens, row) =>
      tokens.forEach((token, column) => {
        ids[row * width + column] = BigInt(token);
        mask[row * width + column] = BigInt(1);
      }),
    );
    const { last_hidden_state: hidden } = await session.run({
      input_ids: new ort.Tensor("int64", ids, shape),
      attention_mask: new ort.Tensor("int64", mask, shape),
      token_type_ids: new ort.Tensor("int64", new BigInt64Array(ids.length), shape),
    });
    const data = hidden.data as Float32Array;
    const size = hidden.dims[2];
    batch.forEach((tokens, row) => {
      // Mean pooling over real tokens, then unit length.
      const vector = new Array<number>(size).fill(0);
      for (let column = 0; column < tokens.length; column++) {
        const offset = (row * width + column) * size;
        for (let i = 0; i < size; i++) vector[i] += data[offset + i];
      }
      const length = Math.hypot(...vector);
      vectors.push(vector.map((value) => value / length));
    });
  }
  return vectors;
}

// The parent is gone; nobody is waiting for the result.
process.once("disconnect", () => process.exit(1));

process.once("message", async (texts: string[]) => {
  try {
    process.send!({ vectors: await embed(texts) }, () => process.exit(0));
  } catch (error) {
    process.send!({ error: error instanceof Error ? error.message : String(error) }, () =>
      process.exit(1),
    );
  }
});
