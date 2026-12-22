"use client";

import { useEffect } from "react";
import type { BrowseKind } from "@/lib/db/schema-types";
import { apiFetch } from "@/lib/query/api";

/** Note that the user opened a page, for the rules derived from history. */
export function useRecordVisit(kind: BrowseKind, key: string | null | undefined) {
  useEffect(() => {
    if (!key) return;
    // Best effort: losing a visit must not disturb the page.
    void apiFetch("/api/browse-history", { method: "POST", json: { kind, key } }).catch(() => {});
  }, [kind, key]);
}
