import { ensureEmbeddingModel } from "./embedding-model";

// `pnpm model:download`, also run while building the Docker image.
ensureEmbeddingModel().catch((error) => {
  console.error(error);
  process.exit(1);
});
