import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_IMAGE_SIG_TTL_SECONDS = 7 * 24 * 3600;

function getSigningKey(): Buffer | null {
  const secret = process.env.ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET;
  if (!secret) return null;
  return createHash("sha256").update(`feedwise-image-proxy-v1:${secret}`).digest();
}

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function computeSignature(key: Buffer, url: string, width: string, exp: string): string {
  return createHmac("sha256", key).update(`${url}\n${width}\n${exp}`).digest("base64url");
}

export function signImageProxyParams(
  url: string,
  width?: number | string | null,
  ttlSeconds: number = DEFAULT_IMAGE_SIG_TTL_SECONDS,
  nowSec: number = Math.floor(Date.now() / 1000),
): { exp: number; sig: string } {
  const key = getSigningKey();
  if (!key) {
    throw new Error("ENCRYPTION_KEY or BETTER_AUTH_SECRET is required to sign image proxy URLs");
  }
  const exp = Math.floor(nowSec + ttlSeconds);
  const w = width === undefined || width === null ? "" : String(width);
  return { exp, sig: computeSignature(key, url, w, String(exp)) };
}

export function verifyImageProxySignature(
  url: string,
  width: string | null,
  exp: string | null,
  sig: string | null,
  nowSec: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!url || !exp || !sig || !/^\d+$/.test(exp)) return false;
  const expNum = Number(exp);
  if (!Number.isSafeInteger(expNum) || expNum < nowSec) return false;
  const key = getSigningKey();
  if (!key) return false;
  const expected = Buffer.from(computeSignature(key, url, width ?? "", exp), "utf8");
  const actual = Buffer.from(sig, "utf8");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function buildSignedImageProxyPath(
  url: string | null | undefined,
  width?: number,
): string | null {
  if (!url) return null;
  if (!isHttpUrl(url)) return url;
  if (!getSigningKey()) return url;
  const params = new URLSearchParams({ url });
  if (width !== undefined) params.set("w", String(width));
  const { exp, sig } = signImageProxyParams(url, width);
  params.set("exp", String(exp));
  params.set("sig", sig);
  return `/api/image-proxy?${params.toString()}`;
}

export function rewriteHtmlImagesWithSignedProxy(
  html: string,
  baseUrl: string,
  width = 1200,
): string {
  if (!html || !getSigningKey()) return html;
  const origin = baseUrl.replace(/\/+$/, "");
  return html.replace(
    /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(https?:\/\/[^"']+)\2/gi,
    (_match, prefix: string, quote: string, rawUrl: string) => {
      const decodedUrl = rawUrl.replace(/&amp;/gi, "&");
      const signedPath = buildSignedImageProxyPath(decodedUrl, width);
      if (!signedPath || !signedPath.startsWith("/")) return _match;
      const absolute = `${origin}${signedPath}`.replace(/&/g, "&amp;");
      return `${prefix}${quote}${absolute}${quote}`;
    },
  );
}
