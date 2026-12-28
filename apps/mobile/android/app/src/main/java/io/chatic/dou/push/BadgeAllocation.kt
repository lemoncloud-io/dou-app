package io.chatic.dou.push

internal data class BadgeShare(val id: Int, val number: Int, val shownAt: Long)

internal data class RoomRef(val cid: String?, val channelId: String?)

internal fun badgeWeight(number: Int): Int = number.coerceAtLeast(1)

internal fun badgeSum(numbers: Collection<Int>): Int = numbers.sumOf(::badgeWeight)

internal fun numberForNewNotification(total: Int, others: Collection<Int>): Int =
    (total - badgeSum(others)).coerceAtLeast(1)

internal fun badgeChanges(total: Int, shown: List<BadgeShare>): Map<Int, Int> {
    val newest = shown.maxWithOrNull(compareBy({ it.shownAt }, { it.id })) ?: return emptyMap()
    return shown
        .associate { it.id to if (it.id == newest.id) (total - (shown.size - 1)).coerceAtLeast(1) else 1 }
        .filter { (id, number) -> shown.any { it.id == id && badgeWeight(it.number) != number } }
}

private const val RELAY_CLOUD = "default"
private val RELAY_CLOUD_FORMS = listOf("", "#", RELAY_CLOUD)

internal fun canonicalCloud(cid: String?): String =
    cid?.trim().orEmpty().let { if (it in RELAY_CLOUD_FORMS) RELAY_CLOUD else it }

internal fun belongsToRoom(room: RoomRef, stamped: RoomRef?, shortcutId: String?): Boolean {
    val channelId = room.channelId?.trim().orEmpty()
    if (channelId.isEmpty()) return false
    val cloud = canonicalCloud(room.cid)
    if (!stamped?.channelId.isNullOrBlank()) {
        return stamped?.channelId?.trim() == channelId && canonicalCloud(stamped.cid) == cloud
    }
    if (shortcutId == null) return false
    val forms = if (cloud == RELAY_CLOUD) RELAY_CLOUD_FORMS else listOf(cloud)
    return forms.any { senderConversationId(it, channelId) == shortcutId }
}

internal class RecentNotificationChanges(private val keepMs: Long) {
    private class Change(val share: BadgeShare?, val at: Long)

    private val changes = HashMap<Int, Change>()

    fun posted(share: BadgeShare, now: Long) {
        changes[share.id] = Change(share, now)
    }

    fun cancelled(id: Int, now: Long) {
        changes[id] = Change(null, now)
    }

    fun applyTo(shown: List<BadgeShare>, now: Long): List<BadgeShare> {
        changes.values.removeAll { now - it.at >= keepMs }
        return shown.filter { it.id !in changes } + changes.values.mapNotNull { it.share }
    }
}
