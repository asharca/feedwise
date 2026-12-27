// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { radarTargets } from "@/lib/notify/radar-targets";
import { instantChannels } from "@/lib/db/queries/radar-devices";

const { registrations, channels } = vi.hoisted(() => ({
  registrations: vi.fn(),
  channels: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { select: () => ({ from: () => ({ where: registrations }) }) } }));
vi.mock("@/lib/db/queries/account", () => ({
  getUserSettings: async () => ({ radarDevices: { a: { instant: false } } }),
}));
vi.mock("@/lib/db/queries/notification-channels", () => ({ listChannels: channels }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("respects an explicit device mute and keeps unrelated notifications intact", async () => {
  const rows = [{ id: "a" }, { id: "b" }];
  expect(await radarTargets("u", rows, "instant")).toEqual([rows[1]]);
  expect(await radarTargets("u", rows)).toEqual(rows);
});

it("only offers a registered, unmuted remote channel for the current platform", async () => {
  channels.mockResolvedValue([
    { id: "disabled", type: "webpush", enabled: false },
    { id: "chosen", type: "webpush", enabled: true },
  ]);
  registrations.mockResolvedValue([{ id: "a", agent: "Feedwise/Android" }]);
  vi.stubEnv("VAPID_PUBLIC_KEY", "public");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private");
  expect((await instantChannels("u", "android")).native).toBeUndefined();
  registrations.mockResolvedValue([{ id: "b", agent: "Feedwise/Android" }]);
  expect((await instantChannels("u", "android")).native?.id).toBe("chosen");
  expect((await instantChannels("u", "web")).native).toBeUndefined();
  vi.stubEnv("VAPID_PUBLIC_KEY", "");
  expect((await instantChannels("u", "android")).native).toBeUndefined();
});
