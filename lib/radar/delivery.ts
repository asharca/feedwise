import { randomUUID } from "node:crypto";
import type { NotifyMessage } from "@/lib/notify/message";
import { HOUR, type Dispatch, type RadarState, type Story } from "./state";
import type { RadarSettings } from "./types";

function clock(date: Date, timeZone: string) {
  const [day, time] = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(date)
    .split(" ");
  return { day, time };
}

function quiet({ quietStart: start, quietEnd: end }: RadarSettings, time: string) {
  return start < end ? time >= start && time < end : start > end && (time >= start || time < end);
}
function minutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

function sameDay(settings: RadarSettings, history: Dispatch[], day: string) {
  return history.filter((item) => clock(new Date(item.at), settings.timeZone).day === day);
}

/** Silence is the default. An uncorroborated urgency claim cannot interrupt the reader. */
export function planDispatch(
  settings: RadarSettings,
  state: RadarState,
  now: Date,
): Dispatch | null {
  const { day, time } = clock(now, settings.timeZone);
  if (settings.dailyLimit === 0 || quiet(settings, time)) return null;
  const today = sameDay(settings, state.history, day);
  if (
    today.length >= settings.dailyLimit ||
    state.history.some((batch) => +now - batch.at < 1.5 * HOUR)
  )
    return null;
  const digest = (["morning", "evening"] as const).find((slot) => {
    const start = settings[slot];
    return (
      start &&
      time >= start &&
      minutes(time) - minutes(start) < 30 &&
      !today.some((batch) => batch.slot === slot)
    );
  });
  if (!digest && !(settings.instant && settings.ai)) return null;
  const items: Dispatch["items"] = [];
  for (const story of state.stories) {
    const { card, score, relevance, published, seen, version, silent } = story;
    if (
      silent ||
      card.opened ||
      card.reduced ||
      relevance < 70 ||
      score < 70 ||
      +now - published > 24 * HOUR
    )
      continue;
    if (!digest) {
      const citations = card.insight?.citations ?? [];
      const sources = new Set(
        citations.map((index) => new URL(card.reports[index - 1].url).hostname),
      );
      if (
        !card.insight?.urgent ||
        card.insight.importance < 85 ||
        sources.size < 2 ||
        relevance < 85 ||
        +now - published > 3 * HOUR
      )
        continue;
    }
    if (
      items.some((item) => item.topic === card.topic || item.seen.some((id) => seen.includes(id)))
    )
      continue;
    const repeated = state.history.some((batch) =>
      batch.items.some((item) => {
        if (item.topic === card.topic && +now - batch.at < 6 * HOUR) return true;
        if (item.key !== card.key && !item.seen.some((id) => seen.includes(id))) return false;
        return (
          item.version === version ||
          !story.compared ||
          !card.insight?.material ||
          story.analyzed !== version ||
          +now - batch.at < 12 * HOUR
        );
      }),
    );
    if (repeated) continue;
    items.push({ key: card.key, topic: card.topic, seen, version, opened: false });
    if (items.length === (digest ? 4 : 1)) break;
  }
  if (!items.length) return null;
  const cards = items.map(
    (item) => state.stories.find((story) => story.card.key === item.key)!.card,
  );
  return { id: randomUUID(), at: +now, slot: digest ?? "instant", items, cards };
}

/** Recheck delayed or retried jobs after feedback, opt-outs, quiet hours and midnight. */
export function canDeliver(settings: RadarSettings, state: RadarState, batchId: string, now: Date) {
  const { day, time } = clock(now, settings.timeZone);
  if (quiet(settings, time)) return false;
  const batch = sameDay(settings, state.history, day)
    .slice(0, settings.dailyLimit)
    .find((item) => item.id === batchId);
  if (!batch || +now - batch.at > 15 * 60_000) return false;
  if (batch.slot === "instant" ? !settings.instant || !settings.ai : !settings[batch.slot])
    return false;
  return batch.items.every((item) =>
    state.stories.some(
      ({ card, version, silent }) =>
        card.key === item.key &&
        item.version === version &&
        !silent &&
        !card.reduced &&
        !card.opened,
    ),
  );
}

export function radarMessage(batch: Dispatch, stories: Story[]): NotifyMessage {
  const cards = batch.items.map(
    (item) => stories.find((story) => story.card.key === item.key)!.card,
  );
  const urgent = batch.slot === "instant";
  const title = urgent
    ? cards[0].title
    : `兴趣${batch.slot === "morning" ? "早报" : "晚报"} · ${cards.length} 条`;
  const body = cards
    .map(({ title, insight, reason }) =>
      [
        urgent ? null : title.slice(0, 80),
        insight ? insight.summary.slice(0, 90) : reason,
        insight?.impact.slice(0, 60),
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
  return {
    title: title.slice(0, 100),
    body: body.slice(0, 780),
    source: "兴趣推送",
    radarSlot: batch.slot,
    deepLink: `feedwise://radar/${batch.id}`,
    url: `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/hot?tab=radar&batch=${batch.id}`,
  };
}
