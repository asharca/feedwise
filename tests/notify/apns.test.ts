// @vitest-environment node
import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  apns,
  apnsConfigStatus,
  buildApnsPayload,
  createApnsJwt,
  deliverApnsToDevices,
} from "@/lib/notify/channels/apns";

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

afterEach(() => vi.unstubAllEnvs());

describe("apns channel", () => {
  it("creates a verifiable ES256 JWT with kid, iss, and iat", () => {
    const token = createApnsJwt({
      keyId: "ABC123DEF4",
      teamId: "TEAM123456",
      privateKey: privateKey.replaceAll("\n", "\\n"),
      nowSec: 1_760_000_000,
    });
    const [headerB64, payloadB64, sigB64] = token.split(".");
    expect(JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"))).toEqual({
      alg: "ES256",
      kid: "ABC123DEF4",
    });
    expect(JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"))).toEqual({
      iss: "TEAM123456",
      iat: 1_760_000_000,
    });
    const ok = verify(
      "sha256",
      Buffer.from(`${headerB64}.${payloadB64}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(sigB64, "base64url"),
    );
    expect(ok).toBe(true);
  });

  it("builds a compact APNs payload including deepLink and subtitle", () => {
    const payload = JSON.parse(
      buildApnsPayload({
        title: "热点标题",
        body: "正文摘要",
        url: "https://example.com/hot",
        deepLink: "feedwise://hot/zhihu?url=https%3A%2F%2Fexample.com%2Fhot",
        source: "AI 热点",
      }),
    );
    expect(payload).toEqual({
      aps: {
        alert: { title: "热点标题", subtitle: "AI 热点", body: "正文摘要" },
        sound: "default",
        "mutable-content": 1,
      },
      feedwise: {
        deepLink: "feedwise://hot/zhihu?url=https%3A%2F%2Fexample.com%2Fhot",
        url: "https://example.com/hot",
        source: "AI 热点",
      },
    });

    const compact = JSON.parse(
      buildApnsPayload({
        title: "仅标题热点",
        body: "",
        deepLink: "feedwise://radar/b1",
        source: "兴趣推送",
      }),
    );
    expect(compact).toEqual({
      aps: {
        alert: { body: "仅标题热点" },
        sound: "default",
        "mutable-content": 1,
      },
      feedwise: {
        deepLink: "feedwise://radar/b1",
        source: "兴趣推送",
      },
    });
  });

  it("routes sandbox/production hosts and removes invalid tokens on 410 or BadDeviceToken", async () => {
    const transport = vi
      .fn()
      .mockResolvedValueOnce({ status: 200 })
      .mockResolvedValueOnce({ status: 410, reason: "Unregistered" })
      .mockResolvedValueOnce({ status: 400, reason: "BadDeviceToken" });
    const removeDevice = vi.fn().mockResolvedValue(undefined);

    await deliverApnsToDevices({
      userId: "u1",
      message: { title: "t", body: "b", deepLink: "feedwise://hot" },
      config: { keyId: "k", teamId: "tm", privateKey, bundleId: "top.ashark.feedwise" },
      devices: [
        {
          deviceToken: "aa".repeat(32),
          environment: "production",
          bundleId: "top.ashark.feedwise",
        },
        { deviceToken: "bb".repeat(32), environment: "sandbox", bundleId: "top.ashark.feedwise" },
        {
          deviceToken: "cc".repeat(32),
          environment: "production",
          bundleId: "top.ashark.feedwise",
        },
      ],
      transport,
      removeDevice,
      jwtProvider: () => "jwt-token",
    });

    expect(transport).toHaveBeenCalledTimes(3);
    expect(transport.mock.calls[0][0]).toBe("api.push.apple.com");
    expect(transport.mock.calls[1][0]).toBe("api.sandbox.push.apple.com");
    expect(removeDevice).toHaveBeenCalledTimes(2);
    expect(removeDevice).toHaveBeenCalledWith("u1", "bb".repeat(32));
    expect(removeDevice).toHaveBeenCalledWith("u1", "cc".repeat(32));
  });

  it("throws DeliveryError on non-success status or missing config/devices", async () => {
    vi.stubEnv("APNS_KEY_ID", "");
    vi.stubEnv("APNS_TEAM_ID", "");
    vi.stubEnv("APNS_PRIVATE_KEY", "");
    expect(apnsConfigStatus().configured).toBe(false);
    await expect(apns.send({}, { title: "t", body: "b" }, { userId: "u1" })).rejects.toThrow(
      "未在服务端配置",
    );

    await expect(
      deliverApnsToDevices({
        userId: "u1",
        message: { title: "t", body: "b" },
        config: { keyId: "k", teamId: "tm", privateKey, bundleId: "top.ashark.feedwise" },
        devices: [],
        jwtProvider: () => "jwt-token",
      }),
    ).rejects.toThrow("尚未注册");

    await expect(
      deliverApnsToDevices({
        userId: "u1",
        message: { title: "t", body: "b" },
        config: { keyId: "k", teamId: "tm", privateKey, bundleId: "top.ashark.feedwise" },
        devices: [
          {
            deviceToken: "dd".repeat(32),
            environment: "production",
            bundleId: "top.ashark.feedwise",
          },
        ],
        transport: vi.fn().mockResolvedValue({ status: 500, reason: "InternalServerError" }),
        removeDevice: vi.fn(),
        jwtProvider: () => "jwt-token",
      }),
    ).rejects.toThrow("部分 iOS 推送发送失败");
  });
});
