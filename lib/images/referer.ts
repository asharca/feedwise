const DOMAIN_REFERERS: ReadonlyArray<readonly [string, string]> = [
  ["coolapk.com", "https://www.coolapk.com/"],
  ["coolapkmarket.com", "https://www.coolapk.com/"],
  ["hdslb.com", "https://www.bilibili.com/"],
  ["biliimg.com", "https://www.bilibili.com/"],
  ["sinaimg.cn", "https://weibo.com/"],
  ["sspai.com", "https://sspai.com/"],
  ["pximg.net", "https://www.pixiv.net/"],
  ["xhscdn.com", "https://www.xiaohongshu.com/"],
];

function hostnameMatches(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/**
 * Returns the canonical Referer header required by image CDNs with strict anti-hotlink checks.
 */
export function resolveImageReferer(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    for (const [domain, referer] of DOMAIN_REFERERS) {
      if (hostnameMatches(host, domain)) return referer;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Fallback same-origin Referer used when retrying a failed image fetch without a known CDN rule.
 */
export function fallbackOriginReferer(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return `${parsed.origin}/`;
  } catch {
    return null;
  }
}
