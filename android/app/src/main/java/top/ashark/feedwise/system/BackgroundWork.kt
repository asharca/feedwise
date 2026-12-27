package top.ashark.feedwise.system

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import top.ashark.feedwise.graph

object BackgroundWork {
    private const val SYNC = "sync"
    private const val UPDATE = "update"

    /** Also runs when an old job starts the upgraded app before the first sign-in. */
    fun cancelLegacyMonitor(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork("hot")
    }

    fun schedule(context: Context) {
        val request = PeriodicWorkRequest.Builder(SyncWorker::class.java, 1, TimeUnit.HOURS)
            .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
            .setInitialDelay(1, TimeUnit.HOURS)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(SYNC, ExistingPeriodicWorkPolicy.KEEP, request)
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
        WorkManager.getInstance(context).cancelUniqueWork(SYNC)
    }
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

class UpdateWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        val graph = applicationContext.graph
        // Installing closes the app, which would cut off an article being read aloud.
        graph.updater.updateInBackground { AppUpdater.isInForeground() || graph.speech.articleId != null }
        Result.success()
    }
}
