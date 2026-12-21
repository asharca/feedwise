"use client";

import { useEffect } from "react";
import { shouldRegisterServiceWorker } from "@/lib/push/client";
import { tryAutoReloadOnChunkError } from "@/lib/reader/chunk-error";

/**
 * Registers /sw.js once in production (or in development when NEXT_PUBLIC_ENABLE_SW_DEV=1)
 * and guards against stale-deployment chunk load failures with a loop-safe auto-reload.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      tryAutoReloadOnChunkError(event.reason);
    };
    const handleWindowError = (event: ErrorEvent) => {
      const target = event.target as HTMLElement | null;
      const assetUrl =
        target instanceof HTMLScriptElement
          ? target.src
          : target instanceof HTMLLinkElement
            ? target.href
            : "";
      const candidate =
        event.error ??
        (assetUrl && assetUrl.includes("/_next/static/")
          ? `Failed to load script ${assetUrl}`
          : event.message);
      tryAutoReloadOnChunkError(candidate);
    };

    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    window.addEventListener("error", handleWindowError, true);

    if (
      shouldRegisterServiceWorker({
        nodeEnv: process.env.NODE_ENV,
        enableDevSw: process.env.NEXT_PUBLIC_ENABLE_SW_DEV,
      }) &&
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator
    ) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Non-fatal: SW registration may be blocked in private/insecure contexts.
        });
    }

    return () => {
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
      window.removeEventListener("error", handleWindowError, true);
    };
  }, []);

  return null;
}
