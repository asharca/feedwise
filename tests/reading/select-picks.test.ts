// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type PickCandidate, type PickProfile, selectPicks } from "@/lib/reading/select-picks";

let nextId = 0;
const article = (feedId: string, title: string, rest: Partial<PickCandidate> = {}) => ({
  id: `a${nextId++}`,
  feedId,
  title,
  importance: null,
  event: null,
  sortAt: new Date(2026, 0, 1),
  ...rest,
});
const many = (n: number, feedId: string, title = "普通标题") =>
  Array.from({ length: n }, (_, i) => article(feedId, `${title} ${i}`));
const profile: PickProfile = {
  interests: [{ value: "claude", label: "Claude" }],
  feeds: new Map([
    ["firehose", { seen: 8000, read: 20 }],
    ["favourite", { seen: 10, read: 9 }],
    ["other", { seen: 200, read: 1 }],
  ]),
};

describe("selectPicks", () => {
  it("puts well-read feeds and interests ahead of the firehose, and says why", () => {
    const loved = article("favourite", "周刊第 300 期");
    const topical = article("firehose", "如何评价 Claude 新模型");
    const picks = selectPicks([...many(100, "firehose"), topical, loved], profile, 8);
    expect(picks).toHaveLength(8);
    expect(picks.slice(0, 2)).toEqual([
      { id: loved.id, reasons: [{ kind: "feed" }] },
      { id: topical.id, reasons: [{ kind: "interest", label: "Claude" }] },
    ]);
  });

  it("limits a feed to a quarter while others have something to offer", () => {
    const candidates = [
      ...many(30, "favourite"),
      ...many(30, "firehose"),
      ...many(30, "other"),
      ...many(30, "new"),
    ];
    const feedOf = new Map(candidates.map(({ id, feedId }) => [id, feedId]));
    const counts = Map.groupBy(selectPicks(candidates, profile, 12), ({ id }) => feedOf.get(id));
    expect([...counts.values()].map((picks) => picks.length)).toEqual([3, 3, 3, 3]);
  });

  it("still fills the edition from a single feed", () => {
    expect(selectPicks(many(30, "favourite"), profile, 12)).toHaveLength(12);
    expect(selectPicks(many(5, "favourite"), profile, 12)).toHaveLength(5);
  });

  it("covers an event once and reserves places outside the user's habits", () => {
    const event = { id: "e1", score: 60, sources: 5 };
    const reports = [
      article("firehose", "同一件事 A", { event }),
      article("other", "同一件事 B", { event }),
    ];
    const picks = selectPicks(
      [...many(40, "favourite", "Claude 更新"), ...many(40, "new", "Claude 技巧"), ...reports],
      profile,
      12,
    );
    const found = picks.filter(({ id }) => reports.some((report) => report.id === id));
    expect(found).toHaveLength(1);
    expect(found[0].reasons).toEqual([{ kind: "explore" }, { kind: "hot", sources: 5 }]);
  });

  it("only tops up what is missing, respecting what is already there", () => {
    const event = { id: "e1", score: 60, sources: 5 };
    const taken = [
      ...Array.from({ length: 9 }, () => ({ feedId: "other", eventId: null })),
      { feedId: "other", eventId: "e1" },
    ];
    const repeat = article("new", "同一件事", { event });
    const picks = selectPicks([repeat, ...many(10, "new")], profile, 12, taken);
    expect(picks).toHaveLength(2);
    expect(picks.map(({ id }) => id)).not.toContain(repeat.id);
    expect(selectPicks(many(3, "new"), profile, 8, taken)).toEqual([]);
  });

  it("works for a new user without any history", () => {
    const empty = { interests: [], feeds: new Map() };
    const newest = article("b", "最新", { sortAt: new Date(2026, 0, 2) });
    expect(selectPicks([...many(20, "a"), newest], empty, 8)[0]).toEqual({
      id: newest.id,
      reasons: [],
    });
  });
});
