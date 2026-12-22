"use client";

import {
  AlertTriangle,
  CheckCheck,
  Film,
  FolderOpen,
  Headphones,
  Image as ImageIcon,
  MoreHorizontal,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { ContentView } from "@/lib/db/schema-types";
import {
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  useAnimatedSidebar,
} from "@/components/motion/animated-sidebar";
import { AnimatedDropdown, type AnimatedDropdownItem } from "@/components/motion/animated-dropdown";
import { formatUnread } from "@/components/layout/nav-items";
import { CONTENT_VIEW_LABELS, getEffectiveView } from "./content-view-meta";
import { FeedIcon } from "./feed-icon";
import type { Folder, Subscription } from "./types";

const VIEW_ICON_MAP: Partial<Record<ContentView, typeof ImageIcon>> = {
  picture: ImageIcon,
  video: Film,
  audio: Headphones,
};

export interface FeedItemActions {
  onNavigate: (sub: Subscription) => void;
  onMarkAllRead: (sub: Subscription) => void;
  onRefresh: (sub: Subscription) => void;
  onOpenSettings: (sub: Subscription) => void;
  onMoveToFolder: (sub: Subscription, folderId: string | null) => void;
  onDelete: (sub: Subscription) => void;
}

export interface FeedItemProps {
  sub: Subscription;
  folders: Folder[];
  isActive: boolean;
  actions: FeedItemActions;
}

function feedMenuItems(sub: Subscription, folders: Folder[], actions: FeedItemActions) {
  const items: AnimatedDropdownItem[] = [];
  if ((sub.unreadCount ?? 0) > 0) {
    items.push(
      {
        id: "read-all",
        label: "全部标为已读",
        textValue: "全部标为已读",
        icon: <CheckCheck className="size-4" />,
        onSelect: () => actions.onMarkAllRead(sub),
      },
      { id: "sep-read", kind: "separator" },
    );
  }
  const refreshLabel = sub.lastFetchError ? "立即重试" : "立即刷新";
  items.push(
    {
      id: "refresh",
      label: refreshLabel,
      textValue: refreshLabel,
      icon: <RefreshCw className="size-4" />,
      onSelect: () => actions.onRefresh(sub),
    },
    {
      id: "settings",
      label: "订阅设置",
      textValue: "订阅设置",
      icon: <SlidersHorizontal className="size-4" />,
      onSelect: () => actions.onOpenSettings(sub),
    },
    {
      id: "move",
      kind: "submenu",
      label: "移动到文件夹",
      textValue: "移动到文件夹",
      icon: <FolderOpen className="size-4" />,
      items: [
        {
          id: "move-none",
          label: "未分类",
          textValue: "未分类",
          disabled: sub.folderId === null,
          onSelect: () => actions.onMoveToFolder(sub, null),
        },
        ...folders.map(
          (f): AnimatedDropdownItem => ({
            id: `move-${f.id}`,
            label: f.name,
            textValue: f.name,
            disabled: sub.folderId === f.id,
            onSelect: () => actions.onMoveToFolder(sub, f.id),
          }),
        ),
      ],
    },
    { id: "sep-delete", kind: "separator" },
    {
      id: "delete",
      label: "取消订阅",
      textValue: "取消订阅",
      destructive: true,
      icon: <Trash2 className="size-4" />,
      onSelect: () => actions.onDelete(sub),
    },
  );
  return items;
}

export function FeedItem({ sub, folders, isActive, actions }: FeedItemProps) {
  const { open, isMobile } = useAnimatedSidebar();
  const compact = !open && !isMobile;
  const name = sub.title || sub.feedTitle || sub.url;
  const effectiveView = getEffectiveView(sub);
  const ViewIcon = effectiveView !== "article" ? VIEW_ICON_MAP[effectiveView] : undefined;
  const failures = sub.consecutiveFailures ?? 0;

  const badge = (
    <span className="flex items-center gap-1.5 transition-opacity md:group-hover/feed:opacity-0 md:group-focus-within/feed:opacity-0">
      {ViewIcon && (
        <span
          title={`显示方式：${CONTENT_VIEW_LABELS[effectiveView]}`}
          aria-label={`显示方式：${CONTENT_VIEW_LABELS[effectiveView]}`}
          className="inline-flex items-center"
        >
          <ViewIcon className="size-3" aria-hidden="true" />
        </span>
      )}
      {sub.lastFetchError && (
        <span
          title={
            failures > 1 ? `${sub.lastFetchError}（连续失败 ${failures} 次）` : sub.lastFetchError
          }
          className="inline-flex items-center gap-0.5 text-destructive"
        >
          <AlertTriangle className="size-3" />
          {failures >= 3 && <span className="tabular-nums">{failures}</span>}
        </span>
      )}
      {sub.unreadCount != null && sub.unreadCount > 0 && (
        <span className="tabular-nums">{formatUnread(sub.unreadCount)}</span>
      )}
    </span>
  );

  return (
    <AnimatedSidebarMenuItem className="group/feed">
      <AnimatedSidebarMenuButton
        icon={<FeedIcon url={sub.iconUrl} siteUrl={sub.siteUrl} feedUrl={sub.url} name={name} />}
        isActive={isActive}
        badge={badge}
        onSelect={() => actions.onNavigate(sub)}
        className="group-hover/feed:bg-muted/70 group-hover/feed:text-foreground max-md:pr-9"
      >
        {name}
      </AnimatedSidebarMenuButton>
      {!compact && (
        <div className="absolute top-1/2 right-1.5 z-20 -translate-y-1/2 opacity-0 transition-opacity group-hover/feed:opacity-100 group-focus-within/feed:opacity-100 has-[[aria-expanded=true]]:opacity-100 max-md:opacity-100">
          <AnimatedDropdown
            ariaLabel={`${name} 操作`}
            align="end"
            menuWidth={208}
            triggerClassName="inline-flex size-6 items-center justify-center p-0 [&>svg:last-child]:hidden border-0 bg-transparent rounded-lg text-muted-foreground outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            trigger={<MoreHorizontal className="size-3.5" />}
            items={feedMenuItems(sub, folders, actions)}
          />
        </div>
      )}
    </AnimatedSidebarMenuItem>
  );
}
