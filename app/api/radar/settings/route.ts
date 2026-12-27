import { withAuth } from "@/lib/api/with-auth";
import { changeRadar, readRadar } from "@/lib/db/queries/radar";
import { getUserLlmConfig } from "@/lib/digest/llm-config";
import { radarSettings } from "@/lib/radar/types";
import { enqueueRadar } from "@/lib/jobs/queues/radar";
import { patchAutoRule } from "@/lib/db/queries/interests";

export const GET = withAuth(async (_, { user }) => {
  const { settings } = await readRadar(user.id);
  return Response.json({ success: true, data: settings });
});

export const PUT = withAuth(async (req, { user }) => {
  const settings = radarSettings.parse(await req.json().catch(() => null));
  if (settings.ai && !(await getUserLlmConfig(user.id))) {
    return Response.json(
      { success: false, error: "请先启用并配置自己的 AI 模型和 API Key" },
      { status: 400 },
    );
  }
  settings.topics = [...new Set(settings.topics)];
  await changeRadar(
    user.id,
    (state, current) => {
      const topicsChanged = JSON.stringify(settings.topics) !== JSON.stringify(current.topics);
      if (topicsChanged || !settings.search) delete state.discovery;
      if (topicsChanged || current.search !== settings.search || (current.ai && !settings.ai))
        state.stories = [];
      if (topicsChanged) delete state.profile;
      return true;
    },
    settings,
  );
  await patchAutoRule(user.id, "hot", { enabled: true });
  await enqueueRadar([user.id]);
  return Response.json({ success: true, data: settings });
});
