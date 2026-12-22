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
    region: "cn",
    lang: "zh",
    subject: title,
    title,
    url: `https://${key}.com/${i}`,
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
  it("merges the same Chinese event and chooses its best-ranked headline", () => {
    const result = clusterHotItems([
      ...board("a", ["神舟二十一号载人飞船发射成功，三名航天员顺利进入太空"], 5),
      ...board("b", ["神舟二十一号载人飞船发射成功，三名航天员进入太空"], 1),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].members).toHaveLength(2);
    expect(result[0].title).toBe("神舟二十一号载人飞船发射成功，三名航天员进入太空");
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
    expect(result[0].members).toHaveLength(3);
    for (const group of result)
      expect(new Set(group.members.map((item) => item.sourceKey)).size).toBe(group.members.length);
  });

  it("keeps unrelated titles apart and ignores punctuation-only titles", () => {
    expect(
      clusterHotItems([
        ...board("a", ["台风登陆沿海地区，多地发布暴雨预警", "！！！"]),
        ...board("b", ["苹果发布全新笔记本电脑，芯片性能提升", "？？？"]),
      ]),
    ).toEqual([]);
  });

  it("orders by platform count then best rank and limits to 20 events", () => {
    const titles = Array.from({ length: 25 }, (_, i) => `topic${i} exclusive${i} event${i}`);
    const result = clusterHotItems([
      ...board("a", titles),
      ...board("b", titles),
      ...board("c", [titles[24]], 30),
    ]);
    expect(result).toHaveLength(20);
    expect(result[0].members).toHaveLength(3);
    expect(result[0].title).toBe(titles[24]);
    expect(result[1].title).toBe(titles[0]);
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
        region: "us",
      }),
    ),
  ];

  it("pairs translations although raw similarity favours the same language", () => {
    expect(clusterHotItems(entries).map((c) => c.members.map((m) => m.title).sort())).toEqual([
      ["english0", "中文甲"],
      ["english1", "中文乙"],
    ]);
  });

  it("titles a cluster in Chinese even when another language ranks higher", () => {
    const shifted = entries.map((e) => (e.lang === "zh" ? { ...e, rank: e.rank + 20 } : e));
    expect(clusterHotItems(shifted)[0].title).toBe("中文甲");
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
    expect(result.map((c) => c.members.length)).toEqual([2, 2]);
  });

  it("ranks an event covered in several regions above a local one of equal size", () => {
    const result = clusterHotItems([
      ...board("a", ["本地事件今天正式公布结果"], 1),
      ...board("b", ["本地事件今天正式公布结果"], 1),
      ...board("c", ["全球事件今天突然发生变化"], 5),
      ...board("d", ["全球事件今天突然发生变化"], 5, { region: "jp" }),
    ]);
    expect(result.map((c) => c.title)).toEqual([
      "全球事件今天突然发生变化",
      "本地事件今天正式公布结果",
    ]);
  });
});
