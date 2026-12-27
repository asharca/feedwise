// @vitest-environment node
import { expect, it } from "vitest";
import { combine, rankStories } from "@/lib/radar/rank";
import { DAY, feedback, initialState } from "@/lib/radar/state";
import type { Candidate } from "@/lib/radar/types";

const now = new Date("2026-12-10T00:00Z");
const profile = { topics: ["Rust"], keywords: [], directions: [], excluded: [], mean: null };
const candidate: Candidate = {
  title: "Rust 1.95 发布",
  key: "a",
  kind: "board",
  heat: 5,
  rising: false,
  createdAt: now,
  reports: [{ source: "新闻", title: "Rust 1.95 发布", url: "https://example.org/1" }],
};

it("collapses syndicated links, rejects invalid URL schemes and never promotes an unrelated top CVE", () => {
  const reply = {
    ...candidate,
    key: "b",
    title: "另一条新闻",
    reports: [{ source: "博客", title: "转载", url: "https://example.org/1?utm_source=test" }],
  };
  const unsafe = {
    ...candidate,
    reports: [{ source: "内容", title: "无效", url: "javascript:alert(1)" }],
  };
  expect(combine([candidate, reply, unsafe])).toEqual([candidate]);
  const cve = {
    ...candidate,
    title: "CVE-2026-1",
    reports: [{ title: "CVE-2026-1", source: "CVE 热议", url: "https://example.org/1" }],
    heat: 100,
  };
  expect(rankStories([cve], profile, initialState(), new Set(), 0, now)).toEqual([]);
});

it("allows a precise single-source topic but respects exclusions, reads, dismissals and ignored alerts", () => {
  const state = initialState();
  const ranked = () => rankStories([candidate], profile, state, new Set(), 20, now)[0].story;
  expect(ranked().silent).toBe(false);
  expect(
    rankStories([candidate], profile, state, new Set([candidate.reports[0].url]), 20, now)[0].story
      .silent,
  ).toBe(true);
  expect(
    rankStories([candidate], { ...profile, excluded: ["rust"] }, state, new Set(), 20, now),
  ).toEqual([]);
  for (let i = 1; i <= 3; i++)
    state.history.push({
      id: `${i}`,
      at: +now - i * DAY,
      slot: "evening",
      items: [{ key: `${i}`, seen: [], topic: "Rust", opened: false, version: "v" }],
    });
  expect(ranked().silent).toBe(true);
  state.stories = [ranked()];
  feedback(state, "a", "dismiss", +now);
  expect(rankStories([{ ...candidate, key: "b" }], profile, state, new Set(), 20, now)).toEqual([]);
});
