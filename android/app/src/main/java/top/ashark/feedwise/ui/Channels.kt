package top.ashark.feedwise.ui

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.ChannelCreateRequest
import top.ashark.feedwise.data.ChannelPatchRequest
import top.ashark.feedwise.data.NotificationChannel
import top.ashark.feedwise.reading.Overlay
import top.ashark.feedwise.system.Notifications

private val sentFormat = DateTimeFormatter.ofPattern("M月d日 HH:mm")

@Composable
fun ChannelsScreen(graph: Graph, onBack: () -> Unit) {
    val context = LocalContext.current
    val activity = LocalActivity.current
    val push = graph.push
    var channels by remember { mutableStateOf<List<NotificationChannel>?>(null) }
    var testing by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    fun perform(action: suspend () -> Unit) {
        error = null
        graph.scope.launch {
            try {
                action()
            } catch (e: ApiException) {
                error = e.message
            }
        }
    }
    // Turning push on may add a channel, and so may the screen above.
    LaunchedEffect(push.isEnabled, push.isWorking, graph.workspace.overlays.size) { perform { channels = graph.api.channels() } }
    val enablePush = rememberNotificationPermission { if (activity != null) push.enable(activity) }

    Screen(
        "推送与通知渠道", onBack,
        actions = { IconAction("添加渠道", Icons.Outlined.Add) { graph.workspace.overlays += Overlay.AddChannel } },
    ) { padding ->
        Centered(Modifier.padding(padding).verticalScroll(rememberScrollState())) {
            SectionTitle("本机推送")
            SwitchRow(
                if (push.isWorking) "正在开启…" else "接收推送",
                push.isEnabled,
                enabled = !push.isWorking,
                detail = "通过 ntfy 等 UnifiedPush 应用接收；没有安装时使用 Google 服务",
            ) { if (it) enablePush() else graph.scope.launch { push.disable() } }
            push.errorMessage?.let { Note(it, isError = true) }
            if (push.isEnabled && !Notifications.areEnabled(context)) {
                Note("系统没有允许 Feedwise 发送通知，请在系统设置中开启。", isError = true)
            }

            SectionTitle("已配置渠道")
            status?.let { Note(it) }
            error?.let { Note(it, isError = true) }
            val shown = channels
            if (shown == null && error == null) Loading()
            if (shown?.isEmpty() == true) Note("还没有通知渠道。开启本机推送，或点右上角「+」添加。")
            for (channel in shown.orEmpty()) {
                val sent = channel.lastSentAt?.atZone(ZoneId.systemDefault())?.format(sentFormat)
                ListItem(
                    supportingContent = {
                        Column {
                            Text(channel.typeName + if (sent == null) " · 尚未发送过通知" else " · 最近发送 $sent")
                            if (!channel.lastError.isNullOrEmpty()) Note("最近错误：${channel.lastError}", isError = true)
                            TextButton(
                                {
                                    testing = channel.id
                                    status = null
                                    perform {
                                        try {
                                            graph.api.testChannel(channel.id)
                                            status = "已向「${channel.name}」发送测试通知"
                                        } finally {
                                            testing = null
                                        }
                                        channels = graph.api.channels()
                                    }
                                },
                                enabled = testing == null,
                            ) { Text(if (testing == channel.id) "正在发送…" else "发送测试") }
                        }
                    },
                    trailingContent = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Switch(channel.enabled, { enabled ->
                                perform {
                                    val updated = graph.api.updateChannel(channel.id, ChannelPatchRequest(enabled = enabled))
                                    channels = channels?.map { if (it.id == updated.id) updated else it }
                                }
                            })
                            IconAction("删除渠道", Icons.Outlined.DeleteOutline) {
                                perform {
                                    graph.api.deleteChannel(channel.id)
                                    channels = channels?.filter { it.id != channel.id }
                                }
                            }
                        }
                    },
                ) { Text(channel.name) }
            }
        }
    }
}

private class Field(
    val key: String,
    val label: String,
    val default: String = "",
    val isSecret: Boolean = false,
    val isOptional: Boolean = false,
)

private class ChannelType(val type: String, val name: String, val defaultName: String, vararg val fields: Field)

private val channelTypes = listOf(
    ChannelType(
        "telegram", "Telegram Bot", "Telegram 推送",
        Field("botToken", "Bot Token", isSecret = true), Field("chatId", "Chat ID"),
    ),
    ChannelType(
        "feishu", "飞书机器人", "飞书推送",
        Field("webhookUrl", "Webhook 地址"), Field("secret", "签名密钥", isSecret = true, isOptional = true),
    ),
    ChannelType(
        "dingtalk", "钉钉机器人", "钉钉推送",
        Field("webhookUrl", "Webhook 地址"), Field("secret", "签名密钥", isSecret = true, isOptional = true),
    ),
    ChannelType("wecom", "企业微信机器人", "企业微信推送", Field("webhookUrl", "Webhook 地址")),
    ChannelType(
        "ntfy", "ntfy 主题", "ntfy 推送",
        Field("serverUrl", "服务器地址", "https://ntfy.sh"), Field("topic", "主题名"),
        Field("token", "访问令牌", isSecret = true, isOptional = true),
    ),
    ChannelType(
        "bark", "Bark", "Bark 推送",
        Field("serverUrl", "服务器地址", "https://api.day.app"), Field("deviceKey", "Device Key", isSecret = true),
    ),
    ChannelType(
        "webhook", "Webhook", "自定义 Webhook",
        Field("url", "Webhook URL"), Field("secret", "HMAC 签名密钥", isSecret = true, isOptional = true),
    ),
)

@Composable
fun AddChannelScreen(graph: Graph, onBack: () -> Unit) {
    var type by remember { mutableStateOf(channelTypes.first()) }
    var name by remember { mutableStateOf(type.defaultName) }
    val values = remember(type) { mutableStateMapOf<String, String>().apply { type.fields.forEach { put(it.key, it.default) } } }
    var isSaving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun save() {
        val config = values.mapValues { it.value.trim() }.filterValues { it.isNotEmpty() }
        val missing = type.fields.firstOrNull { !it.isOptional && it.key !in config }
        error = if (missing != null) "请填写${missing.label}" else null
        if (missing != null) return
        isSaving = true
        graph.scope.launch {
            try {
                graph.api.createChannel(ChannelCreateRequest(type.type, name.trim(), config))
                onBack()
            } catch (e: ApiException) {
                error = e.message
            }
            isSaving = false
        }
    }

    Screen(
        "添加通知渠道", onBack,
        actions = {
            TextButton(::save, enabled = !isSaving && name.isNotBlank()) { Text(if (isSaving) "保存中…" else "保存") }
        },
    ) { padding ->
        Centered(Modifier.padding(padding).verticalScroll(rememberScrollState()).imePadding()) {
            Column(Modifier.padding(16.dp), Arrangement.spacedBy(12.dp)) {
                Picker("类型", channelTypes.map { it to it.name }, type) {
                    type = it
                    name = it.defaultName
                }
                OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("渠道名称") }, singleLine = true)
                for (field in type.fields) {
                    OutlinedTextField(
                        values[field.key].orEmpty(), { values[field.key] = it }, Modifier.fillMaxWidth(),
                        label = { Text(if (field.isOptional) "${field.label}（可选）" else field.label) },
                        singleLine = true,
                        visualTransformation = if (field.isSecret) PasswordVisualTransformation() else VisualTransformation.None,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = if (field.isSecret) KeyboardType.Password else KeyboardType.Uri,
                        ),
                    )
                }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        }
    }
}
