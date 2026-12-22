import OpenAI from "openai";

export interface ToolPlaneConfig {
  /** The app's API address, ending in /api/openai/v1. */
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

/** The app key and the user's identity stay on the server; the user ID comes from the session. */
export function createToolPlaneClient(config: ToolPlaneConfig, userId: string): OpenAI {
  return new OpenAI({
    baseURL: config.apiUrl,
    apiKey: config.appKey,
    defaultHeaders: { "X-ToolPlane-End-User": userId },
  });
}
