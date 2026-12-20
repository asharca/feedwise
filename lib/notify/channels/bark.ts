import { z } from "zod";
import { defineChannel, endpoint, postJson, required } from "../adapter";

export const bark = defineChannel(
  z.strictObject({
    serverUrl: endpoint.default("https://api.day.app"),
    deviceKey: required,
    openInApp: z.enum(["", "true", "false"]).optional(),
  }),
  async ({ serverUrl, deviceKey, openInApp }, { title, body, url, deepLink }, ctx) => {
    const targetUrl = openInApp === "true" && deepLink ? deepLink : url;
    await postJson(
      ctx,
      `${serverUrl.replace(/\/$/, "")}/push`,
      { device_key: deviceKey, title, body, url: targetUrl },
      (data) => data.code === 200,
    );
  },
);
