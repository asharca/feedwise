import { ResponseTooLargeError, UnsafeUrlError } from "@/lib/net/safe-fetch";

export type FeedErrorCode =
  | "network"
  | "timeout"
  | "http-4xx"
  | "http-5xx"
  | "not-feed"
  | "parse"
  | "blocked"
  | "too-large"
  | "unknown";

interface FeedErrorOptions {
  httpStatus?: number;
  retryAfterMs?: number;
  cause?: unknown;
}

export class FeedError extends Error {
  readonly code: FeedErrorCode;
  readonly httpStatus?: number;
  readonly retryAfterMs?: number;

  constructor(code: FeedErrorCode, message: string, options: FeedErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "FeedError";
    this.code = code;
    this.httpStatus = options.httpStatus;
    this.retryAfterMs = options.retryAfterMs;
  }
}

const NETWORK_CODES = new Set([
  "ENOTFOUND",
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "EPROTO",
  "CERT_HAS_EXPIRED",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
]);

const TIMEOUT_CODES = new Set(["ETIMEDOUT", "ESOCKETTIMEDOUT"]);

const PARSE_PATTERNS = [
  /not a feed/i,
  /unexpected end of/i,
  /invalid xml/i,
  /malformed/i,
  /parse error/i,
  /unclosed/i,
];

export function classifyError(err: unknown): FeedError {
  if (err instanceof FeedError) return err;

  // Abort signals can carry a DOMException from a different JS realm.
  if (!(err instanceof Error) && !(err instanceof DOMException)) {
    return new FeedError("unknown", typeof err === "string" ? err : "Unknown error", {
      cause: err,
    });
  }

  const name = err.name ?? "";
  const message = err.message ?? "";
  const code = (err as NodeJS.ErrnoException).code;

  if (err instanceof UnsafeUrlError || code === "EUNSAFEADDR") {
    return new FeedError("blocked", message, { cause: err });
  }
  if (err instanceof ResponseTooLargeError) {
    return new FeedError("too-large", message, { cause: err });
  }
  if (name === "AbortError" || name === "TimeoutError" || (code && TIMEOUT_CODES.has(code))) {
    return new FeedError("timeout", message || "Request timed out", { cause: err });
  }

  if (code && NETWORK_CODES.has(code)) {
    return new FeedError("network", message || "Network error", { cause: err });
  }

  // Undici wraps DNS and socket failures in TypeError("fetch failed").
  if (err.cause instanceof Error && err.message === "fetch failed") {
    return classifyError(err.cause);
  }

  if (PARSE_PATTERNS.some((re) => re.test(message))) {
    return new FeedError("parse", message, { cause: err });
  }

  return new FeedError("unknown", message || "Unknown error", { cause: err });
}

export function humanMessage(code: FeedErrorCode, httpStatus?: number): string {
  switch (code) {
    case "network":
      return "网络错误，无法连接到订阅源服务器。";
    case "timeout":
      return "订阅源服务器响应超时。";
    case "http-4xx":
      if (httpStatus === 404 || httpStatus === 410) {
        return `订阅地址返回 ${httpStatus}，源可能已迁移或下线，请检查订阅地址。`;
      }
      if (httpStatus === 401 || httpStatus === 403) {
        return `订阅源拒绝访问（${httpStatus}），可能需要登录或屏蔽了抓取。`;
      }
      if (httpStatus === 429) return "请求过于频繁（429），订阅源暂时限流。";
      return httpStatus
        ? `订阅地址返回 ${httpStatus}，请检查订阅地址是否正确。`
        : "订阅地址返回客户端错误，请检查订阅地址是否正确。";
    case "http-5xx":
      return httpStatus
        ? `订阅源服务器出错（${httpStatus}），稍后会自动重试。`
        : "订阅源服务器出错，稍后会自动重试。";
    case "not-feed":
      return "该地址返回的不是 RSS、Atom 或 JSON Feed。";
    case "parse":
      return "无法解析订阅内容，源返回的数据可能有误。";
    case "blocked":
      return "订阅地址解析到了内网或保留地址，已被安全策略拦截。";
    case "too-large":
      return "订阅内容过大，已停止抓取。";
    case "unknown":
      return "抓取失败，原因未知。";
  }
}

/**
 * Transient errors are expected to recover on their own (network blips,
 * timeouts, 5xx). Permanent errors (404, not-feed, parse) need user action.
 */
export function isTransient(code: FeedErrorCode): boolean {
  return code === "network" || code === "timeout" || code === "http-5xx" || code === "unknown";
}
