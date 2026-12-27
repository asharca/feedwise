package top.ashark.feedwise

import android.app.Application
import android.content.Context
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import top.ashark.feedwise.system.BackgroundWork
import top.ashark.feedwise.system.Notifications

class FeedwiseApp : Application() {
    val graph by lazy { Graph(this) }

    override fun onCreate() {
        super.onCreate()
        Notifications.createChannels(this)
        BackgroundWork.cancelLegacyMonitor(this)
        // The debug build is a separate app that no release can replace.
        if (!BuildConfig.DEBUG) BackgroundWork.scheduleUpdates(this)
        ProcessLifecycleOwner.get().lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                private var signedIn: Job? = null

                override fun onStart(owner: LifecycleOwner) {
                    if (!BuildConfig.DEBUG) graph.updater.didEnterForeground()
                    signedIn = graph.scope.launch {
                        snapshotFlow { graph.auth.user?.id }.collect { if (it != null) didBecomeActive() }
                    }
                }

                override fun onStop(owner: LifecycleOwner) {
                    signedIn?.cancel()
                    graph.workspace.didEnterBackground()
                    graph.scope.launch { graph.refreshWidgets() }
                }
            },
        )
    }

    private fun didBecomeActive() {
        graph.workspace.didEnterForeground()
        BackgroundWork.schedule(this)
        graph.push.refresh()
        graph.scope.launch {
            graph.auth.verifySession()
            if (graph.auth.user != null) graph.push.renew()
        }
    }
}

val Context.graph: Graph get() = (applicationContext as FeedwiseApp).graph
