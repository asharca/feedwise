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
  if (!devices.data.length) return null;
  const names = new Map<string, number>();
  for (const { name } of devices.data) names.set(name, (names.get(name) ?? 0) + 1);
  const order = new Map<string, number>();
  return (
    <Card>
      <CardHeader>
        <CardTitle>热点通知</CardTitle>
        <CardDescription>分别选择每台设备接收的提醒，不影响其他通知。</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {devices.data.map((device) => {
            const index = (order.get(device.name) ?? 0) + 1;
            order.set(device.name, index);
            const name = names.get(device.name) === 1 ? device.name : `${device.name} (${index})`;
            return (
              <li key={device.id} className="flex flex-wrap items-center gap-4 py-3 text-sm">
                <div className="min-w-0 flex-1 basis-36 break-words">{name}</div>
                {(["instant", "brief"] as const).map((kind) => {
                  const label = kind === "instant" ? "即时" : "简报";
                  return (
                    <div key={kind} className="flex items-center gap-2">
                      {label}
                      <Switch
                        ariaLabel={`${name} ${label}`}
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
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
