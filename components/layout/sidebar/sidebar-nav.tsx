"use client";

import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AnimatedSidebarGroup,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarMenuSub,
} from "@/components/motion/animated-sidebar";
import {
  formatUnread,
  isNavActive,
  MORE_NAV,
  type NavItem,
  PRIMARY_NAV,
} from "@/components/layout/nav-items";

export interface SidebarNavProps {
  totalUnread: number;
}

export function SidebarNav({ totalUnread }: SidebarNavProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [expanded, setExpanded] = useState(false);
  // Never hide the page the user is on.
  const showMore = expanded || MORE_NAV.some((item) => isNavActive(item, pathname, searchParams));

  const renderItem = (item: NavItem) => (
    <AnimatedSidebarMenuItem key={item.href}>
      <AnimatedSidebarMenuButton
        icon={<item.icon className="size-4" />}
        isActive={isNavActive(item, pathname, searchParams)}
        badge={
          item.label === "未读" && totalUnread > 0 ? (
            <span className="tabular-nums" title={`${totalUnread} 篇未读`}>
              {formatUnread(totalUnread)}
            </span>
          ) : undefined
        }
        onSelect={() => router.push(item.href)}
      >
        {item.label}
      </AnimatedSidebarMenuButton>
    </AnimatedSidebarMenuItem>
  );

  return (
    <AnimatedSidebarGroup className="px-0">
      <AnimatedSidebarMenu>
        {PRIMARY_NAV.map(renderItem)}
        <AnimatedSidebarMenuItem>
          <AnimatedSidebarMenuButton
            icon={<Ellipsis className="size-4" />}
            ariaExpanded={showMore}
            onSelect={() => setExpanded(!showMore)}
          >
            更多
          </AnimatedSidebarMenuButton>
          <AnimatedSidebarMenuSub open={showMore} className="ml-4 pl-1.5">
            {MORE_NAV.map(renderItem)}
          </AnimatedSidebarMenuSub>
        </AnimatedSidebarMenuItem>
      </AnimatedSidebarMenu>
    </AnimatedSidebarGroup>
  );
}
