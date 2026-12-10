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
        <AnimatedSidebarMenuItem>
          <AnimatedSidebarMenuButton
            icon={<Settings className="size-4" />}
            isActive={pathname === "/settings"}
            onSelect={openSettings}
          >
            设置
          </AnimatedSidebarMenuButton>
        </AnimatedSidebarMenuItem>
        <AnimatedSidebarMenuItem>
          <AnimatedSidebarMenuButton
            icon={<LogOut className="size-4" />}
            onSelect={() => signOut().then(() => router.push("/login"))}
          >
            退出登录
          </AnimatedSidebarMenuButton>
        </AnimatedSidebarMenuItem>
      </AnimatedSidebarMenu>
      <div
        className={cn(
          "flex items-center gap-2 px-3 pt-1 text-xs text-muted-foreground",
          compact && "justify-center px-0",
        )}
      >
        {!compact && <span className="flex-1">外观</span>}
        <ThemeToggle
          variant="circle-blur"
          className="size-8 rounded-xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          iconClassName="size-4"
        />
      </div>
    </AnimatedSidebarFooter>
  );
}
