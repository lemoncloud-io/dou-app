package io.chatic.dou.module

import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SettingsPageTest {
    @Test
    fun `notifications open the app's notification page and everything else its app page`() {
        assertEquals("android.settings.APP_NOTIFICATION_SETTINGS", SettingsPage.of("notifications").action)
        assertEquals("android.settings.APPLICATION_DETAILS_SETTINGS", SettingsPage.of("app").action)
        assertEquals("android.settings.APPLICATION_DETAILS_SETTINGS", SettingsPage.of(null).action)
    }

    @Test
    fun `clears a Settings page left open earlier`() {
        assertTrue(SettingsPage.FLAGS and Intent.FLAG_ACTIVITY_CLEAR_TASK != 0)
        assertTrue(SettingsPage.FLAGS and Intent.FLAG_ACTIVITY_NEW_TASK != 0)
    }
}
