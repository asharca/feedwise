import { sign } from "node:crypto";
import { connect } from "node:http2";
import { z } from "zod";
import {
  listApnsDevicesForUser,
  removeApnsDevice,
  type ApnsEnvironment,
} from "@/lib/db/queries/apns";
import { defineChannel, DeliveryError } from "../adapter";
import type { NotifyMessage } from "../message";
import { radarTargets } from "../radar-targets";

const DEFAULT_BUNDLE_ID = "top.ashark.feedwise";
const JWT_CACHE_TTL_SEC = 45 * 60;
const APNS_REQUEST_TIMEOUT_MS = 15_000;
const MAX_TITLE_CHARS = 180;
const MAX_BODY_CHARS = 1200;

export interface ApnsEnvConfig {
  keyId: string;
  teamId: string;
  privateKey: string;
  bundleId: string;
}

export interface ApnsDeviceTarget {
  deviceToken: string;
  environment: ApnsEnvironment;
  bundleId: string;
}

export interface ApnsSendResponse {
  status: number;
  reason?: string;
}

export type ApnsTransport = (
  host: string,
  path: string,
  headers: Record<string, string>,
  body: string,
) => Promise<ApnsSendResponse>;

let cachedJwt: { cacheKey: string; token: string; issuedAtSec: number } | null = null;

function normalizePem(raw: string): string {
  return raw.trim().replaceAll("\\n", "\n");
}

function truncateText(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars - 1)}…`;
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

export function apnsConfigStatus():
  | { configured: true; config: ApnsEnvConfig }
  | { configured: false; bundleId: string } {
  const keyId = process.env.APNS_KEY_ID?.trim() ?? "";
  const teamId = process.env.APNS_TEAM_ID?.trim() ?? "";
  const rawKey = process.env.APNS_PRIVATE_KEY?.trim() ?? "";
  const bundleId = process.env.APNS_BUNDLE_ID?.trim() || DEFAULT_BUNDLE_ID;

  if (!keyId || !teamId || !rawKey) {
    return { configured: false, bundleId };
  }

  return {
    configured: true,
    config: {
      keyId,
      teamId,
      privateKey: normalizePem(rawKey),
      bundleId,
    },
  };
}

export function createApnsJwt({
  keyId,
  teamId,
  privateKey,
  nowSec = Math.floor(Date.now() / 1000),
}: {
  keyId: string;
  teamId: string;
  privateKey: string;
  nowSec?: number;
}): string {
  const header = base64Url(JSON.stringify({ alg: "ES256", kid: keyId }));
  const payload = base64Url(JSON.stringify({ iss: teamId, iat: nowSec }));
  const signingInput = `${header}.${payload}`;
  const signature = sign("sha256", Buffer.from(signingInput), {
    key: normalizePem(privateKey),
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${base64Url(signature)}`;
}

function getCachedApnsJwt(config: ApnsEnvConfig): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const cacheKey = `${config.keyId}:${config.teamId}:${config.privateKey.slice(-16)}`;
  if (
    cachedJwt &&
    cachedJwt.cacheKey === cacheKey &&
    nowSec - cachedJwt.issuedAtSec < JWT_CACHE_TTL_SEC
  ) {
    return cachedJwt.token;
  }
  const token = createApnsJwt({
    keyId: config.keyId,
    teamId: config.teamId,
    privateKey: config.privateKey,
    nowSec,
  });
  cachedJwt = { cacheKey, token, issuedAtSec: nowSec };
  return token;
}

export function buildApnsPayload(message: NotifyMessage): string {
  const alert: Record<string, string> = message.body
    ? {
        title: truncateText(message.title, MAX_TITLE_CHARS),
        body: truncateText(message.body, MAX_BODY_CHARS),
      }
    : {
        body: truncateText(message.title, MAX_BODY_CHARS),
      };
  if (message.body && message.source) {
    alert.subtitle = truncateText(message.source, 80);
  }
  const feedwise: Record<string, string> = {};
  if (message.deepLink) feedwise.deepLink = message.deepLink;
  if (message.url) feedwise.url = message.url;
  if (message.source) feedwise.source = message.source;

  return JSON.stringify({
    aps: {
      alert,
      sound: "default",
      "mutable-content": 1,
    },
    feedwise,
  });
}

export function apnsHostForEnvironment(environment: ApnsEnvironment): string {
  return environment === "sandbox" ? "api.sandbox.push.apple.com" : "api.push.apple.com";
}

export const sendApnsHttp2: ApnsTransport = (host, path, headers, body) =>
  new Promise<ApnsSendResponse>((resolve, reject) => {
    const client = connect(`https://${host}`);
    let settled = false;

    const finish = (err?: unknown, response?: ApnsSendResponse) => {
      if (settled) return;
      settled = true;
      client.close();
      if (err) reject(err);
      else resolve(response!);
    };

    client.on("error", (err) => finish(err));

    const req = client.request({
      ":method": "POST",
      ":path": path,
      ...headers,
    });
    req.setEncoding("utf8");
    req.setTimeout(APNS_REQUEST_TIMEOUT_MS, () => {
      req.close();
      finish(new Error("APNs request timed out"));
    });

    let status = 0;
    let rawBody = "";
    req.on("response", (responseHeaders) => {
      const code = responseHeaders[":status"];
      status = typeof code === "number" ? code : Number(code ?? 0);
    });
    req.on("data", (chunk) => {
      if (rawBody.length < 4096) rawBody += chunk;
    });
    req.on("error", (err) => finish(err));
    req.on("end", () => {
      let reason: string | undefined;
      if (rawBody) {
        try {
          const parsed = JSON.parse(rawBody) as { reason?: unknown };
          if (typeof parsed.reason === "string") reason = parsed.reason;
        } catch {
          // Ignore malformed error body
        }
      }
      finish(undefined, { status, reason });
    });

    req.end(body);
  });

export function isInvalidTokenResponse(res: ApnsSendResponse): boolean {
  if (res.status === 410) return true;
  return res.status === 400 && (res.reason === "BadDeviceToken" || res.reason === "Unregistered");
}

export async function deliverApnsToDevices({
  userId,
  message,
  config,
  devices,
  transport = sendApnsHttp2,
  removeDevice = removeApnsDevice,
  jwtProvider = getCachedApnsJwt,
}: {
  userId: string;
  message: NotifyMessage;
  config: ApnsEnvConfig;
  devices: ApnsDeviceTarget[];
  transport?: ApnsTransport;
  removeDevice?: (userId: string, deviceToken: string) => Promise<unknown>;
  jwtProvider?: (cfg: ApnsEnvConfig) => string;
}): Promise<void> {
  if (!devices.length) throw new DeliveryError("尚未注册 iOS 推送设备");
  const jwt = jwtProvider(config);
  const payload = buildApnsPayload(message);
  let failed = false;

  for (const device of devices) {
    try {
      const host = apnsHostForEnvironment(device.environment);
      const topic = device.bundleId || config.bundleId;
      const res = await transport(
        host,
        `/3/device/${device.deviceToken}`,
        {
          authorization: `bearer ${jwt}`,
          "apns-topic": topic,
          "apns-push-type": "alert",
          "apns-priority": "10",
          "content-type": "application/json",
        },
        payload,
      );
      if (isInvalidTokenResponse(res)) {
        await removeDevice(userId, device.deviceToken);
      } else if (res.status < 200 || res.status >= 300) {
        failed = true;
      }
    } catch {
      failed = true;
    }
  }

  if (failed) throw new DeliveryError("部分 iOS 推送发送失败");
}

export const apns = defineChannel(z.strictObject({}), async (_config, message, ctx) => {
  if (!ctx.userId) throw new DeliveryError("缺少推送用户");
  const status = apnsConfigStatus();
  if (!status.configured) throw new DeliveryError("iOS 推送（APNs）未在服务端配置");
  const registered = await listApnsDevicesForUser(ctx.userId);
  const devices = await radarTargets(ctx.userId, registered, message.radarSlot);
  if (registered.length && !devices.length) return;
  await deliverApnsToDevices({
    userId: ctx.userId,
    message,
    config: status.config,
    devices,
  });
});
