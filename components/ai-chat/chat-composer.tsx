"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";

const MAX_HEIGHT = 160;

export function ChatComposer({
  busy,
  canStop,
  focusKey,
  onSend,
  onStop,
}: {
  busy: boolean;
  canStop: boolean;
  /** Changing it moves the focus here. */
  focusKey: string;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [focusKey]);

  useLayoutEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`;
  }, [input]);

  function submit() {
    if (busy || !input.trim()) return;
    onSend(input);
    setInput("");
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="px-4 pt-2 pb-4 sm:px-6"
    >
      <div className="mx-auto flex max-w-2xl items-end gap-2 rounded-2xl border border-border bg-background py-2 pr-2 pl-4 transition-colors focus-within:border-ring">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          aria-label="消息"
          placeholder="问问你的订阅，或让我添加新的源"
          rows={1}
          maxLength={20_000}
          enterKeyHint="send"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          className="min-h-8 flex-1 resize-none bg-transparent py-1 text-base leading-6 outline-none placeholder:text-muted-foreground sm:text-sm sm:leading-6"
        />
        {canStop ? (
          <button
            type="button"
            aria-label="停止生成"
            onClick={onStop}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition-opacity hover:opacity-90"
          >
            <Square className="size-3 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            aria-label="发送消息"
            disabled={busy || !input.trim()}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp className="size-4" />
          </button>
        )}
      </div>
    </form>
  );
}
