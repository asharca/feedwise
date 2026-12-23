package top.ashark.feedwise.data

import androidx.compose.runtime.Immutable
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.TypeConverter
import androidx.room.TypeConverters
import androidx.room.Upsert
import java.time.Instant
import kotlinx.coroutines.flow.Flow

@Entity
@Immutable
data class Folder(@PrimaryKey val id: String, val name: String, val position: Int)

@Entity
@Immutable
data class Feed(
    @PrimaryKey val feedId: String,
    val subscriptionId: String,
    val url: String,
    val title: String,
    val feedTitle: String?,
    val siteUrl: String?,
    val iconUrl: String?,
    val folderId: String?,
    val position: Int,
    val view: String,
    val unreadCount: Int,
    val lastFetchError: String?,
    val consecutiveFailures: Int,
) {
    constructor(dto: FeedDto) : this(
        feedId = dto.feedId,
        subscriptionId = dto.id,
        url = dto.url,
        // Older servers send "" for a subscription whose name was left empty.
        title = dto.title.ifEmpty { null } ?: dto.feedTitle?.ifEmpty { null } ?: dto.url,
        feedTitle = dto.feedTitle,
        siteUrl = dto.siteUrl,
        iconUrl = dto.signedIconUrl,
        folderId = dto.folderId,
        position = dto.position ?: 0,
        view = dto.view,
        unreadCount = dto.unreadCount,
        lastFetchError = dto.lastFetchError,
        consecutiveFailures = dto.consecutiveFailures,
    )
}

@Entity(indices = [Index("sortDate"), Index("feedId")])
@Immutable
data class Article(
    @PrimaryKey val id: String,
    val feedId: String,
    val feedTitle: String?,
    val url: String?,
    val title: String,
    val author: String?,
    val summary: String?,
    val aiSummary: String?,
    val importance: String?,
    val imageUrl: String?,
    val view: String,
    val sortDate: Instant,
    val isRead: Boolean,
    val isStarred: Boolean,
    val readProgress: Double,
    val isHidden: Boolean = false,
) {
    constructor(dto: ArticleDto) : this(
        id = dto.id,
        feedId = dto.feedId,
        feedTitle = dto.feedTitle,
        url = dto.url,
        title = dto.title?.ifEmpty { null } ?: "无标题",
        author = dto.author,
        summary = dto.summary,
        aiSummary = dto.aiSummary,
        importance = dto.importance,
        imageUrl = dto.signedImageUrl ?: dto.imageUrl,
        view = dto.view,
        sortDate = dto.sortDate,
        isRead = dto.isRead,
        isStarred = dto.isStarred,
        readProgress = dto.readProgress ?: 0.0,
    )

    /** Replace everything with what sync sent, except edits it has not seen yet. */
    fun updated(dto: ArticleDto, hasPendingMutation: Boolean): Article {
        val fresh = Article(dto).let {
            it.copy(aiSummary = it.aiSummary ?: aiSummary, importance = it.importance ?: importance)
        }
        return if (hasPendingMutation) {
            fresh.copy(isRead = isRead, isStarred = isStarred, readProgress = readProgress)
        } else {
            fresh
        }
    }

    /** List pages carry fewer fields than sync, so take only the state from them. */
    fun withState(dto: ArticleDto, hasPendingMutation: Boolean): Article = if (hasPendingMutation) {
        copy(isHidden = false)
    } else {
        copy(
            isHidden = false,
            isRead = dto.isRead,
            isStarred = dto.isStarred,
            readProgress = dto.readProgress ?: readProgress,
        )
    }
}

/** Kept apart from [Article] so that lists never load article bodies. */
@Entity
data class ArticleContent(
    @PrimaryKey val articleId: String,
    val html: String?,
    val fullHtml: String?,
    val cachedAt: Instant,
)

@Entity
data class PendingMutation(
    @PrimaryKey val articleId: String,
    val isRead: Boolean?,
    val isStarred: Boolean?,
    val readProgress: Double?,
    val updatedAt: Instant,
)

class Converters {
    @TypeConverter
    fun toMillis(value: Instant): Long = value.toEpochMilli()

    @TypeConverter
    fun fromMillis(value: Long): Instant = Instant.ofEpochMilli(value)
}

@Dao
interface CacheDao {
    @Query("SELECT * FROM Folder ORDER BY position, name")
    fun observeFolders(): Flow<List<Folder>>

    @Query("SELECT * FROM Feed ORDER BY position, title")
    fun observeFeeds(): Flow<List<Feed>>

    @Query("SELECT count(*) FROM PendingMutation")
    fun observePendingCount(): Flow<Int>

    @Query("SELECT * FROM Feed")
    suspend fun feeds(): List<Feed>

    @Upsert
    suspend fun upsertFolders(folders: List<Folder>)

    @Query("DELETE FROM Folder WHERE id NOT IN (:kept)")
    suspend fun deleteFoldersExcept(kept: List<String>)

    @Upsert
    suspend fun upsertFeeds(feeds: List<Feed>)

    @Query("DELETE FROM Feed WHERE feedId IN (:feedIds)")
    suspend fun deleteFeeds(feedIds: List<String>)

    @Query("UPDATE Feed SET unreadCount = max(0, unreadCount + :delta) WHERE feedId = :feedId")
    suspend fun adjustUnread(feedId: String, delta: Int)

    @Query("UPDATE Feed SET unreadCount = 0 WHERE feedId IN (:feedIds)")
    suspend fun clearUnread(feedIds: List<String>)

    @Query("SELECT * FROM Article WHERE id = :id")
    suspend fun article(id: String): Article?

    @Query("SELECT * FROM Article WHERE id IN (:ids)")
    suspend fun articles(ids: List<String>): List<Article>

    @Query("SELECT * FROM Article WHERE isHidden = 0 AND sortDate >= :since ORDER BY sortDate DESC, id DESC")
    suspend fun articlesSince(since: Instant): List<Article>

    @Query("SELECT * FROM Article WHERE isHidden = 0 AND isRead = 0 ORDER BY sortDate DESC, id DESC LIMIT :limit")
    suspend fun latestUnread(limit: Int): List<Article>

    @Upsert
    suspend fun upsertArticles(articles: List<Article>)

    @Query("UPDATE Article SET isHidden = 1 WHERE feedId IN (:feedIds)")
    suspend fun hideArticles(feedIds: List<String>)

    @Query("UPDATE Article SET isRead = 1 WHERE feedId IN (:feedIds)")
    suspend fun markRead(feedIds: List<String>)

    @Query("SELECT * FROM ArticleContent WHERE articleId = :id")
    suspend fun content(id: String): ArticleContent?

    @Upsert
    suspend fun upsertContent(content: ArticleContent)

    @Query("SELECT articleId FROM PendingMutation")
    suspend fun pendingIds(): List<String>

    @Query("SELECT * FROM PendingMutation WHERE articleId = :articleId")
    suspend fun pending(articleId: String): PendingMutation?

    @Query("SELECT * FROM PendingMutation ORDER BY updatedAt LIMIT :limit")
    suspend fun pendingBatch(limit: Int): List<PendingMutation>

    @Upsert
    suspend fun upsertPending(mutation: PendingMutation)

    @Query("DELETE FROM PendingMutation WHERE articleId = :articleId")
    suspend fun deletePending(articleId: String)
}

@Database(
    entities = [Folder::class, Feed::class, Article::class, ArticleContent::class, PendingMutation::class],
    version = 1,
)
@TypeConverters(Converters::class)
abstract class CacheDatabase : RoomDatabase() {
    abstract fun dao(): CacheDao
}
