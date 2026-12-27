import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { InstantAlerts } from "@/components/settings/instant-alerts";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function show(banner = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    createElement(QueryClientProvider, { client }, createElement(InstantAlerts, { banner })),
  );
}

function browser(permission: NotificationPermission) {
  const requestPermission = vi.fn().mockResolvedValue(permission);
  const subscription = {
    endpoint: "https://push.example/device",
    keys: { p256dh: "key", auth: "secret" },
  };
  const subscribe = vi.fn().mockResolvedValue({ toJSON: () => subscription });
  const pushManager = { getSubscription: async () => null, subscribe };
  vi.stubGlobal("Notification", { requestPermission });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("navigator", {
    serviceWorker: { register: vi.fn(), ready: Promise.resolve({ pushManager }) },
  });
  return { requestPermission, subscription, subscribe };
}

function server(available: boolean, rejectSubscription = false, names = ["Bark"]) {
  const actions: unknown[] = [];
  const subscriptions: unknown[] = [];
  let status = { enabled: false, ignored: false, available };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/notification-channels") {
      return Response.json({
        success: true,
        data: names.map((name) => ({ id: name, name, enabled: true })),
      });
    }
    if (url === "/api/push/vapid-public-key") {
      return Response.json({ success: true, data: { publicKey: "AQID" } });
    }
    if (url === "/api/push/subscriptions") {
      subscriptions.push(JSON.parse(String(init.body)));
      if (rejectSubscription) {
        return Response.json({ success: false, error: "此订阅已绑定其他账户" }, { status: 409 });
      }
      status.available = true;
      return Response.json({ success: true, data: { id: "device" } });
    }
    if (url !== "/api/instant") throw new Error(url);
    if (init.method === "POST") {
      const body = JSON.parse(String(init.body));
      actions.push(body);
      if (body.action === "enable" && !status.available) {
        return Response.json({ success: false, error: "未注册" }, { status: 400 });
      }
      status = {
        enabled: body.action === "enable",
        ignored: body.action !== "enable",
        available: status.available,
      };
    }
    return Response.json({ success: true, data: status });
  });
  return { actions, subscriptions };
}

it("persists ignore and allows enabling and disabling existing channels from settings", async () => {
  const { requestPermission } = browser("denied");
  const { actions } = server(true);
  const banner = show();
  fireEvent.click(await screen.findByRole("button", { name: "忽略" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "即时提醒" })).toBeNull());
  banner.unmount();
  show();
  show(false);
  await screen.findByText(/通过Bark推送/);
  const enable = screen.getByRole("button", { name: "开启即时提醒" });
  expect(screen.queryByRole("button", { name: "忽略" })).toBeNull();
  fireEvent.click(enable);
  fireEvent.click(await screen.findByRole("button", { name: "关闭即时提醒" }));
  await screen.findByRole("button", { name: "开启即时提醒" });
  expect(requestPermission).not.toHaveBeenCalled();
  expect(actions).toEqual([
    { action: "ignore", platform: "web" },
    { action: "enable", platform: "web" },
    { action: "disable", platform: "web" },
  ]);
});

it("only opts into the channel the user chose when several are available", async () => {
  const { actions } = server(true, false, ["Telegram", "Bark"]);
  show();
  const bark = await screen.findByRole("button", { name: "Bark" });
  const enable = screen.getByRole("button", { name: "开启即时提醒" });
  expect(enable.hasAttribute("disabled")).toBe(true);
  fireEvent.click(bark);
  fireEvent.click(enable);
  await waitFor(() => expect(screen.queryByRole("region", { name: "即时提醒" })).toBeNull());
  expect(actions).toEqual([{ action: "enable", platform: "web", channelIds: ["Bark"] }]);
});

it("registers the browser subscription before enabling and suppresses the enabled banner", async () => {
  const { subscription, subscribe, requestPermission } = browser("granted");
  const { actions, subscriptions } = server(false);
  show();
  const enable = await screen.findByRole("button", { name: "开启即时提醒" });
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(enable);
  await waitFor(() => expect(screen.queryByRole("region", { name: "即时提醒" })).toBeNull());
  expect(subscribe).toHaveBeenCalledWith({
    userVisibleOnly: true,
    applicationServerKey: new Uint8Array([1, 2, 3]),
  });
  expect(subscriptions).toEqual([subscription]);
  expect(actions).toEqual([{ action: "enable", platform: "web" }]);
});

it.each(["denied", "granted"] as const)(
  "keeps the prompt when registration fails (%s)",
  async (permission) => {
    browser(permission);
    const { actions, subscriptions } = server(false, true);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "开启即时提醒" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining(permission === "denied" ? "允许通知" : "其他账户"),
      ),
    );
    expect(screen.getByRole("button", { name: "开启即时提醒" }).hasAttribute("disabled")).toBe(
      false,
    );
    expect(subscriptions).toHaveLength(permission === "denied" ? 0 : 1);
    expect(actions).toEqual([]);
  },
);
