// @vitest-environment node
import { expect, it } from "vitest";
import { canDeliver, planDispatch, radarMessage } from "@/lib/radar/delivery";
import { DAY, edition, feedback, HOUR, initialState, type Story } from "@/lib/radar/state";
import { defaults, radarSettings } from "@/lib/radar/types";

it("opens the exact dispatched edition even after rotation and synchronizes feedback", () => {
  const state = initialState();
  state.stories = [entry(), entry("2", "Rust")];
  const batch = planDispatch(defaults, state, now)!;
  state.history.push(batch);
  const message = radarMessage(batch, state.stories);
  expect(message.deepLink).toBe(`feedwise://radar/${batch.id}`);
  expect(message.url).toContain(`tab=radar&batch=${batch.id}`);
  state.stories = [];
  expect(edition(initialState(), batch.id, +now)).toBeNull();
  expect(edition(state, batch.id, +now + 14 * DAY)).toBeNull();
  feedback(state, "1", "open", +now + DAY);
  feedback(state, "2", "reduce", +now + DAY);
  expect(edition(state, batch.id, +now + DAY)?.cards).toMatchObject([
    { key: "1", opened: true },
    { key: "2", reduced: true },
  ]);
  feedback(state, "1", "dismiss", +now + DAY);
  expect(edition(state, batch.id, +now + DAY)?.cards.map((card) => card.key)).toEqual(["2"]);
});

const now = new Date("2026-12-10T00:00:00Z");
const ai = { ...defaults, ai: true, instant: true };
function entry(key = "1", topic = "PostgreSQL"): Story {
  return {
    card: {
      key,
      topic,
      title: "安全更新",
      reports: [
        { title: "公告", url: "https://example.org/1", source: "公告" },
        { title: "更新", url: "https://example.net/2", source: "报道" },
      ],
      reason: "阅读兴趣",
      updatedAt: now.toISOString(),
      opened: false,
      reduced: false,
      kind: "event",
      heat: 37,
      rising: true,
      insight: {
        summary: "已发布安全更新",
        impact: "尽快升级",
        change: "修复已确认",
        background: "背景",
        uncertainty: "部分版本待确认",
        citations: [1, 2],
        importance: 92,
        urgent: true,
        related: [],
        material: true,
      },
    },
    score: 90,
    relevance: 90,
    version: key,
    analyzed: key,
    published: +now,
    silent: false,
    seen: [key],
  };
}

it("rejects invalid local times, zones and excessive limits", () => {
  expect(radarSettings.parse(defaults)).toEqual(defaults);
  for (const patch of [
    { timeZone: "bad/zone" },
    { dailyLimit: 6 },
    { morning: "24:30" },
    { quietStart: "13:00:11" },
  ])
    expect(radarSettings.safeParse({ ...defaults, ...patch }).success).toBe(false);
});

it("keeps quiet outside a local digest window and batches at most one story per interest", () => {
  const state = initialState();
  expect(planDispatch(defaults, state, now)).toBeNull();
  state.stories = [entry(), entry("2"), entry("3", "Rust")];
  const plan = planDispatch(defaults, state, now)!;
  expect(plan.items.map((item) => item.key)).toEqual(["1", "3"]);
  expect(radarMessage(plan, state.stories).body).toContain("尽快升级");
  expect(planDispatch(defaults, state, new Date(+now + HOUR))).toBeNull();
  expect(planDispatch({ ...defaults, dailyLimit: 0 }, state, now)).toBeNull();
  expect(
    planDispatch({ ...defaults, quietStart: "08:00", quietEnd: "11:00" }, state, now),
  ).toBeNull();
  expect(planDispatch({ ...defaults, quietEnd: "08:30" }, state, now)).toBeNull();
  expect(planDispatch({ ...defaults, timeZone: "UTC" }, state, now)).toBeNull();
});

it("only interrupts for opted-in recent, relevant and corroborated urgent reports", () => {
  const state = initialState();
  const time = new Date(+now + HOUR);
  const story = entry();
  state.stories = [story];
  expect(planDispatch(ai, state, time)?.slot).toBe("instant");
  expect(planDispatch({ ...ai, instant: false }, state, time)).toBeNull();
  expect(planDispatch(ai, state, new Date(+now + 4 * HOUR))).toBeNull();
  story.relevance = 84;
  expect(planDispatch(ai, state, time)).toBeNull();
  story.relevance = 91;
  story.card.insight!.urgent = false;
  expect(planDispatch(ai, state, time)).toBeNull();
  story.card.insight!.urgent = true;
  story.card.reports[1].url = "https://example.org/2";
  expect(planDispatch(ai, state, time)).toBeNull();
});

it("holds an event until comparison confirms a substantial change after the cooldown", () => {
  const state = initialState();
  const next = new Date(+now + DAY);
  const story = entry();
  state.stories = [story];
  state.history.push(planDispatch(defaults, state, now)!);
  story.version = story.analyzed = "revision";
  story.published = +next;
  expect(planDispatch(ai, state, next)).toBeNull();
  story.compared = true;
  story.card.insight!.material = false;
  expect(planDispatch(ai, state, next)).toBeNull();
  story.card.insight!.material = true;
  expect(planDispatch(ai, state, next)?.items[0].version).toBe("revision");
});

it("honors feedback after queueing, daily cap, cooldown and cross-source deduplication", () => {
  const state = initialState();
  state.stories = [entry()];
  const batch = planDispatch(defaults, state, now)!;
  state.history.push(batch);
  expect(canDeliver(defaults, state, batch.id, now)).toBe(true);
  expect(canDeliver({ ...defaults, dailyLimit: 0 }, state, batch.id, now)).toBe(false);
  expect(canDeliver({ ...defaults, quietEnd: "11:00" }, state, batch.id, now)).toBe(false);
  expect(canDeliver(defaults, state, batch.id, new Date(+now + HOUR))).toBe(false);
  feedback(state, "1", "reduce", +now);
  expect(canDeliver(defaults, state, batch.id, now)).toBe(false);
  feedback(state, "1", "restore", +now);
  expect(canDeliver(defaults, state, batch.id, now)).toBe(true);
  feedback(state, "1", "open", +now);
  expect(canDeliver(defaults, state, batch.id, now)).toBe(false);
  expect(batch.items[0].opened).toBe(true);
  state.stories = [entry("new", "Rust")];
  expect(planDispatch(ai, state, new Date(+now + HOUR))).toBeNull();
  expect(
    planDispatch({ ...defaults, dailyLimit: 1 }, state, new Date(+now + 10 * HOUR)),
  ).toBeNull();
  expect(planDispatch(defaults, state, new Date(+now + 10 * HOUR))?.slot).toBe("evening");
  state.stories[0].seen = ["1"];
  expect(planDispatch(defaults, state, new Date(+now + 10 * HOUR))).toBeNull();
  feedback(state, "new", "dismiss", +now);
  expect(state.stories).toEqual([]);
});
