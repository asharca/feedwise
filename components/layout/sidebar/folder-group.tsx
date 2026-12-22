"use client";

import { Folder as FolderIcon, FolderOpen, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarMenuSub,
  useAnimatedSidebar,
} from "@/components/motion/animated-sidebar";
import { AnimatedDropdown } from "@/components/motion/animated-dropdown";
import { formatUnread } from "@/components/layout/nav-items";
import { FeedItem } from "./feed-item";
import type { FeedItemActions } from "./feed-item";
import type { Folder, Subscription } from "./types";

export interface FolderGroupProps {
  folder: Folder;
  folderSubs: Subscription[];
  folders: Folder[];
  unreadCount: number;
  isCollapsed: boolean;
  isActiveFolder: boolean;
  activeFeedId: string | null;
  onToggle: (folderId: string) => void;
  onViewAll: (folder: Folder) => void;
  onRename: (folder: Folder) => void;
  onDelete: (folder: Folder) => void;
  feedActions: FeedItemActions;
}

export function SortableFolderGroup(props: FolderGroupProps) {
  const {
    folder,
    folderSubs,
    folders,
    unreadCount,
    isCollapsed,
    isActiveFolder,
    activeFeedId,
    onToggle,
    onViewAll,
    onRename,
    onDelete,
    feedActions,
  } = props;
  const { open, isMobile } = useAnimatedSidebar();
  const compact = !open && !isMobile;

  const sortable = useSortable({ id: folder.id });
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = sortable;
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      title="点击折叠或展开，拖拽排序"
    >
      <AnimatedSidebarMenu>
        <AnimatedSidebarMenuItem>
          <div className="group/folder relative">
            <AnimatedSidebarMenuButton
              icon={
                isCollapsed ? <FolderIcon className="size-4" /> : <FolderOpen className="size-4" />
              }
              isActive={isActiveFolder}
              ariaExpanded={!isCollapsed}
              badge={
                unreadCount > 0 ? (
                  <span className="tabular-nums transition-opacity md:group-hover/folder:opacity-0">
                    {formatUnread(unreadCount)}
                  </span>
                ) : undefined
              }
              onSelect={() => onToggle(folder.id)}
              className="group-hover/folder:bg-muted/70 group-hover/folder:text-foreground max-md:pr-9"
            >
              {folder.name}
            </AnimatedSidebarMenuButton>
            {!compact && (
              <div className="absolute top-1/2 right-7 z-20 max-md:right-1.5 -translate-y-1/2 opacity-0 transition-opacity group-hover/folder:opacity-100 group-focus-within/folder:opacity-100 has-[[aria-expanded=true]]:opacity-100 max-md:opacity-100">
                <AnimatedDropdown
                  ariaLabel={`${folder.name} 操作`}
                  align="end"
                  menuWidth={208}
                  triggerClassName="inline-flex size-6 items-center justify-center p-0 [&>svg:last-child]:hidden border-0 bg-transparent rounded-lg text-muted-foreground outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  trigger={<MoreHorizontal className="size-3.5" />}
                  items={[
                    {
                      id: "view",
                      label: "查看文件夹全部文章",
                      textValue: "查看文件夹全部文章",
                      icon: <FolderOpen className="size-4" />,
                      onSelect: () => onViewAll(folder),
                    },
                    {
                      id: "rename",
                      label: "重命名",
                      textValue: "重命名",
                      icon: <Pencil className="size-4" />,
                      onSelect: () => onRename(folder),
                    },
                    { id: "sep", kind: "separator" },
                    {
                      id: "delete",
                      label: "删除文件夹",
                      textValue: "删除文件夹",
                      destructive: true,
                      icon: <Trash2 className="size-4" />,
                      onSelect: () => onDelete(folder),
                    },
                  ]}
                />
              </div>
            )}
          </div>
          <AnimatedSidebarMenuSub open={!isCollapsed} className="ml-4 pl-1.5">
            {folderSubs.length > 0 ? (
              folderSubs.map((sub) => (
                <FeedItem
                  key={sub.id}
                  sub={sub}
                  folders={folders}
                  isActive={activeFeedId === sub.feedId}
                  actions={feedActions}
                />
              ))
            ) : (
              <li className="px-3 py-1.5 text-xs text-muted-foreground">
                暂无订阅源，可在订阅菜单中选择移动到此文件夹。
              </li>
            )}
          </AnimatedSidebarMenuSub>
        </AnimatedSidebarMenuItem>
      </AnimatedSidebarMenu>
    </div>
  );
}
