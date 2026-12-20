import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { apnsDevices } from "@/lib/db/schema";

export type ApnsEnvironment = "production" | "sandbox";

export function listApnsDevicesForUser(userId: string) {
  return db
    .select({
      id: apnsDevices.id,
      deviceToken: apnsDevices.deviceToken,
      environment: apnsDevices.environment,
      bundleId: apnsDevices.bundleId,
      deviceName: apnsDevices.deviceName,
      createdAt: apnsDevices.createdAt,
      updatedAt: apnsDevices.updatedAt,
    })
    .from(apnsDevices)
    .where(eq(apnsDevices.userId, userId))
    .orderBy(desc(apnsDevices.updatedAt), desc(apnsDevices.id));
}

export type ApnsDeviceRow = {
  id: string;
  deviceToken: string;
  environment: ApnsEnvironment;
  bundleId: string;
  deviceName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export async function upsertApnsDevice(
  userId: string,
  input: {
    deviceToken: string;
    environment: ApnsEnvironment;
    bundleId: string;
    deviceName: string | null;
  },
): Promise<ApnsDeviceRow | null> {
  const normalizedToken = input.deviceToken.trim().toLowerCase();
  const [row] = await db
    .insert(apnsDevices)
    .values({
      userId,
      deviceToken: normalizedToken,
      environment: input.environment,
      bundleId: input.bundleId,
      deviceName: input.deviceName,
    })
    .onConflictDoUpdate({
      target: apnsDevices.deviceToken,
      set: {
        environment: input.environment,
        bundleId: input.bundleId,
        deviceName: input.deviceName,
        updatedAt: new Date(),
      },
      // Prevent another account from hijacking an existing device token.
      setWhere: eq(apnsDevices.userId, userId),
    })
    .returning({
      id: apnsDevices.id,
      deviceToken: apnsDevices.deviceToken,
      environment: apnsDevices.environment,
      bundleId: apnsDevices.bundleId,
      deviceName: apnsDevices.deviceName,
      createdAt: apnsDevices.createdAt,
      updatedAt: apnsDevices.updatedAt,
    });
  return row ?? null;
}

export async function removeApnsDevice(userId: string, deviceToken: string) {
  const normalizedToken = deviceToken.trim().toLowerCase();
  const [row] = await db
    .delete(apnsDevices)
    .where(and(eq(apnsDevices.userId, userId), eq(apnsDevices.deviceToken, normalizedToken)))
    .returning({ id: apnsDevices.id });
  return row ?? null;
}

export async function removeApnsDeviceById(userId: string, id: string) {
  const [row] = await db
    .delete(apnsDevices)
    .where(and(eq(apnsDevices.userId, userId), eq(apnsDevices.id, id)))
    .returning({ id: apnsDevices.id });
  return row ?? null;
}
