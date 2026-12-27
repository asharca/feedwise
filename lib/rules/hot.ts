import type { RuleCondition, RuleMatchMode } from "@/lib/db/schema-types";
import { getHotSource } from "@/lib/hot/sources";
import { compileEventRule, type RuleSubject } from "./evaluate";

/** Boards a rule asks for by name whose entries alert without a second platform. */
export function standaloneSources(conditions: RuleCondition[]): string[] {
  return conditions.flatMap(({ field, op, value }) =>
    field === "hotSource" && op === "equals" && getHotSource(value)?.standalone ? [value] : [],
  );
}

interface HotSubject {
  score: number;
  /** Set for an entry that belongs to no event. */
  entry?: { rank: number };
  reports: RuleSubject[];
}

/** Heat measures spread across platforms, so it doesn't apply to boards that alert alone. */
export function compileHotRule(rule: {
  conditions: RuleCondition[];
  matchMode: RuleMatchMode;
  minHeat: number;
}) {
  const matches = compileEventRule(rule.conditions, rule.matchMode);
  const standalone = new Set<unknown>(standaloneSources(rule.conditions));
  return ({ score, entry, reports }: HotSubject): boolean =>
    ((!entry && score >= rule.minHeat) ||
      reports.some((report) => standalone.has(report.hotSource))) &&
    matches(reports);
}
