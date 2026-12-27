"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/motion/card";
import { Switch } from "@/components/motion/switch";
import type { DeviceChange, RadarDevice } from "@/lib/db/queries/radar-devices";
import { apiFetch } from "@/lib/query/api";
import { toast } from "@/lib/toast";
import { SectionErrorState, SectionLoadingState } from "./section-state";

export const radarDevicesKey = ["push", "radar-devices"] as const;
const endpoint = "/api/radar/devices";

export function RadarDevices() {
  const client = useQueryClient();
  const devices = useQuery({
    queryKey: radarDevicesKey,
    queryFn: () => apiFetch<RadarDevice[]>(endpoint),
    staleTime: 0,
  });
  const update = useMutation({
    mutationFn: (json: DeviceChange) => apiFetch<DeviceChange>(endpoint, { method: "PATCH", json }),
    onSuccess: ({ id, kind, enabled }) => {
      client.setQueryData<RadarDevice[]>(radarDevicesKey, (rows) =>
        rows?.map((row) => (row.id === id ? { ...row, [kind]: enabled } : row)),
      );
    },
    onError: (error) => {
      toast.error(error.message);
      void devices.refetch();
    },
  });
  if (devices.isPending) return <SectionLoadingState label="热点推送设备" />;
  if (devices.isError) {
    return (
      <SectionErrorState
        label="热点推送设备"
        error={devices.error}
        onRetry={() => void devices.refetch()}
      />
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>个性化热点推送设备</CardTitle>
        <CardDescription>
          仅接收已选渠道的热点提醒。简报开关同时控制早报和晚报，其他通知不受影响。
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!devices.data.length && (
          <p className="text-sm text-muted-foreground">请先在浏览器或客户端启用推送。</p>
        )}
        <ul className="divide-y divide-border">
          {devices.data.map((device) => (
            <li key={device.id} className="flex flex-wrap items-center gap-4 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-36 break-words">
                {device.name}
                <p className="text-xs text-muted-foreground">
                  {device.type === "apns" ? "APNs" : "Web Push"} · {device.id.slice(0, 8)}
                </p>
              </div>
              {(["instant", "brief"] as const).map((kind) => {
                const label = kind === "instant" ? "即时" : "简报";
                return (
                  <div key={kind} className="flex items-center gap-2">
                    {label}
                    <Switch
                      ariaLabel={`${device.name} ${device.id.slice(0, 8)} ${label}`}
                      checked={device[kind]}
                      disabled={update.isPending}
                      onCheckedChange={(enabled) =>
                        update.mutate({ id: device.id, type: device.type, kind, enabled })
                      }
                    />
                  </div>
                );
              })}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
