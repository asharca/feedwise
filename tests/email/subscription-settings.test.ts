import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ select: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));

import { getSubscriptionSettings } from "@/lib/email/subscription-settings";

describe("legacy email subscriptions", () => {
  it("keeps scope and click preferences without returning old schedules or secret values", async () => {
    const rows = [
      [
        {
          id: "sub",
          enabled: true,
          frequency: "daily",
          sendTime: "04:00",
          cronExpression: "*/5 * * * *",
          nextScheduledAt: new Date("2024-01-01T00:00:00Z"),
          smtpHost: "smtp.example.com",
          smtpPass: "private password",
          emailApiKey: "private key",
          autoSaveOnClick: true,
          markReadOnClick: false,
        },
      ],
      [{ tagId: "tag" }],
      [{ feedId: "feed" }],
    ];
    db.select.mockImplementation(() => ({ from: () => ({ where: () => rows.shift() }) }));
    const settings = await getSubscriptionSettings("reader");
    expect(settings).toEqual({
      enabled: true,
      selectedTags: ["tag"],
      selectedFeeds: ["feed"],
      smtpHost: "smtp.example.com",
      hasSmtpPass: true,
      hasEmailApiKey: true,
      autoSaveOnClick: true,
      markReadOnClick: false,
    });
  });
});
