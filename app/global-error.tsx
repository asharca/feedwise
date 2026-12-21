"use client";

import { useEffect } from "react";
import { isChunkLoadError, tryAutoReloadOnChunkError } from "@/lib/reader/chunk-error";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkLoadError(error);

  useEffect(() => {
    tryAutoReloadOnChunkError(error);
  }, [error]);

  return (
    <html lang="zh-CN">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
          backgroundColor: "#0a0a0a",
          color: "#fafafa",
          padding: "24px",
        }}
      >
        <main
          style={{
            maxWidth: "420px",
            width: "100%",
            textAlign: "center",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "16px",
            padding: "32px 24px",
            backgroundColor: "rgba(255,255,255,0.03)",
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 600 }}>页面加载失败</h1>
          <p
            style={{
              margin: "0 0 20px",
              fontSize: "14px",
              lineHeight: 1.6,
              color: "rgba(250,250,250,0.7)",
            }}
          >
            {chunkError
              ? "检测到应用版本已更新，请重新加载页面以获取最新资源。"
              : "页面发生意外错误，请重新加载或返回上一页。"}
          </p>
          {error.digest && (
            <p
              style={{
                margin: "0 0 20px",
                fontSize: "11px",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                color: "rgba(250,250,250,0.45)",
              }}
            >
              错误编号：{error.digest}
            </p>
          )}
          <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "none",
                backgroundColor: "#fafafa",
                color: "#0a0a0a",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              重新加载
            </button>
            <button
              type="button"
              onClick={() => window.history.back()}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "1px solid rgba(255,255,255,0.18)",
                backgroundColor: "transparent",
                color: "#fafafa",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              返回
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
