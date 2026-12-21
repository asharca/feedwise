"use client";

import { memo, useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import DOMPurify from "dompurify";
import { X } from "lucide-react";
import { toast } from "@/lib/toast";

/**
 * Replace third-party `<iframe>` embeds with a safe external link so no
 * third-party frame loads without an explicit user click.
 */
function replaceIframesWithLinks(html: string): string {
  return html.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (_match, attrs: string) => {
    const srcMatch = attrs.match(/\ssrc=(["'])(https?:\/\/[^"']+)\1/i);
    if (!srcMatch) return "";
    const url = srcMatch[2];
    const safeUrl = url.replace(/"/g, "&quot;");
    return `<p><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">打开嵌入媒体：${safeUrl}</a></p>`;
  });
}

/**
 * Downscale body images to the 1280 WebP tier via `/api/image-proxy` with
 * lazy async decoding to prevent mobile WebKit bitmap eviction flashes.
 */
export function proxyImagesInHtml(html: string): string {
  return html.replace(
    /(<img\b[^>]*?\ssrc=)(["'])(https?:\/\/[^"']+)\2/gi,
    (_, prefix, quote, url) =>
      `${prefix}${quote}/api/image-proxy?url=${encodeURIComponent(url)}&w=1280${quote} loading="lazy" decoding="async"`,
  );
}

/** Sanitize article HTML with DOMPurify and proxy remote body images. */
export function prepareArticleBodyHtml(html: string | null | undefined): string {
  if (!html) return "";
  const withoutIframes = replaceIframesWithLinks(html);
  const sanitized =
    typeof window === "undefined"
      ? withoutIframes
      : DOMPurify.sanitize(withoutIframes, {
          ADD_ATTR: ["target"],
          FORBID_TAGS: ["form", "object", "embed", "iframe"],
        });
  return proxyImagesInHtml(sanitized);
}

const IMAGE_LINK_RE = /\.(?:png|jpe?g|webp|gif|avif|svg)(?:[?#]|$)/i;

function extractCodeText(pre: HTMLElement): string {
  const code = pre.querySelector("code");
  if (code) return code.textContent ?? "";
  const clone = pre.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-code-copy]").forEach((el) => el.remove());
  return clone.textContent ?? "";
}

/**
 * The article body, isolated in a memoized component. ArticleReader re-renders
 * on every scroll frame (scroll-progress state); without this memo the
 * `dangerouslySetInnerHTML` below re-injects on each render, destroying and
 * recreating all `<img>` nodes and causing visible flicker on iOS WebKit.
 */
export const ArticleBody = memo(function ArticleBody({ html }: { html: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const copyTimersRef = useRef<number[]>([]);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    setLightbox(null);
    const root = rootRef.current;
    if (!root) return;
    const blocks = root.querySelectorAll("pre");
    blocks.forEach((pre) => {
      pre.classList.add("fw-code-block");
      if (pre.querySelector("[data-code-copy]")) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("data-code-copy", "true");
      btn.setAttribute("aria-label", "复制代码");
      btn.className = "fw-code-copy-btn";
      btn.textContent = "复制";
      pre.appendChild(btn);
    });
  }, [html]);

  useEffect(() => {
    return () => {
      for (const timer of copyTimersRef.current) {
        window.clearTimeout(timer);
      }
      copyTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setLightbox(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, [lightbox]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const copyBtn = target.closest<HTMLButtonElement>("[data-code-copy]");
    if (copyBtn) {
      event.preventDefault();
      event.stopPropagation();
      const pre = copyBtn.closest("pre");
      if (!pre) return;
      const text = extractCodeText(pre);
      void Promise.resolve(navigator.clipboard?.writeText(text)).then(() => {
        copyBtn.textContent = "已复制";
        toast.success("已复制代码");
        const id = window.setTimeout(() => {
          copyBtn.textContent = "复制";
        }, 1600);
        copyTimersRef.current.push(id);
      });
      return;
    }

    if (target instanceof HTMLImageElement) {
      const anchor = target.closest("a");
      if (anchor && !IMAGE_LINK_RE.test(anchor.getAttribute("href") ?? "")) {
        return;
      }
      const src = target.currentSrc || target.src;
      if (!src) return;
      event.preventDefault();
      setLightbox({ src, alt: target.alt || "" });
    }
  }

  return (
    <>
      <div
        ref={rootRef}
        className="article-content"
        onClick={handleClick}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {lightbox &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="图片预览"
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-(--z-modal) flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm animate-in fade-in duration-150"
          >
            <button
              type="button"
              aria-label="关闭图片预览"
              onClick={() => setLightbox(null)}
              className="absolute right-4 top-4 inline-flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <X className="size-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox.src}
              alt={lightbox.alt}
              onClick={(event) => event.stopPropagation()}
              className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
            />
          </div>,
          document.body,
        )}
    </>
  );
});
