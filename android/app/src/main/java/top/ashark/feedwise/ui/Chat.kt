package top.ashark.feedwise.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import top.ashark.feedwise.Graph
import top.ashark.feedwise.reading.ChatMessage

private val prompts = listOf(
    "总结我今天最值得看的未读文章",
    "现在跨平台最火的话题有哪些？",
    "帮我搜索 GitHub Trending 相关的 RSSHub 路由",
    "最近有哪些关于 AI Agent 的订阅文章？",
)

@Composable
fun ChatScreen(graph: Graph) {
    val chat = graph.chat
    var draft by rememberSaveable { mutableStateOf("") }
    val list = rememberLazyListState()
    LaunchedEffect(chat.messages.size, chat.isSending) {
        // The start of a new message, not its end: a long answer is read from the top.
        if (chat.messages.isNotEmpty()) list.animateScrollToItem(chat.messages.lastIndex)
    }
    Screen("AI 助手", actions = { if (chat.messages.isNotEmpty()) TextButton(chat::clear) { Text("清空") } }) { padding ->
        Centered(Modifier.padding(padding).imePadding()) {
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp),
                list,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (chat.messages.isEmpty()) {
                    item {
                        Text(
                            "检索订阅、总结热点、查找并添加 RSSHub 源",
                            Modifier.padding(vertical = 8.dp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    items(prompts) { prompt ->
                        OutlinedCard({ chat.send(prompt) }, Modifier.fillMaxWidth()) { Text(prompt, Modifier.padding(16.dp)) }
                    }
                }
                items(chat.messages) { Message(it, onOpenArticle = graph.workspace::openArticle) }
                if (chat.isSending) {
                    item {
                        Row(Modifier.padding(8.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                            Text("思考并调用工具中…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                chat.errorMessage?.let { item { Text(it, color = MaterialTheme.colorScheme.error) } }
            }
            Row(Modifier.padding(12.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                OutlinedTextField(
                    draft, { draft = it }, Modifier.weight(1f),
                    placeholder = { Text("问问订阅内容、热榜或添加新订阅…") },
                    shape = RoundedCornerShape(24.dp),
                    maxLines = 4,
                )
                FilledIconButton(
                    {
                        chat.send(draft)
                        draft = ""
                    },
                    enabled = !chat.isSending && draft.isNotBlank(),
                ) { Icon(Icons.AutoMirrored.Outlined.Send, "发送") }
            }
        }
    }
}

@Composable
private fun Message(message: ChatMessage, onOpenArticle: (String) -> Unit) = Column(
    Modifier.fillMaxWidth(),
    Arrangement.spacedBy(8.dp),
    if (message.isUser) Alignment.End else Alignment.Start,
) {
    val colors = MaterialTheme.colorScheme
    if (message.activities.isNotEmpty()) {
        Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(6.dp)) {
            for (activity in message.activities) {
                Text(
                    activity.label,
                    Modifier.background(colors.surfaceContainerHigh, RoundedCornerShape(12.dp))
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    style = MaterialTheme.typography.labelMedium,
                    color = if (activity.status == "ok") colors.onSurfaceVariant else colors.error,
                )
            }
        }
    }
    SelectionContainer {
        if (message.isUser) {
            Text(
                message.content,
                Modifier.widthIn(max = 520.dp).background(colors.primaryContainer, RoundedCornerShape(18.dp))
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                color = colors.onPrimaryContainer,
            )
        } else {
            Text(remember(message.content, colors.primary) { markdown(message.content, SpanStyle(colors.primary)) })
        }
    }
    for (article in message.articles) {
        OutlinedCard({ onOpenArticle(article.id) }, Modifier.fillMaxWidth()) {
            Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                Text(article.title, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleSmall)
                Text(article.feedTitle, style = MaterialTheme.typography.labelMedium, color = colors.onSurfaceVariant)
            }
        }
    }
}

private val inline = Regex("""\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)]\((https?://[^)\s]+)\)""")

/** The parts of Markdown that models actually use in short answers. */
private fun markdown(text: String, link: SpanStyle): AnnotatedString = buildAnnotatedString {
    fun appendInline(line: String) {
        var end = 0
        for (match in inline.findAll(line)) {
            append(line.substring(end, match.range.first))
            val (bold, code, label, url) = match.destructured
            when {
                bold.isNotEmpty() -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(bold) }
                code.isNotEmpty() -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace)) { append(code) }
                else -> withLink(LinkAnnotation.Url(url, TextLinkStyles(link))) { append(label) }
            }
            end = match.range.last + 1
        }
        append(line.substring(end))
    }
    text.lines().forEachIndexed { index, line ->
        if (index > 0) append('\n')
        val content = line.trimStart()
        val heading = content.takeWhile { it == '#' }.length
        when {
            heading in 1..6 && content.getOrNull(heading) == ' ' ->
                withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { appendInline(content.drop(heading + 1)) }
            content.startsWith("- ") || content.startsWith("* ") -> {
                append(line.takeWhile { it == ' ' } + "• ")
                appendInline(content.drop(2))
            }
            else -> appendInline(line)
        }
    }
}
