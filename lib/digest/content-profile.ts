import type { SamplingStrategy } from "./content-sampling";

export type ContentProfileId = "news" | "deep-dive" | "security";

export interface EditorialProfile {
  id: ContentProfileId;
  label: string;
  excerptMaxChars: number;
  sampling: SamplingStrategy;
  radarGuidance: string;
  articleSummaryGuidance: string;
}

export const EDITORIAL_PROFILES: Record<ContentProfileId, EditorialProfile> = {
  news: {
    id: "news",
    label: "新闻事件",
    excerptMaxChars: 2000,
    sampling: "prefix",
    radarGuidance:
      "体裁：新闻事件。summary 开头直给核心变化（主体、版本、数字、时间、范围），严格区分官方宣称/计划与已落地或独立验证的事实。background 写必要前置背景或可核对的前序事件。impact 写对关注方向的具体、有依据后果或行动建议，无具体依据留空；禁止使用「里程碑」「重塑行业」等空话。",
    articleSummaryGuidance:
      "Lead with what actually changed and for whom, with concrete names, versions, numbers, or dates. Distinguish vendor claims or plans from shipped capabilities or measured results. Avoid stock hype phrases.",
  },
  "deep-dive": {
    id: "deep-dive",
    label: "技术深度",
    excerptMaxChars: 3600,
    sampling: "head-middle-tail",
    radarGuidance:
      "体裁：技术长文/工程博客。summary 提炼要解决的核心问题、关键技术方案/架构设计与量化结果。background 说明该问题产生的上下文或现有方案痛点。impact 聚焦可迁移的工程经验、适用边界与实践启示，无实质启示留空。uncertainty 写出文章局限、前提条件或未覆盖场景。",
    articleSummaryGuidance:
      "Summarize the core engineering problem, the proposed solution or architecture, concrete benchmark or production results, and transferable takeaways or caveats.",
  },
  security: {
    id: "security",
    label: "安全漏洞",
    excerptMaxChars: 2800,
    sampling: "head-middle-tail",
    radarGuidance:
      "体裁：安全漏洞/安全事件。summary 明确漏洞编号（如有）、受影响产品/组件与版本范围、攻击向量或泄露事实。background 交代成因、涉及组件或同系列前序安全事件。change 写补丁发布、在野利用或影响范围变化。impact 给出具体的排查项、升级版本或缓解措施。uncertainty 写未确认的归因、影响面或补丁缺口。",
    articleSummaryGuidance:
      "State any CVE or advisory ID, affected products/versions, attack vector or breach facts, remediation or mitigation steps, and what remains unconfirmed.",
  },
};

const SECURITY_SOURCES: Record<string, true> = {
  "CVE 热议": true,
  BleepingComputer: true,
  "The Hacker News": true,
  FreeBuf: true,
  先知社区: true,
  安全客: true,
};

const SECURITY_PATTERN =
  /\b(?:cve-\d{4}-\d{4,}|0-?day|zero-?day|rce|xss|ssrf|sqli|cisa|kev|ransomware|malware|backdoor|spyware|trojan|botnet|rootkit|phishing|exploit(?:ed|ation)?|vulnerabilit(?:y|ies)|data\s+breach|supply[\s-]chain\s+attack|security\s+(?:update|patch|advisory|flaw|bug|incident))\b|漏洞|零日|勒索|恶意软件|后门|木马|钓鱼|数据泄露|网络入侵|入侵|窃取|被盗|供应链攻击|安全更新|安全补丁|安全公告/i;

const DEEP_DIVE_TITLE_PATTERN =
  /\b(?:deep[\s-]dive|internals|architecture|postmortem|post-mortem|retrospective|benchmark(?:s|ing)?|how\s+we(?:\s+built)?|lessons\s+learned|under\s+the\s+hood|from\s+scratch|walkthrough|anatomy\s+of|design\s+of|migrating\s+to|debugging|profiling|optimiz(?:ing|ation)|whitepaper|preprint)\b|深度|原理|源码|架构|复盘|实战|实践|剖析|详解|踩坑|性能优化|长文|手把手/i;

const DEEP_DIVE_URL_PATTERN =
  /(?:arxiv\.org\/|\/(?:blog|engineering|posts|articles|papers|research)\/|\bengineering\.|\bblog\.)/i;

export interface ProfileClassificationInput {
  kind?: "event" | "board" | "article" | "search";
  title: string;
  sources?: string[];
  urls?: string[];
  textLength?: number;
}

/** Deterministic, zero-LLM routing from item metadata and text length to an editorial profile. */
export function classifyContentProfile(input: ProfileClassificationInput): ContentProfileId {
  const { kind, title, sources = [], urls = [], textLength = 0 } = input;

  if (sources.some((s) => Object.hasOwn(SECURITY_SOURCES, s)) || SECURITY_PATTERN.test(title)) {
    return "security";
  }

  const matchesDeepDiveTitle = DEEP_DIVE_TITLE_PATTERN.test(title);
  const matchesDeepDiveUrl = urls.some((u) => DEEP_DIVE_URL_PATTERN.test(u));

  if (kind === "article" && (textLength >= 2400 || matchesDeepDiveTitle || matchesDeepDiveUrl)) {
    return "deep-dive";
  }
  if (matchesDeepDiveTitle || (textLength >= 4000 && matchesDeepDiveUrl)) {
    return "deep-dive";
  }

  return "news";
}
