import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useAutoSummarize } from "@/lib/hooks/use-auto-summarize";
import { queryKeys } from "@/lib/query/keys";
import { createQueryWrapper, createTestQueryClient } from "../reader/query-wrapper";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, ok = true) {
  return Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);
}

describe("useAutoSummarize", () => {
  it("is null until the config loads, then true when enabled + opted in", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse({ enabled: true, autoSummarize: true }));
    const { result } = renderHook(() => useAutoSummarize(), {
      wrapper: createQueryWrapper(),
    });
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/email/llm/config",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("keeps the full LLM config in the shared cache for the settings page", async () => {
    const config = {
      enabled: true,
      baseUrl: "https://api.example.test/v1",
      apiKeyMask: "sk-t…7890",
      model: "gpt-4o-mini",
      format: "openai",
      autoSummarize: true,
      autoTag: false,
    };
    fetchMock.mockReturnValueOnce(jsonResponse(config));
    const client = createTestQueryClient();
    const { result } = renderHook(() => useAutoSummarize(), {
      wrapper: createQueryWrapper(client),
    });
    await waitFor(() => expect(result.current).toBe(true));
    // The settings page reads this same key and needs the object, not a boolean.
    expect(client.getQueryData(queryKeys.settings.llm())).toEqual(config);
  });

  it("is false when LLM is enabled but auto-summarize is off", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse({ enabled: true, autoSummarize: false }));
    const { result } = renderHook(() => useAutoSummarize(), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(result.current).toBe(false));
  });

  it("is false when the request fails", async () => {
    fetchMock.mockReturnValueOnce(Promise.reject(new Error("network")));
    const { result } = renderHook(() => useAutoSummarize(), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(result.current).toBe(false));
  });

  it("is false when the response is not ok", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse({}, false));
    const { result } = renderHook(() => useAutoSummarize(), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
