import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import type { HotLang } from "./types";

export interface ClusterEntry {
  sourceKey: string;
  lang: HotLang;
  /** What the entry is about; may carry more context than the title. */
  subject: string;
  title: string;
  /** Canonical article URL when the board links directly to the underlying item. */
  url?: string | null;
  /** Optional summary text used only for extracting standardized external IDs. */
  desc?: string | null;
  rank: number;
  /** Unit-length sentence vector; null falls back to comparing words. */
  vector: ArrayLike<number> | null;
}

const IDENTIFIER_PATTERNS = [
  /\bcve-\d{4}-\d{4,}\b/gi,
  /\bghsa-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}\b/gi,
  /\barxiv:\s*\d{4}\.\d{4,5}\b/gi,
];

/** Standardized globally unique identifiers (CVE, GHSA, arXiv) shared across reports. */
export function extractIdentifiers(text: string): Set<string> {
  const ids = new Set<string>();
  const normalized = text.normalize("NFKC");
  for (const pattern of IDENTIFIER_PATTERNS) {
    for (const match of normalized.matchAll(pattern)) {
      ids.add(match[0].toLowerCase().replace(/\s+/g, ""));
    }
  }
  return ids;
}

function canonicalArticleUrl(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const parsed = URL.parse(raw);
  if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) return null;
  if (parsed.pathname === "/" && !parsed.search) return null;
  return canonicalizeUrl(parsed.toString());
}

function hasOverlap(a: Set<string>, b: Set<string>): boolean {
  if (!a.size || !b.size) return false;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const value of small) if (large.has(value)) return true;
  return false;
}

/**
 * Cosine thresholds after language centering, tuned on ~1000 live headlines in
 * 7 languages. Translations never score as high as rewordings in one language.
 */
const SAME_LANG_SIMILARITY = 0.62;
const CROSS_LANG_SIMILARITY = 0.42;
/** How far two groups' average may fall below the threshold and still merge. */
const LINKAGE_SLACK = 0.05;
/** Languages with fewer entries are centered on everything instead. */
const MIN_LANG_SAMPLE = 8;

export function titleTokens(title: string): Set<string> {
  const normalized = title.normalize("NFKC").toLowerCase();
  const tokens = new Set<string>();
  for (const match of normalized.matchAll(/[\p{Script=Han}]+|[a-z0-9]+/gu)) {
    const word = match[0];
    if (/^[a-z0-9]/.test(word)) tokens.add(word);
    else if (word.length === 1) tokens.add(word);
    else for (let i = 0; i < word.length - 1; i++) tokens.add(word.slice(i, i + 2));
  }
  return tokens;
}

export function wordsMatch(a: Set<string>, b: Set<string>): boolean {
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  const score = shared / (a.size + b.size - shared);
  // 0.42 tolerates headline suffixes, while requiring meaningful overlap.
  return score >= 0.42 && (shared >= 3 || score === 1);
}

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

/**
 * Multilingual models place each language in its own region, so unrelated
 * headlines in one language score higher than translations of each other.
 * Subtracting the language's mean leaves what the headline is about.
 */
function centerByLanguage(entries: ClusterEntry[]): Array<Float32Array | null> {
  const groups = new Map<string, Array<ArrayLike<number>>>([["", []]]);
  for (const { lang, vector } of entries) {
    if (!vector) continue;
    groups.get("")!.push(vector);
    const group = groups.get(lang);
    if (group) group.push(vector);
    else groups.set(lang, [vector]);
  }
  const means = new Map<string, Float32Array>();
  for (const [lang, vectors] of groups) {
    if (vectors.length < MIN_LANG_SAMPLE) continue;
    const mean = new Float32Array(vectors[0].length);
    for (const vector of vectors)
      for (let i = 0; i < mean.length; i++) mean[i] += vector[i] / vectors.length;
    means.set(lang, mean);
  }
  return entries.map(({ lang, vector }) => {
    if (!vector) return null;
    const mean = means.get(lang) ?? means.get("");
    const centered = Float32Array.from(vector);
    if (mean) for (let i = 0; i < centered.length; i++) centered[i] -= mean[i];
    const length = Math.sqrt(dot(centered, centered));
    if (length === 0) return null;
    for (let i = 0; i < centered.length; i++) centered[i] /= length;
    return centered;
  });
}

/**
 * Deterministic event clustering; a cluster contains at most one entry per
 * source. Pairs merge best first, and only while the groups agree on average,
 * so a chain of loosely related headlines doesn't collapse into one event.
 * Returns groups of at least two entries, each ordered by rank.
 */
export function clusterHotItems<T extends ClusterEntry>(input: T[]): T[][] {
  const entries = input.toSorted(
    (a, b) =>
      a.rank - b.rank || a.sourceKey.localeCompare(b.sourceKey) || a.title.localeCompare(b.title),
  );
  const count = entries.length;
  const tokens = entries.map((entry) => titleTokens(entry.subject));
  const urls = entries.map((entry) => canonicalArticleUrl(entry.url));
  const identifiers = entries.map((entry) =>
    extractIdentifiers(`${entry.subject} ${entry.desc ?? ""}`),
  );
  const vectors = centerByLanguage(entries);

  // Similarity above the threshold for that pair; >= 0 is a match.
  const margins = new Float32Array(count * count);
  const matches: Array<{ a: number; b: number; margin: number }> = [];
  for (let a = 0; a < count; a++) {
    for (let b = a + 1; b < count; b++) {
      const sameLang = entries[a].lang === entries[b].lang;
      const va = vectors[a];
      const vb = vectors[b];
      let margin =
        va && vb ? dot(va, vb) - (sameLang ? SAME_LANG_SIMILARITY : CROSS_LANG_SIMILARITY) : -1;
      if (sameLang && tokens[a].size && tokens[b].size && wordsMatch(tokens[a], tokens[b])) {
        margin = Math.max(margin, 0) + 1;
      }
      const sameUrl = Boolean(urls[a] && urls[a] === urls[b]);
      if (sameUrl || hasOverlap(identifiers[a], identifiers[b])) {
        margin = Math.max(margin, 0) + 2;
      }
      margins[a * count + b] = margins[b * count + a] = margin;
      if (margin >= 0 && entries[a].sourceKey !== entries[b].sourceKey) {
        matches.push({ a, b, margin });
      }
    }
  }
  matches.sort((x, y) => y.margin - x.margin || x.a - y.a || x.b - y.b);

  const groups = entries.map((_, i) => [i]);
  const groupOf = entries.map((_, i) => i);
  for (const match of matches) {
    const into = groupOf[match.a];
    const from = groupOf[match.b];
    if (into === from) continue;
    const taken = new Set(groups[into].map((i) => entries[i].sourceKey));
    if (groups[from].some((i) => taken.has(entries[i].sourceKey))) continue;
    let total = 0;
    for (const i of groups[into]) for (const j of groups[from]) total += margins[i * count + j];
    if (total / (groups[into].length * groups[from].length) < -LINKAGE_SLACK) continue;
    for (const i of groups[from]) groupOf[i] = into;
    groups[into].push(...groups[from]);
    groups[from] = [];
  }

  return groups
    .filter((group) => group.length >= 2)
    .map((group) => group.toSorted((a, b) => a - b).map((i) => entries[i]));
}
