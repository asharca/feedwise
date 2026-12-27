import { z } from "zod";

export const radarSettings = z.strictObject({
  topics: z.array(z.string().trim().min(1).max(80)).max(12),
  ai: z.boolean(),
  search: z.boolean(),
  instant: z.boolean(),
  dailyLimit: z.number().int().min(0).max(5),
  morning: z.iso.time({ precision: -1 }).nullable(),
  evening: z.iso.time({ precision: -1 }).nullable(),
  quietStart: z.iso.time({ precision: -1 }),
  quietEnd: z.iso.time({ precision: -1 }),
  timeZone: z
    .string()
    .max(64)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("zh", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }),
});
export type RadarSettings = z.infer<typeof radarSettings>;
export const defaults: RadarSettings = {
  topics: [],
  ai: false,
  search: false,
  instant: false,
  dailyLimit: 2,
  morning: "08:00",
  evening: "18:00",
  quietStart: "22:00",
  quietEnd: "08:00",
  timeZone: "Asia/Shanghai",
};

export interface Report {
  title: string;
  url: string;
  source: string;
  description?: string | null;
  publisherUrl?: string;
}
export interface Candidate {
  key: string;
  title: string;
  reports: Report[];
  heat: number;
  rising: boolean;
  kind: "event" | "board" | "article" | "search";
  vector?: number[] | null;
  createdAt: Date;
}
export interface Insight {
  summary: string;
  background: string;
  change: string;
  impact: string;
  uncertainty: string;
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
