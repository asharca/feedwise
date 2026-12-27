import { radarActivity, radarVectorMean, type RadarActivity } from "@/lib/db/queries/radar-profile";
import { embedTexts } from "@/lib/hot/embeddings";
import type { Candidate } from "./types";

const DAY = 86_400_000;
const BROAD = new Set(
  `ai it go us news update new tech technology model models app data business china world
  热点 新闻 最新 今日 发布 更新 全球 中国 美国 价格 市场 科技 技术 公司 产品 行业 手机 模型 大模型 人工智能 数据`.split(
    /\s+/,
  ),
);

interface Direction {
  topic: string;
  reason: string;
  vector: number[];
  source: "explicit" | "recent" | "history";
  support: number;
}

/** Persisted as JSON. No article titles or raw browsing history leave the builder. */
export interface Profile {
  topics: string[];
  keywords: string[];
  excluded: string[];
  mean: number[] | null;
  directions: Direction[];
}

type Match = { topic: string; reason: string; relevance: number };

function normalize(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Chinese names need substring matches, but AI in Mail and Rust in Trust are noise. */
function mentions(text: string, term: string) {
  const latin = /[a-z0-9]/;
  for (let i = text.indexOf(term); i >= 0; i = text.indexOf(term, i + 1)) {
    if (i && latin.test(term[0]) && latin.test(text[i - 1])) continue;
    const end = i + term.length;
    if (end < text.length && latin.test(term[term.length - 1]) && latin.test(text[end])) continue;
    return true;
  }
  return false;
}

function centered(vector: number[], mean: number[] | null) {
  if (!mean) return vector;
  if (mean.length !== vector.length) return null;
  const result = vector.map((value, i) => value - mean[i]);
  const length = Math.hypot(...result);
  if (!length) return null;
  for (let i = 0; i < result.length; i++) result[i] /= length;
  return result;
}

function similarity(a: number[], b: number[], mean: number[] | null) {
  if (a.length !== b.length) return -1;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  // Without a representative board sample, require >0.90 raw E5 cosine even for display.
  return mean ? dot : (dot - 0.84) / 0.16;
}

interface Group {
  members: RadarActivity[];
  weight: number;
  sum: number[];
  vector: number[];
}

/** Separate centroids keep unrelated interests from averaging into a generic news vector. */
function addExample(
  groups: Group[],
  activity: RadarActivity,
  vector: number[],
  mean: number[] | null,
) {
  let best: Group | undefined;
  let threshold = 0.44;
  for (const group of groups) {
    const score = similarity(group.vector, vector, mean);
    if (score > threshold) {
      best = group;
      threshold = score;
    }
  }
  const { weight } = activity;
  if (!best) {
    groups.push({ members: [activity], weight, vector, sum: vector.map((v) => v * weight) });
    return;
  }
  best.members.push(activity);
  best.weight += weight;
  for (let i = 0; i < vector.length; i++) best.sum[i] += vector[i] * weight;
  const length = Math.hypot(...best.sum);
  best.vector = best.sum.map((value) => value / length);
}

function learnedDirections(groups: Group[], keywords: string[]): Direction[] {
  return groups
    .filter(
      ({ members }) =>
        members.length > 1 || members[0].kind === "star" || members[0].kind === "follow",
    )
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map(({ members, vector }) => {
      const { recent, kind } = members[0];
      const support = members.length;
      const single = kind === "star" ? "收藏的文章" : "关注的热点";
      const period = recent ? "近 7 天" : "过去 90 天内";
      const titles = keywords.length ? members.map(({ title }) => normalize(title)) : [];
      const topic = keywords.find((word) => {
        const term = normalize(word);
        let count = 0;
        for (const title of titles) if (mentions(title, term) && ++count > support / 2) return true;
        return false;
      });
      return {
        topic: topic ?? (support === 1 ? single : recent ? "近期阅读" : "长期阅读"),
        reason:
          support === 1
            ? `与你${period}${single}语义相近`
            : `与你${period}看过或收藏的 ${support} 条内容语义相近`,
        vector,
        source: recent ? "recent" : "history",
        support,
      };
    });
}

export async function buildProfile(
  userId: string,
  topics: string[],
  keywords: string[],
  excluded: string[],
  now: Date,
): Promise<Profile> {
  const since = new Date(+now - 90 * DAY);
  const recent = new Date(+now - 7 * DAY);
  const blocked = excluded.map(normalize).filter(Boolean);
  const terms = (values: string[], explicit: boolean) => {
    const unique = new Map<string, string>();
    for (const value of values) {
      const key = normalize(value);
      if (key.length < 2 || !/\p{L}/u.test(key) || blocked.some((term) => mentions(key, term))) {
        continue;
      }
      if (!explicit && (BROAD.has(key) || /^[a-z]{2}$/.test(key))) continue;
      unique.set(key, value.trim());
    }
    return [...unique.values()].sort((a, b) => b.length - a.length);
  };
  const profile: Profile = {
    topics: terms(topics, true),
    keywords: terms(keywords, false),
    excluded: blocked,
    mean: null,
    directions: [],
  };
  const activity = await radarActivity(userId, since, recent, now);
  const seen = new Set<string>();
  const examples: RadarActivity[] = [];
  let recentCount = 0;
  for (const entry of activity) {
    if (entry.recent ? recentCount >= 20 : examples.length - recentCount >= 28) continue;
    const key = normalize(entry.title);
    if (!key || seen.has(key) || blocked.some((term) => mentions(key, term))) continue;
    seen.add(key);
    examples.push(entry);
    if (entry.recent) recentCount++;
  }

  // A single casual interaction per period cannot form a direction.
  if (
    recentCount <= 1 &&
    examples.length - recentCount <= 1 &&
    examples.every((e) => e.weight < 3)
  ) {
    examples.length = 0;
  }
  const explicit = profile.topics.filter((topic) => !BROAD.has(normalize(topic)));
  const texts = [...explicit, ...examples.map(({ title }) => title.slice(0, 256))];
  if (!texts.length) return profile;
  const [mean, vectors] = await Promise.all([
    radarVectorMean(recent),
    embedTexts(texts).catch((error) => {
      console.error("[radar] 兴趣向量计算失败，本次仅匹配主题和关键词", error);
      return null;
    }),
  ]);
  if (!vectors) return profile;
  profile.mean = mean;
  explicit.forEach((topic, i) => {
    const vector = centered(vectors[i], mean);
    if (!vector) return;
    profile.directions.push({
      topic,
      reason: `与你主动关注的「${topic}」语义相近`,
      vector,
      source: "explicit",
      support: 1,
    });
  });
  const short: Group[] = [];
  const long: Group[] = [];
  examples.forEach((entry, i) => {
    const vector = centered(vectors[explicit.length + i], mean);
    if (vector) addExample(entry.recent ? short : long, entry, vector, mean);
  });
  profile.directions.push(
    ...learnedDirections(short, profile.keywords),
    ...learnedDirections(long, profile.keywords),
  );
  return profile;
}

export function matchCandidate(profile: Profile, candidate: Candidate): Match | null {
  if (!profile.topics.length && !profile.keywords.length && !profile.directions.length) return null;
  const titles = [normalize(candidate.title)];
  for (const report of candidate.reports) {
    if (report.title !== candidate.title) titles.push(normalize(report.title));
    if (report.description && profile.excluded.length) {
      const description = normalize(report.description);
      if (profile.excluded.some((term) => mentions(description, term))) return null;
    }
  }
  const hits = (term: string) => titles.some((title) => mentions(title, term));
  if (profile.excluded.some(hits)) return null;

  let best: Match | null = null;
  for (const topic of profile.topics) {
    const term = normalize(topic);
    if (!hits(term)) continue;
    const reason = `标题提到你主动关注的「${topic}」`;
    if (!BROAD.has(term)) return { topic, reason, relevance: 96 };
    best = { topic, reason, relevance: 60 };
  }
  const keyword = profile.keywords.find((word) => hits(normalize(word)));
  if (keyword) best = { topic: keyword, reason: `标题提到你常读的「${keyword}」`, relevance: 76 };
  if (!candidate.vector || !profile.directions.length) return best;
  const vector = centered(candidate.vector, profile.mean);
  if (!vector) return best;
  for (const { topic, reason, vector: direction, source, support } of profile.directions) {
    const score = similarity(direction, vector, profile.mean);
    const floor = source === "explicit" ? 0.4 : source === "recent" ? 0.47 : 0.52;
    if (score < floor) continue;
    // A lone save or follow can earn a digest slot, never an immediate push.
    const cap = source === "explicit" ? 94 : support >= 3 ? 89 : 84;
    const relevance = Math.min(cap, Math.round(60 + (score - floor) * 100));
    if (!best || relevance > best.relevance) best = { topic, reason, relevance };
  }
  return best;
}
