package io.chatic.dou.push

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import org.json.JSONObject

internal const val SENDER_CONVERSATION_PREFIX = "push-conversation:"

internal fun senderConversationId(cid: String?, channelId: String?): String? {
    val room = channelId?.trim().orEmpty()
    if (room.isEmpty()) return null
    return SENDER_CONVERSATION_PREFIX + cid?.trim().orEmpty() + ":" + room
}

internal fun senderConversationId(payload: String): String? = try {
    if (payload.isEmpty()) null else JSONObject(payload).let { senderConversationId(it.optString("cid"), it.optString("channelId")) }
} catch (e: Exception) {
    null
}

object SenderConversations {

    fun supported(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R

    fun apply(
        context: Context,
        builder: NotificationCompat.Builder,
        conversationId: String,
        title: String,
        body: String,
        icon: Bitmap,
        intent: Intent,
        selfName: String,
    ): Boolean {
        if (!supported()) return false
        return try {
            val avatar = IconCompat.createWithBitmap(icon)
            val sender = Person.Builder()
                .setName(title.ifBlank { selfName })
                .setIcon(avatar)
                .setKey(conversationId)
                .build()
            val shortcut = ShortcutInfoCompat.Builder(context, conversationId)
                .setShortLabel(title.ifBlank { selfName })
                .setIcon(avatar)
                .setIntent(intent)
                .setLongLived(true)
                .setPerson(sender)
                .build()
            ShortcutManagerCompat.pushDynamicShortcut(context, shortcut)
            val style = NotificationCompat.MessagingStyle(Person.Builder().setName(selfName).build())
                .setGroupConversation(false)
                .addMessage(body, System.currentTimeMillis(), sender)
            builder.setStyle(style).setShortcutId(conversationId)
            true
        } catch (e: Exception) {
            false
        }
    }

    fun clear(context: Context) {
        val ids = ShortcutManagerCompat
            .getShortcuts(context, ShortcutManagerCompat.FLAG_MATCH_DYNAMIC or ShortcutManagerCompat.FLAG_MATCH_CACHED)
            .map { it.id }
            .filter { it.startsWith(SENDER_CONVERSATION_PREFIX) }
        if (ids.isEmpty()) return
        ShortcutManagerCompat.removeLongLivedShortcuts(context, ids)
        ShortcutManagerCompat.removeDynamicShortcuts(context, ids)
    }
}
