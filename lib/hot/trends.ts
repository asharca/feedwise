import { createHash } from "node:crypto";
import {
  latestHotSnapshots,
  readHotSubjects,
  readHotTrends,
  saveHotEmbeddings,
  saveHotTrends,
} from "@/lib/db/queries/hot";
import { clusterHotItems } from "./cluster";
import { EMBEDDING_MODEL_ID } from "./embedding-model";
import { embedTexts } from "./embeddings";
import { getHotSource, HOT_SOURCES, subjectText } from "./sources";

/** The part of each board that readers see. */
const MAX_RANK = 30;

function digest(value: string) {
  return createHash("sha1").update(value).digest("hex");
}

/**
 * Recompute cross-platform clusters if any board changed since the last run.
 * Too slow to do per request: the cost grows with the square of the item count.
 */
export async function refreshHotTrends(embed = embedTexts, now = new Date()): Promise<boolean> {
  const snapshots = await latestHotSnapshots(HOT_SOURCES.map((source) => source.key));
  const fingerprint = digest(
    [EMBEDDING_MODEL_ID, ...snapshots.map((snapshot) => snapshot.id)].join("\n"),
  );
  if ((await readHotTrends())?.fingerprint === fingerprint) return false;

  const rows = await readHotSubjects(
    snapshots.map((snapshot) => snapshot.id),
    MAX_RANK,
  );
  const subjects = rows.map((row) => {
    const source = getHotSource(row.sourceKey)!;
    const subject = subjectText(source, row);
    const embeddingKey = digest(`${EMBEDDING_MODEL_ID}\n${subject}`);
    return {
      ...row,
      region: source.region,
      lang: source.lang,
      subject,
      embeddingKey,
      vector: row.embeddingKey === embeddingKey ? row.embedding : null,
    };
  });

  const missing = subjects.filter((entry) => !entry.vector);
  try {
    const vectors = await embed(missing.map((entry) => entry.subject));
    missing.forEach((entry, i) => (entry.vector = vectors[i]));
    await saveHotEmbeddings(
      missing.map((entry, i) => ({
        id: entry.id,
        embedding: vectors[i],
        embeddingKey: entry.embeddingKey,
      })),
    );
  } catch (error) {
    // Still useful without vectors: entries are then matched by their words,
    // and the next board change tries again.
    console.error("[hot] 向量计算失败，本次改用标题词匹配", error);
  }

  await saveHotTrends(fingerprint, clusterHotItems(subjects), now);
  return true;
}
