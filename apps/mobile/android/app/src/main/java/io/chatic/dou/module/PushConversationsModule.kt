package io.chatic.dou.module

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import io.chatic.dou.push.SenderConversations

class PushConversationsModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "PushConversations"

    @ReactMethod
    fun clear(promise: Promise) {
        try {
            SenderConversations.clear(reactApplicationContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("PUSH_CONVERSATIONS_CLEAR_FAILED", e.javaClass.simpleName)
        }
    }
}
