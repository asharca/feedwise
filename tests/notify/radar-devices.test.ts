// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { radarTargets } from "@/lib/notify/radar-targets";
import { hasRemote } from "@/lib/db/queries/radar-devices";

const { registrations, channels } = vi.hoisted(() => ({
  registrations: vi.fn(),
  channels: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: { select: () => ({ from: () => ({ where: registrations }) }) },
}));
vi.mock("@/lib/db/queries/account", () => ({
  getUserSettings: async () => ({ radarDevices: { a: { instant: false }, b: { brief: false } } }),
}));
vi.mock("@/lib/db/queries/radar", () => ({
  readRadarRule: async () => ({ channelIds: ["chosen"] }),
}));
vi.mock("@/lib/db/queries/notification-channels", () => ({ listChannels: channels }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("applies both brief slots independently of instant and leaves unrelated notifications intact", async () => {
  const rows = [{ id: "a" }, { id: "b" }, { id: "new" }];
  expect(await radarTargets("u", rows, "instant")).toEqual([rows[1], rows[2]]);
  for (const slot of ["morning", "evening"] as const) {
    expect(await radarTargets("u", rows, slot)).toEqual([rows[0], rows[2]]);
  }
  expect(await radarTargets("u", rows)).toEqual(rows);
});

it("suppresses Android fallback only for a configured, selected and enabled remote path or a mute", async () => {
  registrations.mockResolvedValue([{ id: "a", agent: "Feedwise/Android" }]);
  vi.stubEnv("VAPID_PUBLIC_KEY", "");
  expect(await hasRemote("u", "android", "instant")).toBe(true);
  expect(await hasRemote("u", "android", "morning")).toBe(false);
  vi.stubEnv("VAPID_PUBLIC_KEY", "public");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private");
  channels.mockResolvedValue([
    { id: "other", type: "webpush", enabled: true },
    { id: "chosen", type: "webpush", enabled: false },
  ]);
  expect(await hasRemote("u", "android", "morning")).toBe(false);
  channels.mockResolvedValue([{ id: "chosen", type: "webpush", enabled: true }]);
  expect(await hasRemote("u", "android", "morning")).toBe(true);
  registrations.mockResolvedValue([{ id: "a", agent: "Mozilla (Windows)" }]);
  expect(await hasRemote("u", "android", "morning")).toBe(false);
});

it("keeps Mac quiet without suppressing iOS fallback for the same account", async () => {
  registrations.mockResolvedValue([{ id: "b", name: "Mac · Studio" }]);
  expect(await hasRemote("u", "mac", "evening")).toBe(true);
  expect(await hasRemote("u", "ios", "evening")).toBe(false);
});
