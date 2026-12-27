package top.ashark.feedwise.reading

import android.net.Uri
import androidx.core.net.toUri

sealed interface DeepLink {
    data class Article(val id: String) : DeepLink
    data class Radar(val batch: String) : DeepLink
    data class Market(val asset: String) : DeepLink
    data class Hot(val sourceKey: String?, val url: String?) : DeepLink
    data class Subscribe(val url: String) : DeepLink
    data object Reader : DeepLink
    data object Ai : DeepLink
    data object HotPush : DeepLink

    fun toUri(): Uri = when (this) {
        is Article -> Uri.Builder().scheme(SCHEME).authority("article").appendPath(id).build()
        is Radar -> Uri.Builder().scheme(SCHEME).authority("radar").appendPath(batch).build()
        is Market -> Uri.Builder().scheme(SCHEME).authority("market").appendQueryParameter("asset", asset).build()
        is Hot -> Uri.Builder().scheme(SCHEME).authority("hot").apply {
            if (sourceKey != null) appendPath(sourceKey)
            if (url != null) appendQueryParameter("url", url)
        }.build()
        is Subscribe -> Uri.Builder().scheme(SCHEME).authority("subscribe").appendQueryParameter("url", url).build()
        Reader -> "$SCHEME://reader".toUri()
        Ai -> "$SCHEME://ai".toUri()
        HotPush -> "$SCHEME://hot-push".toUri()
    }

    companion object {
        const val SCHEME = "feedwise"

        fun parse(uri: Uri): DeepLink? {
            if (!uri.isHierarchical || uri.scheme?.lowercase() != SCHEME) return null
            val first = uri.pathSegments.firstOrNull()?.ifEmpty { null }
            return when (uri.host?.lowercase()) {
                "article" -> first?.let(::Article)
                "radar" -> first?.takeIf {
                    uri.encodedPath == "/$it" && runCatching { java.util.UUID.fromString(it).toString() == it.lowercase() }.getOrDefault(false)
                }?.let(::Radar)
                "market" -> uri.getQueryParameter("asset")?.takeIf { it.isNotBlank() }?.let(::Market)
                "hot" -> Hot(first?.takeIf { it != "all" }, webUrl(uri.getQueryParameter("url")))
                "subscribe" -> webUrl(uri.getQueryParameter("url"))?.let(::Subscribe)
                "reader" -> Reader
                "ai" -> Ai
                "hot-push", "hotpush", "notifications" -> HotPush
                else -> null
            }
        }

        /** Null unless it is a web address, so a link can never reach another scheme. */
        fun webUrl(raw: String?): String? =
            raw?.trim()?.takeIf { it.toUri().scheme?.lowercase() in setOf("http", "https") }

        /** The first web address in text another app shared, which often puts the title in front. */
        fun urlInSharedText(text: String): String? =
            Regex("""https?://[^\s<>"'，。；！？、）】》]+""", RegexOption.IGNORE_CASE).find(text)?.value
    }
}
