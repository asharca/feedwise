"use client";

import { useState } from "react";
import { cn, proxyImg } from "@/lib/utils";

export function FeedIcon({
  url,
  siteUrl,
  feedUrl,
  name,
  small = false,
}: {
  url: string | null;
  siteUrl?: string | null;
  /** Omit to try only `url`, without guessing the site's favicon. */
  feedUrl?: string;
  name: string;
  small?: boolean;
}) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const box = small ? "size-4 rounded" : "size-5 rounded-md";
  let origin: string | undefined;
  for (const candidate of [siteUrl, feedUrl]) {
    if (!candidate) continue;
    try {
      const site = new URL(candidate);
      if (!/^https?:$/.test(site.protocol)) continue;
      origin = site.origin;
      break;
    } catch {
      // A malformed site URL can still fall back to the feed's origin.
    }
  }

  const candidates: string[] = [];
  if (url) {
    try {
      const icon = new URL(url, origin);
      if (/^https?:$/.test(icon.protocol)) candidates.push(icon.href);
    } catch {
      // Invalid metadata must not prevent the site favicon fallback.
    }
  }
  if (origin) candidates.push(`${origin}/favicon.ico`);
  const iconUrl = candidates.find((candidate) => !failedUrls.includes(candidate));
  const markFailed = (failedUrl: string) =>
    setFailedUrls((failed) => (failed.includes(failedUrl) ? failed : [...failed, failedUrl]));

  if (!iconUrl) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 items-center justify-center bg-muted font-medium text-muted-foreground",
          box,
          small ? "text-[10px]" : "text-xs",
        )}
      >
        {Array.from(name.trim())[0]?.toUpperCase() || "?"}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden p-0.5",
        box,
        // Only once there is a logo to show; a white tile alone reads as broken.
        loadedUrl === iconUrl ? "bg-white dark:bg-zinc-200" : "bg-muted",
      )}
    >
      {/* Keep original brand colors; a light backing makes dark transparent logos legible. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={iconUrl}
        src={proxyImg(iconUrl, 96)}
        alt=""
        loading="lazy"
        // Tiny, and has to appear together with its backing.
        decoding="sync"
        onError={() => markFailed(iconUrl)}
        onLoad={(event) => {
          // The image proxy returns a successful 1×1 transparent GIF on upstream failure.
          if (event.currentTarget.naturalWidth <= 1 || event.currentTarget.naturalHeight <= 1) {
            markFailed(iconUrl);
          } else setLoadedUrl(iconUrl);
        }}
        // A server-rendered <img> can finish (or fail) before hydration attaches
        // onLoad/onError, so re-check its settled state once on mount.
        ref={(img) => {
          if (!img?.complete) return;
          if (img.naturalWidth <= 1) markFailed(iconUrl);
          else setLoadedUrl(iconUrl);
        }}
        className="size-full object-contain"
      />
    </span>
  );
}
