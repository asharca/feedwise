package top.ashark.feedwise.system

import android.content.Context
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.HotItem
import top.ashark.feedwise.data.HotSource
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.reading.DeepLink

/**
 * Matches like the server's rules do. As a plain substring "AI" is also in "said", so a Latin
 * keyword has to start a word, and one of up to three characters has to be the whole word or its plural.
 */
class Keyword(value: String) {
    private val pattern = run {
        val needle = Regex.escape(value)
        when {
            !Regex("^[A-Za-z0-9]").containsMatchIn(value) -> needle
            Regex("[A-Za-z0-9]{1,3}").matches(value) -> """(?<![\p{script=Latin}0-9])${needle}s?(?!\p{script=Latin})"""
            else -> """(?<![\p{script=Latin}0-9])$needle"""
        }.toRegex(RegexOption.IGNORE_CASE)
    }

    fun isIn(text: String) = pattern.containsMatchIn(text)
}

private operator fun String.contains(keyword: Keyword) = keyword.isIn(this)

/** Looks for the user's keywords on the hot lists from this device, for when no push service is at hand. */
class HotMonitor(private val context: Context, private val api: ApiClient, private val preferences: Preferences) {
    /** Notifies about topics not seen before and returns how many there were. */
    suspend fun check(): Int {
        val ruleKeywords = api.rules()
            .filter { it.enabled && it.scope == "hot" }
            .flatMap { it.conditions }
            .filter { it.field == "title" && it.op == "contains" }
            .map { it.value.trim() }
        val keywords = (preferences.localHotKeywords + ruleKeywords).filter { it.isNotEmpty() }.distinct().map(::Keyword)
        if (keywords.isEmpty()) return 0

        val seen = preferences.seenHotIds
        val seenIds = seen.toSet()
        val matches = api.hotBoards().boards
            .flatMap { board -> board.items.map { board.source to it } }
            .filter { (_, item) ->
                item.id !in seenIds && keywords.any { it in item.title || it in item.desc.orEmpty() }
            }
        preferences.seenHotIds = seen + matches.map { it.second.id }
        notify(matches)
        return matches.size
    }

    private fun notify(matches: List<Pair<HotSource, HotItem>>) {
        if (matches.size > 3) {
            Notifications.show(
                context, Notifications.Channel.Hot, "hot-summary",
                title = "命中 ${matches.size} 条热点",
                body = matches.take(3).joinToString("\n") { it.second.title },
                link = DeepLink.Hot(null, null).toUri(),
            )
            return
        }
        for ((source, item) in matches) {
            Notifications.show(
                context, Notifications.Channel.Hot, "hot-${item.id}",
                title = "热点提醒 · ${source.name}",
                body = item.title,
                link = DeepLink.Hot(source.key, DeepLink.webUrl(item.url)).toUri(),
            )
        }
    }
}
