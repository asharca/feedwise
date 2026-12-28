package top.ashark.feedwise.reading

import top.ashark.feedwise.data.ReaderStyle

/** Theme colors as CSS values. */
data class ReaderColors(
    val text: String,
    val muted: String,
    val link: String,
    val border: String,
    val fill: String,
    val isDark: Boolean,
)

object ReaderHtml {
    fun escape(text: String): String = text
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")

    /** Everything the user can change lives here, so an open article is restyled without loading again. */
    fun variables(style: ReaderStyle, colors: ReaderColors): Map<String, String> = mapOf(
        "--fw-size" to "${style.fontSize}px",
        "--fw-line" to "${style.lineHeight}",
        "--fw-family" to if (style.usesSerif) "\"Noto Serif CJK SC\", serif" else "sans-serif",
        "--fw-text" to colors.text,
        "--fw-muted" to colors.muted,
        "--fw-link" to colors.link,
        "--fw-border" to colors.border,
        "--fw-fill" to colors.fill,
        "color-scheme" to if (colors.isDark) "dark" else "light",
    )

    /**
     * Article bodies come from strangers, so the policy forbids the page every script of its own.
     * Ours are evaluated by the web view, which the policy does not cover. [page] tells this load
     * from others in the same web view.
     */
    fun build(document: ReaderDocument, variables: Map<String, String>, page: Int = 0): String {
        val root = variables.entries.joinToString(" ") { "${it.key}: ${it.value};" }
        val summary = document.summary?.let {
            "<aside class=\"fw-summary\"><strong>AI 摘要</strong><p>${escape(it).replace("\n", "<br>")}</p></aside>"
        }.orEmpty()
        return """
<!doctype html>
<html lang="zh-CN" data-page="$page">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=3">
<style>
:root { $root }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0; padding: 16px 20px 72px; background: transparent; color: var(--fw-text);
  font: var(--fw-size)/var(--fw-line) var(--fw-family); overflow-wrap: break-word;
}
main { max-width: 720px; margin: 0 auto; }
h1.fw-title { font-size: 1.5em; line-height: 1.35; margin: 0 0 8px; }
h2 { font-size: 1.25em; line-height: 1.4; margin: 1.6em 0 .6em; }
h3 { font-size: 1.1em; line-height: 1.4; margin: 1.4em 0 .5em; }
a { color: var(--fw-link); }
mark.fw-passage { background: rgba(255, 196, 0, .38); color: inherit; }
.fw-meta { font-size: .8em; color: var(--fw-muted); margin-bottom: 22px; }
.fw-summary { margin: 0 0 24px; padding: 12px 16px; border-radius: 12px; background: var(--fw-fill); font-size: .92em; }
.fw-summary strong { font-size: .82em; color: var(--fw-muted); }
.fw-summary p { margin: 4px 0 0; }
img, video, iframe { max-width: 100% !important; height: auto !important; border-radius: 8px; }
iframe { aspect-ratio: 16 / 9; width: 100%; border: 0; }
figure { margin: 14px 0; }
figcaption { font-size: .82em; color: var(--fw-muted); }
pre { padding: 12px 14px; border-radius: 8px; overflow-x: auto; background: var(--fw-fill); font-size: .86em; line-height: 1.5; }
code { font-family: monospace; background: var(--fw-fill); padding: 1px 4px; border-radius: 4px; }
pre code { background: transparent; padding: 0; }
blockquote { margin: 14px 0; padding: 4px 0 4px 14px; border-left: 3px solid var(--fw-border); color: var(--fw-muted); }
table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
th, td { border: 1px solid var(--fw-border); padding: 6px 8px; }
</style>
</head>
<body><main>
<h1 class="fw-title">${escape(document.title)}</h1>
<div class="fw-meta">${escape(document.meta)}</div>
$summary
<article>${document.body}</article>
</main></body>
</html>
"""
    }

    /** Images keep growing the page after it loads, so hold the position until it settles or the user moves. */
    fun restoreScript(progress: Double) = """
(() => {
  const apply = () => window.scrollTo({
    top: Math.round($progress * Math.max(0, document.documentElement.scrollHeight - window.innerHeight)),
    behavior: "instant",
  });
  apply();
  const observer = new ResizeObserver(apply);
  observer.observe(document.body);
  const stop = () => observer.disconnect();
  window.addEventListener("pointerdown", stop, { once: true, passive: true });
  setTimeout(stop, $RESTORE_MILLIS);
})()
"""

    const val RESTORE_MILLIS = 2500L

    fun styleScript(variables: Map<String, String>) = variables.entries.joinToString("") {
        "document.documentElement.style.setProperty('${it.key}', '${it.value}');"
    }
}
