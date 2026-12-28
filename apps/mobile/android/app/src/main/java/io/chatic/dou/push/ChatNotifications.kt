package io.chatic.dou.push

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import io.chatic.dou.module.NativeLogger
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object ChatNotifications {
    private const val TAG = "ChatNotifications"
    private const val EXTRA_CID = "io.chatic.dou.push.CID"
    private const val EXTRA_CHANNEL_ID = "io.chatic.dou.push.CHANNEL_ID"
    private const val RECENT_CHANGE_MS = 1_000L

    private const val REPOST_INTERVAL_MS = 300L
    private const val MAX_REPOSTS_PER_RUN = 100

    private val recent = RecentNotificationChanges(RECENT_CHANGE_MS)
    private val executor = Executors.newSingleThreadScheduledExecutor()
    private var isRunning = false
    private var repostsLeft = 0

    fun isChatChannel(channelId: String?): Boolean = channelId == "dou_chat" || channelId == "dou_chat_muted"

    internal fun stampRoom(builder: NotificationCompat.Builder, payload: String) {
        val room = roomOf(payload) ?: return
        builder.addExtras(
            Bundle().apply {
                putString(EXTRA_CID, room.cid)
                putString(EXTRA_CHANNEL_ID, room.channelId)
            }
        )
    }

    @Synchronized
    internal fun countNew(context: Context) {
        BadgeStore.increment(context)
    }

    @Synchronized
    internal fun postNew(context: Context, id: Int, builder: NotificationCompat.Builder): Int {
        val total = BadgeStore.getCount(context)
        val others = shares(active(context)).filter { it.id != id }
        val number = numberForNewNotification(total, others.map { it.number })
        val notification = builder.setNumber(number).build()
        manager(context).notify(id, notification)
        recent.posted(BadgeShare(id, number, notification.`when`), now())
        log("push", total, others.map { it.number } + number)
        return total
    }

    @Synchronized
    fun setTotal(context: Context, total: Int) {
        BadgeStore.setCount(context, total)
        redistribute(context.applicationContext)
    }

    @Synchronized
    fun clearRoom(context: Context, cid: String, channelId: String) {
        val room = RoomRef(cid, channelId)
        val read = active(context).filter { belongsToRoom(room, stampedRoom(it.notification), shortcutId(it.notification)) }
        if (read.isEmpty()) return
        read.forEach {
            manager(context).cancel(it.tag, it.id)
            recent.cancelled(it.id, now())
        }
        redistribute(context.applicationContext)
    }

    private fun redistribute(context: Context) {
        repostsLeft = MAX_REPOSTS_PER_RUN
        if (isRunning) return
        isRunning = true
        executor.execute { step(context) }
    }

    @Synchronized
    private fun step(context: Context) {
        val goesOn = try {
            repostOne(context)
        } catch (e: Exception) {
            NativeLogger.log("error", TAG, "Failed to redistribute the badge", e)
            false
        }
        if (goesOn) {
            executor.schedule({ step(context) }, REPOST_INTERVAL_MS, TimeUnit.MILLISECONDS)
            return
        }
        isRunning = false
    }

    private fun repostOne(context: Context): Boolean {
        val total = BadgeStore.getCount(context)
        val active = active(context)
        val shown = shares(active)
        val changes = badgeChanges(total, shown)
        if (changes.isEmpty() || repostsLeft <= 0) {
            if (shown.isNotEmpty()) log("redistributed", total, shown.map { it.number })
            return false
        }
        repostsLeft--
        val target = active.firstOrNull { it.id in changes } ?: return true
        val number = changes.getValue(target.id)
        val notification = Notification.Builder.recoverBuilder(context, target.notification)
            .setNumber(number)
            .setOnlyAlertOnce(true)
            .build()
        manager(context).notify(target.tag, target.id, notification)
        recent.posted(BadgeShare(target.id, number, notification.`when`), now())
        return true
    }

    private fun shares(active: List<StatusBarNotification>): List<BadgeShare> =
        recent.applyTo(
            active.map { BadgeShare(it.id, it.notification.number, it.notification.`when`) },
            now()
        )

    private fun active(context: Context): List<StatusBarNotification> =
        manager(context).activeNotifications.filter {
            isChat(it.notification) && it.notification.flags and Notification.FLAG_GROUP_SUMMARY == 0
        }

    private fun isChat(notification: Notification): Boolean =
        isChatChannel(NotificationCompat.getChannelId(notification)) || notification.extras.containsKey(EXTRA_CHANNEL_ID)

    private fun stampedRoom(notification: Notification): RoomRef =
        RoomRef(notification.extras.getString(EXTRA_CID), notification.extras.getString(EXTRA_CHANNEL_ID))

    private fun shortcutId(notification: Notification): String? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) notification.shortcutId else null

    private fun roomOf(payload: String): RoomRef? = try {
        if (payload.isEmpty()) null else JSONObject(payload).let { RoomRef(it.optString("cid"), it.optString("channelId")) }
    } catch (e: Exception) {
        null
    }

    private fun log(cause: String, total: Int, numbers: List<Int>) =
        NativeLogger.log("info", TAG, "badge $cause: total=$total, shown=${numbers.size}, sum=${badgeSum(numbers)}")

    private fun manager(context: Context) =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun now(): Long = SystemClock.elapsedRealtime()
}
