import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

export type RadarActivity = {
  title: string;
  kind: "read" | "star" | "visit" | "follow";
  recent: boolean;
  weight: number;
};

/** Keep a sample from each week and signal, even for readers with very busy feeds. */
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
    ), sampled as (
      select *, row_number() over (
        partition by kind, date_trunc('week', seen)
        order by weight desc, seen desc, title
      ) as position from activity
    )
    select title, kind, seen >= ${recent} as recent, weight from sampled
    where position <= 16 order by position, weight desc, seen desc, title`);
  return rows;
}

/** The common component of E5 vectors, with equal sampling limits per board. */
export async function radarVectorMean(since: Date): Promise<number[] | null> {
  const { rows } = await db.execute<{ value: number }>(sql`
    select avg(component) as value from hot_sources s
    cross join lateral (
      select embedding from hot_items where source_key = s.key
        and last_seen_at >= ${since} and embedding is not null
      order by last_seen_at desc limit 4
    ) sample
    cross join lateral unnest(sample.embedding) with ordinality as features(component, dimension)
    group by dimension having count(*) >= 16 order by dimension`);
  return rows.length ? rows.map(({ value }) => value) : null;
}
