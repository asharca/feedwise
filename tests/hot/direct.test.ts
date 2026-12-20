// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fetchHotSource } from "@/lib/hot/client";
import { fetchDirectHotSource, hasDirectHotSource } from "@/lib/hot/providers/direct";

describe("direct hot adapters", () => {
  it("exposes adapters only for the 4 broken DailyHot sources", () => {
    expect(hasDirectHotSource("baidu")).toBe(true);
    expect(hasDirectHotSource("coolapk")).toBe(true);
    expect(hasDirectHotSource("huxiu")).toBe(true);
    expect(hasDirectHotSource("weibo")).toBe(true);
    expect(hasDirectHotSource("zhihu")).toBe(false);
    expect(hasDirectHotSource("unknown")).toBe(false);
  });

  it("parses baidu flat and nested s-data cards", async () => {
    const flatPayload = {
      data: {
        cards: [
          {
            content: [
              {
                word: " 话题一 ",
                query: "话题一 查询",
                desc: " 简介 ",
                img: "https://img.example/1.jpg",
                rawUrl: "https://m.baidu.com/1",
                hotScore: "123456",
              },
              { word: "   " },
            ],
          },
        ],
      },
    };
    const nestedPayload = {
      cards: [
        {
          content: [
            {
              content: [{ title: "嵌套话题", hotTag: "3", url: "https://m.baidu.com/2" }],
            },
          ],
        },
      ],
    };

    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(`<html><!--s-data:${JSON.stringify(flatPayload)}--></html>`),
      )
      .mockResolvedValueOnce(
        new Response(`<html><!--s-data:${JSON.stringify(nestedPayload)}--></html>`),
      );

    expect(await fetchDirectHotSource("baidu", fetcher, 5_000)).toEqual([
      {
        title: "话题一",
        url: "https://www.baidu.com/s?wd=%E8%AF%9D%E9%A2%98%E4%B8%80%20%E6%9F%A5%E8%AF%A2",
        mobileUrl: "https://m.baidu.com/1",
        cover: "https://img.example/1.jpg",
        desc: "简介",
        hot: 123456,
      },
    ]);
    expect(await fetchDirectHotSource("baidu", fetcher, 5_000)).toEqual([
      {
        title: "嵌套话题",
        url: "https://www.baidu.com/s?wd=%E5%B5%8C%E5%A5%97%E8%AF%9D%E9%A2%98",
        mobileUrl: "https://m.baidu.com/2",
        cover: null,
        desc: null,
        hot: 3,
      },
    ]);
  });

  it("parses huxiu moment feed and strips HTML/trailing period", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: {
          moment_list: {
            datalist: [
              {
                object_id: 1306579,
                content: "<b>第一行标题。</b><br><br>第二行详情&amp;说明",
                count_info: { agree_num: 42 },
              },
              { object_id: 2, content: "   <br/>  " },
            ],
          },
        },
      }),
    );

    expect(await fetchDirectHotSource("huxiu", fetcher, 5_000)).toEqual([
      {
        title: "第一行标题",
        url: "https://www.huxiu.com/moment/1306579.html",
        mobileUrl: null,
        cover: null,
        desc: "第二行详情&说明",
        hot: 42,
      },
    ]);
  });

  it("parses weibo ajax hotSearch and filters out ads", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: {
          realtime: [
            { word: "广告词", is_ad: 1, num: 999 },
            { word: "热门话题", word_scheme: "#热门话题#", label_name: "热", num: 54321 },
            { note: "备用标题", small_icon_desc: "新" },
          ],
        },
      }),
    );

    expect(await fetchDirectHotSource("weibo", fetcher, 5_000)).toEqual([
      {
        title: "热门话题",
        url: "https://s.weibo.com/weibo?q=%23%E7%83%AD%E9%97%A8%E8%AF%9D%E9%A2%98%23",
        mobileUrl: "https://s.weibo.com/weibo?q=%23%E7%83%AD%E9%97%A8%E8%AF%9D%E9%A2%98%23",
        cover: null,
        desc: "热",
        hot: 54321,
      },
      {
        title: "备用标题",
        url: "https://s.weibo.com/weibo?q=%E5%A4%87%E7%94%A8%E6%A0%87%E9%A2%98",
        mobileUrl: "https://s.weibo.com/weibo?q=%E5%A4%87%E7%94%A8%E6%A0%87%E9%A2%98",
        cover: null,
        desc: "新",
        hot: null,
      },
    ]);
  });

  it("sends coolapk token headers and resolves titles and URLs", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: [
          { id: 0, message: "忽略" },
          {
            id: 111,
            editor_title: "编辑标题",
            shareUrl: "https://www.coolapk.com/feed/111?shareKey=x",
            tpic: "https://image.coolapk.com/1.png",
            targetRow: { subTitle: "100万热度" },
          },
          {
            id: 222,
            editor_title: "",
            message: "<p>正文首行</p><br>第二行",
            url: "/feed/222",
            ttitle: "数码",
          },
          {
            id: 333,
            message: "纯正文",
          },
        ],
      }),
    );

    const items = await fetchDirectHotSource("coolapk", fetcher, 5_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const headers = fetcher.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers["X-App-Id"]).toBe("com.coolapk.market");
    expect(headers["X-App-Token"]).toMatch(/^[0-9a-f]{32}[0-9a-f-]+0x[0-9a-f]+$/);
    expect(items).toEqual([
      {
        title: "编辑标题",
        url: "https://www.coolapk.com/feed/111?shareKey=x",
        mobileUrl: "https://www.coolapk.com/feed/111?shareKey=x",
        cover: "https://image.coolapk.com/1.png",
        desc: "100万热度",
        hot: null,
      },
      {
        title: "正文首行",
        url: "https://www.coolapk.com/feed/222",
        mobileUrl: "https://www.coolapk.com/feed/222",
        cover: null,
        desc: "数码",
        hot: null,
      },
      {
        title: "纯正文",
        url: "https://www.coolapk.com/feed/333",
        mobileUrl: "https://www.coolapk.com/feed/333",
        cover: null,
        desc: null,
        hot: null,
      },
    ]);
  });

  it("rejects HTTP errors, malformed payloads, and empty lists", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("err", { status: 403 }))
      .mockResolvedValueOnce(new Response("<html>no s-data</html>"))
      .mockResolvedValueOnce(Response.json({ data: { realtime: [{ word: "ad", is_ad: 1 }] } }))
      .mockResolvedValueOnce(Response.json({ data: {} }));

    await expect(fetchDirectHotSource("coolapk", fetcher, 5_000)).rejects.toThrow("HTTP 403");
    await expect(fetchDirectHotSource("baidu", fetcher, 5_000)).rejects.toThrow("未找到数据块");
    await expect(fetchDirectHotSource("weibo", fetcher, 5_000)).rejects.toThrow("为空");
    await expect(fetchDirectHotSource("huxiu", fetcher, 5_000)).rejects.toThrow("格式异常");
  });
});

describe("fetchHotSource direct fallback", () => {
  it("falls back to direct adapter when primary fails or returns malformed payload", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockResolvedValueOnce(
        Response.json({
          data: { realtime: [{ word: "兜底热搜", num: 100 }] },
        }),
      );

    const items = await fetchHotSource("weibo", {
      fetch: fetcher,
      baseUrl: "http://dailyhot:6688",
      directFallback: true,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("兜底热搜");
  });

  it("falls back on empty primary payload and malformed JSON", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ code: 200, data: [] }))
      .mockResolvedValueOnce(
        Response.json({
          data: { moment_list: { datalist: [{ object_id: 1, content: "虎嗅快讯" }] } },
        }),
      )
      .mockResolvedValueOnce(Response.json({ code: 200, data: [{ title: "" }] }))
      .mockResolvedValueOnce(
        new Response(
          `<!--s-data:${JSON.stringify({ data: { cards: [{ content: [{ word: "百度热词" }] }] } })}-->`,
        ),
      );

    const huxiu = await fetchHotSource("huxiu", {
      fetch: fetcher,
      baseUrl: "http://dailyhot:6688",
      directFallback: true,
    });
    const baidu = await fetchHotSource("baidu", {
      fetch: fetcher,
      baseUrl: "http://dailyhot:6688",
      directFallback: true,
    });
    expect(huxiu[0].title).toBe("虎嗅快讯");
    expect(baidu[0].title).toBe("百度热词");
  });

  it("does not fall back when directFallback is omitted or false", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("boom", { status: 500 }));
    await expect(
      fetchHotSource("weibo", { fetch: fetcher, baseUrl: "http://dailyhot:6688" }),
    ).rejects.toThrow("HTTP 500");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("preserves original error when both primary and fallback fail", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockResolvedValueOnce(new Response("blocked", { status: 403 }));

    await expect(
      fetchHotSource("coolapk", {
        fetch: fetcher,
        baseUrl: "http://dailyhot:6688",
        directFallback: true,
      }),
    ).rejects.toThrow("HTTP 500");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
