export type SamplingStrategy = "prefix" | "head-middle-tail";

const MARKERS = {
  zh: ["[开头节选]\n", "\n\n[中段节选]\n", "\n\n[结尾节选]\n"],
  en: ["[Opening excerpt]\n", "\n\n[Middle excerpt]\n", "\n\n[Closing excerpt]\n"],
} as const;

/**
 * Bound long article text to `maxChars`. For `head-middle-tail`, keeps 40% opening,
 * 30% middle, and 30% closing so conclusions, benchmarks, and caveats are preserved.
 */
export function sampleContent(
  content: string,
  maxChars: number,
  strategy: SamplingStrategy = "head-middle-tail",
  locale: "zh" | "en" = "zh",
): string {
  const text = content.trim();
  if (maxChars <= 0 || text.length <= maxChars) return text;

  const markers = MARKERS[locale];
  const overhead = markers[0].length + markers[1].length + markers[2].length;
  if (strategy === "prefix" || maxChars - overhead < 120) {
    return text.slice(0, maxChars).trimEnd();
  }

  const available = maxChars - overhead;
  const openingSize = Math.floor(available * 0.4);
  const middleSize = Math.floor(available * 0.3);
  const closingSize = available - openingSize - middleSize;

  const midpoint = Math.floor(text.length / 2);
  const middleStart = Math.min(
    Math.max(openingSize, midpoint - Math.floor(middleSize / 2)),
    text.length - closingSize - middleSize,
  );

  const opening = text.slice(0, openingSize).trimEnd();
  const middle = text.slice(middleStart, middleStart + middleSize).trim();
  const closing = text.slice(text.length - closingSize).trimStart();

  return `${markers[0]}${opening}${markers[1]}${middle}${markers[2]}${closing}`;
}
