// @vitest-environment node
import { describe, expect, it } from "vitest";
import { extractRadarHistoryEntries, rankHistoryCandidates } from "@/lib/radar/history";
import { initialState } from "@/lib/radar/state";

describe("rankHistoryCandidates", () => {
  it("matches Chinese historical events via CJK bigram BM25 and excludes current key/URL", () => {
    const entries = [
      {
        key: "event:current",
        date: "2026-12-29",
        title: "DeepSeek 服务再次故障",
        summary: "当前事件本身应被排除",
        url: "https://news.example/current",
      },
      {
        key: "event:prev-outage",
        date: "2026-12-18",
        title: "DeepSeek API 出现大规模故障",
        summary: "DeepSeek 官方确认推理集群故障导致服务中断 40 分钟",
        url: "https://news.example/outage-1",
      },
      {
        key: "event:unrelated",
        date: "2026-12-20",
        title: "新能源汽车冬季续航测试结果公布",
        summary: "零下二十度续航表现对比",
        url: "https://news.example/ev",
      },
    ];

    const matches = rankHistoryCandidates(
      {
        title: "DeepSeek 12月第十次服务故障",
        excludeKeys: ["event:current"],
        excludeUrls: ["https://news.example/current"],
      },
      entries,
    );

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      id: "H1",
      date: "2026-12-18",
      title: "DeepSeek API 出现大规模故障",
    });
  });

  it("matches cross-language predecessors when vectors have high cosine similarity", () => {
    const matches = rankHistoryCandidates(
      {
        title: "Gemini 4 weights leaked",
        vector: [1, 0, 0],
      },
      [
        {
          key: "event:old-gemini",
          date: "2026-11-15",
          title: "谷歌内部测试环境曾出现 Gemini 权限配置失误",
          summary: "此前报道指出测试云桶存在暴露风险",
          vector: [0.95, 0.31, 0],
        },
        {
          key: "event:orthogonal",
          date: "2026-12-01",
          title: "Completely unrelated sports headline",
          summary: "Basketball finals",
          vector: [0, 1, 0],
        },
      ],
    );

    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe("H1");
    expect(matches[0].date).toBe("2026-11-15");
  });
});

describe("extractRadarHistoryEntries", () => {
  it("extracts only earlier analyzed cards with main summaries inside the lookback window", () => {
    const state = initialState();
    const tOld = Date.parse("2026-12-10T00:00:00Z");
    const tRecent = Date.parse("2026-12-29T10:00:00Z");
    state.history.push(
      {
        id: "b1",
        at: tOld,
        slot: "instant",
        items: [],
        cards: [
          {
            key: "event:1",
            kind: "event",
            title: "Earlier Release",
            topic: "Rust",
            reason: "",
            heat: 20,
            rising: false,
            updatedAt: "2026-12-10T00:00:00Z",
            opened: true,
            reduced: false,
            reports: [{ title: "Earlier Release", url: "https://example.com/1", source: "HN" }],
            insight: {
              summary: "v1.0 shipped with async traits",
              background: "secondary background must not replace summary",
              change: "",
              impact: "",
              uncertainty: "",
              citations: [1],
              urgent: false,
              material: false,
              importance: 75,
              related: [],
            },
          },
          {
            key: "event:no-insight",
            kind: "event",
            title: "Unanalyzed card",
            topic: "Rust",
            reason: "",
            heat: 10,
            rising: false,
            updatedAt: "2026-12-10T00:00:00Z",
            opened: false,
            reduced: false,
            reports: [],
            insight: null,
          },
        ],
      },
      {
        id: "b2",
        at: tRecent,
        slot: "instant",
        items: [],
        cards: [
          {
            key: "event:too-new",
            kind: "event",
            title: "Too recent",
            topic: "Rust",
            reason: "",
            heat: 20,
            rising: false,
            updatedAt: "2026-12-29T10:00:00Z",
            opened: false,
            reduced: false,
            reports: [],
            insight: {
              summary: "Should be excluded by beforeMs",
              background: "",
              change: "",
              impact: "",
              uncertainty: "",
              citations: [1],
              urgent: false,
              material: false,
              importance: 70,
              related: [],
            },
          },
        ],
      },
    );

    const extracted = extractRadarHistoryEntries(
      state,
      Date.parse("2026-12-29T00:00:00Z"),
      Date.parse("2026-10-01T00:00:00Z"),
    );
    expect(extracted).toHaveLength(1);
    expect(extracted[0]).toMatchObject({
      key: "event:1",
      date: "2026-12-10",
      summary: "v1.0 shipped with async traits",
    });
  });
});
