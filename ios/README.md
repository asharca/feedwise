# Feedwise Apple 客户端（iOS + macOS）

本目录包含共享 SwiftData 数据层、增量同步引擎与阅读进度策略的原生 SwiftUI 多平台客户端工程：

- **`Feedwise`**（iOS 17+，iPhone + iPad，含分享扩展 `FeedwiseShareExtension` 与小组件 `FeedwiseWidgets`）
- **`FeedwiseMac`**（macOS 14+，原生三栏 `NavigationSplitView`、菜单栏常驻未读 `MenuBarExtra`、独立设置窗口与全局/阅读快捷键）

## 使用 Xcode 构建

在 macOS 上安装 [XcodeGen](https://github.com/yonaskolb/XcodeGen) 后生成工程：

```bash
cd ios
brew install xcodegen   # 如未安装
xcodegen generate
open Feedwise.xcodeproj
```

- 构建 **macOS**：选择 Scheme **`FeedwiseMac`**，目标选 `My Mac`，运行 `⌘R`（测试用 `⌘U` 运行 `FeedwiseMacTests`）。
- 构建 **iOS**：选择 Scheme **`Feedwise`**，选择模拟器或真机运行（测试用 `FeedwiseTests`）。

## macOS 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 下一篇 / 上一篇 | `J` / `K`（或 `⌘↓` / `⌘↑`） |
| 标为已读 / 未读 | `M`（或 `⇧⌘M`） |
| 星标 / 取消星标 | `S`（或 `⇧⌘S`） |
| 打开原网页 | `O`（或 `⇧⌘O`） |
| 切换原文 / 全文 | `F`（或 `⇧⌘F`） |
| 增大 / 减小字号 | `⌘=` / `⌘-` |
| 添加订阅 / 立即同步 / 全部已读 | `⌘N` / `⌘R` / `⇧⌘A` |
| 跳转：未读 / 全部 / 星标 / 热榜 / AI 助手 | `⌘1` – `⌘5` |
| 搜索 / 设置 | `⌘F` / `⌘,` |

## 推送说明（APNs / 本地提醒）

- `FeedwiseMac/FeedwiseMac.entitlements` 默认仅开启 App Sandbox 与出站网络权限，以便免费个人签名团队也能直接编译运行。
- 若使用付费 Apple Developer 账号并已在服务端配置 `APNS_KEY_ID` / `APNS_TEAM_ID` / `APNS_PRIVATE_KEY`，可取消 `FeedwiseMac/FeedwiseMac.entitlements` 中 `com.apple.developer.aps-environment` 的注释以启用 macOS 远程 APNs 推送。
- 未配置远程推送时，macOS 客户端会在开启「本机后台兜底提醒」后定时在后台轮询热榜并发送系统通知（或直接搭配 Bark 等渠道使用）。
