"use client";

import { Home, CircleDot, Star, Search, Tag, Clock, Compass, Flame, TrendingUp } from "lucide-react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  AnimatedSidebarGroup,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
} from "@/components/motion/animated-sidebar";
import { AnimatedNumber } from "@/components/motion/animated-number";

const smartViews = [
  { key: "all", label: "Home", icon: Home },
  { key: "hot", label: "Trending", icon: Flame },
  { key: "unread", label: "Unread", icon: CircleDot },
  { key: "starred", label: "Starred", icon: Star },
] as const;

const navLinks = [
  { href: "/reader?search=", label: "Search", icon: Search },
  { href: "/reader/tags", label: "Tags", icon: Tag },
  { href: "/reader/history", label: "History", icon: Clock },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/market", label: "Market", icon: TrendingUp },
] as const;

export interface SidebarNavProps {
  totalUnread: number;
}

export function SidebarNav({ totalUnread }: SidebarNavProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const activeFeedId = searchParams.get("feedId");
  const activeFolderId = searchParams.get("folderId");
  const activeView = searchParams.get("view") ?? "all";

  return (
    <AnimatedSidebarGroup className="px-0">
      <AnimatedSidebarMenu>
        {smartViews.map(({ key, label, icon: Icon }) => {
          const isActive =
            key === "hot"
              ? pathname === "/hot"
              : activeView === key &&
                !activeFeedId &&
                !activeFolderId &&
                !searchParams.has("search") &&
                pathname === "/reader";
          return (
            <AnimatedSidebarMenuItem key={key}>
              <AnimatedSidebarMenuButton
                icon={<Icon className="size-4" />}
                isActive={isActive}
                badge={
                  key === "unread" && totalUnread > 0 ? (
                    <AnimatedNumber value={totalUnread} className="tabular-nums" />
                  ) : undefined
                }
                onSelect={() => {
                  if (key === "hot") router.push("/hot");
                  else router.replace(`/reader?view=${key}`);
                }}
              >
                {label}
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
          );
        })}
        {navLinks.map(({ href, label, icon: Icon }) => {
          // Search lives at /reader?search=… so pathname alone can't tell
          // it apart from Home — check the query string too.
          const isSearchLink = href.startsWith("/reader?search");
          const isActive = isSearchLink
            ? pathname === "/reader" && searchParams.has("search")
            : pathname === href;
          return (
            <AnimatedSidebarMenuItem key={href}>
              <AnimatedSidebarMenuButton
                icon={<Icon className="size-4" />}
                isActive={isActive}
                onSelect={() => {
                  // Same-URL clicks don't navigate; for Search, refocus
                  // the page's input so the click still feels responsive.
                  if (isSearchLink && isActive) {
                    window.dispatchEvent(new CustomEvent("feedwise:focus-search"));
                  } else {
                    router.push(href);
                  }
                }}
              >
                {label}
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
          );
        })}
      </AnimatedSidebarMenu>
    </AnimatedSidebarGroup>
  );
}
