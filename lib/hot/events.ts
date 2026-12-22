import type { HotLang, HotRegion } from "./types";

export interface EventMember {
  id: string;
  title: string;
  rank: number;
  lang: HotLang;
  region: HotRegion;
  /** Position on this board means recency, not popularity. */
  chronological: boolean;
}

/**
 * Heat of an event: up to 10 per source, more the higher it ranks there, plus a
 * quarter for every further region. Boards' own heat values are not comparable
 * (one board's top entry has 7, another's 600,000), so they are not used.
 */
export function eventScore(members: EventMember[]): number {
  const coverage = members.reduce(
    (sum, member) => sum + (member.chronological ? 5 : ((31 - member.rank) / 30) * 10),
    0,
  );
  const regions = new Set(members.map((member) => member.region)).size;
  return Math.round(coverage * (1 + (regions - 1) * 0.25) * 10) / 10;
}

/**
 * Readers are Chinese-speaking, so prefer a headline they can read. Keep the
 * current one while it is still among the best candidates, or an event would
 * be renamed every time two boards swap places.
 */
export function eventTitle(members: EventMember[], current?: string): string {
  const readable = (lang: HotLang) => members.filter((member) => member.lang === lang);
  const candidates = [readable("zh"), readable("en"), members].find((group) => group.length > 0)!;
  return (candidates.find((member) => member.title === current) ?? candidates[0]).title;
}

/**
 * Which known event each cluster continues, or null for a new one. Clusters
 * are recomputed from scratch, so the entries they share are what carries an
 * event's identity over. The largest overlap wins and an event continues once.
 */
export function matchEvents(
  clusters: Array<Array<{ id: string }>>,
  eventOfItem: ReadonlyMap<string, string>,
): Array<string | null> {
  const overlaps = clusters.flatMap((cluster, index) => {
    const shared = new Map<string, number>();
    for (const { id } of cluster) {
      const eventId = eventOfItem.get(id);
      if (eventId) shared.set(eventId, (shared.get(eventId) ?? 0) + 1);
    }
    return Array.from(shared, ([eventId, count]) => ({ index, eventId, count }));
  });
  overlaps.sort(
    (a, b) => b.count - a.count || a.index - b.index || a.eventId.localeCompare(b.eventId),
  );
  const result = clusters.map((): string | null => null);
  const taken = new Set<string>();
  for (const { index, eventId } of overlaps) {
    if (result[index] || taken.has(eventId)) continue;
    result[index] = eventId;
    taken.add(eventId);
  }
  return result;
}
