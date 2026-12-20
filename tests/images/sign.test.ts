// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildSignedImageProxyPath,
  rewriteHtmlImagesWithSignedProxy,
  signImageProxyParams,
  verifyImageProxySignature,
} from "@/lib/images/sign";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signed image proxy URLs", () => {
  it("signs and verifies URLs with matching width and expiry", () => {
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const url = "https://img.example.com/a.jpg?foo=1&bar=2";
    const now = 1_800_000_000;
    const { exp, sig } = signImageProxyParams(url, 640, 3600, now);

    expect(verifyImageProxySignature(url, "640", String(exp), sig, now)).toBe(true);
    expect(verifyImageProxySignature(url, "640", String(exp), sig, exp + 1)).toBe(false);
    expect(verifyImageProxySignature(url, "320", String(exp), sig, now)).toBe(false);
    expect(verifyImageProxySignature(url + "x", "640", String(exp), sig, now)).toBe(false);
    expect(verifyImageProxySignature(url, "640", String(exp), sig.slice(0, -1) + "A", now)).toBe(
      false,
    );
  });

  it("rejects malformed expiry or missing secrets", () => {
    vi.stubEnv("ENCRYPTION_KEY", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    expect(
      verifyImageProxySignature("https://img.example.com/a.jpg", null, "9999999999", "abc"),
    ).toBe(false);
    expect(buildSignedImageProxyPath("https://img.example.com/a.jpg", 640)).toBe(
      "https://img.example.com/a.jpg",
    );
    expect(buildSignedImageProxyPath("data:image/png;base64,abc", 640)).toBe(
      "data:image/png;base64,abc",
    );
  });

  it("rewrites http(s) img src attributes in HTML while decoding entities", () => {
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
    const html =
      '<p><img alt="x" src="https://cdn.example.com/p.png?a=1&amp;b=2" /><img src="data:image/gif;base64,R0lGOD"></p>';
    const rewritten = rewriteHtmlImagesWithSignedProxy(html, "https://feedwise.example.com", 1200);
    expect(rewritten).toContain(
      'src="https://feedwise.example.com/api/image-proxy?url=https%3A%2F%2Fcdn.example.com%2Fp.png%3Fa%3D1%26b%3D2&amp;w=1200&amp;exp=',
    );
    expect(rewritten).toContain('src="data:image/gif;base64,R0lGOD"');
  });
});
