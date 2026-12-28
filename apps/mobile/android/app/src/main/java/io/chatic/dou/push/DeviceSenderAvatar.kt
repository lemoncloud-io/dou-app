package io.chatic.dou.push

import android.database.sqlite.SQLiteDatabase
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

internal data class DeviceAvatarKey(val cid: String, val uid: String, val sid: String, val ownerId: String)

internal fun deviceAvatarKey(field: (String) -> String?): DeviceAvatarKey? {
    fun value(name: String) = field(name)?.trim().orEmpty()
    val key = DeviceAvatarKey(value("cid"), value("uid"), value("sid"), value("ownerId"))
    return if (key.cid.isEmpty() || key.uid.isEmpty() || key.sid.isEmpty() || key.ownerId.isEmpty()) null else key
}

internal const val DEVICE_AVATAR_PREFIX_SCAN_LIMIT = 200

internal fun deviceProfileRowId(key: DeviceAvatarKey): String = "${key.sid}@${key.ownerId}"

internal data class DeviceProfileRow(val sid: String?, val userId: String?, val thumbnail: String?)

internal fun senderThumbnailOf(rows: Sequence<DeviceProfileRow>, key: DeviceAvatarKey): String? =
    rows.firstOrNull { it.sid == key.sid && it.userId == key.ownerId }?.thumbnail

internal fun decodeImageDataUrl(raw: String?, maxBytes: Int, base64: (String) -> ByteArray): ByteArray? {
    val value = raw?.trim().orEmpty()
    if (!value.startsWith("data:image/", ignoreCase = true)) return null
    val marker = value.indexOf(";base64,", ignoreCase = true)
    if (marker < 0) return null
    val encoded = value.substring(marker + ";base64,".length)
    if (encoded.isEmpty() || encoded.length / 4 * 3 > maxBytes + 3) return null
    val bytes = try {
        base64(encoded)
    } catch (e: IllegalArgumentException) {
        return null
    }
    return if (bytes.isEmpty() || bytes.size > maxBytes) null else bytes
}

internal fun interface DeviceProfileThumbnailSource {
    fun thumbnail(key: DeviceAvatarKey): String?
}

internal class ThumbnailBudget(totalMs: Long, private val now: () -> Long = { System.nanoTime() / 1_000_000 }) {
    private val deadline = now() + totalMs

    fun remainingMs(): Long = (deadline - now()).coerceAtLeast(0)
}

internal fun <T> runWithin(
    executor: ExecutorService,
    timeoutMs: Long,
    onGiveUp: (Exception) -> Unit = {},
    task: () -> T?,
): T? {
    if (timeoutMs <= 0) return null
    val future = executor.submit<T?> { task() }
    return try {
        future.get(timeoutMs, TimeUnit.MILLISECONDS)
    } catch (e: Exception) {
        future.cancel(true)
        onGiveUp(e)
        null
    }
}

internal const val PUSH_AVATAR_DIR = "push-avatars"

private fun sha256Hex(value: String): String =
    MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }

internal fun pushAvatarFile(root: File, key: DeviceAvatarKey): File =
    File(root, "$PUSH_AVATAR_DIR/${sha256Hex(key.uid)}/${sha256Hex(key.cid)}/${sha256Hex("${key.sid}\n${key.ownerId}")}")

internal fun interface DeviceAvatarFileSource {
    fun image(key: DeviceAvatarKey): ByteArray?
}

internal class PushAvatarFileSource(
    private val maxBytes: Int,
    private val isImage: (ByteArray) -> Boolean,
    private val root: () -> File,
) : DeviceAvatarFileSource {
    override fun image(key: DeviceAvatarKey): ByteArray? = try {
        val file = pushAvatarFile(root(), key)
        if (!file.isFile || file.length() !in 1..maxBytes) {
            null
        } else {
            file.readBytes().takeIf(isImage)?.also { file.setLastModified(System.currentTimeMillis()) }
        }
    } catch (e: Exception) {
        null
    }
}

internal class DeviceSenderAvatar(
    private val source: DeviceProfileThumbnailSource,
    private val executor: ExecutorService,
    private val maxBytes: Int,
    private val base64: (String) -> ByteArray,
    private val received: DeviceAvatarFileSource = DeviceAvatarFileSource { null },
) {
    fun load(key: DeviceAvatarKey, timeoutMs: Long): ByteArray? =
        runWithin(executor, timeoutMs) {
            received.image(key) ?: decodeImageDataUrl(source.thumbnail(key), maxBytes, base64)
        }
}

internal class SqliteProfileThumbnailSource(private val databaseFile: () -> File) : DeviceProfileThumbnailSource {
    override fun thumbnail(key: DeviceAvatarKey): String? {
        val file = databaseFile()
        if (!file.isFile) return null
        val db = SQLiteDatabase.openDatabase(
            file.path,
            null,
            SQLiteDatabase.OPEN_READONLY or SQLiteDatabase.NO_LOCALIZED_COLLATORS
        )
        return db.use {
            it.rawQuery("PRAGMA busy_timeout = 0", null).use { pragma -> pragma.moveToFirst() }
            senderThumbnailOf(exactRow(it, key) + sitePrefixRows(it, key), key)
        }
    }

    private fun exactRow(db: SQLiteDatabase, key: DeviceAvatarKey): Sequence<DeviceProfileRow> =
        query(db, "SELECT data FROM profiles WHERE cid = ? AND uid = ? AND id = ?", arrayOf(key.cid, key.uid, deviceProfileRowId(key)))

    private fun sitePrefixRows(db: SQLiteDatabase, key: DeviceAvatarKey): Sequence<DeviceProfileRow> =
        query(
            db,
            "SELECT data FROM profiles WHERE cid = ? AND uid = ? AND substr(id, 1, ?) = ? LIMIT $DEVICE_AVATAR_PREFIX_SCAN_LIMIT",
            arrayOf(key.cid, key.uid, (key.sid.length + 1).toString(), "${key.sid}@")
        )

    private fun query(db: SQLiteDatabase, sql: String, args: Array<String>): Sequence<DeviceProfileRow> = sequence {
        val cursor = db.rawQuery(sql, args)
        try {
            while (cursor.moveToNext()) {
                val row = parseProfileRow(cursor.getString(0))
                if (row != null) yield(row)
            }
        } finally {
            cursor.close()
        }
    }

    private fun parseProfileRow(data: String?): DeviceProfileRow? {
        if (data.isNullOrEmpty()) return null
        return try {
            val json = JSONObject(data)
            DeviceProfileRow(json.optString("sid"), json.optString("userId"), json.optString("thumbnail"))
        } catch (e: Exception) {
            null
        }
    }
}
