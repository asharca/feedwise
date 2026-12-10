import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { LandingPage } from "@/components/landing/landing-page";

const PAGE_TITLE = "Feedwise — 自托管的全网信息收集平台";
const PAGE_DESCRIPTION =
  "把 RSS、热榜、任意网页汇成一条信息流，去重、筛选、推送都在你自己的服务器上。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    type: "website",
    locale: "zh_CN",
    siteName: "Feedwise",
  },
};

export default async function RootPage() {
  const session = await getSession();
  if (session) redirect("/reader");

  return <LandingPage />;
}
