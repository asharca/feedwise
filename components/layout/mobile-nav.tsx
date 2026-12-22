"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PanelLeft } from "lucide-react";
import { AnimatedSidebarTrigger } from "@/components/motion/animated-sidebar";
import { isNavActive, PRIMARY_NAV } from "@/components/layout/nav-items";
import { cn } from "@/lib/utils";

const ITEM =
  "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-none text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** Phone navigation: the main views one tap away, subscriptions in the drawer. */
export function MobileNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // An open article gets the full height; its own toolbar leads back.
  if (searchParams.has("articleId")) return null;
  return (
    <nav aria-label="主导航" className="flex shrink-0 border-t border-border md:hidden">
      {PRIMARY_NAV.map((item) => {
        const active = isNavActive(item, pathname, searchParams);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(ITEM, active ? "font-medium text-foreground" : "text-muted-foreground")}
          >
            <item.icon aria-hidden="true" className="size-5" />
            {item.label}
          </Link>
        );
      })}
      <AnimatedSidebarTrigger
        aria-label="打开订阅列表"
        className={cn(ITEM, "text-muted-foreground")}
      >
        <PanelLeft aria-hidden="true" className="size-5" />
        订阅
      </AnimatedSidebarTrigger>
    </nav>
  );
}
