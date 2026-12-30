import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { getHotSource } from "@/lib/hot/sources";

export type RadarActivity = {
  title: string;
  kind: "read" | "star" | "visit" | "follow";
  recent: boolean;
  weight: number;
};

const MIN_MEAN_SAMPLES = 16;

/** Keep a deduplicated sample from each week and signal, even for readers with very busy feeds. */
export async function radarActivity(userId: string, since: Date, recent: Date, now: Date) {
  // Same batch, dwell and ingestion checks as readTitles. A star doesn't require a
  // read, and user_articles only records the last state change for those rows.
  const { rows } = await db.execute<RadarActivity>(sql`
    with states as (
      select article_id, read_at, updated_at, is_starred, read_progress,
        count(*) over (partition by read_at) as batch,
        lead(read_at) over (order by read_at) - read_at as dwell
      from user_articles
      where user_id = ${userId} and is_hidden is not true and (
        read_at between ${since} and ${now}
        or (is_starred and updated_at between ${since} and ${now})
      )
    ), activity as (
      select a.title, case when s.is_starred then 'star' else 'read' end as kind,
        case when s.is_starred then s.updated_at else s.read_at end as seen,
        case when s.is_starred then 3 when s.read_progress > 0 then 2 else 1 end as weight
      from states s join articles a on a.id = s.article_id
      where a.title <> '' and (
        s.is_starred or s.read_progress > 0 or (
          s.batch = 1 and (s.dwell is null or s.dwell >= interval '5 seconds')
          and s.read_at > a.created_at + interval '1 minute'
        )
      )
      union all
      select title, 'visit', last_visited_at, 2 from browse_history
      where user_id = ${userId} and kind = 'hotEvent' and last_visited_at between ${since} and ${now}
      union all
      select e.title, 'follow', f.created_at, 3 from hot_event_follows f
      join hot_events e on e.id = f.event_id
      where f.user_id = ${userId} and f.created_at between ${since} and ${now}
    ), dedup as (
      select distinct on (lower(trim(title))) title, kind, seen, weight
      from activity
      order by lower(trim(title)), weight desc, seen desc
    ), sampled as (
      select *, row_number() over (
        partition by kind, date_trunc('week', seen)
        order by weight desc, seen desc, title
      ) as position from dedup
    )
    select title, kind, seen >= ${recent} as recent, weight from sampled
    where position <= 16 order by position, weight desc, seen desc, title`);
  return rows;
}

/**
 * Per-language mean of E5 board vectors (with `""` as the global fallback),
 * sampled equally per board so cross-lingual comparisons don't suffer language bias.
 */
export async function radarVectorMeans(since: Date): Promise<Record<string, number[]> | null> {
  const { rows } = await db.execute<{ source_key: string; embedding: number[] }>(sql`
    select s.key as source_key, sample.embedding from hot_sources s
    cross join lateral (
      select embedding from hot_items where source_key = s.key
        and last_seen_at >= ${since} and embedding is not null
      order by last_seen_at desc limit 4
    ) sample`);
  const groups = new Map<string, number[][]>([["", []]]);
  for (const { source_key: sourceKey, embedding } of rows) {
    if (!embedding?.length) continue;
    groups.get("")!.push(embedding);
    const lang = getHotSource(sourceKey)?.lang;
    if (!lang) continue;
    const group = groups.get(lang);
    if (group) group.push(embedding);
    else groups.set(lang, [embedding]);
  }
  const means: Record<string, number[]> = {};
  for (const [lang, vectors] of groups) {
    if (vectors.length < MIN_MEAN_SAMPLES) continue;
    const mean = Array.from<number>({ length: vectors[0].length }).fill(0);
    for (const vector of vectors) {
      if (vector.length !== mean.length) continue;
      for (let i = 0; i < mean.length; i++) mean[i] += vector[i] / vectors.length;
    }
    means[lang] = mean;
  }
  return Object.keys(means).length ? means : null;
}
