package io.chatic.dou.push

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Base64
import java.util.concurrent.Executors

class DeviceSenderAvatarTest {

    private val executor = Executors.newCachedThreadPool()
    private val key = DeviceAvatarKey(cid = "c1", uid = "me", sid = "s1", ownerId = "u2")
    private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 1, 2, 3)
    private val dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(png)
    private val decode: (String) -> ByteArray = { Base64.getDecoder().decode(it) }

    @After
    fun tearDown() {
        executor.shutdownNow()
    }

    private fun lookup(timeoutMs: Long = 1_000, source: DeviceProfileThumbnailSource) =
        DeviceSenderAvatar(source, executor, timeoutMs, PUSH_THUMBNAIL_MAX_BYTES, decode)

    @Test
    fun rowPresentGivesTheDecodedImage() {
        assertArrayEquals(png, lookup { dataUrl }.load(key))
    }

    @Test
    fun rowMissingGivesNoImage() {
        assertNull(lookup { null }.load(key))
    }

    @Test
    fun emptyThumbnailGivesNoImage() {
        assertNull(lookup { "" }.load(key))
    }

    @Test
    fun brokenBase64GivesNoImage() {
        assertNull(lookup { "data:image/png;base64,***not base64***" }.load(key))
    }

    @Test
    fun slowLookupIsCutOffAtTheBudget() {
        val started = System.nanoTime()
        val result = lookup(timeoutMs = 100) {
            Thread.sleep(5_000)
            dataUrl
        }.load(key)
        assertNull(result)
        assert((System.nanoTime() - started) / 1_000_000 < 2_000)
    }

    @Test
    fun aThrowingSourceGivesNoImage() {
        assertNull(lookup { throw IllegalStateException("locked") }.load(key))
    }

    @Test
    fun keyNeedsAllFourFields() {
        val full = mapOf("cid" to "c1", "uid" to "me", "sid" to "s1", "ownerId" to "u2")
        assertEquals(key, deviceAvatarKey { full[it] })
        for (missing in full.keys) {
            assertNull(deviceAvatarKey { if (it == missing) "" else full[it] })
        }
    }

    @Test
    fun onlyImageDataUrlsAreDecoded() {
        assertNull(decodeImageDataUrl("https://cdn.example.com/a.png", PUSH_THUMBNAIL_MAX_BYTES, decode))
        assertNull(decodeImageDataUrl("data:text/plain;base64,aGVsbG8=", PUSH_THUMBNAIL_MAX_BYTES, decode))
        assertNull(decodeImageDataUrl("data:image/png,raw", PUSH_THUMBNAIL_MAX_BYTES, decode))
        assertArrayEquals(png, decodeImageDataUrl(dataUrl, PUSH_THUMBNAIL_MAX_BYTES, decode))
    }

    @Test
    fun oversizedImageIsDropped() {
        assertNull(decodeImageDataUrl(dataUrl, png.size - 1, decode))
    }

    @Test
    fun onlyTheSendersRowInTheSiteMatches() {
        val rows = sequenceOf(
            DeviceProfileRow(sid = "s1", userId = "other", thumbnail = "a"),
            DeviceProfileRow(sid = "s2", userId = "u2", thumbnail = "b"),
            DeviceProfileRow(sid = "s1", userId = "u2", thumbnail = "c"),
        )
        assertEquals("c", senderThumbnailOf(rows, key))
        assertEquals("s1@u2", deviceProfileRowId(key))
    }
}
