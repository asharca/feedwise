package top.ashark.feedwise.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.MarketAsset
import top.ashark.feedwise.data.MarketInterest
import top.ashark.feedwise.data.MarketPoint
import top.ashark.feedwise.data.MarketSeries
import top.ashark.feedwise.data.MarketTicker
import top.ashark.feedwise.reading.ReadingWorkspace

class MarketModel(private val graph: Graph) {
    var category by mutableStateOf("all")
        private set
    var region by mutableStateOf("all")
        private set
    var assets by mutableStateOf<List<MarketAsset>>(emptyList())
        private set
    var isLoading by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set
    private var loading: Job? = null

    fun show(category: String = this.category, region: String = this.region) {
        this.category = category
        this.region = region
        load()
    }

    fun load() {
        loading?.cancel()
        isLoading = true
        errorMessage = null
        loading = graph.scope.launch {
            try {
                assets = graph.api.marketOverview(category, region).assets
            } catch (e: ApiException) {
                errorMessage = e.message
            }
            isLoading = false
        }
    }

    suspend fun history(asset: MarketAsset, range: String) = graph.api.marketHistory(asset.slug, range).series

    suspend fun interest(asset: MarketAsset, action: String?) = if (action == null) graph.api.marketInterest(asset.slug)
        else graph.api.setMarketInterest(asset.slug, action)
}

private val marketCategories = listOf("all" to "全部", "crypto" to "加密", "gpu" to "显卡", "ram" to "内存")
private val regions = listOf("all" to "全部地区", "cn" to "国内", "intl" to "国际")
private val ranges = listOf("24h" to "24 小时", "7d" to "7 天", "30d" to "30 天", "90d" to "90 天")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MarketScreen(workspace: ReadingWorkspace, model: MarketModel) {
    var selected by remember { mutableStateOf<MarketAsset?>(null) }
    val link = workspace.pendingMarket
    LaunchedEffect(model, link) {
        if (link != null) {
            selected = null
            model.show("all", "all")
        } else if (model.assets.isEmpty() && !model.isLoading) model.load()
    }
    LaunchedEffect(link, model.isLoading, model.assets) {
        if (link != null && !model.isLoading && model.errorMessage == null) {
            selected = model.assets.find { it.slug == link.asset }
            if (selected == null) workspace.errorMessage = "此行情标的已不可用"
            workspace.pendingMarket = null
        }
    }
    Screen("行情") { padding ->
        PullToRefreshBox(model.isLoading, model::load, Modifier.fillMaxSize().padding(padding)) {
            LazyVerticalGrid(
                GridCells.Adaptive(320.dp),
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Segments(marketCategories, model.category) { model.show(category = it) }
                        Segments(regions, model.region) { model.show(region = it) }
                        if (model.assets.isNotEmpty()) {
                            model.errorMessage?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                        }
                    }
                }
                if (model.assets.isEmpty() && model.errorMessage != null) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        Box(Modifier.height(360.dp)) {
                            EmptyState(Icons.Outlined.CloudOff, "加载失败", model.errorMessage) {
                                TextButton(model::load) { Text("重试") }
                            }
                        }
                    }
                }
                items(model.assets, { it.id }) { AssetCard(it) { selected = it } }
            }
        }
    }
    selected?.let { asset ->
        ModalBottomSheet({ selected = null }, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
            History(model, asset)
        }
    }
}

@Composable
private fun AssetCard(asset: MarketAsset, onClick: () -> Unit) = OutlinedCard(onClick, Modifier.fillMaxWidth()) {
    Column(Modifier.padding(16.dp), Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(asset.name, style = MaterialTheme.typography.titleMedium)
                asset.symbol?.let {
                    Text(it, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            asset.cnUsSpreadPct?.let {
                Text(
                    "价差 ${"%+.1f%%".format(Locale.ROOT, it)}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        for (ticker in asset.tickers) TickerRow(ticker)
    }
}

@Composable
private fun TickerRow(ticker: MarketTicker) =
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(ticker.label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            val latest = ticker.latest
            if (latest == null) Text("暂无报价", color = MaterialTheme.colorScheme.outline)
            else Text(price(latest.price, latest.currency), style = MaterialTheme.typography.titleLarge)
        }
        LineChart(ticker.sparkline, Modifier.size(72.dp, 30.dp))
        ticker.latest?.change24hPct?.let {
            Text(
                "%+.2f%%".format(Locale.ROOT, it),
                color = if (it >= 0) rising else falling,
                fontWeight = FontWeight.SemiBold,
                style = MaterialTheme.typography.labelLarge,
            )
        }
    }

private fun price(value: Double, currency: String): String {
    val symbol = when (val code = currency.uppercase()) {
        "CNY" -> "¥"
        "USD" -> "$"
        "JPY" -> "JP¥"
        else -> "$code "
    }
    val format = if (value >= 1000) "%,.0f" else if (value >= 1) "%.2f" else "%.4f"
    return symbol + format.format(Locale.ROOT, value)
}

private val hourFormat = DateTimeFormatter.ofPattern("HH:mm")
private val dayFormat = DateTimeFormatter.ofPattern("M月d日")

@Composable
private fun InterestButtons(model: MarketModel, asset: MarketAsset) {
    val scope = rememberCoroutineScope()
    var state by remember { mutableStateOf<MarketInterest?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    suspend fun update(action: String? = null) {
        saving = true
        error = null
        try {
            state = model.interest(asset, action)
        } catch (e: ApiException) {
            error = e.message
        } finally {
            saving = false
        }
    }

    LaunchedEffect(asset.slug) { update() }
    state?.let { current ->
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!current.excluded) TextButton(
                { scope.launch { update(if (current.followed) "unfollow" else "follow") } }, enabled = !saving,
            ) { Text(if (current.followed) "取消关注" else "关注") }
            TextButton(
                { scope.launch { update(if (current.excluded) "restore" else "dismiss") } }, enabled = !saving,
            ) { Text(if (current.excluded) "恢复推荐" else "不感兴趣") }
        }
    }
    error?.let {
        Text(it, color = MaterialTheme.colorScheme.error)
        if (state == null) TextButton({ scope.launch { update() } }, enabled = !saving) { Text("重试") }
    }
}

@Composable
private fun History(model: MarketModel, asset: MarketAsset) {
    var range by remember { mutableStateOf("30d") }
    var series by remember { mutableStateOf<List<MarketSeries>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(range) {
        series = null
        error = null
        try {
            series = model.history(asset, range)
        } catch (e: ApiException) {
            error = e.message
        }
    }
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(16.dp),
        Arrangement.spacedBy(16.dp),
    ) {
        Text(asset.name, style = MaterialTheme.typography.titleLarge)
        InterestButtons(model, asset)
        Segments(ranges, range) { range = it }
        val shown = series?.filter { it.points.size >= 2 }
        when {
            error != null -> Text(error.orEmpty(), color = MaterialTheme.colorScheme.error)
            shown == null -> Loading(Modifier.height(180.dp))
            shown.isEmpty() -> Text("暂无历史数据")
            else -> for (line in shown) {
                Text(line.label, style = MaterialTheme.typography.titleSmall)
                LineChart(line.points, Modifier.fillMaxWidth().height(180.dp))
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
                    for (point in listOf(line.points.first(), line.points.last())) {
                        Text(
                            Instant.parse(point.t).atZone(ZoneId.systemDefault())
                                .format(if (range == "24h") hourFormat else dayFormat),
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                val low = line.points.minOf { it.priceUsd }
                val high = line.points.maxOf { it.priceUsd }
                Text(
                    "最低 ${price(low, "USD")} · 最高 ${price(high, "USD")}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun LineChart(points: List<MarketPoint>, modifier: Modifier) {
    val color = MaterialTheme.colorScheme.primary
    Canvas(modifier) {
        if (points.size < 2) return@Canvas
        val low = points.minOf { it.priceUsd }
        val span = points.maxOf { it.priceUsd } - low
        val path = Path()
        points.forEachIndexed { index, point ->
            // A flat line runs through the middle.
            val height = if (span > 0) (point.priceUsd - low) / span else 0.5
            val position = Offset(size.width * index / (points.size - 1), size.height * (1 - height.toFloat()))
            if (index == 0) path.moveTo(position.x, position.y) else path.lineTo(position.x, position.y)
        }
        drawPath(path, color, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}
