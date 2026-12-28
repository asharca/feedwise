export const READ_PROGRESS_COMPLETE_THRESHOLD = 0.95;
export const READ_PROGRESS_MIN_THRESHOLD = 0.01;

/** Clamp progress into [0, 1] and round to 3 decimals to absorb Postgres float32 noise. */
export function normalizeReadProgress(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * 1000) / 1000;
}

export function isFinished(progress: number | null | undefined) {
  return normalizeReadProgress(progress) >= READ_PROGRESS_COMPLETE_THRESHOLD;
}

/** Explicit completion is independent of the automatic read-on-open flag. */
export function manualReadState(finished: boolean, progress: number | undefined) {
  if (finished) return { isRead: true, readProgress: 1 };
  return { isRead: false, readProgress: getResumeProgress(progress) };
}

/** Return the normalized ratio to restore on open, or 0 when unopened or >= 95% complete. */
export function getResumeProgress(savedProgress: number | null | undefined): number {
  const normalized = normalizeReadProgress(savedProgress);
  if (normalized < READ_PROGRESS_MIN_THRESHOLD || normalized >= READ_PROGRESS_COMPLETE_THRESHOLD) {
    return 0;
  }
  return normalized;
}

/** Return 1..94 when the article is mid-read, otherwise null. */
export function getInProgressPercent(progress: number | null | undefined): number | null {
  const resume = getResumeProgress(progress);
  if (resume === 0) return null;
  return Math.min(94, Math.max(1, Math.round(resume * 100)));
}

/** Compute normalized scroll progress safely across overscroll and short articles. */
export function calculateScrollProgress(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const max = scrollHeight - clientHeight;
  if (!Number.isFinite(max) || max <= 0) return 0;
  return normalizeReadProgress(scrollTop / max);
}
