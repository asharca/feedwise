# Feedwise Apple 客户端（iOS + macOS）

本目录包含共享 SwiftData 数据层、增量同步引擎与阅读进度策略的原生 SwiftUI 多平台客户端工程：

- **`Feedwise`**（iOS 17+，iPhone 为标签页布局，iPad 为三栏布局，含分享扩展 `FeedwiseShareExtension` 与小组件 `FeedwiseWidgets`）
- **`FeedwiseMac`**（macOS 14+，三栏阅读界面、菜单栏未读数、设置窗口与阅读快捷键）

两端共用模型、同步和网络层，以及 `Feedwise/Reading/` 中的文章列表、阅读器与导航状态（`ReadingWorkspace`）；iOS 专属界面在 `Feedwise/Views/` 的 `Main`、`Reader`、`Settings` 中，macOS 专属界面在 `FeedwiseMac/`。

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

## 发布 macOS 版本

macOS 与 Android 使用同一个日历版本和发布标签，详见[客户端发布](../README.md#客户端发布)。手动运行 `Release apps` 可下载两端的构建产物。

自动更新使用 [Sparkle](https://sparkle-project.org)，更新源是 GitHub Release 的 `updates` 页。更新包用仓库 Secret `SPARKLE_PRIVATE_KEY` 签名，对应的公钥是 `FeedwiseMac/Info.plist` 中的 `SUPublicEDKey`。私钥务必另行备份：丢失后，已安装的应用会拒绝之后的所有更新。应用需放在「应用程序」文件夹中才能更新。

构建产物使用 ad-hoc 签名，未经公证。首次打开需先尝试打开一次，再到「系统设置 → 隐私与安全性」点「仍要打开」。

## 快捷键

带 `⌘` 的快捷键在外接键盘的 iPad 上同样可用（设置除外），单键快捷键仅限 macOS。

| 操作 | 快捷键 |
| --- | --- |
| 向下翻页，读完后跳到下一篇未读 / 向上翻页 | `空格` / `⇧空格` |
| 下一篇 / 上一篇 | `J` / `K`（或 `⌘↓` / `⌘↑`） |
| 下一篇未读 | `N`（或 `⌥⌘↓`） |
| 标为读完 / 未读完 | `M`（或 `⇧⌘M`） |
| 阅读途中保留进度并标为未读完 | `⇧M`（或 `⌥⇧⌘M`） |
| 加星标 / 取消星标 | `S`（或 `⇧⌘S`） |
| 在浏览器中打开 | `O`（或 `⇧⌘O`） |
| 显示 / 隐藏全文 | `F`（或 `⇧⌘F`） |
| 放大 / 缩小字号 | `⌘=` / `⌘-` |
| 添加订阅 / 立即同步 / 全部已读 | `⌘N` / `⌘R` / `⇧⌘A` |
| 前往：未读 / 全部 / 星标 / 热榜 / AI 助手 / 每日精选 / 行情 | `⌘1` – `⌘7` |
| 搜索当前列表 / 设置 | `⌘F` / `⌘,` |

打开文章会清除未读标记。要标为读完，可以在列表中右滑、长按或右键点按文章，也可以点按正文工具栏的勾号。阅读途中可从文章菜单或正文的「更多」中选择「标为未读完」，保留当前位置并放回未读列表。已读完的文章标为未读完后会从头开始。

未读列表里读过的文章会留在原位，切换栏目、重新进入列表或刷新（`⌘R` / 下拉）后才移除。

## 收藏片段

在阅读器正文中选中文字，点按「收藏片段」。下次打开文章时，保存的文字会高亮显示。打开「星标收藏」下方的「收藏片段」可查看或删除摘录，点按摘录可回到来源文章。正文改变后无法定位的摘录仍会保留在列表中。片段和整篇文章的星标互不影响。

## 即时提醒（APNs）

首页可以启用热点与行情即时提醒。选择「忽略，不再提示」后仍可在设置的通知页面启用或关闭。系统允许通知、设备成功注册 Apple 推送后，服务器会按兴趣发送提醒。点击通知可直达热点简报或对应的行情详情。

- `FeedwiseMac/FeedwiseMac.entitlements` 默认仅开启 App Sandbox 与出站网络权限，以便免费个人签名团队也能直接编译运行。
- 若使用付费 Apple Developer 账号并已在服务端配置 `APNS_KEY_ID` / `APNS_TEAM_ID` / `APNS_PRIVATE_KEY`，可取消 `FeedwiseMac/FeedwiseMac.entitlements` 中 `com.apple.developer.aps-environment` 的注释以启用 macOS 远程 APNs 推送。
- 未配置 Apple 推送时，仍可在应用内查看热点和行情、管理其他通知渠道。
