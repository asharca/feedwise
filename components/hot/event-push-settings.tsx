"use client";

import Link from "next/link";
import { Checkbox } from "@/components/motion/checkbox";
import { useFollowHotEvent } from "@/lib/hooks/use-hot";
import { useNotificationChannels } from "@/lib/hooks/use-market";
import { toast } from "@/lib/toast";

/** Where new coverage of a followed event is pushed to. */
export function EventPushSettings({
  eventId,
  channelIds,
}: {
  eventId: string;
  channelIds: string[];
}) {
  const { data } = useNotificationChannels();
  const follow = useFollowHotEvent();
  const channels = data?.filter((channel) => channel.enabled);
  if (!channels) return null;
  return (
    <section aria-labelledby="push-heading" className="rounded-xl border bg-card p-4">
      <h2 id="push-heading" className="text-sm font-semibold">
        进展推送
      </h2>
      {channels.length === 0 ? (
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          还没有可用的通知渠道，先到
          <Link href="/settings" className="mx-1 text-primary hover:underline">
            设置
          </Link>
          中添加。
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            有新平台或新报道跟进时推送，最多每 30 分钟一次
          </p>
          <div className="mt-3 flex flex-col items-start gap-2.5">
            {channels.map((channel) => (
              <Checkbox
                key={channel.id}
                label={channel.name}
                checked={channelIds.includes(channel.id)}
                disabled={follow.isPending}
                onCheckedChange={(checked) =>
                  follow.mutate(
                    {
                      id: eventId,
                      channelIds: checked
                        ? [...channelIds, channel.id]
                        : channelIds.filter((id) => id !== channel.id),
                    },
                    { onError: (error) => toast.error(`保存失败：${error.message}`) },
                  )
                }
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
