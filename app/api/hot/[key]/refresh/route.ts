import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { getHotSourceState } from "@/lib/db/queries/hot";
import { getHotSource } from "@/lib/hot/sources";
import { enqueueHotFetch } from "@/lib/jobs/queue";

/** Refreshes bypass the upstream cache, so repeated clicks must not reach it. */
const COOLDOWN_MS = 60_000;

export const POST = withAuth(async (_req, _session, ctx) => {
  const { key } = await ctx.params;
  if (!getHotSource(key)) {
    return NextResponse.json({ success: false, error: "未知热榜源" }, { status: 404 });
  }
  const state = await getHotSourceState(key);
  if (state?.lastFetchedAt && Date.now() - state.lastFetchedAt.getTime() < COOLDOWN_MS) {
    return NextResponse.json({ success: true, data: { queued: false } });
  }
  await enqueueHotFetch(key);
  return NextResponse.json({ success: true, data: { queued: true } });
});
