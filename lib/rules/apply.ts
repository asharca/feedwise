import {
  claimHotEvents,
  enabledHotRules,
  newArticleSubjects,
  readHotEventSubjects,
  subscriberRules,
  writeArticleActions,
} from "@/lib/db/queries/rules";
import { enqueueFullText } from "@/lib/jobs/queues/fulltext";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { ruleEventsMessage } from "@/lib/hot/event-message";
import { compileEventRule } from "./evaluate";
import { notifyChannels, planArticles } from "./plan";

function readerUrl() {
  return `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/reader`;
}

export async function applyRulesToNewArticles(feedId: string, articleIds: string[]): Promise<void> {
  try {
    if (!articleIds.length) return;
    const rows = await subscriberRules(feedId);
    if (!rows.length) return;
    const items = await newArticleSubjects(feedId, articleIds);
    const plan = planArticles(
      rows.map(({ rule, folderId }) => ({ ...rule, folderId })),
      items,
      readerUrl(),
    );
    await writeArticleActions(plan.states, plan.tags);
    await Promise.all([
      ...plan.fullText.map((id) => enqueueFullText(id)),
      ...plan.jobs.map((job) => enqueueNotification(job)),
    ]);
  } catch (error) {
    console.error("[rules] article batch failed", feedId, error);
  }
}

/** Alert on events that match a rule and are hot enough, once per rule and event. */
export async function applyRulesToHotEvents(): Promise<void> {
  try {
    const rules = await enabledHotRules();
    if (!rules.length) return;
    const events = await readHotEventSubjects();
    for (const rule of rules) {
      try {
        const matches = compileEventRule(rule.conditions, rule.matchMode);
        const hits = events.filter(
          (event) => event.score >= rule.minHeat && matches(event.reports),
        );
        if (!hits.length) continue;
        const claimed = new Set(
          await claimHotEvents(
            rule.id,
            hits.map((event) => event.id),
          ),
        );
        const fresh = hits.filter((event) => claimed.has(event.id));
        if (!fresh.length) continue;
        const message = ruleEventsMessage(rule.name, fresh);
        await Promise.all(
          notifyChannels(rule.actions).map((channelId) =>
            enqueueNotification({ userId: rule.userId, channelId, message }),
          ),
        );
      } catch (error) {
        console.error("[rules] hot rule failed", rule.id, error);
      }
    }
  } catch (error) {
    console.error("[rules] hot events failed", error);
  }
}
