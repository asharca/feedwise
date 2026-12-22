import type { RuleCondition, RuleField, RuleMatchMode } from "@/lib/db/schema-types";

export type RuleSubject = Partial<Record<RuleField, string | null>>;

export function compileRegex(value: string): RegExp {
  if (value.length > 200) throw new RangeError("正则表达式不能超过 200 个字符");
  return new RegExp(value, "i");
}

/**
 * Headlines are multilingual, and as a plain substring "AI" is also in "said"
 * and "Ukraine". A Latin keyword therefore has to start a word, and one of up to
 * three characters has to be the whole word (or its plural).
 */
export function compileKeyword(value: string): (text: string) => boolean {
  const needle = value.trim().toLowerCase();
  if (!/^[a-z0-9]/.test(needle)) return (text) => text.toLowerCase().includes(needle);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const end = /^[a-z0-9]{1,3}$/.test(needle) ? "s?(?!\\p{Script=Latin})" : "";
  const regex = new RegExp(`(?<![\\p{Script=Latin}0-9])${escaped}${end}`, "iu");
  return (text) => regex.test(text);
}

/**
 * Match an event through all of its reports: some report has to satisfy each
 * condition, and none may violate an exclusion.
 */
export function compileEventRule(conditions: RuleCondition[], mode: RuleMatchMode) {
  const predicates = conditions.map((condition) => {
    const { field, op, value } = condition;
    const excludes = op === "notContains" || op === "notEquals";
    let test: (subject: RuleSubject) => boolean;
    if ((op === "contains" || op === "notContains") && (field === "title" || field === "content")) {
      const keyword = compileKeyword(value);
      test = (subject) => keyword(subject[field] ?? "") !== excludes;
    } else {
      test = compileRule([condition], "all");
    }
    return (reports: RuleSubject[]) => (excludes ? reports.every(test) : reports.some(test));
  });
  return (reports: RuleSubject[]): boolean =>
    predicates.length !== 0 &&
    (mode === "all"
      ? predicates.every((test) => test(reports))
      : predicates.some((test) => test(reports)));
}

/** Compile once, then reuse the predicate for each item (including previews). */
export function compileRule(conditions: RuleCondition[], mode: RuleMatchMode) {
  const predicates = conditions.map(({ field, op, value }) => {
    const regex = op === "regex" ? compileRegex(value) : null;
    const needle = value.toLowerCase();
    return (subject: RuleSubject) => {
      const raw = subject[field] ?? "";
      const text =
        field === "content" ? raw.slice(0, 5000) : field === "title" ? raw.slice(0, 500) : raw;
      switch (op) {
        case "regex":
          return regex!.test(text);
        case "contains":
          return text.toLowerCase().includes(needle);
        case "notContains":
          return !text.toLowerCase().includes(needle);
        case "equals":
          return text === value;
        case "notEquals":
          return text !== value;
      }
    };
  });
  return (subject: RuleSubject): boolean =>
    predicates.length !== 0 &&
    (mode === "all"
      ? predicates.every((test) => test(subject))
      : predicates.some((test) => test(subject)));
}
