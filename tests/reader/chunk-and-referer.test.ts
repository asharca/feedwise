import { afterEach, describe, expect, it, vi } from "vitest";
import { fallbackOriginReferer, resolveImageReferer } from "@/lib/images/referer";
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  CHUNK_RELOAD_STORAGE_KEY,
  isChunkLoadError,
  tryAutoReloadOnChunkError,
} from "@/lib/reader/chunk-error";
import { shallowPushUrl, shallowReplaceUrl } from "@/lib/reader/shallow-nav";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    map,
  };
}

describe("chunk load error handling", () => {
  it("recognizes stale chunk and dynamic import errors", () => {
    const chunkErr = new Error("Loading chunk 1234 failed.");
    chunkErr.name = "ChunkLoadError";
    expect(isChunkLoadError(chunkErr)).toBe(true);
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module"))).toBe(
      true,
    );
    expect(isChunkLoadError("Importing a module script failed.")).toBe(true);
    expect(isChunkLoadError("Loading CSS chunk 42 failed.")).toBe(true);
    expect(
      isChunkLoadError("Failed to load script https://example.com/_next/static/chunks/a.js"),
    ).toBe(true);
    expect(isChunkLoadError(new Error("Network request timed out"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  it("reloads once per cooldown window and avoids loops", () => {
    const storage = createMemoryStorage();
    const reload = vi.fn();
    let now = 1_000_000;

    // Non-chunk errors never reload
    expect(tryAutoReloadOnChunkError(new Error("Boom"), { now: () => now, storage, reload })).toBe(
      false,
    );
    expect(reload).not.toHaveBeenCalled();

    // First chunk error triggers reload and records timestamp
    expect(
      tryAutoReloadOnChunkError("Loading chunk abc failed.", { now: () => now, storage, reload }),
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.map.get(CHUNK_RELOAD_STORAGE_KEY)).toBe(String(now));

    // Repeated chunk error inside cooldown window is suppressed
    now += CHUNK_RELOAD_COOLDOWN_MS - 1;
    expect(
      tryAutoReloadOnChunkError("Loading chunk abc failed.", { now: () => now, storage, reload }),
    ).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // After cooldown elapses, reload can trigger again
    now += 1;
    expect(
      tryAutoReloadOnChunkError("Loading chunk abc failed.", { now: () => now, storage, reload }),
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("refuses to auto-reload when storage is unavailable or throws", () => {
    const reload = vi.fn();
    expect(tryAutoReloadOnChunkError("ChunkLoadError: boom", { storage: null, reload })).toBe(
      false,
    );
    expect(
      tryAutoReloadOnChunkError("ChunkLoadError: boom", {
        storage: {
          getItem: () => {
            throw new Error("blocked");
          },
          setItem: () => {
            throw new Error("blocked");
          },
        },
        reload,
      }),
    ).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("image proxy referer resolution", () => {
  it("maps known anti-hotlink CDNs to canonical referers", () => {
    expect(resolveImageReferer("http://image.coolapk.com/feed/2026/1221/07/sample.jpg")).toBe(
      "https://www.coolapk.com/",
    );
    expect(resolveImageReferer("https://cdn.coolapkmarket.com/a.png")).toBe(
      "https://www.coolapk.com/",
    );
    expect(resolveImageReferer("https://i0.hdslb.com/bfs/archive/a.jpg")).toBe(
      "https://www.bilibili.com/",
    );
    expect(resolveImageReferer("https://i1.biliimg.com/bfs/a.webp")).toBe(
      "https://www.bilibili.com/",
    );
    expect(resolveImageReferer("https://wx1.sinaimg.cn/large/a.jpg")).toBe("https://weibo.com/");
    expect(resolveImageReferer("https://cdnfile.sspai.com/2026/a.png")).toBe("https://sspai.com/");
    expect(resolveImageReferer("https://i.pximg.net/img-original/a.png")).toBe(
      "https://www.pixiv.net/",
    );
    expect(resolveImageReferer("https://sns-webpic-qc.xhscdn.com/a.webp")).toBe(
      "https://www.xiaohongshu.com/",
    );
  });

  it("ignores unknown hosts, suffix spoofing, and non-http protocols", () => {
    expect(resolveImageReferer("https://example.com/photo.jpg")).toBeNull();
    expect(resolveImageReferer("https://evilcoolapk.com/photo.jpg")).toBeNull();
    expect(resolveImageReferer("ftp://image.coolapk.com/photo.jpg")).toBeNull();
    expect(resolveImageReferer("not-a-url")).toBeNull();
  });

  it("builds same-origin fallback referer for valid http(s) URLs", () => {
    expect(fallbackOriginReferer("https://img.example.org/a/b.png?foo=bar")).toBe(
      "https://img.example.org/",
    );
    expect(fallbackOriginReferer("javascript:alert(1)")).toBeNull();
    expect(fallbackOriginReferer("invalid")).toBeNull();
  });
});

describe("shallow query navigation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls history.pushState and replaceState with null state", () => {
    const pushState = vi.fn();
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      history: { pushState, replaceState },
    });

    shallowPushUrl("/reader?articleId=a1");
    shallowReplaceUrl("/reader?articleId=a2");

    expect(pushState).toHaveBeenCalledWith(null, "", "/reader?articleId=a1");
    expect(replaceState).toHaveBeenCalledWith(null, "", "/reader?articleId=a2");
  });
});
