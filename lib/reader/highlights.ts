export interface HighlightInput {
  articleId: string;
  start: number;
  text: string;
  prefix: string;
  suffix: string;
}
export interface SavedHighlight extends HighlightInput {
  id: string;
  title: string;
  createdAt: string;
}
export interface HighlightPage {
  items: SavedHighlight[];
  nextCursor: string | null;
}

/** Anchor in the plain article, ignoring controls the reader injects into code blocks. */
interface Source {
  nodes: { node: Text; start: number }[];
  text: string;
}
export function articleText(root: HTMLElement): Source {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; start: number }[] = [];
  let text = "";
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    if (!current.nodeValue || current.parentElement?.closest("[data-code-copy]")) continue;
    nodes.push({ node: current as Text, start: text.length });
    text += current.nodeValue;
  }
  return { nodes, text };
}

export function clipSelection(
  root: HTMLElement,
  range: Range,
  articleId: string,
): HighlightInput | null {
  if (range.collapsed || !root.contains(range.commonAncestorContainer)) return null;
  const { nodes, text } = articleText(root);
  let from = -1,
    to = -1;
  for (const { node, start } of nodes) {
    if (!range.intersectsNode(node)) continue;
    if (from === -1) from = start + (range.startContainer === node ? range.startOffset : 0);
    to = start + (range.endContainer === node ? range.endOffset : node.length);
  }
  if (from < 0 || to <= from) return null;
  const selected = text.slice(from, to);
  const quote = selected.trim();
  if (!quote) return null;
  const start = from + selected.length - selected.trimStart().length;
  const end = start + quote.length;
  return {
    articleId,
    start,
    text: quote,
    prefix: text.slice(Math.max(0, start - 32), start).replace(/^[\uDC00-\uDFFF]/, ""),
    suffix: text.slice(end, end + 32).replace(/[\uD800-\uDBFF]$/, ""),
  };
}

/** Prefer matching adjacent text when an edit has shifted the original occurrence. */
export function locateClip(source: Source, clip: HighlightInput): Range | null {
  const { text, nodes } = source;
  if (!clip.text) return null;
  let best = -1,
    score = -1,
    tied = false;
  for (let pos = text.indexOf(clip.text); pos !== -1; pos = text.indexOf(clip.text, pos + 1)) {
    let before = 0,
      after = 0;
    while (before < clip.prefix.length && clip.prefix.at(-before - 1) === text[pos - before - 1])
      before++;
    while (
      after < clip.suffix.length &&
      clip.suffix[after] === text[pos + clip.text.length + after]
    )
      after++;
    const weight = 2 * (before + after) + Number(pos === clip.start);
    if (weight > score) {
      best = pos;
      score = weight;
      tied = false;
    } else if (weight === score) tied = true;
  }
  if (best < 0 || tied) return null;
  const end = best + clip.text.length;
  const first = nodes.findLast((item) => item.start <= best);
  const last = nodes.findLast((item) => item.start < end);
  if (!first || !last) return null;
  const range = new Range();
  range.setStart(first.node, best - first.start);
  range.setEnd(last.node, end - last.start);
  return range;
}
