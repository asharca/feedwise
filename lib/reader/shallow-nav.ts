/**
 * Updates the browser URL and Next.js App Router searchParams/pathname state
 * without triggering an `RSC: 1` server flight request.
 *
 * Always passes `null` (never `window.history.state`) because Next.js's patched
 * history methods skip syncing `useSearchParams()` when `__NA` or `_N` flags are present;
 * Next.js internally copies `__PRIVATE_NEXTJS_INTERNALS_TREE` automatically.
 */
export function shallowPushUrl(url: string): void {
  if (typeof window === "undefined") return;
  window.history.pushState(null, "", url);
}

export function shallowReplaceUrl(url: string): void {
  if (typeof window === "undefined") return;
  window.history.replaceState(null, "", url);
}
