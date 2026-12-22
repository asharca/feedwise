import { previewArticles, readHotEventSubjects } from "@/lib/db/queries/rules";
import { eventSummary } from "@/lib/hot/event-message";
import { compileEventRule, compileRule, type RuleSubject } from "./evaluate";
import type { RuleInput } from "./validation";

export async function previewRule(
  userId: string,
  input: Pick<RuleInput, "scope" | "matchMode" | "conditions" | "minHeat">,
) {
  const matches: Array<{
    id: string;
    title: string;
    source: string;
    url: string | null;
    at: string | null;
  }> = [];
  if (!input.conditions.length) return { matches };
  if (input.scope === "hot") {
    const test = compileEventRule(input.conditions, input.matchMode);
    for (const event of await readHotEventSubjects()) {
      if (event.score < input.minHeat || !test(event.reports)) continue;
      matches.push({
        id: event.id,
        title: event.title,
        source: eventSummary(event),
        url: `/hot/events/${event.id}`,
        at: event.lastSeenAt.toISOString(),
      });
      if (matches.length === 20) break;
    }
    return { matches };
  }
  const test = compileRule(input.conditions, input.matchMode);
  const collect = (
    rows: Array<
      RuleSubject & { id: string; title: string; url: string | null; at: Date; source: string }
    >,
  ) => {
    for (const item of rows) {
      if (!test(item)) continue;
      const { id, title, url, at, source } = item;
      matches.push({ id, title, url, source, at: at.toISOString() });
      if (matches.length === 20) break;
    }
  };
  const since = new Date(Date.now() - 7 * 86400_000);
  const pageSize = 256;
  for (let offset = 0; matches.length < 20; offset += pageSize) {
    const rows = await previewArticles(userId, since, offset, pageSize);
    collect(rows);
    if (rows.length < pageSize) break;
  }
  return { matches };
}
