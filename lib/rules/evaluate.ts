/**
 * Headlines are multilingual, and as a plain substring "AI" is also in "said"
 * and "Ukraine". A Latin keyword therefore has to start a word, and one of up to
 * three characters has to be the whole word (or its plural).
 */
export function compileKeyword(value: string): (text: string) => boolean {
  const needle = value.trim().toLowerCase();
  if (!/^[a-z0-9]/.test(needle)) return (text) => text.toLowerCase().includes(needle);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const end = /^[a-z0-9]{1,3}$/.test(needle) ? "s?(?!\\p{Script=Latin})" : "";
  const regex = new RegExp(`(?<![\\p{Script=Latin}0-9])${escaped}${end}`, "iu");
  return (text) => regex.test(text);
}

