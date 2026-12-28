/// Runs in WebKit's isolated client world. Only the article participates in the anchors,
/// never the title, feed metadata or generated summary.
enum ReaderHighlights {
    static let script = #"""
    (() => {
      const body = document.querySelector('main.fw-container > article');
      if (!body) return;
      const article = document.documentElement.dataset.article;
      const post = data => window.webkit.messageHandlers.feedwiseProgress.postMessage({ article, ...data });

      // Range.toString() concatenates text nodes like textContent, without the line breaks
      // Selection.toString() inserts between blocks. All offsets are UTF-16 code units.
      function selection() {
        const selected = getSelection();
        if (!selected || selected.isCollapsed || selected.rangeCount !== 1) return null;
        const range = selected.getRangeAt(0);
        if (!body.contains(range.commonAncestorContainer)) return null;
        const text = range.toString();
        if (!text.trim()) return null;
        if (text.length > 4000) return { tooLong: true };
        const before = document.createRange();
        before.selectNodeContents(body);
        before.setEnd(range.startContainer, range.startOffset);
        const start = before.toString().length;
        const end = start + text.length;
        const content = body.textContent;
        // Do not send half a surrogate pair across the WebKit bridge.
        const prefix = content.slice(Math.max(0, start - 32), start).replace(/^[\uDC00-\uDFFF]/, '');
        const suffix = content.slice(end, end + 32).replace(/[\uD800-\uDBFF]$/, '');
        return { text, start, prefix, suffix };
      }

      let pending = null;
      document.addEventListener('selectionchange', () => {
        const draft = selection();
        post({ type: 'selection', ...draft });
        if (!draft && pending) draw(pending, '');
      });

      function locate(content, { text, start, prefix, suffix }) {
        if (!text) return -1;
        if (content.startsWith(text, start)) return start;
        let best = -1, score = -1, tied = false, count = 0;
        for (let i = content.indexOf(text); i >= 0; i = content.indexOf(text, i + 1)) {
          count++;
          let left = 0, right = 0;
          while (left < prefix.length && prefix[prefix.length - left - 1] === content[i - left - 1]) left++;
          while (right < suffix.length && suffix[right] === content[i + text.length + right]) right++;
          if (left + right > score) {
            best = i;
            score = left + right;
            tied = false;
          } else if (left + right === score) {
            tied = true;
          }
        }
        // Never guess between indistinguishable occurrences of the same quote.
        return !tied && (count === 1 || score > 0) ? best : -1;
      }

      const marks = [];
      function draw(items, focus) {
        pending = null;
        for (const mark of marks) mark.replaceWith(...mark.childNodes);
        marks.length = 0;
        if (!items.length) return;
        const content = body.textContent;
        const spans = [];
        let target = -1;
        for (const item of items) {
          const start = locate(content, item);
          if (start < 0) continue;
          if (item.id === focus) target = start;
          spans.push({ start, end: start + item.text.length });
        }
        spans.sort((a, b) => a.start - b.start);
        // Walk each text node once, keeping links, emphasis and other elements intact.
        // Covered prefixes are skipped so overlapping highlights never nest.
        const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        let offset = 0, index = 0, anchor = null;
        for (let node = walker.nextNode(); node && index < spans.length;) {
          const next = walker.nextNode();
          const end = offset + node.length;
          while (index < spans.length && spans[index].start < end) {
            const span = spans[index];
            if (span.end <= end) index++;
            if (span.end <= offset) continue;
            const from = Math.max(offset, span.start), to = Math.min(end, span.end);
            if (from > offset) node = node.splitText(from - offset);
            const tail = to < end ? node.splitText(to - from) : null;
            const mark = document.createElement('mark');
            mark.className = 'fw-highlight';
            node.replaceWith(mark);
            mark.append(node);
            marks.push(mark);
            if (from <= target && target < to) anchor = mark;
            node = tail;
            offset = to;
            if (!tail) break;
          }
          offset = end;
          node = next;
        }
        if (focus) {
          if (anchor) {
            window.__fwStopRestoring();
            anchor.scrollIntoView({ block: 'center', behavior: 'instant' });
          } else {
            post({ type: 'unmatched' });
          }
        }
      }

      window.__fwHighlights = (id, items, focus, clear) => {
        if (id !== article) return;
        if (clear || focus) getSelection()?.removeAllRanges();
        // A late response must not collapse an in-progress selection.
        if (selection()) pending = items;
        else draw(items, focus);
      };
      post({ type: 'ready' });
    })();
    """#
}
