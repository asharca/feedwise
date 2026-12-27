import { randomUUID } from "node:crypto";
import type { NotifyMessage } from "@/lib/notify/message";
import type { Dispatch, RadarState } from "./state";

/** One notification per distinct match. Ranking, time and AI availability never gate delivery. */
export function planDispatch(state: RadarState, now: Date): Dispatch[] {
  const keys = new Set<string>();
  const reports = new Set<string>();
  for (const batch of state.history) {
    for (const item of batch.items) {
      keys.add(item.key);
      for (const id of item.seen) reports.add(id);
    }
  }
  const deliveries: Dispatch[] = [];
  for (const { card, seen, version, silent } of state.stories) {
    if (
      silent ||
      card.opened ||
      card.reduced ||
      keys.has(card.key) ||
      seen.some((id) => reports.has(id))
    )
      continue;
    keys.add(card.key);
    for (const id of seen) reports.add(id);
    deliveries.push({
      id: randomUUID(),
      at: +now,
      slot: "instant",
      cards: [card],
      items: [{ key: card.key, topic: card.topic, seen, version, opened: false }],
    });
  }
  return deliveries;
}

export function canDeliver(state: RadarState, batchId: string) {
  const batch = state.history.find((item) => item.id === batchId);
  return (
    batch?.slot === "instant" &&
    batch.items.every(
      (item) =>
        !item.opened &&
        !state.reduced.includes(item.topic) &&
        !state.dismissed.some(
          (d) => d.key === item.key || d.seen.some((id) => item.seen.includes(id)),
        ) &&
        !state.stories.some(
          (story) =>
            story.card.key === item.key &&
            (story.card.opened || story.card.reduced || story.silent),
        ),
    )
  );
}

export function radarMessage(batch: Dispatch): NotifyMessage {
  const [card] = batch.cards!;
  return {
    title: card.title.slice(0, 100),
    body: card.insight
      ? [card.insight.summary, card.insight.impact].filter(Boolean).join("\n").slice(0, 500)
      : card.reason,
    radarSlot: "instant",
    source: "兴趣推送",
    deepLink: `feedwise://radar/${batch.id}`,
    url: `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/hot?tab=radar&batch=${batch.id}`,
  };
}
