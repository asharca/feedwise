"use client";

import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import {
  CircleDot,
  Clock,
  Compass,
  Download,
  Flame,
  Folder as FolderIcon,
  FolderPlus,
  Home,
  Monitor,
  Moon,
  Plus,
  Rss,
  Search,
  Settings,
  Sparkles,
  Star,
  Sun,
  Tag,
  TrendingUp,
} from "lucide-react";
import { useAnimatedSidebar } from "@/components/motion/animated-sidebar";
import { CommandPalette, type CommandItem } from "@/components/motion/command-palette";
import { formatUnread } from "./nav-items";
import type { FolderGroupData } from "./sidebar/use-sidebar-data";
import type { Subscription } from "./sidebar/types";

export interface GlobalCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subs: Subscription[];
  folderGroups: FolderGroupData[];
  totalUnread: number;
  onOpenAiChat: () => void;
  onOpenAddFeed: () => void;
  onOpenCreateFolder: () => void;
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
      {formatUnread(count)}
    </span>
  );
}

export function GlobalCommandPalette({
  open,
  onOpenChange,
  subs,
  folderGroups,
  totalUnread,
  onOpenAiChat,
  onOpenAddFeed,
  onOpenCreateFolder,
}: GlobalCommandPaletteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { setTheme } = useTheme();
  const { setOpenMobile } = useAnimatedSidebar();

  const items = useMemo<CommandItem[]>(() => {
    const go = (href: string) => {
      setOpenMobile(false);
      router.push(href);
    };

    const openSettings = () => {
      setOpenMobile(false);
      if (pathname === "/settings") return;
      const p = new URLSearchParams(searchParams.toString());
      p.set("settings", "appearance");
      router.replace(`${pathname}?${p.toString()}`);
    };

    const navItems: CommandItem[] = [
      {
        id: "nav-home",
        label: "首页",
        group: "导航",
        icon: Home,
        keywords: ["home", "dashboard", "今日阅读"],
        onSelect: () => go("/reader?view=all"),
      },
      {
        id: "nav-unread",
        label: "未读文章",
        group: "导航",
        icon: CircleDot,
        keywords: ["unread", "未读"],
        badge: <UnreadBadge count={totalUnread} />,
        onSelect: () => go("/reader?view=unread"),
      },
      {
        id: "nav-starred",
        label: "收藏文章",
        group: "导航",
        icon: Star,
        keywords: ["starred", "favorites", "星标"],
        onSelect: () => go("/reader?view=starred"),
      },
      {
        id: "nav-hot",
        label: "热点",
        group: "导航",
        icon: Flame,
        keywords: ["hot", "trending", "热榜"],
        onSelect: () => go("/hot"),
      },
      {
        id: "nav-search",
        label: "搜索文章",
        group: "导航",
        icon: Search,
        keywords: ["search", "find", "查找"],
        onSelect: () => go("/reader?search="),
      },
      {
        id: "nav-tags",
        label: "标签管理",
        group: "导航",
        icon: Tag,
        keywords: ["tags", "标签"],
        onSelect: () => go("/reader/tags"),
      },
      {
        id: "nav-history",
        label: "阅读历史",
        group: "导航",
        icon: Clock,
        keywords: ["history", "历史"],
        onSelect: () => go("/reader/history"),
      },
      {
        id: "nav-discover",
        label: "发现 RSSHub 源",
        group: "导航",
        icon: Compass,
        keywords: ["discover", "rsshub", "订阅源"],
        onSelect: () => go("/discover"),
      },
      {
        id: "nav-market",
        label: "行情监控",
        group: "导航",
        icon: TrendingUp,
        keywords: ["market", "crypto", "gpu", "行情"],
        onSelect: () => go("/market"),
      },
    ];

    const actionItems: CommandItem[] = [
      {
        id: "act-ai",
        label: "AI 对话",
        group: "快捷操作",
        icon: Sparkles,
        keywords: ["ai", "chat", "助手", "总结"],
        onSelect: onOpenAiChat,
      },
      {
        id: "act-add-feed",
        label: "添加 RSS 订阅",
        group: "快捷操作",
        icon: Plus,
        keywords: ["add", "subscribe", "rss", "新建订阅"],
        onSelect: onOpenAddFeed,
      },
      {
        id: "act-add-folder",
        label: "新建文件夹",
        group: "快捷操作",
        icon: FolderPlus,
        keywords: ["folder", "category", "分类"],
        onSelect: onOpenCreateFolder,
      },
      {
        id: "act-settings",
        label: "打开设置",
        group: "快捷操作",
        icon: Settings,
        keywords: ["settings", "preferences", "外观", "兴趣推送", "即时提醒", "通知渠道"],
        onSelect: openSettings,
      },
      {
        id: "act-theme-light",
        label: "切换浅色模式",
        group: "快捷操作",
        icon: Sun,
        keywords: ["light", "theme", "亮色"],
        onSelect: () => setTheme("light"),
      },
      {
        id: "act-theme-dark",
        label: "切换深色模式",
        group: "快捷操作",
        icon: Moon,
        keywords: ["dark", "theme", "暗色"],
        onSelect: () => setTheme("dark"),
      },
      {
        id: "act-theme-system",
        label: "跟随系统主题",
        group: "快捷操作",
        icon: Monitor,
        keywords: ["system", "theme", "自动"],
        onSelect: () => setTheme("system"),
      },
      {
        id: "act-export-opml",
        label: "导出 OPML",
        group: "快捷操作",
        icon: Download,
        keywords: ["opml", "export", "备份"],
        onSelect: () => {
          window.location.href = "/api/opml/export";
        },
      },
    ];

    const folderItems: CommandItem[] = folderGroups.map(({ folder, unreadCount }) => ({
      id: `folder-${folder.id}`,
      label: folder.name,
      group: "分类文件夹",
      icon: FolderIcon,
      keywords: ["folder", "分类"],
      badge: <UnreadBadge count={unreadCount} />,
      onSelect: () => go(`/reader?folderId=${encodeURIComponent(folder.id)}&view=all`),
    }));

    const feedItems: CommandItem[] = subs.map((sub) => ({
      id: `feed-${sub.id}`,
      label: sub.title || sub.feedTitle || sub.url,
      group: "订阅源",
      icon: Rss,
      keywords: [sub.url, sub.feedTitle ?? ""].filter(Boolean),
      badge: <UnreadBadge count={sub.unreadCount ?? 0} />,
      onSelect: () => go(`/reader?feedId=${encodeURIComponent(sub.feedId)}&view=all`),
    }));

    return [...navItems, ...actionItems, ...folderItems, ...feedItems];
  }, [
    folderGroups,
    onOpenAddFeed,
    onOpenAiChat,
    onOpenCreateFolder,
    pathname,
    router,
    searchParams,
    setOpenMobile,
    setTheme,
    subs,
    totalUnread,
  ]);

  return (
    <CommandPalette
      open={open}
      onOpenChange={onOpenChange}
      items={items}
      shortcut="k"
      fallback={(query) => ({
        id: "search-articles",
        label: `搜索文章「${query}」`,
        group: "搜索",
        icon: Search,
        onSelect: () => {
          setOpenMobile(false);
          router.push(`/reader?search=${encodeURIComponent(query)}`);
        },
      })}
      placeholder="搜索文章，或跳转到订阅源、页面…"
      emptyMessage="没有找到匹配的命令或订阅源"
    />
  );
}
