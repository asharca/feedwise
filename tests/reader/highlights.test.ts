import { expect, it } from "vitest";
import { articleText, clipSelection, locateClip } from "@/lib/reader/highlights";

it("anchors the selected occurrence across markup, code controls and preceding edits", () => {
  const root = document.createElement("div");
  root.innerHTML =
    "<p>第一次阅读</p><pre>代码<button data-code-copy>复制</button></pre><p>第二次<strong>阅读</strong>结束</p>";
  const range = document.createRange();
  range.setStart(root.lastChild!.firstChild!, 1);
  range.setEnd(root.querySelector("strong")!.firstChild!, 2);
  const clip = clipSelection(root, range, "a")!;
  expect(clip).toMatchObject({
    text: "二次阅读",
    start: 8,
    prefix: "第一次阅读代码第",
    suffix: "结束",
  });
  root.prepend("新增一段二次阅读。");
  const found = locateClip(articleText(root), clip)!;
  expect(found.toString()).toBe("二次阅读");
  expect(found.endContainer.parentElement).toBe(root.querySelector("strong"));
});

it("leaves ambiguous or missing text unmarked rather than selecting the first match", () => {
  const source = document.createElement("div");
  source.textContent = "重读 重读";
  const clip = { articleId: "a", text: "重读", start: 3, prefix: "", suffix: "" };
  expect(locateClip(articleText(source), clip)?.startOffset).toBe(3);
  expect(locateClip(articleText(source), { ...clip, start: 1 })).toBeNull();
  expect(locateClip(articleText(source), { ...clip, text: "旧版" })).toBeNull();
});

it("rejects outside and whitespace selections and never cuts a surrogate in context", () => {
  const parent = document.createElement("article");
  const root = document.createElement("div");
  parent.append(root);
  root.textContent = "𠮷" + "文".repeat(31) + "正文" + "字".repeat(31) + "𠮷";
  const range = document.createRange();
  range.setStart(root.firstChild!, 33);
  range.setEnd(root.firstChild!, 35);
  expect(clipSelection(root, range, "a")).toMatchObject({
    prefix: "文".repeat(31),
    suffix: "字".repeat(31),
    text: "正文",
  });
  range.selectNodeContents(parent);
  expect(clipSelection(root, range, "a")).toBeNull();
  root.textContent = "   ";
  range.selectNodeContents(root);
  expect(clipSelection(root, range, "a")).toBeNull();
});
