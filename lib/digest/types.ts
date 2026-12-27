export interface DigestArticle {
  id: string;
  title: string;
  url: string;
  summary: string | null;
  aiSummary: string | null;
  importance: "high" | "med" | "low" | null;
  feedTitle: string | null;
  feedId: string;
  publishedAt: Date | null;
}

export interface DedupedArticle {
  primary: DigestArticle;
  duplicates: DigestArticle[];
}

export interface OrganizedDigest {
  date: Date;
  articleIds: string[];
  groups: { label: string; articles: DigestArticle[] }[];
}
