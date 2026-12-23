package top.ashark.feedwise.system

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.components.Scaffold
import androidx.glance.appwidget.components.TitleBar
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.ImageProvider
import androidx.glance.layout.Column
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.padding
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import kotlinx.coroutines.flow.first
import top.ashark.feedwise.MainActivity
import top.ashark.feedwise.R
import top.ashark.feedwise.graph
import top.ashark.feedwise.reading.DeepLink

suspend fun updateWidgets(context: Context) {
    UnreadWidget().updateAll(context)
    HotWidget().updateAll(context)
}

private class Row(val title: String, val detail: String, val link: DeepLink)

class UnreadWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val graph = context.graph
        val count = graph.unreadCount.first()
        val rows = graph.syncEngine.read { latestUnread(10) }
            .map { Row(it.title, it.feedTitle.orEmpty(), DeepLink.Article(it.id)) }
        provideContent { WidgetList("$count 篇未读", DeepLink.Reader, rows, "都读完了") }
    }
}

class HotWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val rows = context.graph.preferences.widgetHotItems
            .map { Row(it.title, it.sourceName, DeepLink.Hot(it.sourceKey, it.url)) }
        provideContent { WidgetList("热榜", DeepLink.Hot(null, null), rows, "打开热榜后会显示在这里") }
    }
}

@Composable
private fun WidgetList(title: String, link: DeepLink, rows: List<Row>, empty: String) = GlanceTheme {
    val context = LocalContext.current
    fun open(target: DeepLink) =
        actionStartActivity(Intent(Intent.ACTION_VIEW, target.toUri(), context, MainActivity::class.java))

    Scaffold(
        modifier = GlanceModifier.clickable(open(link)),
        titleBar = { TitleBar(ImageProvider(R.drawable.ic_notification), title) },
    ) {
        if (rows.isEmpty()) {
            Text(empty, style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 14.sp))
        } else {
            LazyColumn {
                items(rows) { row ->
                    Column(GlanceModifier.fillMaxWidth().padding(vertical = 6.dp).clickable(open(row.link))) {
                        Text(row.title, maxLines = 2, style = TextStyle(color = GlanceTheme.colors.onSurface, fontSize = 14.sp))
                        Text(row.detail, maxLines = 1, style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 12.sp))
                    }
                }
            }
        }
    }
}

class UnreadWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = UnreadWidget()
}

class HotWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = HotWidget()
}
