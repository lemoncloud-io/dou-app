package io.chatic.dou.push

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SenderConversationTest {

    @Test
    fun aRoomIsOneConversationPerCloud() {
        assertEquals("${SENDER_CONVERSATION_PREFIX}c1:room-1", senderConversationId("c1", "room-1"))
        assertEquals("${SENDER_CONVERSATION_PREFIX}:room-1", senderConversationId(null, " room-1 "))
    }

    @Test
    fun noRoomMeansNoConversation() {
        assertNull(senderConversationId("c1", null))
        assertNull(senderConversationId("c1", "  "))
    }
}
