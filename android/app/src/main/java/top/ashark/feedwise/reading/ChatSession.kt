package top.ashark.feedwise.reading

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.ChatActivity
import top.ashark.feedwise.data.ChatArticle
import top.ashark.feedwise.data.ChatTurn
import top.ashark.feedwise.data.SyncEngine

data class ChatMessage(
    val isUser: Boolean,
    val content: String,
    val articles: List<ChatArticle> = emptyList(),
    val activities: List<ChatActivity> = emptyList(),
)

/** The conversation, kept while the user looks at other pages and gone with the process. */
class ChatSession(private val api: ApiClient, private val syncEngine: SyncEngine, private val scope: CoroutineScope) {
    val messages = mutableStateListOf<ChatMessage>()
    var isSending by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set
    private var sending: Job? = null

    fun send(text: String) {
        if (isSending || text.isBlank()) return
        errorMessage = null
        messages += ChatMessage(isUser = true, content = text.trim())
        isSending = true
        sending = scope.launch {
            try {
                val history = messages.takeLast(20).map { ChatTurn(if (it.isUser) "user" else "assistant", it.content) }
                val answer = api.chat(history)
                messages += ChatMessage(isUser = false, answer.reply, answer.articles, answer.activities)
                isSending = false
                if (answer.mutatedDomains.any { it == "feeds" || it == "articles" }) syncEngine.sync()
            } catch (e: ApiException) {
                errorMessage = e.message
                isSending = false
            }
        }
    }

    fun clear() {
        sending?.cancel()
        isSending = false
        messages.clear()
        errorMessage = null
    }
}
