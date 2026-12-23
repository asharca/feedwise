package top.ashark.feedwise.reading

sealed interface FeedDestination {
    data object All : FeedDestination
    data object Unread : FeedDestination
    data object Starred : FeedDestination
    data class View(val view: String) : FeedDestination
    data class Folder(val id: String, val name: String) : FeedDestination
    data class Feed(val id: String, val name: String) : FeedDestination

    val title: String
        get() = when (this) {
            All -> "全部文章"
            Unread -> "未读"
            Starred -> "星标收藏"
            is View -> when (view) {
                "picture" -> "图片"
                "video" -> "视频"
                "audio" -> "音频"
                else -> "文章"
            }
            is Folder -> name
            is Feed -> name
        }
}
