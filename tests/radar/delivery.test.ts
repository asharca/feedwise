// @vitest-environment node
import { expect, it } from "vitest";
import { canDeliver, planDispatch, radarMessage } from "@/lib/radar/delivery";
import { DAY, edition, feedback, initialState, type Story } from "@/lib/radar/state";

const midnight = new Date("2026-12-10T16:00:00Z");
function story(key: string): Story {
  return {
    card: {
      key,
      topic: "Rust",
      title: `Rust ${key}`,
      reports: [{ title: key, url: `https://example.org/${key}`, source: "官方" }],
      reason: "阅读兴趣",
      updatedAt: midnight.toISOString(),
      opened: false,
      reduced: false,
      kind: "board",
      heat: 1,
      rising: false,
      insight: null,
    },
    score: 45,
    relevance: 61,
    version: key,
    published: +midnight,
    silent: false,
    seen: [key],
  };
}

it("pushes every new interest match even at midnight, without AI or a cooldown", () => {
  const state = initialState();
  state.stories = Array.from({ length: 35 }, (_, i) => story(`${i}`));
  const batches = planDispatch(state, midnight);
  expect(batches.map((batch) => batch.items[0].key)).toEqual(
    state.stories.map((item) => item.card.key),
  );
  state.history.push(...batches);
  state.stories.push({ ...story("duplicate"), seen: ["1"] }, story("another"));
  expect(planDispatch(state, midnight).map((batch) => batch.items[0].key)).toEqual(["another"]);
});

it("preserves archived details and rechecks explicit feedback before remote delivery", () => {
  const state = initialState();
  state.stories = [story("a"), story("b")];
  const [a, b] = planDispatch(state, midnight);
  state.history.push(a, b);
  expect(radarMessage(a)).toMatchObject({
    title: "Rust a",
    body: "",
    deepLink: `feedwise://radar/${a.id}`,
    radarSlot: "instant",
  });
  expect(
    radarMessage({
      ...a,
      cards: [
        {
          ...a.cards![0],
          reason: "标题提到你常读的「Rust」",
          insight: {
            summary: "版本发布",
            background: "",
            change: "",
            impact: "建议升级",
            uncertainty: "",
            citations: [],
            urgent: false,
            material: false,
            importance: 80,
            related: [],
          },
        },
      ],
    }).body,
  ).toBe("版本发布\n建议升级");
  expect(radarMessage(a).url).toContain(`tab=radar&batch=${a.id}`);
  expect(edition(initialState(), a.id, +midnight)).toBeNull();
  expect(edition(state, a.id, +midnight + 14 * DAY)).toBeNull();
  expect(canDeliver(state, a.id)).toBe(true);
  feedback(state, "a", "reduce", +midnight);
  expect(canDeliver(state, b.id)).toBe(false);
  feedback(state, "a", "restore", +midnight);
  expect(canDeliver(state, b.id)).toBe(true);
  state.stories = [];
  feedback(state, "a", "open", +midnight);
  expect(canDeliver(state, a.id)).toBe(false);
  expect(edition(state, a.id, +midnight + DAY)?.cards[0].opened).toBe(true);
  feedback(state, "b", "dismiss", +midnight);
  expect(canDeliver(state, b.id)).toBe(false);
  expect(edition(state, b.id, +midnight + DAY)?.cards).toEqual([]);
});
