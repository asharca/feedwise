import { readServerSentEvents } from "@/lib/ai/chat-events";

export interface ToolPlaneConfig {
  /** The app's API address, ending in /api/v1/external. */
  apiUrl: string;
  appKey: string;
  /** This deployment's own MCP connection in ToolPlane. */
  mcpId: string;
}

/** ToolPlane runs the AI chat only when it is fully configured. */
export function getToolPlaneConfig(): ToolPlaneConfig | null {
  const apiUrl = process.env.TOOLPLANE_API_URL?.trim().replace(/\/+$/, "");
  const appKey = process.env.TOOLPLANE_APP_KEY?.trim();
  const mcpId = process.env.TOOLPLANE_MCP_ID?.trim();
  return apiUrl && appKey && mcpId ? { apiUrl, appKey, mcpId } : null;
}

export type ToolPlaneEvent =
  | { type: "started"; conversation_id: string; turn_id: string }
  | { type: "text"; offset: number; text: string }
  | { type: "tool"; id: string; name: string; status: "running" | "completed" | "failed" }
  | {
      type: "completed";
      status: "completed" | "failed" | "cancelled" | "input_required";
      text: string;
    };

export class ToolPlaneError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(`ToolPlane request failed: ${code}`);
    this.name = "ToolPlaneError";
  }
}

export interface ToolPlaneClient {
  createConversation(signal?: AbortSignal): Promise<string>;
  deleteConversation(id: string): Promise<void>;
  startTurn(
    id: string,
    input: { text: string; idempotencyKey: string; mcpToken: string },
    signal?: AbortSignal,
  ): Promise<AsyncGenerator<ToolPlaneEvent>>;
  resumeTurn(
    id: string,
    turnId: string,
    signal?: AbortSignal,
  ): Promise<AsyncGenerator<ToolPlaneEvent>>;
  cancelTurn(id: string, turnId: string): Promise<void>;
}

/** The app key and the user's identity stay on the server; the user ID comes from the session. */
export function createToolPlaneClient(config: ToolPlaneConfig, userId: string): ToolPlaneClient {
  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`${config.apiUrl}${path}`, {
        ...init,
        cache: "no-store",
        headers: {
          authorization: `Bearer ${config.appKey}`,
          "x-toolplane-end-user": userId,
          ...(init.body ? { "content-type": "application/json" } : {}),
        },
      });
    } catch (cause) {
      if (init.signal?.aborted) throw cause;
      throw new ToolPlaneError("unreachable", 502);
    }
    if (response.ok) return response;
    const body = (await response.json().catch(() => null)) as {
      error?: { code?: unknown };
    } | null;
    const code = body?.error?.code;
    throw new ToolPlaneError(typeof code === "string" ? code : "unknown", response.status);
  }

  async function* events(response: Response): AsyncGenerator<ToolPlaneEvent> {
    if (!response.body) return;
    for await (const { event, data } of readServerSentEvents(response.body))
      yield { type: event, ...JSON.parse(data) } as ToolPlaneEvent;
  }

  const conversation = (id: string) => `/conversations/${encodeURIComponent(id)}`;
  const turn = (id: string, turnId: string) =>
    `${conversation(id)}/turns/${encodeURIComponent(turnId)}`;

  return {
    async createConversation(signal) {
      const response = await call("/conversations", { method: "POST", signal });
      return ((await response.json()) as { id: string }).id;
    },
    async deleteConversation(id) {
      await call(conversation(id), { method: "DELETE" });
    },
    async startTurn(id, input, signal) {
      return events(
        await call(`${conversation(id)}/turns`, {
          method: "POST",
          signal,
          body: JSON.stringify({
            input: input.text,
            idempotency_key: input.idempotencyKey,
            mcp_tokens: { [config.mcpId]: input.mcpToken },
          }),
        }),
      );
    },
    async resumeTurn(id, turnId, signal) {
      return events(await call(`${turn(id, turnId)}/events`, { signal }));
    },
    async cancelTurn(id, turnId) {
      await call(`${turn(id, turnId)}/cancel`, { method: "POST" });
    },
  };
}
