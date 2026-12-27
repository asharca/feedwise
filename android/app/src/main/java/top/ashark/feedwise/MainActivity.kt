package top.ashark.feedwise

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import kotlinx.coroutines.launch
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.reading.DeepLink
import top.ashark.feedwise.ui.App

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { App(graph) }
        // A recreated activity still carries the intent it already acted on.
        if (savedInstanceState == null) handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent) {
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        if (intent.action == Intent.ACTION_SEND) {
            val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return
            val url = DeepLink.urlInSharedText(text)
            if (url != null) graph.workspace.subscribeDraft = url
            else graph.workspace.errorMessage = "分享的内容里没有网址"
            return
        }
        val uri = intent.data ?: return
        if (uri.toString().startsWith(ApiClient.LOGIN_CALLBACK)) {
            graph.scope.launch { graph.auth.finishBrowserSignIn(uri) }
        } else {
            val link = DeepLink.parse(uri) ?: return
            if (graph.auth.user != null) graph.workspace.open(link)
            else if (link is DeepLink.Radar || link is DeepLink.Market || link is DeepLink.Hot) graph.pendingLink = link
        }
    }
}
