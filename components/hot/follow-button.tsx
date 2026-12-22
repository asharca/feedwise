"use client";

import { Star } from "lucide-react";
import { Button, type ButtonProps } from "@/components/motion/button";
import { useFollowHotEvent } from "@/lib/hooks/use-hot";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

interface FollowButtonProps {
  event: { id: string; title: string };
  followed: boolean;
  /** Icon only, for lists. */
  compact?: boolean;
  className?: string;
}

export function FollowButton({ event, followed, compact, className }: FollowButtonProps) {
  const follow = useFollowHotEvent();
  const size: ButtonProps["size"] = compact ? "icon" : "sm";
  return (
    <Button
      variant={compact ? "ghost" : "outline"}
      size={size}
      className={className}
      disabled={follow.isPending}
      aria-pressed={followed}
      aria-label={compact ? `关注：${event.title}` : undefined}
      onClick={() =>
        follow.mutate(
          { id: event.id, channelIds: followed ? null : [] },
          { onError: (error) => toast.error(`操作失败：${error.message}`) },
        )
      }
    >
      <Star
        aria-hidden="true"
        className={cn("size-4", followed && "fill-amber-400 text-amber-400")}
      />
      {!compact && (followed ? "已关注" : "关注进展")}
    </Button>
  );
}
