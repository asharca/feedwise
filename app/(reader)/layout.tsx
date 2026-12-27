import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getSubscriptions, getFolders } from "@/lib/db/queries/feeds";
import { ChatPanel } from "@/components/ai-chat/chat-panel";
import { ChatPanelProvider } from "@/components/ai-chat/chat-panel-state";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { RealtimeBridge } from "@/components/realtime/realtime-bridge";
import { WorkspaceSidebarShell } from "@/components/workspace/workspace-sidebar-shell";
import { GlobalSettingsDialog } from "@/components/settings/global-settings-dialog";
import { InstantAlerts } from "@/components/settings/instant-alerts";

function toIsoString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  return Number.isNaN(value.getTime()) ? null : value.toISOString();
}

export default async function ReaderLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const [subscriptions, folders] = await Promise.all([
    getSubscriptions(session.user.id),
    getFolders(session.user.id),
  ]);

  return (
    <ChatPanelProvider>
      <WorkspaceSidebarShell
        scroll="none"
        className="reader-app-shell"
        style={
          {
            "--sidebar-width": "17rem",
            "--sidebar-width-icon": "4.25rem",
            "--workspace-sidebar-shell-background": "var(--sidebar)",
          } as React.CSSProperties
        }
        sidebar={
          <AppSidebar
            subscriptions={subscriptions.map((s) => ({
              ...s,
              lastFetchedAt: toIsoString(s.lastFetchedAt),
              nextFetchAt: toIsoString(s.nextFetchAt),
            }))}
            folders={folders.map((f) => ({ id: f.id, name: f.name, position: f.position }))}
          />
        }
      >
        <RealtimeBridge />
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <InstantAlerts banner />
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
            <Suspense>
              <MobileNav />
            </Suspense>
          </div>
          <ChatPanel />
        </div>
        <GlobalSettingsDialog />
      </WorkspaceSidebarShell>
    </ChatPanelProvider>
  );
}
