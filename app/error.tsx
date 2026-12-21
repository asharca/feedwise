"use client";

import { useEffect } from "react";
import { ArrowLeft, CircleAlert, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/motion/button";
import { isChunkLoadError, tryAutoReloadOnChunkError } from "@/lib/reader/chunk-error";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkLoadError(error);

  useEffect(() => {
    tryAutoReloadOnChunkError(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-12 text-center">
      <div className="flex max-w-md flex-col items-center gap-4">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <CircleAlert className="size-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground">页面加载失败</h1>
          <p className="text-sm text-muted-foreground">
            {chunkError
              ? "检测到页面资源已更新，正在尝试重新加载。若仍未恢复，请手动刷新页面。"
              : "页面遇到意外错误，你可以尝试重新加载或返回上一页。"}
          </p>
          {error.digest && (
            <p className="pt-1 font-mono text-[11px] text-muted-foreground/70">
              错误编号：{error.digest}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Button type="button" size="sm" onClick={() => window.location.reload()}>
            <RefreshCw className="size-4" />
            重新加载
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={reset}>
            <RotateCcw className="size-4" />
            重试
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => window.history.back()}>
            <ArrowLeft className="size-4" />
            返回上一页
          </Button>
        </div>
      </div>
    </main>
  );
}
