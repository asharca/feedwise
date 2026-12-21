"use client";

import { useSyncExternalStore, type CSSProperties } from "react";

export type ReaderFontSize = "sm" | "md" | "lg" | "xl";
export type ReaderLineHeight = "compact" | "normal" | "relaxed";
export type ReaderMaxWidth = "narrow" | "normal" | "wide";
export type ReaderFontFamily = "sans" | "serif";

export interface ReaderTypographyPreferences {
  fontSize: ReaderFontSize;
  lineHeight: ReaderLineHeight;
  maxWidth: ReaderMaxWidth;
  fontFamily: ReaderFontFamily;
}

export const READER_TYPOGRAPHY_KEY = "feedwise:reader-typography";
const READER_TYPOGRAPHY_EVENT = "feedwise:reader-typography-change";

export const DEFAULT_READER_TYPOGRAPHY: ReaderTypographyPreferences = {
  fontSize: "md",
  lineHeight: "normal",
  maxWidth: "normal",
  fontFamily: "sans",
};

const FONT_SIZE_MAP: Record<ReaderFontSize, string> = {
  sm: "15px",
  md: "16px",
  lg: "18px",
  xl: "20px",
};

const LINE_HEIGHT_MAP: Record<ReaderLineHeight, string> = {
  compact: "1.65",
  normal: "1.82",
  relaxed: "2.05",
};

const MAX_WIDTH_MAP: Record<ReaderMaxWidth, string> = {
  narrow: "38rem",
  normal: "44rem",
  wide: "54rem",
};

const FONT_FAMILY_MAP: Record<ReaderFontFamily, string> = {
  sans: "var(--font-sans)",
  serif:
    '"Songti SC", "Source Han Serif SC", "Noto Serif CJK SC", Georgia, "Times New Roman", serif',
};

const VALID_FONT_SIZES = new Set<ReaderFontSize>(["sm", "md", "lg", "xl"]);
const VALID_LINE_HEIGHTS = new Set<ReaderLineHeight>(["compact", "normal", "relaxed"]);
const VALID_MAX_WIDTHS = new Set<ReaderMaxWidth>(["narrow", "normal", "wide"]);
const VALID_FONT_FAMILIES = new Set<ReaderFontFamily>(["sans", "serif"]);

let cachedRaw: string | null = null;
let cachedPrefs: ReaderTypographyPreferences = DEFAULT_READER_TYPOGRAPHY;

function parseTypography(raw: string | null): ReaderTypographyPreferences {
  if (!raw) return DEFAULT_READER_TYPOGRAPHY;
  try {
    const parsed = JSON.parse(raw) as Partial<ReaderTypographyPreferences>;
    return {
      fontSize:
        parsed.fontSize && VALID_FONT_SIZES.has(parsed.fontSize)
          ? parsed.fontSize
          : DEFAULT_READER_TYPOGRAPHY.fontSize,
      lineHeight:
        parsed.lineHeight && VALID_LINE_HEIGHTS.has(parsed.lineHeight)
          ? parsed.lineHeight
          : DEFAULT_READER_TYPOGRAPHY.lineHeight,
      maxWidth:
        parsed.maxWidth && VALID_MAX_WIDTHS.has(parsed.maxWidth)
          ? parsed.maxWidth
          : DEFAULT_READER_TYPOGRAPHY.maxWidth,
      fontFamily:
        parsed.fontFamily && VALID_FONT_FAMILIES.has(parsed.fontFamily)
          ? parsed.fontFamily
          : DEFAULT_READER_TYPOGRAPHY.fontFamily,
    };
  } catch {
    return DEFAULT_READER_TYPOGRAPHY;
  }
}

function subscribeTypography(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(READER_TYPOGRAPHY_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(READER_TYPOGRAPHY_EVENT, onChange);
  };
}

function getTypographySnapshot(): ReaderTypographyPreferences {
  try {
    const raw = localStorage.getItem(READER_TYPOGRAPHY_KEY);
    if (raw === cachedRaw) return cachedPrefs;
    cachedRaw = raw;
    cachedPrefs = parseTypography(raw);
    return cachedPrefs;
  } catch {
    return DEFAULT_READER_TYPOGRAPHY;
  }
}

function getServerSnapshot(): ReaderTypographyPreferences {
  return DEFAULT_READER_TYPOGRAPHY;
}

export function isDefaultReaderTypography(prefs: ReaderTypographyPreferences): boolean {
  return (
    prefs.fontSize === DEFAULT_READER_TYPOGRAPHY.fontSize &&
    prefs.lineHeight === DEFAULT_READER_TYPOGRAPHY.lineHeight &&
    prefs.maxWidth === DEFAULT_READER_TYPOGRAPHY.maxWidth &&
    prefs.fontFamily === DEFAULT_READER_TYPOGRAPHY.fontFamily
  );
}

export function readerTypographyStyle(prefs: ReaderTypographyPreferences): CSSProperties {
  return {
    maxWidth: MAX_WIDTH_MAP[prefs.maxWidth],
    "--reader-font-size": FONT_SIZE_MAP[prefs.fontSize],
    "--reader-line-height": LINE_HEIGHT_MAP[prefs.lineHeight],
    "--reader-font-family": FONT_FAMILY_MAP[prefs.fontFamily],
  } as CSSProperties;
}

function writeTypography(next: ReaderTypographyPreferences) {
  const serialized = JSON.stringify(next);
  cachedRaw = serialized;
  cachedPrefs = next;
  try {
    localStorage.setItem(READER_TYPOGRAPHY_KEY, serialized);
  } catch {
    // Keep updated in-memory snapshot even if storage is unavailable.
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(READER_TYPOGRAPHY_EVENT));
  }
}

export function useReaderTypography() {
  const prefs = useSyncExternalStore(subscribeTypography, getTypographySnapshot, getServerSnapshot);

  const patchPrefs = (patch: Partial<ReaderTypographyPreferences>) => {
    const current = getTypographySnapshot();
    writeTypography({ ...current, ...patch });
  };

  const resetPrefs = () => {
    writeTypography(DEFAULT_READER_TYPOGRAPHY);
  };

  return [prefs, patchPrefs, resetPrefs] as const;
}
