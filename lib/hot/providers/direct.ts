import { createHash } from "node:crypto";
import { htmlToText } from "@/lib/utils";
import type { ProviderEntry } from "./dailyhot";

const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

const COOLAPK_URL =
  "https://api.coolapk.com/v6/page/dataList?url=%2Ffeed%2FstatList%3FcacheExpires%3D300%26statType%3Dday%26sortField%3Ddetailnum%26title%3D%E4%BB%8A%E6%97%A5%E7%83%AD%E9%97%A8&title=%E4%BB%8A%E6%97%A5%E7%83%AD%E9%97%A8&subTitle=&page=1";

function md5Hex(input: string): string {
  return createHash("md5").update(input).digest("hex");
}

function randomDeviceId(): string {
  const hex = "0123456789abcdef";
  return [10, 6, 6, 6, 14]
    .map((len) =>
      Array.from({ length: len }, () => hex[Math.floor(Math.random() * hex.length)]).join(""),
    )
    .join("-");
}

function buildCoolapkHeaders(): Record<string, string> {
  const deviceId = randomDeviceId();
  const nowSec = Math.round(Date.now() / 1000);
  const hexNow = `0x${nowSec.toString(16)}`;
  const rawToken = `token://com.coolapk.market/c67ef5943784d09750dcfbb31020f0ab?${md5Hex(String(nowSec))}$${deviceId}&com.coolapk.market`;
  const appToken = md5Hex(Buffer.from(rawToken).toString("base64")) + deviceId + hexNow;

  return {
    "X-Requested-With": "XMLHttpRequest",
    "X-App-Id": "com.coolapk.market",
    "X-App-Token": appToken,
    "X-Sdk-Int": "29",
    "X-Sdk-Locale": "zh-CN",
    "X-App-Version": "11.0",
    "X-Api-Version": "11",
    "X-App-Code": "2101202",
    "User-Agent":
      "Dalvik/2.1.0 (Linux; U; Android 10; Redmi K30 5G MIUI/V12.0.3.0.QGICMXM) (#Build; Redmi; Redmi K30 5G; QKQ1.191222.002 test-keys; 10) +CoolMarket/11.0-2101202",
  };
}

interface BaiduItem {
  word?: string;
  title?: string;
  query?: string;
  rawUrl?: string;
  url?: string;
  img?: string;
  imgInfo?: { src?: string };
  desc?: string;
  hotScore?: string | number;
  hotTag?: string | number;
  content?: BaiduItem[];
}

interface BaiduSData {
  data?: { cards?: Array<{ content?: BaiduItem[] }> };
  cards?: Array<{ content?: BaiduItem[] }>;
}

async function fetchBaidu(fetchImpl: typeof fetch, timeoutMs: number): Promise<ProviderEntry[]> {
  const res = await fetchImpl("https://top.baidu.com/board?tab=realtime", {
    headers: { "User-Agent": DESKTOP_UA },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`百度热搜直连请求失败（HTTP ${res.status}）`);
  const html = await res.text();
  const match = /<!--s-data:([\s\S]*?)-->/.exec(html);
  if (!match) throw new Error("百度热搜直连未找到数据块");

  let parsed: BaiduSData;
  try {
    parsed = JSON.parse(match[1]) as BaiduSData;
  } catch {
    throw new Error("百度热搜直连 JSON 解析失败");
  }

  const cardContent = parsed?.data?.cards?.[0]?.content ?? parsed?.cards?.[0]?.content;
  let rawList: BaiduItem[] = [];
  if (Array.isArray(cardContent)) {
    rawList =
      cardContent.length > 0 && Array.isArray(cardContent[0]?.content)
        ? cardContent[0].content
        : cardContent;
  }

  const entries: ProviderEntry[] = [];
  for (const item of rawList) {
    const title = (item.word ?? item.title ?? "").trim();
    if (!title) continue;
    const rawHot = item.hotScore ?? item.hotTag;
    const parsedHot = rawHot !== undefined && rawHot !== null ? parseInt(String(rawHot), 10) : NaN;
    entries.push({
      title,
      url: `https://www.baidu.com/s?wd=${encodeURIComponent(item.query || title)}`,
      mobileUrl: item.rawUrl || item.url || null,
      cover: item.img || item.imgInfo?.src || null,
      desc: item.desc?.trim() || null,
      hot: Number.isFinite(parsedHot) && parsedHot > 0 ? parsedHot : null,
    });
  }
  if (!entries.length) throw new Error("百度热搜直连返回为空");
  return entries;
}

interface HuxiuItem {
  object_id?: string | number;
  content?: string;
  count_info?: { agree_num?: number };
}

interface HuxiuPayload {
  data?: { moment_list?: { datalist?: HuxiuItem[] } };
}

async function fetchHuxiu(fetchImpl: typeof fetch, timeoutMs: number): Promise<ProviderEntry[]> {
  const res = await fetchImpl("https://moment-api.huxiu.com/web-v3/moment/feed?platform=www", {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Referer: "https://www.huxiu.com/moment/",
    },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`虎嗅直连请求失败（HTTP ${res.status}）`);
  const payload = (await res.json()) as HuxiuPayload;
  const list = payload?.data?.moment_list?.datalist;
  if (!Array.isArray(list)) throw new Error("虎嗅直连返回格式异常");

  const entries: ProviderEntry[] = [];
  for (const item of list) {
    const lines = (item.content ?? "")
      .replace(/<br\s*\/?>/gi, "\n")
      .split("\n")
      .map((line) => htmlToText(line).trim())
      .filter(Boolean);
    if (!lines.length) continue;
    const title = lines[0].replace(/。$/, "").trim();
    if (!title) continue;
    const desc = lines.slice(1).join("\n") || null;
    const agreeNum = item.count_info?.agree_num;
    entries.push({
      title,
      url: item.object_id ? `https://www.huxiu.com/moment/${item.object_id}.html` : null,
      mobileUrl: null,
      cover: null,
      desc,
      hot: typeof agreeNum === "number" && Number.isFinite(agreeNum) ? agreeNum : null,
    });
  }
  if (!entries.length) throw new Error("虎嗅直连返回为空");
  return entries;
}

interface WeiboItem {
  is_ad?: number | boolean;
  word?: string;
  note?: string;
  word_scheme?: string;
  label_name?: string;
  small_icon_desc?: string;
  num?: number;
}

interface WeiboPayload {
  data?: { realtime?: WeiboItem[] };
}

async function fetchWeibo(fetchImpl: typeof fetch, timeoutMs: number): Promise<ProviderEntry[]> {
  const res = await fetchImpl("https://weibo.com/ajax/side/hotSearch", {
    headers: {
      "User-Agent": DESKTOP_UA,
      Referer: "https://weibo.com/",
    },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`微博热搜直连请求失败（HTTP ${res.status}）`);
  const payload = (await res.json()) as WeiboPayload;
  const list = payload?.data?.realtime;
  if (!Array.isArray(list)) throw new Error("微博热搜直连返回格式异常");

  const entries: ProviderEntry[] = [];
  for (const item of list) {
    if (item.is_ad) continue;
    const title = (item.word || item.note || item.word_scheme || "").trim();
    if (!title) continue;
    const url = `https://s.weibo.com/weibo?q=${encodeURIComponent(item.word_scheme || title)}`;
    entries.push({
      title,
      url,
      mobileUrl: url,
      cover: null,
      desc: (item.label_name || item.small_icon_desc || "").trim() || null,
      hot: typeof item.num === "number" && Number.isFinite(item.num) ? item.num : null,
    });
  }
  if (!entries.length) throw new Error("微博热搜直连返回为空");
  return entries;
}

interface CoolapkItem {
  id?: string | number;
  editor_title?: string;
  message?: string;
  url?: string;
  shareUrl?: string;
  tpic?: string;
  ttitle?: string;
  targetRow?: { subTitle?: string };
}

interface CoolapkPayload {
  data?: CoolapkItem[];
}

async function fetchCoolapk(fetchImpl: typeof fetch, timeoutMs: number): Promise<ProviderEntry[]> {
  const res = await fetchImpl(COOLAPK_URL, {
    headers: buildCoolapkHeaders(),
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`酷安直连请求失败（HTTP ${res.status}）`);
  const payload = (await res.json()) as CoolapkPayload;
  const list = payload?.data;
  if (!Array.isArray(list)) throw new Error("酷安直连返回格式异常");

  const entries: ProviderEntry[] = [];
  for (const item of list) {
    if (!item.id) continue;
    const fallbackLines = (item.message ?? "")
      .replace(/<br\s*\/?>/gi, "\n")
      .split("\n")
      .map((line) => htmlToText(line).trim())
      .filter(Boolean);
    const title = (item.editor_title?.trim() || fallbackLines[0] || "").trim();
    if (!title) continue;

    let url: string;
    if (item.shareUrl && /^https?:\/\//i.test(item.shareUrl)) {
      url = item.shareUrl;
    } else if (item.url && item.url.startsWith("/")) {
      url = `https://www.coolapk.com${item.url}`;
    } else {
      url = `https://www.coolapk.com/feed/${item.id}`;
    }

    entries.push({
      title,
      url,
      mobileUrl: url,
      cover: item.tpic || null,
      desc: item.targetRow?.subTitle?.trim() || item.ttitle?.trim() || null,
      hot: null,
    });
  }
  if (!entries.length) throw new Error("酷安直连返回为空");
  return entries;
}

const DIRECT_ADAPTERS: Record<
  string,
  (fetchImpl: typeof fetch, timeoutMs: number) => Promise<ProviderEntry[]>
> = {
  baidu: fetchBaidu,
  huxiu: fetchHuxiu,
  weibo: fetchWeibo,
  coolapk: fetchCoolapk,
};

export function hasDirectHotSource(key: string): boolean {
  return Object.hasOwn(DIRECT_ADAPTERS, key);
}

export async function fetchDirectHotSource(
  key: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<ProviderEntry[]> {
  const adapter = DIRECT_ADAPTERS[key];
  if (!adapter) throw new Error(`无直连热榜适配器：${key}`);
  return adapter(fetchImpl, timeoutMs);
}
