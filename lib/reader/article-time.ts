const MINUTE = 60_000;

/**
 * Short timestamp for list rows: "12 分钟前" within the hour, the clock time
 * earlier today, then the date. Lists are grouped by day, so "about 5 hours ago"
 * would only repeat what the heading says, less precisely.
 */
export function formatArticleTime(
  value: Date | string | null | undefined,
  now = new Date(),
): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const minutes = Math.floor((now.getTime() - date.getTime()) / MINUTE);
  if (minutes >= 0 && minutes < 1) return "刚刚";
  if (minutes > 0 && minutes < 60) return `${minutes} 分钟前`;
  if (date.toDateString() === now.toDateString())
    return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return date.toLocaleDateString("zh-CN", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
