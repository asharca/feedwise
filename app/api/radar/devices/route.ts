import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { listRadarDevices, updateRadarDevice } from "@/lib/db/queries/radar-devices";

const change = z.strictObject({
  id: z.uuid(),
  type: z.enum(["webpush", "apns"]),
  kind: z.enum(["instant", "brief"]),
  enabled: z.boolean(),
});

export const GET = withAuth(async (_req, { user }) => {
  return Response.json({ success: true, data: await listRadarDevices(user.id) });
});

export const PATCH = withAuth(async (req, { user }) => {
  const input = change.parse(await req.json().catch(() => null));
  if (!(await updateRadarDevice(user.id, input))) {
    return Response.json({ success: false, error: "未找到该设备" }, { status: 404 });
  }
  return Response.json({ success: true, data: input });
});
