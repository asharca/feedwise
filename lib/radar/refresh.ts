import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import { getUserLlmConfig } from "@/lib/digest/llm-config";
import { knownReports, subscribedFeeds } from "@/lib/db/queries/radar-candidates";
import { publishRadar, readRadar, readRadarRule } from "@/lib/db/queries/radar";
import { readFollows } from "@/lib/db/queries/hot-events";
import { listChannels } from "@/lib/db/queries/notification-channels";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { enqueueRadar } from "@/lib/jobs/queues/radar";
import { analyze } from "./analyze";
import { articleCandidates, boardCandidates, embedLeads } from "./candidates";
import { planDispatch, radarMessage } from "./delivery";
import { discover, recommendSources } from "./discover";
import { findRadarHistory } from "./history";
import { buildProfile } from "./profile";
import { combine, rankStories } from "./rank";
import { DAY, HOUR } from "./state";

export async function refreshRadar(userId: string, now = new Date()) {
  const rule = await readRadarRule(userId);
  if (!rule) return;
  const { settings, state, revision } = await readRadar(userId);
  state.history = state.history.filter((batch) => +now - batch.at < 14 * DAY);
  state.attempts = state.attempts.filter((at) => +now - at < DAY);
  const keywords = rule.interests.map((term) => term.label);
  const stamp = JSON.stringify([2, settings.topics, keywords, rule.excluded]);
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
  const ranked = rankStories(candidates, state.profile.value, state, alreadyRead, now);
  const followed = new Set(follows.map((row) => "event:" + row.eventId));
  for (const { story } of ranked) if (followed.has(story.card.key)) story.silent = true;
  state.stories = ranked.map(({ story }) => story);
  const channels = rule.channelIds.length
    ? (await listChannels(userId)).filter(
        (channel) => channel.enabled && rule.channelIds.includes(channel.id),
      )
    : [];
  const batches = channels.length ? planDispatch(state, now) : [];
  state.history.push(...batches);
  if (!(await publishRadar(userId, revision, state))) return;
  await Promise.all(
    batches.flatMap((batch) => {
      const message = radarMessage(batch);
      return channels.map(({ id }) =>
        enqueueNotification({ userId, channelId: id, message, radarBatch: batch.id }),
      );
    }),
  );
  if (!settings.ai && !refreshSources) return;
  const config = settings.ai ? await getUserLlmConfig(userId) : null;
  let changed = false;
  let budget = Math.min(2, 8 - state.attempts.length);
  for (const { story, candidate } of ranked) {
    const { card } = story;
    if (!config) {
      if (card.insight) changed = true;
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
      changed = true;
      story.attempted = +now;
      state.attempts.push(+now);
      const enrichedCandidate = { ...candidate, reports: card.reports };
      const history = await findRadarHistory(enrichedCandidate, state, now);
      card.insight = await analyze(enrichedCandidate, card.topic, previous, config, { history });
      if (card.insight) {
        story.analyzed = story.version;
        story.compared = previous !== null;
        delete story.previous;
      }
    }
    if (card.insight) {
      story.score += Math.round((card.insight.importance - 60) / 3);
    }
  }
  if (refreshSources) {
    const results = settings.topics.length ? await discover(settings.topics, now) : [];
    const subscribed = await subscribedFeeds(userId);
    const reports = ranked
      .filter(({ story }) => !story.card.reduced)
      .slice(0, 10)
      .flatMap(({ story }) => story.card.reports);
    state.discovery = {
      at: +now,
      results: results.map(({ createdAt, ...item }) => ({
        ...item,
        createdAt: createdAt.toISOString(),
      })),
      sources: await recommendSources(
        reports,
        subscribed.map((row) => row.url),
      ),
    };
    changed = true;
  }
  if (!changed) return;
  state.stories.sort((a, b) => b.score - a.score);
  if (
    (await publishRadar(userId, revision + 1, state)) &&
    refreshSources &&
    state.discovery?.results.length
  ) {
    await enqueueRadar([userId]);
  }
}
