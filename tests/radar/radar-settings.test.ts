import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RadarSettings } from "@/components/settings/radar-settings";
import { defaults, type RadarSettings as Settings } from "@/lib/radar/types";
import { toast } from "@/lib/toast";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function showSettings(initial: Settings, apiKeyMask = "") {
  const saves: Settings[] = [];
  vi.spyOn(toast, "success").mockReturnValue("saved");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/email/llm/config") {
      return Response.json({
        enabled: true,
        apiKeyMask,
        model: "test",
        baseUrl: "https://model.example",
      });
    }
    if (url !== "/api/radar/settings") throw new Error(url);
    if (init.method === "PUT") saves.push(JSON.parse(String(init.body)));
    return Response.json({ success: true, data: saves.at(-1) ?? initial });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(RadarSettings)));
  await screen.findByLabelText("关注方向");
  return saves;
}

it("normalizes topics while retaining search consent and leaving delivery untouched", async () => {
  const initial = { ...defaults, search: true };
  const saves = await showSettings(initial);
  fireEvent.change(screen.getByLabelText("关注方向"), {
    target: { value: " Robots \n\nRobots\n固态电池" },
  });
  fireEvent.click(screen.getByRole("button", { name: "保存个性化设置" }));
  await waitFor(() =>
    expect(saves).toEqual([
      {
        ai: false,
        search: true,
        topics: ["Robots", "固态电池"],
      },
    ]),
  );
});

it("does not allow AI without a user key or submit a truncated list of search topics", async () => {
  const error = vi.spyOn(toast, "error").mockReturnValue("invalid");
  const saves = await showSettings(defaults);
  await screen.findByText(/请先在「摘要与 AI/);
  expect(screen.getByRole("switch", { name: "AI 解读" }).hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByLabelText("关注方向"), { target: { value: "x".repeat(81) } });
  fireEvent.click(screen.getByRole("button", { name: "保存个性化设置" }));
  expect(error).toHaveBeenCalledWith(expect.stringContaining("80"));
  expect(saves).toEqual([]);
});

it("revokes model access independently of search and instant delivery", async () => {
  const saves = await showSettings({ ...defaults, search: true, ai: true }, "•••");
  fireEvent.click(screen.getByRole("switch", { name: "AI 解读" }));
  expect(screen.queryByRole("switch", { name: "即时提醒" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "保存个性化设置" }));
  await waitFor(() => expect(saves).toEqual([{ topics: [], ai: false, search: true }]));
});
