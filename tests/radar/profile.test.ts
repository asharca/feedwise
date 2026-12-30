// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { radarActivity, radarVectorMeans } from "@/lib/db/queries/radar-profile";
import { embedTexts } from "@/lib/hot/embeddings";
import { buildProfile, matchCandidate } from "@/lib/radar/profile";
import type { Candidate } from "@/lib/radar/types";

vi.mock("@/lib/db/queries/radar-profile", () => ({
  radarActivity: vi.fn(),
  radarVectorMeans: vi.fn(),
}));
vi.mock("@/lib/hot/embeddings", () => ({ embedTexts: vi.fn() }));

const now = new Date("2026-11-01T00:00:00Z");
const candidate: Candidate = {
  key: "event-1",
  title: "New code assistant supports offline completion",
  reports: [],
  heat: 100,
  rising: true,
  kind: "event",
  createdAt: now,
};
// All vectors share 0.96 of their first coordinate. Even unrelated pairs have raw cosine >0.92.
const mean = [0.96, 0, 0];
const programming = [0.96, 0.28, 0];
const space = [0.96, 0, 0.28];

beforeEach(() => {
  vi.mocked(radarActivity).mockResolvedValue([]);
  vi.mocked(radarVectorMeans).mockResolvedValue({ "": mean });
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map((text) => (text.includes("火箭") ? space : programming)),
  );
});

describe("radar profile", () => {
  it("does not promote popular stories for empty profiles, one casual read or duplicate visits", async () => {
    const empty = await buildProfile("u", [], [], [], now);
    expect(matchCandidate(empty, candidate)).toBeNull();
    vi.mocked(radarActivity).mockResolvedValue([
      { title: "编辑器", recent: true, weight: 1, kind: "read" },
      { title: " 编辑器 ", recent: true, weight: 2, kind: "visit" },
    ]);
    const incidental = await buildProfile("u", [], [], [], now);
    expect(matchCandidate(incidental, { ...candidate, vector: programming })).toBeNull();
  });

  it("keeps explicit intent across languages and JSON storage, rejecting shared E5 noise", async () => {
    const profile = JSON.parse(JSON.stringify(await buildProfile("u", ["代码助手"], [], [], now)));
    expect(matchCandidate(profile, { ...candidate, vector: space })).toBeNull();
    const match = matchCandidate(profile, { ...candidate, vector: programming });
    expect(match?.topic).toBe("代码助手");
    expect(match?.relevance).toBeGreaterThanOrEqual(85);
    expect(match?.relevance).toBeLessThanOrEqual(100);
  });

  it("requires strong raw similarity when too few boards have embeddings to center", async () => {
    vi.mocked(radarVectorMeans).mockResolvedValue(null);
    const profile = await buildProfile("u", ["编程工具"], [], [], now);
    const unrelated = [0.8, 0.45, Math.sqrt(1 - 0.8 ** 2 - 0.45 ** 2)];
    expect(matchCandidate(profile, { ...candidate, vector: unrelated })).toBeNull();
    const match = matchCandidate(profile, { ...candidate, vector: programming });
    expect(match?.relevance).toBeGreaterThanOrEqual(85);
  });

  it("keeps weak semantic matches in the feed and stronger ones in the digest", async () => {
    const profile = await buildProfile("u", ["代码助手"], [], [], now);
    const weak = [0.96, 0.28 * 0.45, 0.28 * Math.sqrt(1 - 0.45 ** 2)];
    const strong = [0.96, 0.28 * 0.6, 0.28 * 0.8];
    expect(matchCandidate(profile, { ...candidate, vector: weak })?.relevance).toBeLessThan(70);
    const digest = matchCandidate(profile, { ...candidate, vector: strong });
    expect(digest?.relevance).toBeGreaterThanOrEqual(70);
    expect(digest?.relevance).toBeLessThan(85);
  });

  it("separates recent and long-term interests without copying private titles into the cache", async () => {
    vi.mocked(radarActivity).mockResolvedValue([
      { title: "火箭运载能力", recent: false, weight: 2, kind: "read" },
      { title: "火箭新引擎", recent: false, weight: 1, kind: "read" },
      { title: "本地代码助手", recent: true, weight: 2, kind: "visit" },
      { title: "编辑器新插件", recent: true, weight: 2, kind: "read" },
      { title: "重构工具开源", recent: true, weight: 2, kind: "read" },
    ]);
    const profile = await buildProfile("u", [], ["火箭"], [], now);
    expect(JSON.stringify(profile)).not.toMatch(/运载能力|新引擎|编辑器新插件/);
    const recent = matchCandidate(profile, { ...candidate, vector: programming });
    const older = matchCandidate(profile, { ...candidate, title: "航天发射", vector: space });
    expect(recent?.reason).toContain("近 7 天");
    expect(older?.topic).toBe("火箭");
    expect(older?.reason).toContain("90 天");
    expect(recent!.relevance).toBeGreaterThan(older!.relevance);
  });

  it("keeps separate interests in one week, capping a single save or follow below immediate push", async () => {
    vi.mocked(radarActivity).mockResolvedValue([
      { title: "私有编辑器", recent: true, weight: 3, kind: "star" },
      { title: "火箭任务", recent: true, weight: 3, kind: "follow" },
    ]);
    const profile = await buildProfile("u", [], [], [], now);
    const saved = matchCandidate(profile, { ...candidate, vector: programming });
    const followed = matchCandidate(profile, { ...candidate, title: "进入轨道", vector: space });
    expect(saved?.reason).toContain("收藏");
    expect(followed?.reason).toContain("关注");
    for (const match of [saved, followed]) {
      expect(match!.relevance).toBeGreaterThanOrEqual(70);
      expect(match!.relevance).toBeLessThan(85);
    }
  });

  it("gives an explicitly requested phrase priority over learned terms from other reports", async () => {
    const profile = await buildProfile("u", ["RUST"], ["OpenAI"], [], now);
    const item = {
      ...candidate,
      title: "OpenAI 发布产品",
      reports: [{ title: "Ｒｕｓｔ 编译器", source: "board", url: "https://example.org" }],
    };
    expect(matchCandidate(profile, item)?.topic).toBe("RUST");
    const keyword = matchCandidate(profile, { ...item, reports: [] });
    expect(keyword?.topic).toBe("OpenAI");
    expect(keyword!.relevance).toBeGreaterThanOrEqual(70);
    expect(keyword!.relevance).toBeLessThan(85);
  });

  it("does not alert on generic terms, substring collisions or an excluded report", async () => {
    const profile = await buildProfile(
      "u",
      ["AI", "Rust"],
      ["模型", "今日"],
      ["打开广告", "openai"],
      now,
    );
    expect(matchCandidate(profile, { ...candidate, title: "今日 Trust 模型 Mail" })).toBeNull();
    expect(matchCandidate(profile, { ...candidate, title: "AI 模型更新" })?.relevance).toBeLessThan(
      70,
    );
    expect(
      matchCandidate(profile, { ...candidate, title: "Rust 与 OpenAI", vector: programming }),
    ).toBeNull();
    expect(
      matchCandidate(profile, {
        ...candidate,
        title: "Rust 发布",
        vector: programming,
        reports: [
          { title: "发布", description: "请打开广告", source: "board", url: "https://example.org" },
        ],
      }),
    ).toBeNull();
  });

  it("excludes blocked reading from the semantic profile, including normalized spelling", async () => {
    vi.mocked(radarActivity).mockResolvedValue([
      { title: "ＯｐｅｎＡＩ 发布编程助手", recent: true, weight: 3, kind: "star" },
    ]);
    const profile = await buildProfile("u", ["OpenAI 产品"], ["openai"], ["OpenAI"], now);
    expect(matchCandidate(profile, { ...candidate, vector: programming })).toBeNull();
  });

  it("preserves direct interests if the local model fails", async () => {
    using _log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(embedTexts).mockRejectedValueOnce(new Error("offline"));
    const profile = await buildProfile("u", ["编辑器"], [], [], now);
    expect(
      matchCandidate(profile, { ...candidate, title: "编辑器更新" })?.relevance,
    ).toBeGreaterThanOrEqual(85);
    expect(matchCandidate(profile, { ...candidate, vector: programming })).toBeNull();
  });

  it("centers directions and candidates per language so cross-lingual matches survive language bias", async () => {
    // Dimension 0 is Chinese offset, dimension 1 is English offset, dimension 2 is shared topic, dimension 3 is noise.
    const zhMean = [0.9, 0, 0, 0];
    const enMean = [0, 0.9, 0, 0];
    const zhTopic = [0.9, 0, 0.435, 0];
    const enTopic = [0, 0.9, 0.435, 0];
    const zhNoise = [0.9, 0, 0, 0.435];
    vi.mocked(radarVectorMeans).mockResolvedValue({ zh: zhMean, en: enMean, "": [0.45, 0.45, 0, 0] });
    vi.mocked(radarActivity).mockResolvedValue([
      { title: "深度技术文章甲", recent: true, weight: 2, kind: "read" },
      { title: "深度技术文章乙", recent: true, weight: 2, kind: "read" },
    ]);
    vi.mocked(embedTexts).mockResolvedValue([zhTopic, zhTopic]);

    const profile = await buildProfile("u", [], [], [], now);
    expect(
      matchCandidate(profile, {
        ...candidate,
        kind: "board",
        title: "English technical report",
        lang: "en",
        vector: enTopic,
      }),
    ).not.toBeNull();
    expect(
      matchCandidate(profile, {
        ...candidate,
        kind: "board",
        title: "无关的中文热搜",
        lang: "zh",
        vector: zhNoise,
      }),
    ).toBeNull();
  });

  it("evaluates all member vectors on multi-source events and applies consensus slack without matching unrelated events", async () => {
    const zhMean = [0.9, 0, 0, 0];
    const enMean = [0, 0.9, 0, 0];
    const enStar = [0, 0.9, 0.435, 0];
    // Centered dot against enStar is 0.34: below single-board history floor (0.40), above corroborated event floor (0.30).
    const moderateEn = [0, 0.9, 0.435 * 0.34, 0.435 * Math.sqrt(1 - 0.34 ** 2)];
    const unrelatedZh = [0.9, 0, 0, 0.435];
    vi.mocked(radarVectorMeans).mockResolvedValue({ zh: zhMean, en: enMean, "": [0.45, 0.45, 0, 0] });
    vi.mocked(radarActivity).mockResolvedValue([
      { title: "Starred English deep dive", recent: false, weight: 3, kind: "star" },
    ]);
    vi.mocked(embedTexts).mockResolvedValue([enStar]);

    const profile = await buildProfile("u", [], [], [], now);
    const reports = [
      { source: "Board A", title: "中文报道", url: "https://a.example/1" },
      { source: "Board B", title: "English coverage", url: "https://b.example/2" },
    ];
    expect(
      matchCandidate(profile, {
        ...candidate,
        kind: "board",
        heat: 5,
        reports: [reports[1]],
        lang: "en",
        vector: moderateEn,
      }),
    ).toBeNull();
    expect(
      matchCandidate(profile, {
        ...candidate,
        kind: "event",
        heat: 20,
        reports,
        lang: "zh",
        vector: unrelatedZh,
        vectors: [
          { lang: "zh", vector: unrelatedZh },
          { lang: "en", vector: moderateEn },
        ],
      }),
    ).not.toBeNull();
    expect(
      matchCandidate(profile, {
        ...candidate,
        kind: "event",
        heat: 100,
        reports,
        lang: "zh",
        vector: unrelatedZh,
        vectors: [{ lang: "zh", vector: unrelatedZh }],
      }),
    ).toBeNull();
  });
});
