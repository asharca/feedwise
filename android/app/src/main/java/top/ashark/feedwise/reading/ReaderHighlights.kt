package top.ashark.feedwise.reading

import top.ashark.feedwise.data.FeedwiseJson
import top.ashark.feedwise.data.Highlight

/** Range.toString and textContent both count text nodes in UTF-16, including whitespace between blocks. */
object ReaderHighlights {
    fun selection(articleId: String) = """
(() => {
  const body = document.querySelector('body > main > article');
  const selection = window.getSelection();
  if (!body || !selection.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!body.contains(range.commonAncestorContainer)) return null;
  const selected = range.toString();
  const text = selected.trim();
  if (!text) return null;
  if (text.length > 4000) return false;
  const before = document.createRange();
  before.selectNodeContents(body);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length + selected.length - selected.trimStart().length;
  const end = start + text.length;
  const source = body.textContent;
  // Never cut an astral character in half at a context boundary.
  const prefix = source.slice(Math.max(0, start - 32), start).replace(/^[\uDC00-\uDFFF]/, '');
  const suffix = source.slice(end, end + 32).replace(/[\uD800-\uDBFF]$/, '');
  return {articleId: ${FeedwiseJson.encodeToString(articleId)}, text, start, prefix, suffix};
})()
"""

    /** Wrap individual text runs so links and formatting survive selections spanning several elements. */
    fun render(items: List<Highlight>, focus: Highlight?) = """
((items, focus) => {
  const body = document.querySelector('body > main > article');
  if (!body) return false;
  for (const mark of body.querySelectorAll('mark.fw-passage')) mark.replaceWith(...mark.childNodes);
  const source = body.textContent;
  function locate({text, start, prefix, suffix}) {
    if (!text) return -1;
    if (source.startsWith(text, start) && source.endsWith(prefix, start) &&
        source.startsWith(suffix, start + text.length)) return start;
    let best = -1, score = -1, tied = false;
    for (let i = source.indexOf(text); i >= 0; i = source.indexOf(text, i + 1)) {
      let left = 0, right = 0;
      while (left < prefix.length && source[i - 1 - left] === prefix[prefix.length - 1 - left]) left++;
      while (right < suffix.length && source[i + text.length + right] === suffix[right]) right++;
      const match = 2 * (left + right) + Number(i === start);
      if (match > score) {
        best = i;
        score = match;
        tied = false;
      } else if (match === score) tied = true;
    }
    return tied ? -1 : best;
  }
  const ranges = [];
  let target = -1;
  for (const item of items) {
    const start = locate(item);
    if (start < 0) continue;
    ranges.push({start, end: start + item.text.length});
    if (item.id === focus) target = start;
  }
  ranges.sort((a, b) => a.start - b.start);
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode(), base = 0, anchor = null;
  for (const {start, end} of ranges) {
    while (node && base < end) {
      const limit = base + node.length;
      if (limit <= start) {
        base = limit;
        node = walker.nextNode();
        continue;
      }
      if (base < start) {
        node = node.splitText(start - base);
        base = start;
      }
      const next = limit > end ? node.splitText(end - base) : walker.nextNode();
      const mark = document.createElement('mark');
      mark.className = 'fw-passage';
      node.replaceWith(mark);
      mark.appendChild(node);
      walker.currentNode = next || mark;
      if (base <= target && target < Math.min(limit, end)) anchor = mark;
      base = Math.min(limit, end);
      node = next;
    }
  }
  if (anchor) {
    const scroll = () => anchor.scrollIntoView({block: 'center'});
    scroll();
    const observer = new ResizeObserver(scroll);
    observer.observe(document.body);
    const stop = () => observer.disconnect();
    window.addEventListener('pointerdown', stop, {once: true, passive: true});
    setTimeout(stop, ${ReaderHtml.RESTORE_MILLIS});
  }
  return !!anchor;
})(${FeedwiseJson.encodeToString(items)}, ${FeedwiseJson.encodeToString(focus?.id)})
"""
}
