package top.ashark.feedwise.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import top.ashark.feedwise.BuildConfig
import top.ashark.feedwise.system.AppUpdater

@Composable
fun UpdateDialog(updater: AppUpdater) {
    val release = updater.offer ?: return
    val state = updater.state
    val isWorking = state is AppUpdater.State.Downloading || state == AppUpdater.State.Installing
    AlertDialog(
        onDismissRequest = { if (!isWorking) updater.dismiss() },
        title = { Text("Feedwise ${release.versionName} 可以更新") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                when (state) {
                    is AppUpdater.State.Downloading -> {
                        Text("正在下载 ${state.percent}%")
                        LinearProgressIndicator({ state.percent / 100f }, Modifier.fillMaxWidth())
                    }
                    AppUpdater.State.Installing -> Text("正在安装，完成后应用会关闭，请重新打开。")
                    is AppUpdater.State.Failed -> Text(state.message, color = MaterialTheme.colorScheme.error)
                    else -> Text("当前版本 ${BuildConfig.VERSION_NAME}。首次更新需要在系统设置中允许 Feedwise 安装应用。")
                }
            }
        },
        dismissButton = { if (!isWorking) TextButton(updater::dismiss) { Text("以后再说") } },
        confirmButton = {
            if (!isWorking) TextButton(updater::update) { Text(if (state is AppUpdater.State.Failed) "重试" else "更新") }
        },
    )
}

@Composable
fun UpdateRows(updater: AppUpdater, automatic: Boolean, onAutomaticChange: (Boolean) -> Unit) {
    SwitchRow("自动更新", automatic, detail = "定期检查新版本；系统允许时在后台直接安装", onChange = onAutomaticChange)
    val state = updater.state
    ActionRow("检查更新", enabled = state != AppUpdater.State.Checking) { updater.checkNow() }
    when (state) {
        AppUpdater.State.Checking -> Note("正在检查…")
        AppUpdater.State.UpToDate -> Note("已是最新版本")
        is AppUpdater.State.Failed -> Note(state.message)
        else -> Unit
    }
}
