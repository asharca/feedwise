import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { NotificationChannelDto } from "@/components/settings/types";
import {
  ensureServiceWorkerReady,
  isPushSupported,
  serializePushSubscription,
  urlBase64ToUint8Array,
} from "@/lib/push/client";
import { apiFetch } from "./api";
import { queryKeys } from "./keys";

export interface InstantStatus {
  enabled: boolean;
  ignored: boolean;
  available: boolean;
}

export const instantStatus = queryOptions({
  queryKey: queryKeys.settings.instant(),
  queryFn: ({ signal }) => apiFetch<InstantStatus>("/api/instant", { signal }),
  refetchOnWindowFocus: "always",
});

export const notificationChannels = queryOptions({
  queryKey: queryKeys.notificationChannels.all,
  queryFn: ({ signal }) =>
    apiFetch<NotificationChannelDto[]>("/api/notification-channels", { signal }),
});

export function refreshDelivery(client: QueryClient) {
  void client.invalidateQueries({ queryKey: queryKeys.settings.instant() });
  void client.invalidateQueries({ queryKey: queryKeys.settings.interests() });
}

export async function registerBrowserPush(client: QueryClient) {
  if (!isPushSupported()) {
    throw new Error("当前浏览器不支持通知，请在「通知渠道」中添加其他渠道。");
  }

  // Ask before doing any network I/O so the browser still sees the user's click.
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("请在浏览器站点设置中允许通知，或在「通知渠道」中添加其他渠道。");
  }
  const { publicKey } = await client.fetchQuery({
    queryKey: queryKeys.push.vapidKey(),
    queryFn: () => apiFetch<{ publicKey: string }>("/api/push/vapid-public-key"),
    retry: false,
  });
  const { pushManager } = await ensureServiceWorkerReady();
  const subscription =
    (await pushManager.getSubscription()) ??
    (await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  await apiFetch("/api/push/subscriptions", {
    method: "POST",
    json: serializePushSubscription(subscription),
  });
  client.setQueryData(queryKeys.push.subscription(), subscription);
  void client.invalidateQueries({ queryKey: queryKeys.notificationChannels.all });
  void client.invalidateQueries({ queryKey: queryKeys.push.devices() });
}
