package top.ashark.feedwise.system

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.graph

object BackgroundWork {
    private const val SYNC = "sync"
    private const val HOT = "hot"
    private const val UPDATE = "update"

    fun schedule(context: Context, monitorsHot: Boolean) {
        val manager = WorkManager.getInstance(context)
        manager.enqueueUniquePeriodicWork(
            SYNC, ExistingPeriodicWorkPolicy.KEEP, periodic(SyncWorker::class.java, minutes = 60),
        )
        if (monitorsHot) {
            manager.enqueueUniquePeriodicWork(
                HOT, ExistingPeriodicWorkPolicy.KEEP, periodic(HotWorker::class.java, minutes = 15),
            )
        } else {
            manager.cancelUniqueWork(HOT)
        }
    }

    fun scheduleUpdates(context: Context) {
        val request = PeriodicWorkRequest.Builder(UpdateWorker::class.java, 1, TimeUnit.DAYS)
            .setConstraints(Constraints(requiredNetworkType = NetworkType.UNMETERED))
            .setInitialDelay(6, TimeUnit.HOURS)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(UPDATE, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /** Ends what belongs to the account. */
    fun cancelAll(context: Context) {
        val manager = WorkManager.getInstance(context)
        manager.cancelUniqueWork(SYNC)
        manager.cancelUniqueWork(HOT)
    }

    private fun periodic(worker: Class<out ListenableWorker>, minutes: Long) =
        PeriodicWorkRequest.Builder(worker, minutes, TimeUnit.MINUTES)
            .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
            .setInitialDelay(minutes, TimeUnit.MINUTES)
            .build()
}

/** Sends edits made offline and keeps the list and widgets current. */
class SyncWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        val graph = applicationContext.graph
        if (graph.auth.user != null) {
            graph.syncEngine.sync()
            updateWidgets(applicationContext)
        }
        Result.success()
    }
}

class HotWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result {
        val graph = applicationContext.graph
        if (graph.auth.user == null || !graph.preferences.localHotEnabled) return Result.success()
        return try {
            graph.hotMonitor.check()
            Result.success()
        } catch (_: ApiException) {
            Result.retry()
        }
    }
}

class UpdateWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        val graph = applicationContext.graph
        // Installing closes the app, which would cut off an article being read aloud.
        graph.updater.updateInBackground { AppUpdater.isInForeground() || graph.speech.articleId != null }
        Result.success()
    }
}
