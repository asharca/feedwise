import { z } from "zod";
import type { ArticleScope } from "@/lib/db/queries/articles";
import { CONTENT_VIEWS } from "@/lib/db/schema-types";

const DAY_MS = 24 * 60 * 60 * 1000;
const RELATIVE_DAYS = { today: 1, "7d": 7, "30d": 30 } as const;

const scopeSchema = z.object({
  feedId: z.string().optional(),
  folderId: z.string().optional(),
  since: z
    .union([
      z
        .enum(["today", "7d", "30d"])
        .transform((t) => new Date(Date.now() - RELATIVE_DAYS[t] * DAY_MS)),
      z
        .string()
        .datetime()
        .transform((iso) => new Date(iso)),
    ])
    .optional(),
  search: z
    .string()
    .trim()
    .transform((s) => s || undefined)
    .optional(),
  view: z.enum(CONTENT_VIEWS).optional(),
});

/** Shared by the list and mark-all-read routes so both match the same articles. */
export function parseArticleScope(searchParams: URLSearchParams): ArticleScope {
  return scopeSchema.parse(Object.fromEntries(searchParams));
}
