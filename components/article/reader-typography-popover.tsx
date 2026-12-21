"use client";

import { RotateCcw, Type } from "lucide-react";
import {
  isDefaultReaderTypography,
  useReaderTypography,
  type ReaderFontFamily,
  type ReaderFontSize,
  type ReaderLineHeight,
  type ReaderMaxWidth,
} from "@/lib/reader/typography";
import {
  MorphPopover,
  MorphPopoverContent,
  MorphPopoverTrigger,
} from "@/components/motion/popover-morph";
import { Button } from "@/components/motion/button";
import { Segmented, type SegmentedOption } from "@/components/ui/segmented";

export const READER_FONT_SIZE_OPTIONS: SegmentedOption<ReaderFontSize>[] = [
  { value: "sm", label: "小" },
  { value: "md", label: "标准" },
  { value: "lg", label: "大" },
  { value: "xl", label: "特大" },
];

export const READER_LINE_HEIGHT_OPTIONS: SegmentedOption<ReaderLineHeight>[] = [
  { value: "compact", label: "紧凑" },
  { value: "normal", label: "标准" },
  { value: "relaxed", label: "宽松" },
];

export const READER_MAX_WIDTH_OPTIONS: SegmentedOption<ReaderMaxWidth>[] = [
  { value: "narrow", label: "窄" },
  { value: "normal", label: "标准" },
  { value: "wide", label: "宽" },
];

export const READER_FONT_FAMILY_OPTIONS: SegmentedOption<ReaderFontFamily>[] = [
  { value: "sans", label: "无衬线" },
  { value: "serif", label: "衬线" },
];

export function ReaderTypographyPopover() {
  const [prefs, patchPrefs, resetPrefs] = useReaderTypography();
  const isDefault = isDefaultReaderTypography(prefs);

  return (
    <MorphPopover>
      <MorphPopoverTrigger>
        <Button
          variant="ghost"
          size="icon"
          title="阅读排版"
          aria-label="阅读排版"
          className="max-md:size-11"
        >
          <Type className="size-4 text-muted-foreground" />
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent align="end" className="w-72 space-y-3 p-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-foreground">阅读排版</span>
          {!isDefault && (
            <button
              type="button"
              onClick={resetPrefs}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="size-3" />
              恢复默认
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] text-muted-foreground">字号</div>
          <Segmented
            value={prefs.fontSize}
            options={READER_FONT_SIZE_OPTIONS}
            onChange={(fontSize) => patchPrefs({ fontSize })}
            aria-label="正文字号"
            className="w-full"
          />
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] text-muted-foreground">行距</div>
          <Segmented
            value={prefs.lineHeight}
            options={READER_LINE_HEIGHT_OPTIONS}
            onChange={(lineHeight) => patchPrefs({ lineHeight })}
            aria-label="正文行距"
            className="w-full"
          />
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] text-muted-foreground">页宽</div>
          <Segmented
            value={prefs.maxWidth}
            options={READER_MAX_WIDTH_OPTIONS}
            onChange={(maxWidth) => patchPrefs({ maxWidth })}
            aria-label="阅读页宽"
            className="w-full"
          />
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] text-muted-foreground">字体</div>
          <Segmented
            value={prefs.fontFamily}
            options={READER_FONT_FAMILY_OPTIONS}
            onChange={(fontFamily) => patchPrefs({ fontFamily })}
            aria-label="正文字体"
            className="w-full"
          />
        </div>
      </MorphPopoverContent>
    </MorphPopover>
  );
}
