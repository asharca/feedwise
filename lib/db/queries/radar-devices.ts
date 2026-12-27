import { and, eq, exists, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { apnsDevices, pushSubscriptions, users } from "@/lib/db/schema";
import { apnsConfigStatus } from "@/lib/notify/channels/apns";
import { allows, preferences, type Slot } from "@/lib/notify/radar-targets";
import { vapidDetails } from "@/lib/notify/vapid";
import { listChannels } from "./notification-channels";
import { readRadarRule } from "./radar";

type Platform = "android" | "ios" | "mac";

async function appleDevices(userId: string) {
  const rows = await db
    .select({ id: apnsDevices.id, name: apnsDevices.deviceName })
    .from(apnsDevices)
    .where(eq(apnsDevices.userId, userId));
  return rows.map(({ id, name }) => ({
    id,
    name: name || "Apple 设备",
    type: "apns" as const,
    platform: /^iOS · /i.test(name ?? "") || !/mac/i.test(name ?? "") ? "ios" : "mac",
  }));
}

async function webDevices(userId: string) {
  const rows = await db
    .select({ id: pushSubscriptions.id, agent: pushSubscriptions.userAgent })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return rows.map(({ id, agent }) => {
    const ua = agent ?? "";
    const native = /^(Feedwise\/Android|okhttp\/)/i.test(ua);
    const browser = /Edg\//.test(ua)
      ? "Edge"
      : (ua.match(/Firefox|Chrome|Safari/)?.[0] ?? "浏览器");
    const os = ua.match(/Android|iPhone|iPad|Windows|Macintosh|Linux/)?.[0];
    return {
      id,
      name: native ? "Feedwise Android" : os ? `${browser} · ${os}` : browser,
      type: "webpush" as const,
      platform: native || os === "Android" ? "android" : "web",
    };
  });
}

export async function listRadarDevices(userId: string): Promise<RadarDevice[]> {
  const [apple, web, prefs] = await Promise.all([
    appleDevices(userId),
    webDevices(userId),
    preferences(userId),
  ]);
  return [...apple, ...web].map(({ id, name, type }) => ({
    id,
    name,
    type,
    instant: allows(prefs, id, "instant"),
    brief: allows(prefs, id, "morning"),
  }));
}

export interface RadarDevice {
  id: string;
  name: string;
  type: "webpush" | "apns";
  instant: boolean;
  brief: boolean;
}
export interface DeviceChange {
  id: string;
  type: RadarDevice["type"];
  kind: "instant" | "brief";
  enabled: boolean;
}

export async function updateRadarDevice(userId: string, { id, type, kind, enabled }: DeviceChange) {
  const table = type === "apns" ? apnsDevices : pushSubscriptions;
  const owned = db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.userId, userId), eq(table.id, id)));
  const settings = sql`coalesce(${users.settings}, '{}'::jsonb)`;
  const devices = sql`coalesce(${settings}->'radarDevices', '{}'::jsonb)`;
  const device = sql`coalesce(${devices}->${id}::text, '{}'::jsonb)`;
  const patch = JSON.stringify({ [kind]: enabled });
  const [row] = await db
    .update(users)
    .set({
      settings: sql`jsonb_set(${settings}, '{radarDevices}',
      ${devices} || jsonb_build_object(${id}::text, ${device} || ${patch}::jsonb))`,
    })
    .where(and(eq(users.id, userId), exists(owned)))
    .returning({ id: users.id });
  return Boolean(row);
}

/** A muted registration also suppresses local fallback. Clients identify only their platform. */
export async function hasRemote(userId: string, platform: Platform, slot: Slot): Promise<boolean> {
  const android = platform === "android";
  const devices = await (android ? webDevices(userId) : appleDevices(userId));
  const matches = devices.filter((device) => device.platform === platform);
  if (!matches.length) return false;
  const prefs = await preferences(userId);
  if (matches.some(({ id }) => !allows(prefs, id, slot))) return true;
  if (android ? !vapidDetails() : !apnsConfigStatus().configured) return false;
  const rule = await readRadarRule(userId);
  if (!rule?.channelIds.length) return false;
  const type = android ? "webpush" : "apns";
  return (await listChannels(userId)).some(
    (channel) => channel.enabled && channel.type === type && rule.channelIds.includes(channel.id),
  );
}
