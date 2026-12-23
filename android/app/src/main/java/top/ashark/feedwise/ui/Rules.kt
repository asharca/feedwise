package top.ashark.feedwise.ui

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.InputChip
import androidx.compose.material3.ListItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.HotSource
import top.ashark.feedwise.data.NotificationChannel
import top.ashark.feedwise.data.Rule
import top.ashark.feedwise.data.RuleAction
import top.ashark.feedwise.data.RuleCondition
import top.ashark.feedwise.data.RuleCreateRequest
import top.ashark.feedwise.data.RulePatchRequest
import top.ashark.feedwise.reading.Overlay
import top.ashark.feedwise.reading.RuleSeed
import top.ashark.feedwise.system.BackgroundWork
import top.ashark.feedwise.system.Notifications

/** Asks for permission to post notifications if need be, then goes ahead either way. */
@Composable
fun rememberNotificationPermission(onAnswer: () -> Unit): () -> Unit {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { onAnswer() }
    return { if (Notifications.needsPermission(context)) launcher.launch(Manifest.permission.POST_NOTIFICATIONS) else onAnswer() }
}

private fun splitKeywords(text: String) = text.split(',', '，', '\n').map { it.trim() }.filter { it.isNotEmpty() }

@Composable
fun HotRulesScreen(graph: Graph, onBack: () -> Unit) {
    val overlays = graph.workspace.overlays
    var rules by remember { mutableStateOf<List<Rule>?>(null) }
    var channels by remember { mutableStateOf<List<NotificationChannel>>(emptyList()) }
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
    // Again on coming back from a screen that may have changed something.
    LaunchedEffect(overlays.size) {
        if (overlays.lastOrNull() != Overlay.HotRules) return@LaunchedEffect
        perform {
            rules = graph.api.rules().filter { it.scope == "hot" }
            channels = graph.api.channels()
        }
    }

    Screen(
        "热点推送", onBack,
        actions = { IconAction("新建规则", Icons.Outlined.Add) { overlays += Overlay.RuleEditor() } },
    ) { padding ->
        Centered(Modifier.padding(padding).verticalScroll(rememberScrollState()).imePadding()) {
            error?.let { Note(it, isError = true) }

            SectionTitle("服务端规则")
            val shown = rules
            if (shown == null && error == null) Loading()
            if (shown != null && shown.isEmpty()) {
                Note("热点事件命中关键词且热度较高时推送，每个事件只推一次。")
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), Arrangement.spacedBy(8.dp)) {
                    for ((name, keyword) in listOf("AI 大模型" to "AI", "显卡 / 数码" to "RTX", "开源热门" to "GitHub")) {
                        SuggestionChip({ overlays += Overlay.RuleEditor(seed = RuleSeed(name, keyword)) }, { Text("+ $name") })
                    }
                }
            }
            for (rule in shown.orEmpty()) {
                val targets = channels.filter { it.id in rule.notifyChannelIds }.joinToString("、") { it.name }
                ListItem(
                    modifier = Modifier.clickable { overlays += Overlay.RuleEditor(rule) },
                    supportingContent = { Text(summary(rule) + if (targets.isEmpty()) "" else "\n推送至：$targets") },
                    trailingContent = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Switch(rule.enabled, { enabled ->
                                perform {
                                    val updated = graph.api.updateRule(rule.id, RulePatchRequest(enabled = enabled))
                                    rules = rules?.map { if (it.id == updated.id) updated else it }
                                }
                            })
                            IconAction("删除规则", Icons.Outlined.DeleteOutline) {
                                perform {
                                    graph.api.deleteRule(rule.id)
                                    rules = rules?.filter { it.id != rule.id }
                                }
                            }
                        }
                    },
                ) { Text(rule.name) }
            }
            Note("至少两个平台都在关注的事件才会推送，热度门槛可在网页端「设置 → 规则」中调整。")
            ActionRow("推送与通知渠道（${channels.count { it.enabled }} 个已启用）") { overlays += Overlay.Channels }

            LocalMonitor(graph)
        }
    }
}

@Composable
private fun LocalMonitor(graph: Graph) {
    val context = LocalContext.current
    val preferences = graph.preferences
    var isEnabled by remember { mutableStateOf(preferences.localHotEnabled) }
    var keywords by remember { mutableStateOf(preferences.localHotKeywords) }
    var draft by remember { mutableStateOf("") }
    var isChecking by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<String?>(null) }

    fun update(value: List<String>) {
        keywords = value
        preferences.localHotKeywords = value
    }
    val enable = rememberNotificationPermission {
        isEnabled = true
        preferences.localHotEnabled = true
        BackgroundWork.schedule(context, monitorsHot = true)
    }
    val check = rememberNotificationPermission {
        isChecking = true
        graph.scope.launch {
            result = try {
                val count = graph.hotMonitor.check()
                when {
                    count == 0 -> "没有新的命中热点"
                    Notifications.areEnabled(context) -> "命中 $count 条新热点，已发送通知"
                    else -> "命中 $count 条新热点，但系统没有允许 Feedwise 发送通知"
                }
            } catch (e: ApiException) {
                e.message
            }
            isChecking = false
        }
    }

    SectionTitle("本机热点提醒")
    SwitchRow("在后台检查热榜", isEnabled, detail = "没有推送服务时使用，约每 15 分钟一次，系统省电时会推迟") {
        if (it) {
            enable()
        } else {
            isEnabled = false
            preferences.localHotEnabled = false
            BackgroundWork.schedule(context, monitorsHot = false)
        }
    }
    Row(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        OutlinedTextField(draft, { draft = it }, Modifier.weight(1f), label = { Text("关键词，用逗号分隔") }, singleLine = true)
        TextButton(
            {
                update((keywords + splitKeywords(draft)).distinct())
                draft = ""
            },
            enabled = splitKeywords(draft).isNotEmpty(),
        ) { Text("添加") }
    }
    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), Arrangement.spacedBy(8.dp)) {
        for (keyword in keywords) {
            InputChip(
                selected = false,
                onClick = { update(keywords - keyword) },
                label = { Text(keyword) },
                trailingIcon = { Icon(Icons.Outlined.Close, "删除") },
            )
        }
    }
    Note("也会匹配上面已启用规则的关键词。")
    ActionRow(if (isChecking) "正在检查…" else "立即检查", enabled = !isChecking, onClick = check)
    result?.let { Note(it) }
}

private fun summary(rule: Rule): String {
    val conditions = rule.conditions.joinToString(" · ") {
        val field = when (it.field) {
            "hotSource" -> "榜单"
            "content" -> "摘要"
            "url" -> "链接"
            else -> "标题"
        }
        val op = when (it.op) {
            "regex" -> "匹配"
            "equals" -> "是"
            "notContains" -> "不含"
            "notEquals" -> "不是"
            else -> "含"
        }
        "$field$op「${it.value}」"
    }
    return (if (rule.matchMode == "all") "满足全部：" else "任一命中：") + conditions
}

@Composable
fun RuleEditorScreen(graph: Graph, editor: Overlay.RuleEditor, onBack: () -> Unit) {
    val rule = editor.rule
    val conditions = rule?.conditions.orEmpty()
    val titleOp = if (conditions.any { it.field == "title" && it.op == "regex" }) "regex" else "contains"
    val titles = conditions.filter { it.field == "title" && it.op == titleOp }
    val sourceCondition = conditions.firstOrNull { it.field == "hotSource" && it.op == "equals" }
    // Made on the web, and beyond what this form has fields for.
    val otherConditions = conditions - titles.toSet() - setOfNotNull(sourceCondition)
    var name by remember { mutableStateOf(rule?.name ?: editor.seed?.name.orEmpty()) }
    var matchMode by remember { mutableStateOf(rule?.matchMode ?: "any") }
    var isRegex by remember { mutableStateOf(titleOp == "regex") }
    var keywords by remember {
        mutableStateOf(if (rule != null) titles.joinToString(if (isRegex) "\n" else ", ") { it.value } else editor.seed?.keyword.orEmpty())
    }
    var source by remember {
        mutableStateOf(sourceCondition?.value ?: editor.seed?.sourceKey)
    }
    var channelIds by remember { mutableStateOf(rule?.notifyChannelIds.orEmpty().toSet()) }
    var channels by remember { mutableStateOf<List<NotificationChannel>?>(null) }
    var sources by remember { mutableStateOf<List<HotSource>>(emptyList()) }
    var isSaving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val overlays = graph.workspace.overlays
    LaunchedEffect(overlays.size) {
        if (overlays.lastOrNull() != editor) return@LaunchedEffect
        try {
            val loaded = graph.api.channels()
            channels = loaded
            if (rule == null && channelIds.isEmpty()) (loaded.firstOrNull { it.enabled } ?: loaded.firstOrNull())?.let { channelIds = setOf(it.id) }
            sources = graph.api.hotBoards().boards.map { it.source }
        } catch (e: ApiException) {
            error = e.message
        }
    }

    fun save() {
        val edited = if (isRegex) keywords.lines().map { it.trim() }.filter { it.isNotEmpty() } else splitKeywords(keywords)
        val newConditions = edited.map { RuleCondition("title", if (isRegex) "regex" else "contains", it) } +
            listOfNotNull(source?.let { RuleCondition("hotSource", "equals", it) }) +
            otherConditions
        error = when {
            name.isBlank() -> "请输入规则名称"
            newConditions.isEmpty() -> "请填写至少一个关键词或限定热榜平台"
            channelIds.isEmpty() -> "请至少选择一个推送渠道"
            else -> null
        }
        if (error != null) return
        val actions = rule?.actions.orEmpty().filter { it.type != "notify" } +
            RuleAction("notify", channelIds = channelIds.toList())
        isSaving = true
        graph.scope.launch {
            try {
                if (rule == null) {
                    graph.api.createRule(RuleCreateRequest(name.trim(), true, "hot", matchMode, newConditions, actions))
                } else {
                    graph.api.updateRule(
                        rule.id,
                        RulePatchRequest(name.trim(), matchMode = matchMode, conditions = newConditions, actions = actions),
                    )
                }
                onBack()
            } catch (e: ApiException) {
                error = e.message
            }
            isSaving = false
        }
    }

    Screen(
        if (rule == null) "新建热点推送" else "编辑热点规则", onBack,
        actions = { TextButton(::save, enabled = !isSaving) { Text(if (isSaving) "保存中…" else "保存") } },
    ) { padding ->
        Centered(Modifier.padding(padding).verticalScroll(rememberScrollState()).imePadding()) {
            error?.let { Note(it, isError = true) }
            Column(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("规则名称") }, singleLine = true)
                OutlinedTextField(
                    keywords, { keywords = it }, Modifier.fillMaxWidth(),
                    label = { Text(if (isRegex) "正则表达式，每行一个" else "关键词，用逗号分隔") },
                    minLines = 2, maxLines = 4,
                )
            }
            SwitchRow("作为正则表达式匹配", isRegex) { isRegex = it }
            Column(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(12.dp)) {
                Segments(listOf("any" to "任一条件命中", "all" to "满足全部条件"), matchMode) { matchMode = it }
                Picker("限定热榜平台", listOf<Pair<String?, String>>(null to "全部平台") + sources.map { it.key to it.name }, source) { source = it }
            }
            SectionTitle("推送渠道")
            if (channels?.isEmpty() == true) {
                Note("还没有通知渠道。")
                ActionRow("前往添加") { overlays += Overlay.Channels }
            }
            for (channel in channels.orEmpty()) {
                val toggle = { channelIds = if (channel.id in channelIds) channelIds - channel.id else channelIds + channel.id }
                ListItem(
                    modifier = Modifier.clickable(onClick = toggle),
                    supportingContent = { Text(channel.typeName) },
                    trailingContent = { Checkbox(channel.id in channelIds, null) },
                ) { Text(channel.name) }
            }
        }
    }
}
