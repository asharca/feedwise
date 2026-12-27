import type { Profile } from "./profile";
import type { Candidate, Insight, RadarCard, RadarFeed, Recommendation } from "./types";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export interface Story {
  card: RadarCard;
  relevance: number;
  score: number;
  published: number;
  // Stable across rank fluctuations and paraphrased repeats.
  version: string;
  attempted?: number;
  analyzed?: string;
  previous?: Insight;
  compared?: boolean;
  seen: string[];
  silent: boolean;
}
export interface Dispatch {
  id: string;
  at: number;
  slot: "morning" | "evening" | "instant";
  items: Array<{ key: string; topic: string; version: string; opened: boolean; seen: string[] }>;
  cards?: RadarCard[];
}
export interface RadarState {
  profile?: { stamp: string; at: number; value: Profile };
  discovery?: {
    at: number;
    results: Array<Omit<Candidate, "createdAt"> & { createdAt: string }>;
    sources: Recommendation[];
  };
  stories: Story[];
  dismissed: Array<{ key: string; seen: string[]; at: number }>;
  reduced: string[];
  history: Dispatch[];
  attempts: number[];
}
export function initialState(): RadarState {
  return { stories: [], dismissed: [], reduced: [], history: [], attempts: [] };
}

export function publicFeed(state: RadarState, search: boolean): RadarFeed {
  return {
    cards: state.stories.map(({ card }) => card),
    recommendations: search ? (state.discovery?.sources ?? []) : [],
  };
}

export function edition(state: RadarState, id: string, now: number): RadarFeed | null {
  const batch = state.history.find((item) => item.id === id && now - item.at < 14 * DAY);
  if (!batch?.cards) return null;
  const cards = batch.cards
    .filter((card) => !state.dismissed.some((item) => item.key === card.key))
    .map((card) => ({
      ...card,
      opened: batch.items.some((item) => item.key === card.key && item.opened),
      reduced: state.reduced.includes(card.topic),
    }));
  return { cards, recommendations: [] };
}

export type Feedback = "open" | "reduce" | "restore" | "dismiss";
export function feedback(state: RadarState, key: string, action: Feedback, at: number) {
  const story = state.stories.find((entry) => entry.card.key === key);
  const archived = state.history.findLast((batch) => batch.cards?.some((item) => item.key === key));
  const card = story?.card ?? archived?.cards?.find((item) => item.key === key);
  if (!card) return false;
  const seen = story?.seen ?? archived!.items.find((item) => item.key === key)!.seen;
  if (action === "open") {
    card.opened = true;
    for (const batch of state.history) {
      for (const item of batch.items) if (item.key === key) item.opened = true;
    }
  } else if (action === "dismiss") {
    state.dismissed = [...state.dismissed.slice(-199), { key, seen, at }];
    state.stories = state.stories.filter((item) => item !== story);
  } else {
    state.reduced = state.reduced.filter((topic) => topic !== card.topic);
    if (action === "reduce") state.reduced.push(card.topic);
    for (const item of state.stories) {
      if (item.card.topic === card.topic) item.card.reduced = action === "reduce";
    }
  }
  return true;
}
