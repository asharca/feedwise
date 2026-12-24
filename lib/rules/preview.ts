import {
  previewArticles,
  readHotEventSubjects,
  readStandaloneSubjects,
} from "@/lib/db/queries/rules";
import { eventSummary } from "@/lib/hot/event-message";
import { compileRule, type RuleSubject } from "./evaluate";
import { compileHotRule, standaloneSources } from "./hot";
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
    const test = compileHotRule(input);
    const [events, entries] = await Promise.all([
      readHotEventSubjects(),
      readStandaloneSubjects(standaloneSources(input.conditions)),
    ]);
    for (const event of [...events, ...entries]) {
      if (!test(event)) continue;
      matches.push({
        id: event.id,
        title: event.title,
        source: eventSummary(event),
        url: "entry" in event ? event.entry.url : `/hot/events/${event.id}`,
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
