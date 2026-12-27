import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { InterestsSection } from "@/components/settings/interests-section";
import { defaults } from "@/lib/radar/types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function showPreferences(enabled: boolean) {
  const patches: unknown[] = [];
  const hot = {
    kind: "hot",
    channelIds: enabled ? ["Bark"] : [],
    enabled,
    interests: [{ value: "robot", label: "机器人" }],
    excluded: [] as string[],
  };
  const market = { ...hot, kind: "market", interests: [] };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    let data: unknown;
    switch (url) {
      case "/api/instant":
        data = { enabled, available: enabled, ignored: !enabled };
        break;
      case "/api/notification-channels":
        data = ["Bark", "Telegram"].map((name) => ({ id: name, name, enabled: true }));
        break;
      case "/api/auto-rules":
        data = [hot, market];
        break;
      case "/api/auto-rules/hot": {
        const patch = JSON.parse(String(init.body));
        patches.push(patch);
        Object.assign(hot, patch);
        data = { ...hot, interests: hot.excluded.length ? [] : hot.interests };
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
  render(createElement(QueryClientProvider, { client }, createElement(InterestsSection)));
  return patches;
}

it("allows on-site topic editing and reversible interest exclusions with delivery off", async () => {
  const patches = showPreferences(false);
  await screen.findByLabelText("关注方向");
  fireEvent.click(screen.getByRole("button", { name: "不感兴趣：机器人" }));
  const restore = await screen.findByRole("button", { name: "恢复移除的 1 项" });
  expect(screen.queryByText("机器人")).toBeNull();
  fireEvent.click(restore);
  await screen.findByText("机器人");
  expect(patches).toEqual([{ excluded: ["robot"] }, { excluded: [] }]);
});

it("can mute the last hot channel without losing on-site topics or muting market updates", async () => {
  const patches = showPreferences(true);
  const hot = within(await screen.findByRole("region", { name: "热点偏好" }));
  const market = within(screen.getByRole("region", { name: "行情偏好" }));
  fireEvent.click(await hot.findByRole("button", { name: "Bark" }));
  await hot.findByText("仅在站内展示");
  expect(market.getByRole("button", { name: "Bark" }).getAttribute("aria-pressed")).toBe("true");
  expect(hot.getByLabelText("关注方向")).toBeTruthy();
  fireEvent.click(hot.getByRole("button", { name: "Telegram" }));
  await waitFor(() =>
    expect(hot.getByRole("button", { name: "Telegram" }).getAttribute("aria-pressed")).toBe("true"),
  );
  expect(patches).toEqual([
    { channelIds: [], enabled: true },
    { channelIds: ["Telegram"], enabled: true },
  ]);
});
