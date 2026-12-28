package io.chatic.dou.module

import android.content.Intent
import android.provider.Settings

enum class SettingsPage(val action: String, val namesPackageInData: Boolean) {
    APP(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, true),
    NOTIFICATIONS(Settings.ACTION_APP_NOTIFICATION_SETTINGS, false);

    companion object {
        const val FLAGS = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK

        fun of(target: String?): SettingsPage = if (target == "notifications") NOTIFICATIONS else APP
    }
}
