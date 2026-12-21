"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

interface Props {
  hasActive: boolean;
  list: React.ReactNode;
  reader: React.ReactNode;
  className?: string;
}

const spring = { type: "spring" as const, duration: 0.3, bounce: 0 };

const LIST_WIDTH_KEY = "feedwise:list-pane-width";
const DEFAULT_LIST_WIDTH = 360;
const MIN_LIST_WIDTH = 280;
const MAX_LIST_WIDTH = 560;

function clampWidth(value: number): number {
  return Math.max(MIN_LIST_WIDTH, Math.min(MAX_LIST_WIDTH, Math.round(value)));
}

function readStoredListWidth(): number {
  try {
    const raw = Number(localStorage.getItem(LIST_WIDTH_KEY));
    return Number.isFinite(raw) && raw > 0 ? clampWidth(raw) : DEFAULT_LIST_WIDTH;
  } catch {
    return DEFAULT_LIST_WIDTH;
  }
}

/**
 * Shared layout for "list + reader" pages (reader main, history).
 * Supports responsive split at `lg` (1024px+) and a draggable list width divider.
 */
export function ListReaderShell({ hasActive, list, reader, className }: Props) {
  const [listWidth, setListWidth] = useState(DEFAULT_LIST_WIDTH);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; width: number } | null>(null);

  useEffect(() => {
    setListWidth(readStoredListWidth());
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const next = clampWidth(start.width + (event.clientX - start.x));
      setListWidth(next);
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      dragStartRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isDragging]);

  useEffect(() => {
    if (isDragging) return;
    try {
      localStorage.setItem(LIST_WIDTH_KEY, String(listWidth));
    } catch {
      // Ignore unavailable storage.
    }
  }, [isDragging, listWidth]);

  function handleResizeStart(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    dragStartRef.current = { x: event.clientX, width: listWidth };
    setIsDragging(true);
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-1 overflow-hidden", className)}>
      <motion.div
        initial={false}
        animate={{ width: hasActive ? listWidth : "100%" }}
        transition={isDragging ? { duration: 0 } : spring}
        className={cn(
          "h-full min-w-0 shrink-0 overflow-hidden border-r border-border",
          hasActive ? "hidden lg:block" : "block",
        )}
      >
        {list}
      </motion.div>

      {hasActive && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整列表宽度"
          title="拖拽调整列表宽度，双击恢复默认"
          onPointerDown={handleResizeStart}
          onDoubleClick={() => setListWidth(DEFAULT_LIST_WIDTH)}
          className={cn(
            "z-20 -mx-0.5 hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center transition-colors hover:bg-primary/25 active:bg-primary/40 lg:flex",
            isDragging && "bg-primary/40",
          )}
        />
      )}

      <AnimatePresence initial={false}>
        {hasActive && (
          <motion.div
            key="reader"
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={spring}
            className="h-full min-h-0 min-w-0 flex-1 overflow-hidden"
          >
            {reader}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
