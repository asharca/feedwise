import { describe, expect, it } from "vitest";
import {
  filterRsshubRoutes,
  flattenNamespaceRoutes,
  resolveRsshubUrl,
} from "@/lib/feeds/rsshub";

describe("rsshub helpers", () => {
  it("flattens namespace routes with full path and namespace label", () => {
    const flat = flattenNamespaceRoutes({
      github: {
        name: "GitHub",
        routes: {
          "/trending/:since/:language": {
            name: "Trending",
            example: "/github/trending/daily/any",
            description: "Trending repositories on GitHub",
          },
        },
      },
      bilibili: {
        name: "哔哩哔哩",
        routes: {
          "/user/video/:uid": {
            name: "UP 主投稿",
            example: "/bilibili/user/video/2267573",
          },
        },
      },
    });

    expect(Object.keys(flat)).toEqual(["/github/trending/:since/:language", "/bilibili/user/video/:uid"]);
    expect(flat["/github/trending/:since/:language"]?.namespace).toBe("GitHub");
    expect(flat["/bilibili/user/video/:uid"]?.name).toBe("UP 主投稿");
  });

  it("scores exact namespace and multi-term matches ahead of weaker matches", () => {
    const routes = flattenNamespaceRoutes({
      github: {
        name: "GitHub",
        routes: {
          "/trending/:since/:language": {
            name: "Trending",
            description: "Daily trending repos",
          },
          "/issue/:user/:repo": {
            name: "Repo Issues",
            description: "Track issues",
          },
        },
      },
      other: {
        name: "Other",
        routes: {
          "/digest": {
            name: "Digest",
            description: "Mentions github trending occasionally",
          },
        },
      },
    });

    const matches = filterRsshubRoutes(routes, "github trending", 10);
    expect(matches.map((m) => m.path)).toEqual([
      "/github/trending/:since/:language",
      "/other/digest",
    ]);
  });

  it("resolves relative RSSHub paths against configured base URL and leaves full URLs intact", () => {
    expect(resolveRsshubUrl("/github/trending/daily/any", "https://rsshub.example.com/")).toBe(
      "https://rsshub.example.com/github/trending/daily/any",
    );
    expect(resolveRsshubUrl("bilibili/user/video/123", "https://rsshub.example.com")).toBe(
      "https://rsshub.example.com/bilibili/user/video/123",
    );
    expect(resolveRsshubUrl("https://blog.example.com/feed.xml", "https://rsshub.example.com")).toBe(
      "https://blog.example.com/feed.xml",
    );
  });
});
