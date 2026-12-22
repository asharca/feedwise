export interface ReadTitle {
  title: string;
  /** Where it was read; recurring column names are recognized per source. */
  source: string;
  weight: number;
}

export interface Interest {
  /** Keyword, or asset slug. */
  value: string;
  label: string;
  /** Distinct titles read that mention it. */
  reads: number;
}

const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
const HAN = /^\p{Script=Han}+$/u;
const LATIN = /^[a-z][a-z0-9]+$/i;
const MAX_HAN = 5;
/** Few on purpose: the tail is broad words like "phone" that alert too often. */
const MAX_TERMS = 8;
const MIN_READS = 3;
/** How much more often a term is read than it appears on the boards. */
const MIN_LIFT = 4;

/** Words that say how something is reported rather than what it is about. */
const STOP_WORDS = new Set(
  `the an and or of to in on at by for from with without is are was were be been has have had do does did not no
  new now how why what when who which your you we our they their it its this that these those as can could will
  would should may more most all any some just about after before over into out up down than then says said
  first one two using use via show ask weekly daily critical latest news update vs
  如何 怎么 怎样 什么 为什么 为何 哪些 哪个 是否 可以 可能 应该 不能 不会 不是 没有 就是 还是 这么 那么 这个 那个 这样 这种 这些 那些
  他们 我们 你们 自己 大家 有人 用户 网友 专家 公司 官方 媒体 记者 看待 评价 认为 表示 回应 称 宣布 发布 推出 上线 开启 开放 正式 全面
  升级 更新 发生 进行 成为 实现 完成 开始 结束 出现 获得 需要 知道 觉得 感觉 导致 影响 意味 意味着 支持 使用 提供 达到 超过 突破 曝光 曝
  首次 首个 首款 最新 最高 最大 最强 全球 全国 国内 国外 中国 美国 今年 去年 明年 今天 今日 昨天 明天 每日 每天 每周 目前 现在 未来 以来 之后 之前
  周一 周二 周三 周四 周五 周六 周日 早报 晚报 日报 周刊 快讯 新闻 资讯 热点 视频 时间 时候 小时 分钟 问题 情况 事件 内容 方式 功能 服务 产品 应用
  万元 亿元 美元 人民币 价格 一个 一次 一种 一年 两个 多个 不再 竟然 居然 真的 到底 其实 已经 仍然 依然 继续 终于 突然 直接 通过 根据 关于 对于 以及 或者`.split(
    /\s+/,
  ),
);

/**
 * Terms a title could be about: Latin words, and runs of Chinese words. The
 * segmenter's dictionary splits newer names into characters, so adjacent words
 * are joined as well and the statistics decide which join is a real name.
 * Maps the normalized term to how the title spells it.
 */
function titleTerms(title: string): Map<string, string> {
  const terms = new Map<string, string>();
  let run: string[] = [];
  for (const { segment } of segmenter.segment(title.normalize("NFKC"))) {
    if (!HAN.test(segment)) {
      run = [];
      if (LATIN.test(segment)) terms.set(segment.toLowerCase(), segment);
      continue;
    }
    run.push(segment);
    let joined = "";
    for (let i = run.length - 1; i >= 0; i--) {
      joined = run[i] + joined;
      if (joined.length > MAX_HAN) break;
      if (joined.length > 1) terms.set(joined, joined);
    }
  }
  return terms;
}

/**
 * "Weekly (issue 12): the actual headline" says the same words every issue.
 * When most of what was read from a source opens alike, only the rest counts.
 */
function stripSeries(reads: ReadTitle[]): ReadTitle[] {
  const bySource = Map.groupBy(reads, (read) => read.source);
  return [...bySource.values()].flatMap((titles) => {
    const byStart = Map.groupBy(titles, (read) => read.title.slice(0, 6));
    return [...byStart.values()].flatMap((series) => {
      if (series.length < MIN_READS || series.length * 2 < titles.length) return series;
      let prefix = series[0].title;
      for (const { title } of series)
        while (!title.startsWith(prefix)) prefix = prefix.slice(0, -1);
      return series.map((read) => ({ ...read, title: read.title.slice(prefix.length) }));
    });
  });
}

/**
 * What the user reads about, strongest first: terms far more common in the
 * titles they read than in `background`, the headlines rules are matched against.
 */
export function extractKeywords(
  reads: ReadTitle[],
  background: string[],
  excluded: ReadonlySet<string> = new Set(),
): Interest[] {
  const unique = new Map<string, ReadTitle>();
  for (const read of reads) {
    const title = read.title.trim();
    const known = unique.get(title);
    if (title && (!known || known.weight < read.weight)) unique.set(title, { ...read, title });
  }
  const terms = new Map<string, { label: string; reads: number; weight: number }>();
  let total = 0;
  for (const { title, weight } of stripSeries([...unique.values()])) {
    total += weight;
    for (const [term, label] of titleTerms(title)) {
      if (STOP_WORDS.has(term)) continue;
      const stat = terms.get(term) ?? { label, reads: 0, weight: 0 };
      stat.reads++;
      stat.weight += weight;
      terms.set(term, stat);
    }
  }
  const candidates = [...terms].filter(([, stat]) => stat.reads >= MIN_READS);
  // Fragments of a longer name: nearly every title with the part has the whole.
  const names = candidates.filter(
    ([term, { reads: count }]) =>
      !candidates.some(
        ([other, stat]) =>
          other.length > term.length &&
          HAN.test(term) &&
          other.includes(term) &&
          stat.reads >= count * 0.7,
      ),
  );
  if (!names.length) return [];

  const headlines = new Set(background);
  const seen = new Map(names.map(([term]) => [term, 0]));
  for (const headline of headlines) {
    for (const term of titleTerms(headline).keys()) {
      const count = seen.get(term);
      if (count !== undefined) seen.set(term, count + 1);
    }
  }
  const ranked = names
    .flatMap(([term, stat]) => {
      const count = seen.get(term)!;
      // A term the boards never mention cannot match anything.
      if (!count || excluded.has(term)) return [];
      const lift = stat.weight / total / (count / headlines.size);
      return lift < MIN_LIFT
        ? []
        : [
            {
              value: term,
              label: stat.label,
              reads: stat.reads,
              score: stat.weight * Math.log(lift),
            },
          ];
    })
    .sort((a, b) => b.score - a.score);
  // "模型" already matches everything "大模型" would.
  return ranked
    .filter(
      ({ value }) =>
        !HAN.test(value) ||
        !ranked.some((other) => other.value !== value && value.includes(other.value)),
    )
    .slice(0, MAX_TERMS)
    .map(({ value, label, reads: count }) => ({ value, label, reads: count }));
}
