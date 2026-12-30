// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clusterHotItems, type ClusterEntry } from "@/lib/hot/cluster";

function board(
  key: string,
  titles: string[],
  rank = 1,
  overrides: Partial<ClusterEntry> = {},
): ClusterEntry[] {
  return titles.map((title, i) => ({
    sourceKey: key,
    lang: "zh",
    subject: title,
    title,
    rank: rank + i,
    vector: null,
    ...overrides,
  }));
}

/** A vector that is mostly "which language" plus a little "which topic". */
function vector(lang: number, topic: number, size = 40): number[] {
  const v = new Array<number>(size).fill(0);
  v[lang] = 0.9;
  v[2 + topic] = Math.sqrt(1 - 0.81);
  return v;
}

describe("cross-platform hot event clustering", () => {
  it("merges the same Chinese event, best-ranked headline first", () => {
    const result = clusterHotItems([
      ...board("a", ["神舟二十一号载人飞船发射成功，三名航天员顺利进入太空"], 5),
      ...board("b", ["神舟二十一号载人飞船发射成功，三名航天员进入太空"], 1),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].map((entry) => entry.title)).toEqual([
      "神舟二十一号载人飞船发射成功，三名航天员进入太空",
      "神舟二十一号载人飞船发射成功，三名航天员顺利进入太空",
    ]);
  });

  it("supports Latin words and normalized punctuation/case", () => {
    expect(
      clusterHotItems([
        ...board("a", ["OpenAI releases GPT 6 model today"]),
        ...board("b", ["OPENAI releases GPT 6 model today!"]),
      ]),
    ).toHaveLength(1);
  });

  it("never merges two items from one source, including transitive matches", () => {
    expect(
      clusterHotItems([...board("a", ["相同事件今天正式公布结果", "相同事件今天正式公布结果"])]),
    ).toEqual([]);
    const result = clusterHotItems([
      ...board("a", ["相同事件今天正式公布结果", "相同事件今天正式公布结果"]),
      ...board("b", ["相同事件今天正式公布结果"]),
      ...board("c", ["相同事件今天正式公布结果"]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toHaveLength(3);
    for (const group of result)
      expect(new Set(group.map((item) => item.sourceKey)).size).toBe(group.length);
  });

  it("keeps unrelated titles apart and ignores punctuation-only titles", () => {
    expect(
      clusterHotItems([
        ...board("a", ["台风登陆沿海地区，多地发布暴雨预警", "！！！"]),
        ...board("b", ["苹果发布全新笔记本电脑，芯片性能提升", "？？？"]),
      ]),
    ).toEqual([]);
  });

  it("merges entries sharing a canonical article URL or global identifier, but not bare homepages", () => {
    const merged = clusterHotItems([
      ...board("hn", ["A 26-year-old bug lets users escalate"], 1, {
        lang: "en",
        url: "https://example.org/research/bug?utm_source=hn",
      }),
      ...board("lobsters", ["Local escalation details"], 2, {
        lang: "en",
        url: "https://example.org/research/bug",
      }),
      ...board("advisory", ["CVE-2026-157840 ipv4: ignore ICMP errors"], 3, {
        lang: "en",
        url: "https://advisory.example/vuln/CVE-2026-157840",
      }),
      ...board("forum", ["oss-security - CVE-2026-157840 remote memory corruption"], 4, {
        lang: "en",
        url: "https://lists.example/2026/12/29/9",
      }),
      ...board("homeA", ["Unrelated project alpha"], 5, {
        lang: "en",
        url: "https://github.com/",
      }),
      ...board("homeB", ["Completely different beta"], 6, {
        lang: "en",
        url: "https://github.com/",
      }),
    ]);
    expect(merged.map((group) => group.map((entry) => entry.sourceKey).sort())).toEqual([
      ["hn", "lobsters"],
      ["advisory", "forum"],
    ]);
  });

  it("bridges a three-way cluster when two entries share a URL and another shares a CVE ID", () => {
    const merged = clusterHotItems([
      ...board("hn", ["ConfusedTCP kernel flaw"], 1, {
        lang: "en",
        url: "https://lists.example/2026/12/29/9",
      }),
      ...board("lobsters", ["CVE-2026-157840 ConfusedTCP kernel flaw"], 2, {
        lang: "en",
        url: "https://lists.example/2026/12/29/9",
      }),
      ...board("cve", ["CVE-2026-157840 ipv4: ignore ICMP errors"], 3, {
        lang: "en",
        url: "https://advisory.example/vuln/CVE-2026-157840",
      }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].map((entry) => entry.sourceKey)).toEqual(["hn", "lobsters", "cve"]);
  });
});

describe("vector matching", () => {
  const zh = Array.from({ length: 10 }, (_, i) => `中文${"甲乙丙丁戊己庚辛壬癸"[i]}`);
  const en = Array.from({ length: 10 }, (_, i) => `english${i}`);
  const entries = [
    ...zh.flatMap((title, i) => board(`zh${i}`, [title], i + 1, { vector: vector(0, i) })),
    ...en.flatMap((title, i) =>
      board(`en${i}`, [title], i + 1, {
        // Only topics 0 and 1 are shared between the languages.
        vector: vector(1, i < 2 ? i : i + 10),
        lang: "en",
      }),
    ),
  ];

  it("pairs translations although raw similarity favours the same language", () => {
    expect(
      clusterHotItems(entries).map((group) => group.map((entry) => entry.title).sort()),
    ).toEqual([
      ["english0", "中文甲"],
      ["english1", "中文乙"],
    ]);
  });

  it("still matches words when some entries have no vector", () => {
    const result = clusterHotItems([
      ...board("a", ["相同事件今天正式公布结果"], 1, { vector: vector(0, 0) }),
      ...board("b", ["相同事件今天正式公布结果"]),
    ]);
    expect(result).toHaveLength(1);
  });

  it("does not chain loosely related groups together", () => {
    const at = (degrees: number) => [
      Math.cos((degrees * Math.PI) / 180),
      Math.sin((degrees * Math.PI) / 180),
    ];
    // Neighbours are 45° apart (0.71, a match); the ends are 135° apart.
    const result = clusterHotItems(
      [0, 45, 90, 135].flatMap((degrees, i) =>
        board(`s${i}`, [`topic${i}`], i + 1, { vector: at(degrees) }),
      ),
    );
    expect(result.map((group) => group.length)).toEqual([2, 2]);
  });
});
