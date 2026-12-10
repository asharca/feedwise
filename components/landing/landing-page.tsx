import { BookOpenText, Code2, Flame, Globe, Rss, Upload } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SimpleHeader } from "@/components/motion/navbar";
import { CenteredMarqueeHero } from "@/components/motion/hero-sections";
import {
  FeatureList,
  FeatureSteps,
  SignalGrid,
  type MarketingFeature,
} from "@/components/motion/marketing-feature-sections";
import { CtaSections } from "@/components/motion/cta-sections";
import { DirectoryFooter } from "@/components/motion/footer-sections";
import { ReaderPreview } from "./reader-preview";
import {
  ChannelsVisual,
  CollectVisual,
  DedupeVisual,
  DeliverVisual,
  DigestVisual,
  OpenVisual,
  ReaderVisual,
  RuleVisual,
  SearchVisual,
  SummaryVisual,
  TrendsVisual,
} from "./landing-visuals";

const REPO_URL = "https://github.com/asharca/feedwise";
const QUICKSTART_COMMAND =
  "git clone https://github.com/asharca/feedwise && cd feedwise && cp .env.example .env && docker compose up -d";

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-4">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

function iconVisual(Icon: LucideIcon) {
  return (
    <span className="grid size-11 place-items-center rounded-2xl bg-muted text-foreground">
      <Icon className="size-5" aria-hidden="true" />
    </span>
  );
}

const SOURCE_MARKS = [
  "RSS",
  "Atom",
  "JSON Feed",
  "RSSHub",
  "微博",
  "知乎",
  "B 站",
  "GitHub",
  "V2EX",
  "Hacker News",
  "OPML",
  "任意网页",
].map((name) => ({ name }));

const SOURCES: MarketingFeature[] = [
  {
    id: "rss",
    eyebrow: "条件 GET · 自适应调度",
    title: "RSS / Atom / JSON Feed",
    description:
      "原生解析主流订阅格式，自动携带 ETag / Last-Modified 条件请求，并随站点更新节奏调整抓取间隔。",
    visual: iconVisual(Rss),
  },
  {
    id: "rsshub",
    eyebrow: "支持自建实例",
    title: "RSSHub 路由",
    description:
      "内置订阅发现与 RSSHub 路由解析，可随时指向你自己的 RSSHub 服务，将无原生 Feed 的站点纳入订阅流。",
    visual: iconVisual(Globe),
  },
  {
    id: "hot",
    eyebrow: "跨平台事件聚类",
    title: "22+ 平台热榜",
    description:
      "持续同步微博、知乎、B站、GitHub、V2EX、Hacker News 等 22+ 平台榜单，追踪热点走势。",
    visual: iconVisual(Flame),
  },
  {
    id: "html",
    eyebrow: "实时提取预览",
    title: "任意网页（CSS 选择器）",
    description:
      "没有 RSS 也能追更：通过 CSS 选择器定义条目、标题与链接，支持保存前实时预览提取结果。",
    visual: iconVisual(Code2),
  },
  {
    id: "fulltext",
    eyebrow: "按订阅源开启",
    title: "正文全文抓取",
    description:
      "只给摘要的订阅源也能读到全文：入库后自动提取原网页正文，阅读时可在原文与全文间切换。",
    visual: iconVisual(BookOpenText),
  },
  {
    id: "opml",
    eyebrow: "保留目录结构",
    title: "OPML 导入",
    description: "导入现有阅读器的 OPML 文件，一次性迁移全部订阅源与文件夹分组，开箱即可继续阅读。",
    visual: iconVisual(Upload),
  },
];

const PIPELINE: MarketingFeature[] = [
  {
    id: "collect",
    title: "采集",
    description: "条件 GET、自适应调度、CSS 选择器与按需正文抓取，没有变化的源不会重复下载。",
    visual: <CollectVisual />,
  },
  {
    id: "dedupe",
    title: "去重",
    description: "URL 规范化结合 SimHash 指纹，把不同来源转载的同一篇内容收敛成一条。",
    visual: <DedupeVisual />,
  },
  {
    id: "ai",
    title: "AI 摘要 / 打标签",
    description: "可选接入自带的 OpenAI 兼容模型，为文章生成摘要与主题标签。",
    visual: <SummaryVisual />,
  },
  {
    id: "rules",
    title: "规则",
    description: "按关键词、正则或来源条件，自动标记、隐藏、打标签或抓全文，保存前可预览命中结果。",
    visual: <RuleVisual />,
  },
  {
    id: "deliver",
    title: "推送 / 输出",
    description: "实时推送多渠道通知，或输出定制 RSS，接入第三方客户端与 MCP。",
    visual: <DeliverVisual />,
  },
];

const FEATURES: MarketingFeature[] = [
  {
    id: "reader",
    title: "三栏阅读器与快捷键",
    description:
      "订阅树、文章列表与正文三栏协同，支持 J/K 切换、S 收藏、M 标记已读，以及一键全文抓取。",
    visual: <ReaderVisual />,
  },
  {
    id: "notify",
    title: "多渠道推送",
    description:
      "内置 Telegram、Bark、ntfy、飞书、钉钉、企业微信、Webhook（HMAC 签名）与浏览器推送，可单通道实时测试。",
    visual: <ChannelsVisual />,
  },
  {
    id: "digest",
    title: "每日邮件简报",
    description:
      "按 Cron 计划把去重、聚类后的内容整理成邮件简报，配合可选的 AI 摘要快速过一遍当天信息。",
    visual: <DigestVisual />,
  },
  {
    id: "trends",
    title: "热榜与跨平台事件",
    description: "汇总 22+ 平台实时热榜，自动归并跨平台同题事件，把握话题发酵而不必逐个打开站点。",
    visual: <TrendsVisual />,
  },
  {
    id: "search",
    title: "中文全文搜索",
    description:
      "基于 PostgreSQL CJK 双字切分索引与排除词语法，无需额外搜索引擎即可精准检索中文内容。",
    visual: <SearchVisual />,
  },
  {
    id: "open",
    title: "开放的接入方式",
    description:
      "兼容 Google Reader 与 Fever API，可把筛选结果再输出为 RSS，提供 MCP 接口给 AI 助手，并支持安装为 PWA。",
    visual: <OpenVisual />,
  },
];

/** The public landing page, composed from beUI marketing blocks. */
export function LandingPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <SimpleHeader
        brand={
          <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid size-7 place-items-center rounded-lg bg-foreground text-background">
              <Rss className="size-3.5" aria-hidden="true" />
            </span>
            Feedwise
          </span>
        }
        homeHref="/"
        ariaLabel="页面导航"
        items={[
          { id: "sources", label: "数据源", href: "#sources" },
          { id: "workflow", label: "工作流", href: "#workflow" },
          { id: "features", label: "功能", href: "#features" },
          { id: "self-host", label: "自托管", href: "#self-host" },
          { id: "login", label: "登录", href: "/login" },
        ]}
        action={{ label: "免费注册", href: "/register" }}
      />

      <main id="main-content" className="flex-1">
        <CenteredMarqueeHero
          eyebrow="开源 · 自托管 · MIT License"
          title={
            <>
              把全网信息
              <br />
              汇成一条信息流
            </>
          }
          description="Feedwise 是自托管的信息收集平台：RSS、热榜、任意网页统一订阅，去重、筛选、推送都在你自己的服务器上。"
          primary={{ label: "开始使用", href: "/register" }}
          secondary={{ label: "自托管部署", href: "#self-host" }}
          marks={SOURCE_MARKS}
          marksCaption="支持的订阅来源与平台"
          marksPauseLabel="暂停滚动"
          marksResumeLabel="继续滚动"
        />

        <section aria-label="阅读器预览" className="px-4 pb-8 sm:px-8">
          <div className="mx-auto max-w-6xl">
            <ReaderPreview />
          </div>
        </section>

        <div id="sources" className="scroll-mt-16">
          <SignalGrid
            title="从标准订阅到任意网页，统一收口"
            description="不局限于传统 RSS：博客、社区、热榜与没有提供订阅源的官方公告页，都能汇入同一条时间线。"
            features={SOURCES}
          />
        </div>

        <div id="workflow" className="scroll-mt-16">
          <FeatureSteps
            eyebrow="工作流"
            title="五步信息处理流水线"
            description="每篇入库文章与热榜条目都会经过可预测、可配置的处理链路，把噪声留在阅读之前。"
            features={PIPELINE}
          />
        </div>

        <div id="features" className="scroll-mt-16">
          <FeatureList
            eyebrow="核心功能"
            title="阅读、筛选、推送与开放生态，一套搞定"
            description="既可以在 Web 端安静阅读，也可以通过第三方客户端、定制 RSS 或 MCP 把整理好的信息流接到任何工具。"
            features={FEATURES}
          />
        </div>

        <div id="self-host" className="scroll-mt-16">
          <CtaSections
            variant="terminal-cta"
            badge="几分钟完成部署"
            title="用 Docker Compose 在自己的服务器上线"
            description="一个仓库包含 Web 应用、后台 Worker、数据库迁移与 PostgreSQL、Redis 依赖服务配置，几分钟即可完成部署。订阅、阅读记录、规则与密钥全部留在你的私有实例中。"
            command={QUICKSTART_COMMAND}
            primary={{ label: "开始使用", href: "/register" }}
            secondary={{ label: "查看 GitHub 仓库", href: REPO_URL }}
          />
        </div>
      </main>

      <DirectoryFooter
        brand="Feedwise"
        brandHref="/"
        statement="自托管的全网信息收集平台"
        groups={[
          {
            title: "产品",
            links: [
              { label: "数据源", href: "#sources" },
              { label: "工作流", href: "#workflow" },
              { label: "功能", href: "#features" },
              { label: "自托管", href: "#self-host" },
            ],
          },
          {
            title: "账户",
            links: [
              { label: "登录", href: "/login" },
              { label: "免费注册", href: "/register" },
            ],
          },
        ]}
        socialLinks={[{ label: "GitHub", href: REPO_URL, icon: <GitHubIcon /> }]}
        legalLinks={[{ label: "MIT License", href: `${REPO_URL}/blob/main/LICENSE` }]}
        copyright={`© ${new Date().getFullYear()} Feedwise`}
      />
    </div>
  );
}
