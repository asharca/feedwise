// @vitest-environment node
import { describe, expect, it } from "vitest";
import { eventScore, eventTitle, matchEvents, type EventMember } from "@/lib/hot/events";

function member(overrides: Partial<EventMember> = {}): EventMember {
  return {
    id: "item",
    title: "标题",
    rank: 1,
    lang: "zh",
    region: "cn",
    chronological: false,
    ...overrides,
  };
}

describe("event score", () => {
  it("rises with position, number of sources and number of regions", () => {
    const low = eventScore([member({ rank: 20 }), member({ rank: 20 })]);
    const high = eventScore([member(), member()]);
    const wide = eventScore([member(), member(), member()]);
    const global = eventScore([member(), member({ region: "us" })]);
    expect(high).toBe(20);
    expect(high).toBeGreaterThan(low);
    expect(wide).toBeGreaterThan(high);
    expect(global).toBe(25);
  });

  it("ignores position on a newest-first feed", () => {
    const at = (rank: number) => eventScore([member(), member({ rank, chronological: true })]);
    expect(at(1)).toBe(at(30));
  });
});

describe("event title", () => {
  const zh = member({ title: "中文标题", rank: 9 });
  const en = member({ title: "English headline", rank: 5, lang: "en" });
  const ko = member({ title: "한국어", rank: 1, lang: "ko" });

  it("prefers Chinese, then English, then the best-ranked headline", () => {
    expect(eventTitle([ko, en, zh])).toBe("中文标题");
    expect(eventTitle([ko, en])).toBe("English headline");
    expect(eventTitle([ko])).toBe("한국어");
  });

  it("is stable while its headline is listed, but switches to Chinese once available", () => {
    const other = member({ title: "另一个标题", rank: 1 });
    expect(eventTitle([other, zh], "中文标题")).toBe("中文标题");
    expect(eventTitle([other], "中文标题")).toBe("另一个标题");
    expect(eventTitle([en, zh], "English headline")).toBe("中文标题");
  });
});

describe("event continuity", () => {
  const cluster = (...ids: string[]) => ids.map((id) => ({ id }));

  it("continues an event through shared entries and starts new ones otherwise", () => {
    const known = new Map([
      ["a", "e1"],
      ["b", "e1"],
    ]);
    expect(matchEvents([cluster("b", "c"), cluster("x", "y")], known)).toEqual(["e1", null]);
  });

  it("gives a split event to its larger part only", () => {
    const known = new Map(["a", "b", "c", "d", "e"].map((id) => [id, "e1"]));
    expect(matchEvents([cluster("a", "b"), cluster("c", "d", "e")], known)).toEqual([null, "e1"]);
  });

  it("continues the event that contributes most when two merge", () => {
    const known = new Map([
      ["a", "small"],
      ["b", "big"],
      ["c", "big"],
    ]);
    expect(matchEvents([cluster("a", "b", "c")], known)).toEqual(["big"]);
  });

  it("falls back to the next best event when the first choice is taken", () => {
    const known = new Map([
      ["a", "e1"],
      ["b", "e1"],
      ["c", "e1"],
      ["d", "e1"],
      ["e", "e2"],
    ]);
    // Both share two entries with e1; the second also carries e2.
    const clusters = [cluster("a", "b", "x"), cluster("c", "d", "e")];
    expect(matchEvents(clusters, known)).toEqual(["e1", "e2"]);
  });
});
