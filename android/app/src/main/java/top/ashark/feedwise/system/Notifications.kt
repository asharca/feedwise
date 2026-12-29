package top.ashark.feedwise.system

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import top.ashark.feedwise.MainActivity
import top.ashark.feedwise.R

object Notifications {
    enum class Channel(val id: String, val title: String) {
        Push("push", "推送通知"),
        Update("update", "应用更新"),
    }

    fun createChannels(context: Context) {
        val manager = NotificationManagerCompat.from(context)
        manager.deleteNotificationChannel("hot")
        manager.createNotificationChannelsCompat(Channel.entries.map {
            NotificationChannelCompat.Builder(it.id, NotificationManagerCompat.IMPORTANCE_DEFAULT).setName(it.title).build()
        })
    }

    fun needsPermission(context: Context): Boolean = Build.VERSION.SDK_INT >= 33 &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED

    fun canPush(context: Context): Boolean {
        val manager = NotificationManagerCompat.from(context)
        return !needsPermission(context) && manager.areNotificationsEnabled() &&
            manager.getNotificationChannel(Channel.Push.id)?.importance != NotificationManagerCompat.IMPORTANCE_NONE
    }

    fun show(context: Context, channel: Channel, tag: String, title: String, body: String, link: Uri?) {
        if (needsPermission(context)) return
        val open = Intent(Intent.ACTION_VIEW, link, context, MainActivity::class.java)
        val pending = PendingIntent.getActivity(
            context, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = NotificationCompat.Builder(context, channel.id)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentIntent(pending)
            .setAutoCancel(true)
        if (body.isBlank()) {
            builder.setContentText(title)
                .setStyle(NotificationCompat.BigTextStyle().bigText(title))
        } else {
            builder.setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        }
        val notification = builder.build()
        @Suppress("MissingPermission")
        NotificationManagerCompat.from(context).notify(tag, 0, notification)
    }
}
