import { describe, expect, it } from "vitest";
import { formatArticleTime } from "@/lib/reader/article-time";

const now = new Date(2026, 11, 22, 14, 30);
const at = (...args: [number, number, number, number, number]) => new Date(...args);

describe("formatArticleTime", () => {
  it("gets coarser with age", () => {
    expect(formatArticleTime(now, now)).toBe("刚刚");
    expect(formatArticleTime(at(2026, 11, 22, 14, 18), now)).toBe("12 分钟前");
    expect(formatArticleTime(at(2026, 11, 22, 9, 5), now)).toBe("09:05");
    expect(formatArticleTime(at(2026, 11, 21, 23, 59), now)).toBe("12月21日");
    expect(formatArticleTime(at(2025, 11, 21, 9, 0), now)).toBe("2025年12月21日");
  });

  it("keeps the minutes across midnight and ignores missing dates", () => {
    const early = at(2026, 11, 22, 0, 10);
    expect(formatArticleTime(at(2026, 11, 21, 23, 50), early)).toBe("20 分钟前");
    expect(formatArticleTime(null, now)).toBeNull();
    expect(formatArticleTime("not a date", now)).toBeNull();
  });
});
