import { createHash } from "node:crypto";
import {
  latestHotSnapshots,
  readHotSubjects,
  readHotTrends,
  saveHotEmbeddings,
} from "@/lib/db/queries/hot";
import { readEventMemberships, saveHotEvents } from "@/lib/db/queries/hot-events";
import { clusterHotItems } from "./cluster";
import { EMBEDDING_MODEL_ID } from "./embedding-model";
import { embedTexts } from "./embeddings";
import { eventScore, eventTitle, matchEvents } from "./events";
import { enqueueRadar } from "@/lib/jobs/queues/radar";
import { notifyEventFollowers } from "./follows";
import { getHotSource, HOT_SOURCES, subjectText } from "./sources";

/** The part of each board that readers see. */
const MAX_RANK = 30;

function digest(value: string) {
  return createHash("sha1").update(value).digest("hex");
}

/**
 * Regroup the boards into events if any of them changed since the last run.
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
      url: source.identity === "url" && !source.keywords ? row.url : null,
      region: source.region,
      lang: source.lang,
      chronological: source.chronological,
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

  const clusters = clusterHotItems(subjects);
  const memberships = await readEventMemberships(clusters.flat().map((entry) => entry.id));
  const eventOfItem = new Map(memberships.map((row) => [row.itemId, row.eventId]));
  const titles = new Map(memberships.map((row) => [row.eventId, row.title]));
  const continued = matchEvents(clusters, eventOfItem);
  await saveHotEvents(
    clusters.map((members, i) => ({
      id: continued[i],
      title: eventTitle(members, titles.get(continued[i] ?? "")),
      score: eventScore(members),
      firstSeenAt: new Date(Math.min(...members.map((member) => member.firstSeenAt.getTime()))),
      items: members.map(({ id, rank }) => ({ id, rank })),
    })),
    fingerprint,
    now,
  );
  await enqueueRadar();
  await notifyEventFollowers(now);
  return true;
}
