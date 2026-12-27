package top.ashark.feedwise.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import kotlinx.coroutines.launch
import top.ashark.feedwise.BuildConfig
import top.ashark.feedwise.Graph
import top.ashark.feedwise.reading.Overlay

@Composable
fun SettingsScreen(graph: Graph, onBack: () -> Unit) {
    val workspace = graph.workspace
    val syncEngine = graph.syncEngine
    val feeds by syncEngine.feeds.collectAsState(emptyList())
    val pending by syncEngine.pendingCount.collectAsState(0)
    var confirmsSignOut by remember { mutableStateOf(false) }
    var confirmsClearing by remember { mutableStateOf(false) }

    Screen("设置", onBack) { padding ->
        Centered(Modifier.padding(padding).verticalScroll(rememberScrollState())) {
            graph.auth.user?.let {
                SectionTitle("账号")
                InfoRow(it.name, it.email)
            }

            SectionTitle("通知")
            LinkRow("热点推送规则") { workspace.overlays += Overlay.HotRules }
            LinkRow("通知渠道") { workspace.overlays += Overlay.Channels }

            SectionTitle("文章列表")
            SwitchRow("紧凑列表", graph.preferences.compactList, detail = "不显示摘要和图片") { graph.preferences.compactList = it }

            SectionTitle("同步与存储")
            if (pending > 0) InfoRow("等待同步", "$pending 项")
            ActionRow("清空本地缓存", enabled = !syncEngine.isSyncing) { confirmsClearing = true }
            val failing = feeds.filter { it.consecutiveFailures > 0 }
            if (failing.isNotEmpty()) {
                SectionTitle("暂时无法更新的订阅源")
                for (feed in failing) InfoRow(feed.title, "连续失败 ${feed.consecutiveFailures} 次")
            }

            SectionTitle("关于")
            InfoRow("版本", BuildConfig.VERSION_NAME)
            if (!BuildConfig.DEBUG) {
                UpdateRows(graph.updater, graph.preferences.autoUpdate) { graph.preferences.autoUpdate = it }
            }
            ActionRow("退出登录", isDestructive = true) { confirmsSignOut = true }
        }
    }
    if (confirmsClearing) {
        AlertDialog(
            onDismissRequest = { confirmsClearing = false },
            title = { Text("清空本地缓存？") },
            text = {
                Text(
                    if (pending > 0) "文章会重新下载。还有 $pending 项离线操作没有提交，连不上服务器时会丢失。"
                    else "文章会重新下载，已读和星标不受影响。",
                )
            },
            dismissButton = { TextButton({ confirmsClearing = false }) { Text("取消") } },
            confirmButton = {
                TextButton({
                    confirmsClearing = false
                    graph.scope.launch {
                        // Edits not sent yet live in the cache too.
                        syncEngine.flushMutations()
                        syncEngine.clearCache()
                        syncEngine.sync()
                    }
                }) { Text("清空并重新同步", color = MaterialTheme.colorScheme.error) }
            },
        )
    }
    if (confirmsSignOut) {
        AlertDialog(
            onDismissRequest = { confirmsSignOut = false },
            title = { Text("确定退出登录？") },
            text = { Text("本机缓存的文章会一并删除。") },
            dismissButton = { TextButton({ confirmsSignOut = false }) { Text("取消") } },
            confirmButton = {
                TextButton({
                    confirmsSignOut = false
                    graph.scope.launch { graph.signOut() }
                }) { Text("退出登录", color = MaterialTheme.colorScheme.error) }
            },
        )
    }
}

@Composable
fun InfoRow(title: String, detail: String) = ListItem(
    supportingContent = { Text(detail) },
    colors = ListItemDefaults.colors(containerColor = Color.Transparent),
) { Text(title) }

@Composable
private fun LinkRow(title: String, onClick: () -> Unit) = ListItem(
    modifier = Modifier.clickable(onClick = onClick),
    trailingContent = { Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null) },
    colors = ListItemDefaults.colors(containerColor = Color.Transparent),
) { Text(title) }

@Composable
fun ActionRow(title: String, enabled: Boolean = true, isDestructive: Boolean = false, onClick: () -> Unit) = ListItem(
    modifier = Modifier.clickable(enabled, onClick = onClick),
    colors = ListItemDefaults.colors(containerColor = Color.Transparent),
) {
        val colors = MaterialTheme.colorScheme
        Text(title, color = if (!enabled) colors.outline else if (isDestructive) colors.error else colors.primary)
    }
