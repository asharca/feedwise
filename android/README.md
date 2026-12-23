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

在「设置 → 推送与通知渠道」中开启。App 通过 [UnifiedPush](https://unifiedpush.org) 接收服务端的 Web Push：装有 ntfy 等分发器时由它送达，否则使用 Google 服务。服务端需配置 `VAPID_PUBLIC_KEY` 和 `VAPID_PRIVATE_KEY`。两种服务都没有时，可开启「本机热点提醒」，由 App 定期在后台检查热榜。

## 发布

推送 `android-v` 开头的标签，GitHub Actions 会运行测试、构建签名 APK 并发布到 Release，版本号取自标签：

```bash
git tag android-v1.0.0
git push origin android-v1.0.0
```

在 Actions 页面手动运行 “Release Android app” 只构建 APK 供下载，不会发布。

工作流需要两个仓库 Secret：`ANDROID_KEYSTORE_BASE64`（别名为 `feedwise` 的密钥库，base64 编码）和 `ANDROID_KEYSTORE_PASSWORD`。密钥库务必另行备份：丢失后无法再为已安装的用户提供覆盖更新。
