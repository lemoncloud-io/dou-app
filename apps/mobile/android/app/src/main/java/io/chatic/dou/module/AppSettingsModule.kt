package io.chatic.dou.module

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AppSettingsModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AppSettings"

    @ReactMethod
    fun open(target: String?, promise: Promise) {
        val page = SettingsPage.of(target)
        val packageName = reactApplicationContext.packageName
        val intent = Intent(page.action).addFlags(SettingsPage.FLAGS)
        if (page.namesPackageInData) {
            intent.data = Uri.fromParts("package", packageName, null)
        } else {
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
        }
        try {
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SETTINGS_ERROR", e)
        }
    }
}
