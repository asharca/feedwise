import {
  CircleDot,
  Clock,
  Compass,
  Flame,
  Home,
  type LucideIcon,
  Star,
  Tag,
  TrendingUp,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/reader?view=all", label: "首页", icon: Home },
  { href: "/reader?view=unread", label: "未读", icon: CircleDot },
  { href: "/reader?view=starred", label: "收藏", icon: Star },
  { href: "/hot", label: "热点", icon: Flame },
  { href: "/market", label: "行情", icon: TrendingUp },
];

export const MORE_NAV: readonly NavItem[] = [
  { href: "/reader/tags", label: "标签", icon: Tag },
  { href: "/reader/history", label: "阅读历史", icon: Clock },
  { href: "/discover", label: "发现订阅源", icon: Compass },
];

export function isNavActive({ href }: NavItem, pathname: string, params: URLSearchParams) {
  const [path, query] = href.split("?");
  if (!query) return pathname === path || pathname.startsWith(`${path}/`);
  return (
    pathname === path &&
    !["feedId", "folderId", "tag", "search"].some((key) => params.has(key)) &&
    (params.get("view") ?? "all") === new URLSearchParams(query).get("view")
  );
}

/** Backlogs run into the tens of thousands; past a point only "a lot" matters. */
export function formatUnread(count: number): string {
  return count > 999 ? "999+" : String(count);
}
