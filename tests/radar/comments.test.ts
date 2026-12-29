// @vitest-environment node
import type { Response as UndiciResponse } from "undici";
import { describe, expect, it, vi } from "vitest";
import { fetchCommunityComments } from "@/lib/radar/comments";
import type { safeFetch } from "@/lib/net/safe-fetch";

function jsonResponse(data: unknown, status = 200): UndiciResponse {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  }) as unknown as UndiciResponse;
}

describe("fetchCommunityComments", () => {
  it("fetches top Hacker News comments via Algolia URL lookup when report links to an external article", async () => {
    const fetcher = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("hn.algolia.com/api/v1/search")) {
        return jsonResponse({ hits: [{ objectID: "4242", num_comments: 87 }] });
      }
      if (url.includes("hn.algolia.com/api/v1/items/4242")) {
        return jsonResponse({
          children: [
            {
              author: "alice",
              points: 40,
              text: "<p>This matches our production benchmark findings closely.</p>",
            },
            { author: "bob", points: 5, text: "too short" },
            {
              author: "carol",
              points: 25,
              text: "<p>Note the memory overhead doubles on arm64 builds.</p>",
            },
          ],
        });
      }
      throw new Error(`unexpected url: ${url}`);
    }) as unknown as typeof safeFetch;

    const comments = await fetchCommunityComments(
      [{ source: "Hacker News", title: "Fast parser", url: "https://example.com/post" }],
      fetcher,
    );

    expect(comments).toEqual([
      {
        source: "Hacker News",
        author: "alice",
        score: 40,
        text: "This matches our production benchmark findings closely.",
      },
      {
        source: "Hacker News",
        author: "carol",
        score: 25,
        text: "Note the memory overhead doubles on arm64 builds.",
      },
    ]);
  });

  it("fetches Reddit comments while filtering AutoModerator and deleted entries", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse([
        {},
        {
          data: {
            children: [
              {
                kind: "t1",
                data: {
                  author: "AutoModerator",
                  body: "Please remember to read the subreddit rules before posting.",
                  score: 1,
                },
              },
              {
                kind: "t1",
                data: {
                  author: "dev_user",
                  body: "We upgraded in staging and saw latency drop by 35% immediately.",
                  score: 120,
                },
              },
              {
                kind: "t1",
                data: { author: "[deleted]", body: "[removed]", score: 10 },
              },
            ],
          },
        },
      ]),
    ) as unknown as typeof safeFetch;

    const comments = await fetchCommunityComments(
      [
        {
          source: "Reddit",
          title: "Release notes",
          url: "https://www.reddit.com/r/rust/comments/abc123/release/",
        },
      ],
      fetcher,
    );

    expect(comments).toEqual([
      {
        source: "Reddit",
        author: "dev_user",
        score: 120,
        text: "We upgraded in staging and saw latency drop by 35% immediately.",
      },
    ]);
  });

  it("skips non-community URLs and degrades silently on network failures", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("network timeout");
    }) as unknown as typeof safeFetch;

    expect(
      await fetchCommunityComments(
        [{ source: "36氪", title: "新闻", url: "https://36kr.com/p/123" }],
        fetcher,
      ),
    ).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();

    expect(
      await fetchCommunityComments(
        [{ source: "V2EX", title: "讨论", url: "https://www.v2ex.com/t/99999" }],
        fetcher,
      ),
    ).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
