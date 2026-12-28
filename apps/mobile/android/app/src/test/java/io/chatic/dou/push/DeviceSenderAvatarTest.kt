package io.chatic.dou.push

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.Base64
import java.util.concurrent.Executors

class DeviceSenderAvatarTest {

    private val executor = Executors.newCachedThreadPool()
    private val key = DeviceAvatarKey(cid = "c1", uid = "me", sid = "s1", ownerId = "u2")
    private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 1, 2, 3)
    private val dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(png)
    private val decode: (String) -> ByteArray = { Base64.getDecoder().decode(it) }

    @get:Rule
    val folder = TemporaryFolder()

    @After
    fun tearDown() {
        executor.shutdownNow()
    }

    private class Lookup(private val avatar: DeviceSenderAvatar, private val timeoutMs: Long) {
        fun load(key: DeviceAvatarKey) = avatar.load(key, timeoutMs)
    }

    private fun lookup(timeoutMs: Long = 1_000, source: DeviceProfileThumbnailSource) =
        Lookup(DeviceSenderAvatar(source, executor, PUSH_THUMBNAIL_MAX_BYTES, decode), timeoutMs)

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
    fun deviceLookupAndFetchShareOneBudget() {
        val started = System.nanoTime()
        val budget = ThumbnailBudget(3_000)
        val device = DeviceSenderAvatar(
            { Thread.sleep(2_500); null },
            executor,
            PUSH_THUMBNAIL_MAX_BYTES,
            decode,
        ).load(key, budget.remainingMs())
        assertNull(device)

        val fetchBudget = budget.remainingMs()
        val fetchStarted = System.nanoTime()
        val fetched = runWithin(executor, fetchBudget) {
            Thread.sleep(5_000)
            byteArrayOf(1)
        }
        val fetchMs = (System.nanoTime() - fetchStarted) / 1_000_000
        val totalMs = (System.nanoTime() - started) / 1_000_000

        assertNull(fetched)
        assert(fetchBudget in 1..600) { "fetch budget $fetchBudget" }
        assert(fetchMs < 700) { "fetch took $fetchMs ms" }
        assert(totalMs < 3_300) { "image took $totalMs ms in all" }
    }

    @Test
    fun aSpentBudgetRunsNothing() {
        var ran = false
        assertNull(runWithin(executor, 0) { ran = true; byteArrayOf(1) })
        assertEquals(false, ran)
        var now = 0L
        val budget = ThumbnailBudget(3_000) { now }
        now = 3_500
        assertEquals(0L, budget.remainingMs())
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

    private val face = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 9)

    private fun received(bytes: ByteArray, at: DeviceAvatarKey = key): File =
        pushAvatarFile(folder.root, at).apply {
            parentFile?.mkdirs()
            writeBytes(bytes)
        }

    private fun withFiles(source: DeviceProfileThumbnailSource) = DeviceSenderAvatar(
        source,
        executor,
        PUSH_THUMBNAIL_MAX_BYTES,
        decode,
        PushAvatarFileSource(PUSH_THUMBNAIL_MAX_BYTES, { it.contentEquals(face) }) { folder.root },
    )

    @Test
    fun aReceivedUploadIsShownInsteadOfTheOlderThumbnail() {
        received(face)
        var asked = false
        assertArrayEquals(face, withFiles { asked = true; dataUrl }.load(key, 1_000))
        assertEquals(false, asked)
    }

    @Test
    fun theOlderThumbnailIsShownUntilTheUploadIsReceived() {
        assertArrayEquals(png, withFiles { dataUrl }.load(key, 1_000))
        received(face)
        assertArrayEquals(face, withFiles { dataUrl }.load(key, 1_000))
    }

    @Test
    fun noFileAndNoThumbnailGiveNoImage() {
        assertNull(withFiles { null }.load(key, 1_000))
    }

    @Test
    fun anEmptyOrOversizedFileFallsBackToTheThumbnail() {
        received(ByteArray(0))
        assertArrayEquals(png, withFiles { dataUrl }.load(key, 1_000))
        received(ByteArray(PUSH_THUMBNAIL_MAX_BYTES + 1))
        assertArrayEquals(png, withFiles { dataUrl }.load(key, 1_000))
    }

    @Test
    fun aFileThatIsNoImageFallsBackToTheThumbnail() {
        received(byteArrayOf(1, 2, 3))
        assertArrayEquals(png, withFiles { dataUrl }.load(key, 1_000))
    }

    @Test
    fun anUnreadableFolderFallsBackToTheThumbnail() {
        val avatar = DeviceSenderAvatar(
            { dataUrl },
            executor,
            PUSH_THUMBNAIL_MAX_BYTES,
            decode,
            PushAvatarFileSource(PUSH_THUMBNAIL_MAX_BYTES, { it.contentEquals(face) }) { throw IllegalStateException("no storage") },
        )
        assertArrayEquals(png, avatar.load(key, 1_000))
    }

    @Test
    fun aFileOfAnotherCloudAccountPlaceOrPersonIsNotUsed() {
        for (other in listOf(key.copy(cid = "c2"), key.copy(uid = "you"), key.copy(sid = "s2"), key.copy(ownerId = "u3"))) {
            received(face, other)
        }
        assertArrayEquals(png, withFiles { dataUrl }.load(key, 1_000))
    }

    @Test
    fun showingAFileMarksItAsRecentlyUsed() {
        val file = received(face).apply { setLastModified(1_000_000) }
        withFiles { null }.load(key, 1_000)
        assert(file.lastModified() > 1_000_000)
    }

    @Test
    fun theFileSitsWhereTheAppWritesIt() {
        assertEquals(
            listOf(
                "push-avatars",
                "2744ccd10c7533bd736ad890f9dd5cab2adb27b07d500b9493f29cdc420cb2e0",
                "d0f631ca1ddba8db3bcfcb9e057cdc98d0379f1bee00e75a545147a27dadd982",
                "e27a03705218d2f9e0772dd9112bbd1031183ab42c1d0f9931cc5539ad0c3f8d",
            ).joinToString("/"),
            pushAvatarFile(folder.root, key).relativeTo(folder.root).path
        )
    }
}
