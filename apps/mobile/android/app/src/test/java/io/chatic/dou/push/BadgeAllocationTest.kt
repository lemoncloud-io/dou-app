package io.chatic.dou.push

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BadgeAllocationTest {

    private fun shown(vararg numbers: Int) = numbers.mapIndexed { i, number -> BadgeShare(i, number, i.toLong()) }

    private fun List<BadgeShare>.after(changes: Map<Int, Int>) = map { it.copy(number = changes[it.id] ?: it.number) }

    private fun sum(shares: List<BadgeShare>) = badgeSum(shares.map { it.number })

    @Test
    fun twentyPushesOnAnEmptyShadeAddUpToTwenty() {
        val numbers = mutableListOf<Int>()
        for (total in 1..20) numbers += numberForNewNotification(total, numbers)
        assertEquals(20, numbers.sum())
    }

    @Test
    fun theFirstPushAfterAStoredTotalCarriesTheWholeTotal() {
        assertEquals(6, numberForNewNotification(6, emptyList()))
        assertEquals(1, numberForNewNotification(7, listOf(6)))
    }

    @Test
    fun aNewNotificationIsNeverBelowOne() {
        assertEquals(1, numberForNewNotification(1, listOf(9, 9)))
    }

    @Test
    fun aNotificationWithoutANumberCountsAsOne() {
        assertEquals(3, numberForNewNotification(5, listOf(0, 0)))
        assertTrue(badgeChanges(3, shown(0, 0, 0)).isEmpty())
    }

    @Test
    fun staleRunningCountsShrinkToOneEach() {
        val stale = shown(*(1..20).toList().toIntArray())
        assertEquals(210, sum(stale))
        val changes = badgeChanges(0, stale)
        assertEquals(20, sum(stale.after(changes)))
        assertEquals(19, changes.size)
    }

    @Test
    fun theNewestTakesWhatTheOthersLeave() {
        assertEquals(mapOf(2 to 5), badgeChanges(7, shown(1, 1, 1)))
        assertEquals(mapOf(0 to 1, 2 to 5), badgeChanges(7, shown(5, 1, 1)))
    }

    @Test
    fun nothingChangesOnceTheTotalIsSpread() {
        assertTrue(badgeChanges(7, shown(1, 1, 5)).isEmpty())
        assertTrue(badgeChanges(7, emptyList()).isEmpty())
    }

    @Test
    fun aJustPostedNotificationCountsBeforeTheSystemReportsIt() {
        val recent = RecentNotificationChanges(keepMs = 1_000)
        recent.posted(BadgeShare(9, 4, 9), now = 0)
        assertEquals(listOf(1, 4), recent.applyTo(shown(1), now = 10).map { it.number })
        assertEquals(listOf(1), recent.applyTo(shown(1), now = 1_000).map { it.number })
    }

    @Test
    fun aJustCancelledNotificationDoesNotCount() {
        val recent = RecentNotificationChanges(keepMs = 1_000)
        recent.cancelled(0, now = 0)
        assertEquals(listOf(1), recent.applyTo(shown(0, 1), now = 10).map { it.id })
    }

    @Test
    fun aRoomIsMatchedByItsCloudAndItsId() {
        val room = RoomRef("c1", "U:1:room")
        assertTrue(belongsToRoom(room, RoomRef("c1", "U:1:room"), null))
        assertFalse(belongsToRoom(room, RoomRef("c2", "U:1:room"), null))
        assertFalse(belongsToRoom(room, RoomRef("c1", "U:1:other"), null))
        assertFalse(belongsToRoom(room, RoomRef("", "U:1:room"), null))
    }

    @Test
    fun theRelayCloudHasThreeNames() {
        for (web in listOf("default", "#", "")) for (push in listOf("default", "#", "", null)) {
            assertTrue(belongsToRoom(RoomRef(web, "r"), RoomRef(push, "r"), null))
            assertTrue(belongsToRoom(RoomRef(web, "r"), null, senderConversationId(push, "r")))
        }
    }

    @Test
    fun anOlderNotificationIsFoundByItsShortcut() {
        val room = RoomRef("c1", "r")
        val unstamped = RoomRef(null, null)
        assertTrue(belongsToRoom(room, unstamped, senderConversationId("c1", "r")))
        assertFalse(belongsToRoom(room, unstamped, senderConversationId("c2", "r")))
        assertFalse(belongsToRoom(room, unstamped, null))
    }

    @Test
    fun aBlankRoomMatchesNothing() {
        assertFalse(belongsToRoom(RoomRef("c1", " "), RoomRef("c1", " "), null))
    }
}
