// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/with-auth", () => ({
  withAuth:
    (handler: (req: NextRequest, session: { user: { id: string } }) => Promise<Response>) =>
    (req: NextRequest) =>
      handler(req, { user: { id: "user-1" } }),
}));

vi.mock("@/lib/db/queries/apns", () => ({
  listApnsDevicesForUser: vi.fn(),
  upsertApnsDevice: vi.fn(),
  removeApnsDevice: vi.fn(),
  removeApnsDeviceById: vi.fn(),
}));

vi.mock("@/lib/db/queries/notification-channels", () => ({
  listChannels: vi.fn(),
  createChannel: vi.fn(),
}));

vi.mock("@/lib/notify/channels/apns", () => ({
  apnsConfigStatus: vi.fn(() => ({ configured: false, bundleId: "top.ashark.feedwise" })),
}));

vi.mock("@/lib/notify/config", () => ({
  channelDto: vi.fn((row: Record<string, unknown>) => ({
    ...row,
    config: {},
    configuredSecrets: [],
  })),
}));

import * as apnsQueries from "@/lib/db/queries/apns";
import * as channelQueries from "@/lib/db/queries/notification-channels";
import { DELETE, GET, POST } from "@/app/api/mobile/devices/route";

const sampleToken = "a1b2c3d4".repeat(8);

beforeEach(() => vi.resetAllMocks());

describe("/api/mobile/devices", () => {
  it("lists devices and APNs configuration status", async () => {
    vi.mocked(apnsQueries.listApnsDevicesForUser).mockResolvedValue([]);
    const res = await GET(new NextRequest("http://localhost/api/mobile/devices"), {} as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { devices: [], apnsConfigured: false },
    });
  });

  it("registers a device and auto-creates an apns channel when ensureChannel is true", async () => {
    const device = {
      id: "11111111-1111-1111-1111-111111111111",
      deviceToken: sampleToken,
      environment: "production" as const,
      bundleId: "top.ashark.feedwise",
      deviceName: "iPhone",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    vi.mocked(apnsQueries.upsertApnsDevice).mockResolvedValue(device);
    vi.mocked(channelQueries.listChannels).mockResolvedValue([]);
    vi.mocked(channelQueries.createChannel).mockResolvedValue({
      id: "22222222-2222-2222-2222-222222222222",
      userId: "user-1",
      type: "apns",
      name: "iOS 推送",
      config: null,
      enabled: true,
      lastError: null,
      lastSentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const req = new NextRequest("http://localhost/api/mobile/devices", {
      method: "POST",
      body: JSON.stringify({ deviceToken: sampleToken, deviceName: "iPhone" }),
      headers: { "content-type": "application/json" },
    });
    const res = await POST(req, {} as never);
    expect(res.status).toBe(201);
    expect(channelQueries.createChannel).toHaveBeenCalledWith("user-1", "apns", "iOS 推送", null);
    const body = await res.json();
    expect(body.data.device.deviceToken).toBe(sampleToken);
    expect(body.data.channel.type).toBe("apns");
  });

  it("returns 409 when token is owned by another user", async () => {
    vi.mocked(apnsQueries.upsertApnsDevice).mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/mobile/devices", {
      method: "POST",
      body: JSON.stringify({ deviceToken: sampleToken }),
      headers: { "content-type": "application/json" },
    });
    const res = await POST(req, {} as never);
    expect(res.status).toBe(409);
  });

  it("deletes device by token or id", async () => {
    vi.mocked(apnsQueries.removeApnsDevice).mockResolvedValue({ id: "d1" });
    const req = new NextRequest("http://localhost/api/mobile/devices", {
      method: "DELETE",
      body: JSON.stringify({ deviceToken: sampleToken }),
      headers: { "content-type": "application/json" },
    });
    const res = await DELETE(req, {} as never);
    expect(res.status).toBe(200);
    expect(apnsQueries.removeApnsDevice).toHaveBeenCalledWith("user-1", sampleToken);
  });
});
