"use client";

import { LogOut, Settings } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AnimatedSidebarFooter,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  useAnimatedSidebar,
} from "@/components/motion/animated-sidebar";
import { ThemeToggle } from "@/components/motion/theme-toggle";
import { signOut } from "@/lib/auth/client";
import { cn } from "@/lib/utils";

export function SidebarFooterSection() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { open, isMobile } = useAnimatedSidebar();
  const compact = !open && !isMobile;

  function openSettings() {
    // The dedicated settings route already renders SettingsContent. Do not
    // layer the query-driven settings dialog over the same page.
    if (pathname === "/settings") return;
    const p = new URLSearchParams(searchParams.toString());
    p.set("settings", "appearance");
    router.replace(`${pathname}?${p.toString()}`);
  }

  return (
    <AnimatedSidebarFooter className="mx-3 w-auto border-border/60 px-0 pt-2">
      <AnimatedSidebarMenu>
        <AnimatedSidebarMenuItem
          className={cn("flex gap-1", compact ? "flex-col items-center" : "items-center")}
        >
          <AnimatedSidebarMenuButton
            icon={<Settings className="size-4" />}
            isActive={pathname === "/settings"}
            onSelect={openSettings}
            className={!compact ? "flex-1" : undefined}
          >
            设置
          </AnimatedSidebarMenuButton>
          <ThemeToggle
            variant="circle-blur"
            className="size-9 shrink-0 rounded-xl text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            iconClassName="size-4"
          />
          <button
            type="button"
            aria-label="退出登录"
            title="退出登录"
            onClick={() => void signOut().then(() => router.push("/login"))}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="size-4" />
          </button>
        </AnimatedSidebarMenuItem>
      </AnimatedSidebarMenu>
    </AnimatedSidebarFooter>
  );
}
