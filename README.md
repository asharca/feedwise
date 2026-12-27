# Feedwise

自托管的全网信息收集平台。把 RSS、RSSHub 路由、22+ 平台热榜和任意网页汇成一条信息流，在你自己的服务器上完成去重、筛选、推送和再输出。

![阅读器：三栏布局，支持原文/全文切换](docs/images/reader.jpg)

## 功能

**采集**
- RSS 2.0 / Atom / RDF / JSON Feed，OPML 导入导出
- RSSHub 路由发现页，一键订阅
- 任意网页：用 CSS 选择器把页面变成订阅源，保存前可预览
- 热点：汇总国内外 50 个榜单，跨语言归并为事件，提供热度走势、报道时间线与关注推送
- 抓取讲礼貌：ETag / Last-Modified 条件请求，遵守 `Cache-Control` 与 `Retry-After`，按订阅源发布节奏自适应轮询（15 分钟–24 小时），失败退避，单站点并发限制

**阅读**
- 今日精选：首页每天挑 8 / 12 / 20 篇，按来源阅读率、兴趣、热点与重要度选出并注明理由，读完即止
- 未读自动归档：超过 3 / 7 / 14 / 30 天的未读不再计入未读，仍可搜索，可一键恢复，默认关闭
- 三栏阅读器，虚拟化长列表，`j` / `k` / `s` / `m` / `o` 快捷键，SSE 实时更新
- 按内容类型自动分视图：文章、社交、图片、视频、音频，可按订阅覆盖
- Readability 全文提取（手动或按订阅自动），SimHash「相关报道」
- 中日韩全文搜索（二元切分建索引），`-词` 排除

| 首页 | 视频视图 | 音频视图 |
| --- | --- | --- |
| ![首页：今日阅读与热点速览](docs/images/dashboard.jpg) | ![视频视图：卡片网格](docs/images/video.jpg) | ![音频视图：内联播放](docs/images/audio.jpg) |

**规则与推送**
- 规则按标题、正文、作者、链接、订阅源、文件夹匹配（包含 / 正则 / 等于…），对新文章执行标记已读、加星、隐藏、打标签、抓全文、通知
- 热点规则：事件命中感兴趣的关键词且达到热度门槛才推送，每个事件只推一次
- 自动规则：根据阅读兴趣和主动填写的方向筛选热点与订阅文章，支持站内阅读、早晚简报和紧急提醒。行情按常看的标的提醒异常涨跌。两类规则默认关闭。
- 通知渠道：Webhook（HMAC 签名）、Telegram、Bark、ntfy、飞书、钉钉、企业微信、浏览器推送（PWA）

![规则设置](docs/images/rules.jpg)

**开放**
- Google Reader API / Fever API：Reeder、NetNewsWire、Read You、FeedMe、Fluent Reader 等客户端直连
- 任意筛选条件发布为公开 RSS 链接
- MCP：stdio 与带 OAuth 2.1 的 HTTP 端点，接入 Claude、Cursor 等 AI 助手

**AI（可选，自带 OpenAI 兼容 Key）**：文章摘要与重要度、自动打标签、AI 搜索、每日邮件简报。

**安全**：所有抓取用户或订阅源提供 URL 的服务端请求在连接时拒绝内网、回环和链路本地地址，逐跳校验重定向并限制大小与时间；敏感配置加密存储。

## 快速开始

使用 Node.js 26 LTS、PostgreSQL 14+（推荐 16）、Redis、pnpm。

```bash
pnpm install

cp .env.example .env
# 填写 DATABASE_URL、REDIS_URL、BETTER_AUTH_SECRET、BETTER_AUTH_URL、NEXT_PUBLIC_APP_URL
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('base64'))" >> .env

# 建表 / 升级。必须用迁移：搜索依赖只在迁移中创建的 SQL 函数
pnpm db:migrate

# 已有明文 SMTP/LLM 密钥时执行一次（可重复执行）
pnpm db:encrypt-secrets

# 开发服务器 + 后台 worker
pnpm dev:all
```

打开 http://localhost:3000 注册账号后添加订阅。本机或局域网内的订阅源会被 SSRF 防护拒绝，开发时可在 `.env` 设置 `ALLOW_PRIVATE_NETWORK_FETCH=1`。

### 脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | Next.js 开发服务器 |
| `pnpm worker` | 后台 worker（订阅、热榜、全文、通知、邮件简报） |
| `pnpm dev:all` | 同时启动以上两者 |
| `pnpm build` / `pnpm start` | 生产构建 / 启动 |
| `pnpm mcp` | stdio MCP 服务（以 `FEEDWISE_USER_EMAIL` 身份） |
| `pnpm db:generate` / `pnpm db:migrate` | 生成 / 执行迁移 |
| `pnpm db:encrypt-secrets` | 一次性加密旧的明文密钥 |

## Docker 部署

`docker-compose.yml` 包含 PostgreSQL、Redis、DailyHotApi（仅内网访问）、一次性迁移任务、Web 应用和 worker。按 `.env.example` 末尾的 Compose 变量配置后：

```bash
docker compose up -d
```

worker 可以水平扩容：订阅调度用 `FOR UPDATE SKIP LOCKED` 认领，周期任务是 BullMQ Job Scheduler。

### 浏览器推送

生成一次 VAPID 密钥（`npx web-push generate-vapid-keys`），为 Web 和 worker 同时设置 `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`VAPID_SUBJECT`，然后在「设置 → 通知渠道」为每台设备启用。

## 客户端发布

Android、macOS、iOS 和 Apple 扩展共用 [app-version.xcconfig](app-version.xcconfig) 的 `MARKETING_VERSION`。采用 [CalVer](https://calver.org/overview_zhcn.html) 的 `YYYY.MM.MICRO`，按 UTC 发布月份计，月份不补零，每月从 1 开始编号，最多 99 次。例如 `2026.12.1` → `2026.12.2` → `2027.1.1`。Android 的 `versionCode` 按年月和两位序号编码，Apple 使用三段版本号。

修改并提交版本号后，在该提交推送一个标签：

```bash
version=$(awk '$1 == "MARKETING_VERSION" {print $3}' app-version.xcconfig)
git tag "app-v$version"
git push origin "app-v$version"
```

`Release apps` 检查标签与版本一致，并行测试和构建 [Android](android/README.md) 与 [macOS](ios/README.md)。两端都通过后，APK 和 DMG 一起发布到同一 GitHub Release，随后更新 `updates` 中的 `android.json` 与 `appcast.xml`。若清单上传失败，工作流会尝试恢复两个旧清单，可仅重跑失败的发布任务。手动运行工作流只构建两端，不发布。iOS 仍通过 Xcode 分发。

## 第三方客户端

在「设置 → 外部连接 → 第三方客户端」设置独立的 API 密码（不是登录密码），用户名为邮箱：

- Google Reader API：`<站点地址>/api/greader`
- Fever API：`<站点地址>/api/fever`

修改或撤销 API 密码会让所有客户端重新登录。

## RSS 输出

「设置 → 外部连接 → RSS 输出」可把任意筛选（订阅源、文件夹、标签、星标、视图）发布为不可猜测的公开 RSS 2.0 链接，重置链接即可作废旧地址。

## MCP

- HTTP：`<站点地址>/api/mcp`，OAuth 2.1 动态注册 + PKCE，在 Claude、Cursor 中添加为远程 MCP 服务器
- stdio：`FEEDWISE_USER_EMAIL=you@example.com pnpm mcp`

工具：`search_articles`、`list_articles`、`get_article`、`mark_articles`、`list_feeds`、`search_rsshub_routes`、`subscribe_feed`、`hot_boards`、`hot_trending`、`related_coverage`。

## AI 对话

对话保存在自己的账号下，可以在任何设备上继续或删除。回复生成期间关闭页面不会中断，重新打开对话即可看到结果。

### 接入 ToolPlane

默认情况下，AI 对话使用每个用户自己配置的模型 Key。也可以交给 ToolPlane 的 Assistant 或 Agent 执行，此时模型由 ToolPlane 工作区提供并承担费用，所有用户共用：

1. 在 ToolPlane 添加远程 MCP `<站点地址>/api/mcp`，用一个 Feedwise 账号完成 OAuth 授权。该账号只用来读取工具列表。
2. 把这个 MCP 挂到 Assistant 或 Agent，并在「外部应用」中创建应用和密钥。不要打开该 MCP 的账号共用，否则所有用户都会读到授权账号的数据。
3. 设置 `TOOLPLANE_API_URL`（应用页面的接口地址，以 `/api/openai/v1` 结尾）和 `TOOLPLANE_APP_KEY`，然后重启。

每次对话，Feedwise 会为当前用户签发只在这一轮有效的 MCP 令牌，并按 `server_url` 自动匹配当前部署的 `/api/mcp`，工具因此只能访问该用户自己的数据。如果该 Assistant 未绑定当前部署的 MCP，也会自动退回无 `tools` 凭据调用并正常使用助手上已绑定的其他工具。未设置 `TOOLPLANE_API_URL` 或 `TOOLPLANE_APP_KEY` 时继续使用自带 Key 模式。

## 今日精选与未读归档

在「设置 → 外观与阅读」中调整。字体、字号和行距在阅读文章时直接调整。

- 每天首次打开首页时选定当天的精选，之后不再变动；候选为上一期之后到达的未读文章（至少 24 小时、最多 3 天），选过的不会再选。日期以服务器时区（`TZ`）为准。
- 来源阅读率取近 90 天真正读过的比例，批量标为已读的不算；兴趣关键词与热点自动规则共用，移除的词同样不参与。单个来源最多占四分之一（其他来源不够时除外），约六分之一留给平时不看的内容。
- 归档每小时执行一次，按文章到达时间计算，收藏的不受影响。归档的文章为已读但没有阅读时间，因此不进入阅读历史、统计和兴趣；手动改回未读的会重新计时。

## 热榜

热榜独立于 RSS 文章，不写入文章表、不影响未读数。

- 国内榜单上游由 `HOT_API_PROVIDER` 选择：`dailyhot`（默认，[DailyHotApi](https://github.com/imsyy/DailyHotApi)）或 `newsnow`（[newsnow](https://github.com/newsnext/newsnow)），地址为 `HOT_API_URL`；newsnow 未提供的榜单显示明确错误。
- 海外榜单（BBC、纽约时报、Google 新闻与趋势、Hacker News、X、Bluesky、Mastodon、Yahoo! Japan、维基百科等 28 个）由 worker 直接抓取，不经过上述上游，运行环境需能访问这些站点。
- X 趋势取自第三方站点 [trends24](https://trends24.in)，只有关键词。Reddit 已于 2026 年 11 月关闭 RSS，匿名接口也不可用，因此未收录。
- 「CVE 热议」按 [CIRCL](https://vulnerability.circl.lu) 统计的近几天社交平台、博客等渠道提及次数排名，另收录 The Hacker News 与 BleepingComputer 两家安全媒体。
- 国内源 20 分钟、海外源 30 分钟刷新（CVE 热议 1 小时，维基百科 3 小时），连续失败按 2、4、8 倍退避；快照和 14 天未出现的条目自动清理。
- 某个源暂时不可用时保留最后成功的榜单，其他源照常更新。
- 「热点事件」把各榜单上报道同一件事的条目归为一个事件，热度按榜内名次、平台数与覆盖地区数计算。事件会跨榜单更新延续，合并时关注关系一并转移，14 天未上榜后清理。关注事件后可选择通知渠道，有新报道跟进时推送，最多每 30 分钟一次。
- 热点规则（设置 → 规则，范围选「热点」）按事件匹配：任一平台的标题命中即可，热度门槛分不限、较热（默认）、很热。英文关键词按单词匹配，`AI` 不会命中 `said`。只在一个平台上榜的内容不会推送，「CVE 热议」除外：规则里加上条件「热榜来源 等于 CVE 热议」，该榜条目单独上榜也会推送，且不受热度门槛限制；再加标题关键词并选「全部满足」可只看关心的产品。
- 自动行情规则按阅读和浏览记录选择标的，阈值取该标的近 60 天日涨跌幅的 90 分位。移除的词或标的不会再被加入。
- 事件由 worker 用本地多语言向量模型（[multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small)，约 135 MB，无需 API key）跨语言聚类，属启发式结果。模型已内置于 Docker 镜像；非 Docker 环境首次使用时自动下载，也可先运行 `pnpm model:download`，下载慢可设置 `HF_ENDPOINT` 镜像。模型不可用时退回标题词匹配。计算期间 worker 会短暂多占约 1 GB 内存。

### 个性化热点

在「设置 → 规则 → 自动规则」开启热点，可填写关注方向，在「热点」的个性化视图查看结果。升级请运行 `pnpm db:migrate` 并重启 Web 和 worker。原有热点自动规则保留开关、渠道、热度门槛和排除词，改为下述简报策略，取消默认推送 CVE 前十名。手动规则、手动关注通知、行情提醒和订阅邮件仍各自独立。

- 后台每 5 分钟筛选热榜、近期未读订阅和授权检索结果。每天根据近 7 天及此前 90 天内的阅读、收藏、热点浏览与关注更新兴趣方向。热度、来源覆盖和时效自动参与筛选，高相关单一来源也可入选。
- 不选择通知渠道即可只看站内。开启浏览器通知时会自动创建接收渠道，已有渠道的开关保持不变。简报可选关闭、早报、晚报或早晚报。默认按上海时间 08:00 和 18:00 发送，每期最多 4 条，每个话题最多一条。没有合适的内容就跳过，超过半小时不补发。默认 22:00 至次日 08:00 免打扰。每日默认最多两次，间隔至少 90 分钟，同话题至少间隔 6 小时。
- 「不感兴趣」隐藏该条报道，「减少此类」降低话题排序并暂停提醒，可撤回。近 14 天同话题有至少 3 条超过一天的提醒且均未在个性化视图打开时，也会暂停该话题的提醒。已推送事件仅在 AI 对比确认有实质变化且间隔至少 12 小时后才有机会再次通知。
- AI 解读默认关闭，需要启用自己的模型和 API Key。授权后会抓取入选报道的原文，把标题、来源、内容片段、匹配话题和上次解读交给模型。每用户每轮最多分析两条，滚动 24 小时最多尝试 8 条。解读按用户缓存，请对照原始报道核实。即时提醒另需单独开启，只用于高度相关、紧急且有多站引用的近期报道，计入同一每日上限。
- 外部检索与订阅源推荐默认关闭。开启后约每 6 小时向 Google 新闻和 Hacker News Algolia 查询主动填写的方向，不发送阅读记录。系统会检查相关媒体公开声明的订阅源，订阅需用户确认。关闭通知仍会继续已授权的分析和检索，关闭热点自动规则可停止后台处理。

### 跨设备热点通知

在网页「设置 → 通知渠道」管理设备的即时提醒和简报。Android 通过 Web Push 接收，iOS 和 macOS 的远程推送需要 APNs 凭据和带推送权限的签名。升级客户端后，点击个性化通知可查看当时的内容，单条直接展开，多条显示该期列表。简报保留 14 天，已读与反馈按账号同步。

开启本机兜底提醒后，客户端在系统允许后台运行时检查最近 15 分钟的简报或即时提醒。仍需开启热点自动规则并选择通知渠道。已有远程接收渠道的设备优先使用远程推送，免打扰或已读的内容不会再通过兜底提醒。后台检查受系统调度影响，可能错过提醒。

## 技术栈

Next.js 16 · React 19 · Tailwind CSS 4 · shadcn/ui（Base UI）· TanStack Query / Virtual · Drizzle ORM · PostgreSQL · BullMQ + Redis · Better Auth · feedsmith · linkedom · Mozilla Readability

## License

MIT
