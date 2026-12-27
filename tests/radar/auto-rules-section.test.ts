import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AutoRulesSection } from "@/components/settings/auto-rules-section";
import { defaults } from "@/lib/radar/types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function showRules(channels: string[]) {
  const patches: unknown[] = [];
  const hot = {
    kind: "hot",
    channelIds: [],
    enabled: false,
    interests: [],
    excluded: [],
    minHeat: 20,
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    let data: unknown;
    switch (url) {
      case "/api/notification-channels":
        data = channels.map((name) => ({ id: name, name, enabled: true }));
        break;
      case "/api/auto-rules":
        data = [hot, { ...hot, kind: "market" }];
        break;
      case "/api/auto-rules/hot": {
        const patch = JSON.parse(String(init.body));
        patches.push(patch);
        data = Object.assign(hot, patch);
        break;
      }
      case "/api/radar/settings":
        data = defaults;
        break;
      case "/api/email/llm/config":
        return Response.json({ enabled: false });
      default:
        throw new Error(url);
    }
    return Response.json({ success: true, data });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(AutoRulesSection)));
  return patches;
}

it("allows an on-site radar without any channels while market notifications still require one", async () => {
  showRules([]);
  fireEvent.click(await screen.findByRole("switch", { name: "启用热点自动规则" }));
  await screen.findByText(/未选择通知渠道/);
  expect(screen.getByRole("switch", { name: "启用行情自动规则" }).hasAttribute("disabled")).toBe(
    true,
  );
  await screen.findByLabelText("关注方向");
  expect(screen.queryByText("通知时间与频率")).toBeNull();
  expect(screen.queryByLabelText("简报频率")).toBeNull();
});

it("does not opt into existing channels and permits removing the last one", async () => {
  const patches = showRules(["Telegram", "Bark"]);
  fireEvent.click(await screen.findByRole("switch", { name: "启用热点自动规则" }));
  const channel = await screen.findByRole("button", { name: "Bark" });
  expect(patches).toEqual([{ enabled: true }]);
  fireEvent.click(channel);
  await waitFor(() => expect(channel.getAttribute("aria-pressed")).toBe("true"));
  fireEvent.click(channel);
  await screen.findByText(/未选择通知渠道/);
  expect(patches).toEqual([{ enabled: true }, { channelIds: ["Bark"] }, { channelIds: [] }]);
});
