import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import {
  getSubscriptionSettings,
  updateSubscriptionSettings,
  type SubscriptionSettings,
} from "@/lib/email/subscription-settings";

// z.object strips retired scheduling keys from older clients, even on mixed patches.
const updateSchema = z.object({
  enabled: z.boolean().optional(),
  selectedTags: z.array(z.string().uuid()).optional(),
  selectedFeeds: z.array(z.string().uuid()).optional(),
  smtpHost: z.string().optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpUser: z.string().optional(),
  smtpPass: z.string().optional(),
  smtpFrom: z.string().optional(),
  emailProvider: z.string().optional(),
  emailApiKey: z.string().optional(),
  autoSaveOnClick: z.boolean().optional(),
  markReadOnClick: z.boolean().optional(),
});

function response(settings: SubscriptionSettings | null) {
  return NextResponse.json({
    success: true,
    data: settings ?? { enabled: false, selectedTags: [], selectedFeeds: [], hasSmtpPass: false },
  });
}

export const GET = withAuth(async (_req, session) => {
  return response(await getSubscriptionSettings(session.user.id));
});

export const PUT = withAuth(async (req, session) => {
  const patch = updateSchema.parse(await req.json());
  return response(await updateSubscriptionSettings(session.user.id, patch));
});
