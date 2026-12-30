import { z } from "zod";
import type { ContentProfileId } from "@/lib/digest/content-profile";

export const radarSettings = z.strictObject({
  topics: z.array(z.string().trim().min(1).max(80)).max(12),
  ai: z.boolean(),
  search: z.boolean(),
});
export type RadarSettings = z.infer<typeof radarSettings>;
export const defaults: RadarSettings = {
  topics: [],
  ai: false,
  search: false,
};

export interface Report {
  title: string;
  url: string;
  source: string;
  description?: string | null;
  publisherUrl?: string;
}
export interface CandidateVector {
  lang?: string;
  vector: number[];
}
export interface Candidate {
  key: string;
  title: string;
  reports: Report[];
  heat: number;
  rising: boolean;
  kind: "event" | "board" | "article" | "search";
  lang?: string;
  vector?: number[] | null;
  vectors?: CandidateVector[];
  createdAt: Date;
}
export interface Insight {
  summary: string;
  background: string;
  change: string;
  impact: string;
  uncertainty: string;
  discussion?: string;
  profile?: ContentProfileId;
  historyRefs?: string[];
  citations: number[];
  urgent: boolean;
  material: boolean;
  importance: number;
  related: string[];
}
export interface Recommendation {
  title: string;
  url: string;
  reason: string;
}
export interface RadarCard extends Omit<Candidate, "vector" | "createdAt"> {
  topic: string;
  reason: string;
  insight: Insight | null;
  updatedAt: string;
  opened: boolean;
  reduced: boolean;
}
export interface RadarFeed {
  cards: RadarCard[];
  recommendations: Recommendation[];
}
