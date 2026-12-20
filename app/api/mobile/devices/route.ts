import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import {
  listApnsDevicesForUser,
  removeApnsDevice,
  removeApnsDeviceById,
  upsertApnsDevice,
} from "@/lib/db/queries/apns";
import { createChannel, listChannels } from "@/lib/db/queries/notification-channels";
import { apnsConfigStatus } from "@/lib/notify/channels/apns";
import { channelDto } from "@/lib/notify/config";

const RegisterDeviceSchema = z.object({
  deviceToken: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{32,256}$/, "无效的 APNs Device Token"),
  environment: z.enum(["production", "sandbox"]).default("production"),
  bundleId: z.string().trim().min(1).max(128).optional(),
  deviceName: z.string().trim().max(120).optional(),
  ensureChannel: z.boolean().default(true),
});

const DeleteDeviceSchema = z
  .object({
    deviceToken: z.string().trim().min(1).max(256).optional(),
    id: z.uuid().optional(),
  })
  .refine((v) => Boolean(v.deviceToken || v.id), "请提供 deviceToken 或 id");

export const GET = withAuth(async (_req, { user }) => {
  const devices = await listApnsDevicesForUser(user.id);
  return NextResponse.json({
    success: true,
    data: {
      devices,
      apnsConfigured: apnsConfigStatus().configured,
    },
  });
});

export const POST = withAuth(async (req, { user }) => {
  const raw = await req.json().catch(() => null);
  const parsed = RegisterDeviceSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message ?? "参数无效" },
      { status: 400 },
    );
  }

  const status = apnsConfigStatus();
  const device = await upsertApnsDevice(user.id, {
    deviceToken: parsed.data.deviceToken,
    environment: parsed.data.environment,
    bundleId:
      parsed.data.bundleId ?? (status.configured ? status.config.bundleId : status.bundleId),
    deviceName: parsed.data.deviceName ?? null,
  });

  if (!device) {
    return NextResponse.json(
      { success: false, error: "该设备 Token 已绑定其他账号" },
      { status: 409 },
    );
  }

  let channel = null;
  if (parsed.data.ensureChannel) {
    const existing = (await listChannels(user.id)).find((c) => c.type === "apns");
    const row = existing ?? (await createChannel(user.id, "apns", "iOS 推送", null));
    channel = channelDto(row);
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        device,
        channel,
        apnsConfigured: status.configured,
      },
    },
    { status: 201 },
  );
});

export const DELETE = withAuth(async (req, { user }) => {
  const raw = await req.json().catch(() => null);
  const parsed = DeleteDeviceSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message ?? "参数无效" },
      { status: 400 },
    );
  }

  if (parsed.data.deviceToken) {
    await removeApnsDevice(user.id, parsed.data.deviceToken);
  } else if (parsed.data.id) {
    await removeApnsDeviceById(user.id, parsed.data.id);
  }

  return NextResponse.json({ success: true, data: { ok: true } });
});
