import type { ReactNode } from "react";
import {
  ArrowUpRight,
  Bell,
  Bot,
  Check,
  CircleDot,
  Filter,
  Flame,
  GitMerge,
  Mail,
  Radio,
  RefreshCw,
  Rss,
  Search,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Star,
  Tag,
  TrendingUp,
  Webhook,
} from "lucide-react";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { cn } from "@/lib/utils";

/**
 * Small, static product snippets for the landing page. Each one shows what the
 * feature actually looks like in Feedwise, drawn with the beUI surface tokens.
 */

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "w-full rounded-2xl border border-border bg-background p-4 text-left text-sm shadow-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}

function PanelTitle({
  icon,
  children,
  aside,
}: {
  icon: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center gap-2 text-xs font-medium text-muted-foreground [&_svg]:size-3.5">
      {icon}
      <span className="flex-1">{children}</span>
      {aside}
    </div>
  );
}

function Row({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5", className)}>
      {children}
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-grid min-w-5 place-items-center rounded-md border border-border bg-background px-1 font-mono text-[10px] text-muted-foreground">
      {children}
    </kbd>
  );
}

/* ─── Pipeline steps ─────────────────────────────────────────── */

export function CollectVisual() {
  const rows = [
    { name: "少数派", status: "200 · 新增 12 篇", tone: "success" as const },
    { name: "阮一峰的网络日志", status: "304 · 未变化", tone: "neutral" as const },
    { name: "Hacker News", status: "18 分钟后再抓取", tone: "info" as const },
  ];
  return (
    <Panel>
      <PanelTitle
        icon={<RefreshCw />}
        aside={<span className="font-mono">ETag / Last-Modified</span>}
      >
        抓取队列
      </PanelTitle>
      <div className="space-y-2">
        {rows.map((row) => (
          <Row key={row.name}>
            <Rss className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
            <AnimatedBadge status={row.tone} size="sm" showIcon={false}>
              {row.status}
            </AnimatedBadge>
          </Row>
        ))}
      </div>
    </Panel>
  );
}

export function DedupeVisual() {
  return (
    <Panel>
      <PanelTitle icon={<GitMerge />}>跨源去重</PanelTitle>
      <div className="space-y-2">
        {["36氪", "IT 之家"].map((source) => (
          <Row key={source} className="opacity-60">
            <span className="w-14 shrink-0 text-xs text-muted-foreground">{source}</span>
            <span className="min-w-0 flex-1 truncate line-through decoration-muted-foreground/50">
              某大模型发布新版本，推理速度提升 3 倍
            </span>
          </Row>
        ))}
        <div className="flex items-center justify-center gap-2 py-1 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          SimHash 相似度 94%
          <span className="h-px flex-1 bg-border" />
        </div>
        <Row className="bg-muted">
          <Check className="size-4 shrink-0 text-success" />
          <span className="min-w-0 flex-1 truncate font-medium">
            某大模型发布新版本，推理速度提升 3 倍
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">2 个来源</span>
        </Row>
      </div>
    </Panel>
  );
}

export function SummaryVisual() {
  return (
    <Panel>
      <PanelTitle icon={<Sparkles />} aside={<span>自带 API Key</span>}>
        AI 摘要
      </PanelTitle>
      <p className="font-medium leading-6">
        PostgreSQL 原生双字索引：不部署 ES 也能做好中文全文检索
      </p>
      <ul className="mt-3 space-y-1.5 text-muted-foreground">
        {[
          "用 CJK bigram 切分建 GIN 索引",
          "百万级文章检索稳定在毫秒级",
          "省去一套 Elasticsearch 运维",
        ].map((line) => (
          <li key={line} className="flex gap-2">
            <span className="mt-2 size-1 shrink-0 rounded-full bg-current" />
            {line}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {["PostgreSQL", "中文搜索", "架构"].map((tag) => (
          <AnimatedBadge key={tag} status="info" size="sm" icon={<Tag className="size-3" />}>
            {tag}
          </AnimatedBadge>
        ))}
      </div>
    </Panel>
  );
}

export function RuleVisual() {
  return (
    <Panel>
      <PanelTitle icon={<Filter />} aside={<span className="text-success">近 7 天命中 12 篇</span>}>
        规则 · 数据库动态
      </PanelTitle>
      <div className="space-y-2">
        <Row>
          <span className="text-xs text-muted-foreground">当</span>
          <span className="rounded-lg border border-border bg-background px-2 py-0.5 text-xs">
            标题
          </span>
          <span className="text-xs text-muted-foreground">包含</span>
          <span className="rounded-lg border border-border bg-background px-2 py-0.5 font-mono text-xs">
            PostgreSQL
          </span>
        </Row>
        <Row>
          <span className="text-xs text-muted-foreground">且</span>
          <span className="rounded-lg border border-border bg-background px-2 py-0.5 text-xs">
            来源
          </span>
          <span className="text-xs text-muted-foreground">属于</span>
          <span className="rounded-lg border border-border bg-background px-2 py-0.5 text-xs">
            技术博客
          </span>
        </Row>
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-muted-foreground">则</span>
          <AnimatedBadge status="neutral" size="sm" icon={<Tag className="size-3" />}>
            打标签 数据库
          </AnimatedBadge>
          <AnimatedBadge status="info" size="sm" icon={<Send className="size-3" />}>
            推送 Telegram
          </AnimatedBadge>
        </div>
      </div>
    </Panel>
  );
}

export function DeliverVisual() {
  const items = [
    {
      icon: <Send className="size-4" />,
      channel: "Telegram",
      text: "PostgreSQL 18 发布：异步 I/O 正式可用",
    },
    { icon: <Bell className="size-4" />, channel: "Bark", text: "热榜飙升：国产芯片新进展" },
    { icon: <Webhook className="size-4" />, channel: "Webhook", text: "HMAC 签名 · 200 OK" },
  ];
  return (
    <div className="w-full space-y-2">
      {items.map((item, index) => (
        <Panel
          key={item.channel}
          className={cn(
            "flex items-center gap-3 py-3",
            index === 1 && "ml-4",
            index === 2 && "ml-8",
          )}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-muted">
            {item.icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted-foreground">{item.channel}</span>
            <span className="block truncate font-medium">{item.text}</span>
          </span>
          <span className="text-xs text-muted-foreground">刚刚</span>
        </Panel>
      ))}
    </div>
  );
}

/* ─── Feature spotlights ─────────────────────────────────────── */

export function ReaderVisual() {
  return (
    <Panel className="p-0">
      <div className="grid grid-cols-[7rem_1fr] overflow-hidden rounded-2xl">
        <div className="space-y-1 border-r border-border bg-muted/40 p-2 text-xs">
          {[
            [<CircleDot key="i" className="size-3.5" />, "未读", "32"],
            [<Star key="s" className="size-3.5" />, "收藏", "6"],
            [<Flame key="f" className="size-3.5" />, "热榜", "22+"],
          ].map(([icon, label, count], index) => (
            <div
              key={String(label)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-1.5 text-muted-foreground",
                index === 0 && "bg-muted text-foreground",
              )}
            >
              {icon}
              <span className="flex-1">{label}</span>
              <span className="tabular-nums">{count}</span>
            </div>
          ))}
        </div>
        <div className="space-y-1.5 p-2">
          {[
            "Simplefold2：高效的生物分子折叠",
            "在 Android 上运行 iOS 应用",
            "开放权重模型的监管草案",
          ].map((title, index) => (
            <div
              key={title}
              className={cn(
                "rounded-lg px-2.5 py-2",
                index === 0 ? "bg-muted" : "text-muted-foreground",
              )}
            >
              <span className="block truncate text-xs font-medium">{title}</span>
              <span className="text-[10px] text-muted-foreground">
                Hacker News · {index + 1} 小时前
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd> 切换
        </span>
        <span className="flex items-center gap-1">
          <Kbd>S</Kbd> 收藏
        </span>
        <span className="flex items-center gap-1">
          <Kbd>M</Kbd> 已读
        </span>
      </div>
    </Panel>
  );
}

export function ChannelsVisual() {
  const channels = [
    ["Telegram", true],
    ["飞书", true],
    ["ntfy", true],
    ["浏览器推送", false],
  ] as const;
  return (
    <Panel>
      <PanelTitle icon={<Bell />}>通知渠道</PanelTitle>
      <div className="space-y-2">
        {channels.map(([name, on]) => (
          <Row key={name}>
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                on ? "bg-success" : "bg-muted-foreground/40",
              )}
            />
            <span className="flex-1 font-medium">{name}</span>
            <span className="text-xs text-muted-foreground">{on ? "已启用" : "未启用"}</span>
          </Row>
        ))}
      </div>
    </Panel>
  );
}

export function DigestVisual() {
  return (
    <Panel>
      <PanelTitle icon={<Mail />} aside={<span className="font-mono">0 8 * * *</span>}>
        每日简报
      </PanelTitle>
      <p className="text-base font-medium">今日 3 个话题 · 18 篇文章</p>
      <div className="mt-3 space-y-2">
        {[
          ["数据库", "PostgreSQL 18 发布，异步 I/O 正式可用"],
          ["AI", "开源模型推理成本继续下降"],
          ["前端", "React 编译器进入稳定阶段"],
        ].map(([topic, line]) => (
          <Row key={topic}>
            <span className="w-12 shrink-0 text-xs text-muted-foreground">{topic}</span>
            <span className="min-w-0 flex-1 truncate">{line}</span>
          </Row>
        ))}
      </div>
    </Panel>
  );
}

export function TrendsVisual() {
  return (
    <Panel>
      <PanelTitle icon={<Flame />}>跨平台热点</PanelTitle>
      <div className="space-y-2">
        {[
          ["国产芯片取得新进展", "微博 · 知乎 · B 站"],
          ["新版本操作系统发布", "IT 之家 · 少数派"],
          ["开源项目登上 GitHub 趋势第一", "GitHub · V2EX"],
        ].map(([title, sources], index) => (
          <Row key={title}>
            <span className="w-4 shrink-0 font-mono text-xs text-muted-foreground">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{title}</span>
              <span className="text-xs text-muted-foreground">{sources}</span>
            </span>
            <TrendingUp className="size-4 shrink-0 text-success" />
          </Row>
        ))}
      </div>
    </Panel>
  );
}

export function SearchVisual() {
  return (
    <Panel>
      <div className="flex h-10 items-center gap-2 rounded-full border border-border px-3.5">
        <Search className="size-4 text-muted-foreground" />
        <span className="font-mono text-sm">中文检索 -Elasticsearch</span>
      </div>
      <div className="mt-3 space-y-2">
        {[
          ["PostgreSQL 原生双字索引：", "中文检索", "也能很快"],
          ["用 CJK bigram 做", "中文检索", "的实践"],
        ].map(([before, hit, after]) => (
          <Row key={before}>
            <span className="min-w-0 flex-1 truncate">
              {before}
              <mark className="rounded bg-primary/15 px-0.5 text-foreground">{hit}</mark>
              {after}
            </span>
          </Row>
        ))}
      </div>
    </Panel>
  );
}

export function OpenVisual() {
  const items = [
    {
      icon: <Radio className="size-4" />,
      name: "Google Reader / Fever API",
      hint: "Reeder · NetNewsWire",
    },
    { icon: <Share2 className="size-4" />, name: "RSS 2.0 再输出", hint: "可轮换访问令牌" },
    { icon: <Bot className="size-4" />, name: "MCP", hint: "OAuth 2.1 · stdio" },
    { icon: <Smartphone className="size-4" />, name: "PWA", hint: "安装到主屏幕" },
  ];
  return (
    <div className="grid w-full grid-cols-2 gap-2">
      {items.map((item) => (
        <Panel key={item.name} className="p-3.5">
          <span className="mb-3 grid size-8 place-items-center rounded-xl bg-muted">
            {item.icon}
          </span>
          <span className="block text-sm font-medium leading-5">{item.name}</span>
          <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            {item.hint}
            <ArrowUpRight className="size-3" />
          </span>
        </Panel>
      ))}
    </div>
  );
}
