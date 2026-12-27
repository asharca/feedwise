import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import {
  getUserEmail,
  getUserSMTPConfig,
  getSubscriptionSettings,
} from "@/lib/email/subscription-settings";
import { getArticlesForEmail } from "@/lib/email/digest-articles";
import { sendDigest } from "@/lib/email/sender";
import { renderDigestHtml } from "@/lib/email/templates/digest-html";
import { buildWeeklyDigest } from "@/lib/digest/weekly";
import { buildEmailLinkFn } from "@/lib/email/click-link";
import { mapSmtpError } from "@/lib/email/smtp-error";

export const POST = withAuth(async (req, session) => {
  const email = await getUserEmail(session.user.id);
  if (!email) {
    return NextResponse.json({ success: false, error: "No email found" }, { status: 400 });
  }

  const smtpConfig = await getUserSMTPConfig(session.user.id);

  if (!smtpConfig) {
    return NextResponse.json(
      {
        success: false,
        error: "SMTP not configured. Please configure your SMTP settings in the email settings.",
      },
      { status: 400 },
    );
  }

  const now = new Date();
  const articles = await getArticlesForEmail(session.user.id, now);
  const digest = buildWeeklyDigest(articles, now);
  const articleCount = digest.articleIds.length;

  // Honor the user's click-behavior settings (mark-read / star). When
  // NEXT_PUBLIC_APP_URL isn't configured we fall back to the request's
  // origin so the test email still has a working /api/r redirect to come
  // back to.
  const settings = await getSubscriptionSettings(session.user.id);
  const reqOrigin = new URL(req.url).origin;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || reqOrigin;
  const buildLink = buildEmailLinkFn(session.user.id, appUrl, {
    markReadOnClick: settings?.markReadOnClick,
    autoSaveOnClick: settings?.autoSaveOnClick,
  });

  const html = articleCount
    ? await renderDigestHtml(digest, buildLink)
    : "<p>Feedwise SMTP 测试成功。每周一上午 8 点（上海时间）有新内容时将发送每周精选。</p>";

  try {
    await sendDigest({
      to: email,
      subject: articleCount ? "Feedwise 每周精选 · 测试邮件" : "Feedwise SMTP 测试",
      html,
      smtpConfig,
    });

    return NextResponse.json({
      success: true,
      data: {
        sentTo: email,
        articleCount,
        smtpHost: smtpConfig.host,
        smtpPort: smtpConfig.port,
      },
    });
  } catch (err) {
    console.error("[test-digest] Error:", err);
    const errorMessage = mapSmtpError(err);
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
});
