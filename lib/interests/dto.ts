import type { AutoRule } from "@/lib/db/queries/interests";

export function autoRuleDto({ kind, enabled, channelIds, excluded, interests }: AutoRule) {
  return { kind, enabled, channelIds, excluded, interests };
}
export type AutoRuleDto = ReturnType<typeof autoRuleDto>;
