import { getUserSettings } from "@/lib/db/queries/account";
import type { NotifyMessage } from "./message";

export type Slot = NonNullable<NotifyMessage["radarSlot"]>;
export type Preferences = Record<string, Partial<Record<"instant" | "brief", boolean>>>;

export async function preferences(userId: string) {
  const settings = await getUserSettings(userId);
  return (settings.radarDevices as Preferences | undefined) ?? {};
}

export function allows(prefs: Preferences, id: string, slot: Slot) {
  return prefs[id]?.[slot === "instant" ? "instant" : "brief"] !== false;
}

export async function radarTargets<T extends { id: string }>(
  userId: string,
  rows: T[],
  slot?: Slot,
) {
  if (!slot || !rows.length) return rows;
  const prefs = await preferences(userId);
  return rows.filter(({ id }) => allows(prefs, id, slot));
}
