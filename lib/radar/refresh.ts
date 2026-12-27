import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import { getUserLlmConfig } from "@/lib/digest/llm-config";
import { knownReports, subscribedFeeds } from "@/lib/db/queries/radar-candidates";
import { publishRadar, readRadar, readRadarRule } from "@/lib/db/queries/radar";
import { readFollows } from "@/lib/db/queries/hot-events";
import { listChannels } from "@/lib/db/queries/notification-channels";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { analyze } from "./analyze";
import { articleCandidates, boardCandidates, embedLeads } from "./candidates";
import { planDispatch, radarMessage } from "./delivery";
import { discover, recommendSources } from "./discover";
import { buildProfile } from "./profile";
import { combine, rankStories } from "./rank";
import { DAY, HOUR } from "./state";

export async function refreshRadar(userId: string, now = new Date()) {
  const rule = await readRadarRule(userId);
  if (!rule) return;
  const { settings, state, revision } = await readRadar(userId);
  state.dismissed = state.dismissed.filter((item) => +now - item.at < 14 * DAY);
  state.history = state.history.filter((batch) => +now - batch.at < 14 * DAY);
  state.attempts = state.attempts.filter((at) => +now - at < DAY);
  const keywords = rule.interests.map((term) => term.label);
  const stamp = JSON.stringify([settings.topics, keywords, rule.excluded]);
  if (state.profile?.stamp !== stamp || +now - state.profile.at >= DAY) {
    const value = await buildProfile(userId, settings.topics, keywords, rule.excluded, now);
    state.profile = { stamp, value, at: +now };
  }
  const [boards, articles, known, follows] = await Promise.all([
    boardCandidates(now),
    articleCandidates(userId, now),
    knownReports(userId, new Date(+now - 2 * DAY)),
    readFollows(userId),
  ]);
  const refreshSources =
    settings.search && (!state.discovery || +now - state.discovery.at >= 6 * HOUR);
  if (refreshSources) {
    const results = settings.topics.length ? await discover(settings.topics, now) : [];
    state.discovery = {
      at: +now,
      results: results.map(({ createdAt, ...item }) => ({
        ...item,
        createdAt: createdAt.toISOString(),
      })),
      sources: [],
    };
  }
  const search = settings.search
    ? (state.discovery?.results.map((item) => ({ ...item, createdAt: new Date(item.createdAt) })) ??
      [])
    : [];
  const candidates = combine([...boards, ...articles, ...search]);
  if (state.profile.value.directions.length) await embedLeads(candidates);
  const alreadyRead = new Set([
    ...known.urls.map(canonicalizeUrl),
    ...known.events.map((id) => `event:${id}`),
  ]);
  const ranked = rankStories(
    candidates,
    state.profile.value,
    state,
    alreadyRead,
    rule.minHeat,
    now,
  );
  if (refreshSources && state.discovery) {
    const subscribed = await subscribedFeeds(userId);
    const reports = ranked
      .filter(({ story }) => !story.card.reduced)
      .slice(0, 10)
      .flatMap(({ story }) => story.card.reports);
    state.discovery.sources = await recommendSources(
      reports,
      subscribed.map((row) => row.url),
    );
  }
  const followed = new Set(
    follows.filter((row) => row.channelIds.length).map((row) => `event:${row.eventId}`),
  );
  const config = settings.ai ? await getUserLlmConfig(userId) : null;
  let budget = Math.min(2, 8 - state.attempts.length);
  for (const { story, candidate } of ranked) {
    const { card } = story;
    if (followed.has(card.key)) story.silent = true;
    if (!config) {
      card.insight = null;
      delete story.analyzed;
      delete story.previous;
      continue;
    }
    if (
      budget > 0 &&
      story.relevance >= 70 &&
      story.score >= 65 &&
      !card.reduced &&
      !card.opened &&
      !card.insight &&
      (!story.attempted || +now - story.attempted >= 6 * HOUR)
    ) {
      const previous = story.previous ?? null;
      budget--;
      story.attempted = +now;
      state.attempts.push(+now);
      card.insight = await analyze(
        { ...candidate, reports: card.reports },
        card.topic,
        previous,
        config,
      );
      if (card.insight) {
        story.analyzed = story.version;
        story.compared = previous !== null;
        delete story.previous;
      }
    }
    if (card.insight) {
      story.score += Math.round((card.insight.importance - 60) / 3);
      if (card.insight.importance < 55) story.silent = true;
    }
  }
  state.stories = ranked.map(({ story }) => story).sort((a, b) => b.score - a.score);
  const channels =
    rule.channelIds.length && settings.dailyLimit
      ? (await listChannels(userId)).filter(
          (channel) => channel.enabled && rule.channelIds.includes(channel.id),
        )
      : [];
  const batch = channels.length ? planDispatch(settings, state, now) : null;
  if (batch) state.history.push(batch);
  if (!(await publishRadar(userId, revision, state)) || !batch) return;
  const message = radarMessage(batch, state.stories);
  await Promise.all(
    channels.map(({ id }) =>
      enqueueNotification({ userId, channelId: id, message, radarBatch: batch.id }),
    ),
  );
}
