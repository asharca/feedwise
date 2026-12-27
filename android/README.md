# Feedwise Android 客户端

Kotlin + Jetpack Compose 原生客户端，支持 Android 8.0 及以上。手机为底部导航布局，宽度 840dp 以上的平板为三栏布局。

- `data/`：接口、Room 缓存、增量同步与离线操作队列、登录
- `reading/`：文章列表、阅读器状态与导航（`ReadingWorkspace`），不含界面
- `ui/`：Compose 界面
- `system/`：推送、后台任务、小组件、朗读

同步规则与 `ios/` 客户端一致，修改时两端需同步调整。

## 构建

需要 JDK 17 和 Android SDK（平台 37.2），设置 `ANDROID_HOME` 后：

```bash
cd android
./gradlew :app:testDebugUnitTest   # 单元测试
./gradlew :app:installDebug        # 安装调试版，可与正式版并存
```

## 推送

在首页开启「即时提醒」并允许系统通知，服务端会根据兴趣即时推送热点和行情。点击「忽略」后首页不再提示，可在「设置 → 通知」中重新开启或关闭。行情详情支持关注和标记「不感兴趣」。

App 通过 [UnifiedPush](https://unifiedpush.org) 接收服务端的 Web Push：装有 ntfy 等分发器时由它送达，否则使用 Google 服务。服务端需配置 `VAPID_PUBLIC_KEY` 和 `VAPID_PRIVATE_KEY`。

## 自动更新

正式版从 GitHub Release 的 `updates` 页读取 `android.json`：打开应用时检查，另有每日一次的后台任务（仅限不计费网络）。首次更新需要用户允许 Feedwise 安装应用；此后在 Android 12 及以上可在后台直接安装，部分系统仍会要求确认。调试版不检查更新。

## 发布

Android 与 macOS 使用同一个日历版本和发布标签，详见[客户端发布](../README.md#客户端发布)。手动运行 `Release apps` 可下载两端的构建产物。

工作流需要两个仓库 Secret：`ANDROID_KEYSTORE_BASE64`（别名为 `feedwise` 的密钥库，base64 编码）和 `ANDROID_KEYSTORE_PASSWORD`。密钥库务必另行备份：丢失后无法再为已安装的用户提供覆盖更新。
