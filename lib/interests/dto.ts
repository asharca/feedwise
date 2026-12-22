import type { AutoRule } from "@/lib/db/queries/interests";

export function autoRuleDto({ kind, enabled, channelIds, minHeat, excluded, interests }: AutoRule) {
  return { kind, enabled, channelIds, minHeat, excluded, interests };
}
export type AutoRuleDto = ReturnType<typeof autoRuleDto>;
