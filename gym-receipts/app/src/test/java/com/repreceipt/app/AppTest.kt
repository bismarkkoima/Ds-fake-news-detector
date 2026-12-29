package com.repreceipt.app

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime

/** Walks the real app from setup to receipt. Screenshots land in app/build/screens. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w412dp-h892dp-xhdpi")
class AppTest {
    @get:Rule val ui = createEmptyComposeRule()
    private val app get() = ApplicationProvider.getApplicationContext<android.app.Application>()
    private val screens = File("build/screens").apply { mkdirs() }
    private lateinit var scenario: ActivityScenario<MainActivity>

    private fun shot(name: String) {
        ui.waitForIdle()
        scenario.onActivity { a ->
            val v = a.window.decorView
            val reader = android.media.ImageReader.newInstance(v.width, v.height, android.graphics.PixelFormat.RGBA_8888, 1)
            val renderer = android.graphics.HardwareRenderer()
            val node = android.graphics.RenderNode("shot").apply { setPosition(0, 0, v.width, v.height) }
            v.draw(node.beginRecording()); node.endRecording()
            renderer.setSurface(reader.surface); renderer.setContentRoot(node)
            renderer.createRenderRequest().setWaitForPresent(true).syncAndDraw()
            reader.acquireNextImage().use { image ->
                val plane = image.planes[0]
                val b = Bitmap.createBitmap(plane.rowStride / plane.pixelStride, v.height, Bitmap.Config.ARGB_8888)
                b.copyPixelsFromBuffer(plane.buffer)
                File(screens, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
            renderer.destroy()
        }
    }

    private fun waitText(t: String) = ui.waitUntil(5000) { ui.onAllNodesWithText(t).fetchSemanticsNodes().isNotEmpty() }

    @Test fun setupToReceipt() {
        scenario = ActivityScenario.launch(MainActivity::class.java)
        waitText("Set up your receipts")
        ui.onNodeWithText("Start").performScrollTo().performClick()
        ui.onNodeWithText("Enter a name for your receipts").assertExists()
        ui.onNodeWithText("Gym or business name").performTextInput("Iron Yard Fitness")
        ui.onNodeWithText("Your name").performTextInput("Coach Amani")
        ui.onNodeWithText("Currency").performTextReplacement("KSh")
        ui.onNodeWithText("Country code").performTextInput("254")
        shot("1-setup")
        ui.onNodeWithText("Start").performScrollTo().performClick()
        waitText("Iron Yard Fitness")

        ui.onNodeWithContentDescription("Record payment").performClick()
        waitText("New payment")
        ui.onNodeWithText("Save and view receipt").performScrollTo().performClick()
        ui.onNodeWithText("Enter the client's name").assertExists()
        ui.onNodeWithText("Client name").performScrollTo().performTextInput("Grace Wanjiru")
        ui.onNodeWithText("WhatsApp number").performTextInput("0712 345 678")
        ui.onNodeWithText("Amount (KSh)").performScrollTo().performTextInput("3500")
        ui.onNodeWithText("Mobile money").performScrollTo().performClick()
        ui.onNodeWithText("Client name").performScrollTo()
        shot("2-payment")
        ui.onNodeWithText("Save and view receipt").performScrollTo().performClick()
        waitText("Send on WhatsApp")
        shot("3-receipt")
        ui.onNodeWithText("Picture").performScrollTo()
        shot("4-receipt-actions")

        val store = kotlinx.coroutines.runBlocking {
            val s = AppDatabase.get(app).store()
            val today = LocalDate.now()
            suspend fun pay(n: String, amount: Long, start: LocalDate, plan: Plan, id: Long? = null) = s.save(
                Payment(clientId = id, clientName = n, phone = "0722 000 111", amount = amount, currency = "KSh",
                    paidAt = LocalDateTime.now().minusHours(3).toString(), periodStart = start.toString(),
                    periodEnd = plan.endFrom(start).toString(), plan = plan.name, method = "Cash"),
            )
            pay("Brian Otieno", 900000, today, Plan.QUARTER)
            pay("Fatma Hassan", 100000, today.minusDays(5), Plan.WEEK)
            pay("Kevin Mwangi", 350000, today.minusDays(33), Plan.MONTH)
            s.add(Client(name = "Lucy Achieng"))
            for ((ago, sum) in listOf(1L to 14000L, 2L to 21500L, 3L to 11000L, 4L to 16500L, 5L to 8000L)) s.add(
                Payment(clientId = null, clientName = "Former client", phone = "", amount = sum * 100, currency = "KSh",
                    paidAt = LocalDateTime.now().minusMonths(ago).toString(), periodStart = today.minusMonths(ago).toString(),
                    periodEnd = today.minusMonths(ago - 1).toString(), plan = Plan.MONTH.name, method = "Cash"),
            )
            s
        }
        assertNotNull(store)
        ui.onNodeWithContentDescription("Back").performScrollTo().performClick()
        waitText("Renewals due")
        shot("5-home")
        ui.onNodeWithContentDescription(java.time.YearMonth.now().minusMonths(2).pretty(), substring = true).performClick()
        waitText("KSh 21,500") // tapping a tower opens that month
        ui.onNodeWithContentDescription("Next month").performClick().performClick()
        waitText("KSh 17,000")
        ui.onNode(hasScrollToIndexAction()).performScrollToIndex(7)
        shot("6-home-scrolled")
        ui.onNodeWithText("Clients").performClick()
        waitText("Search by name or phone")
        shot("7-clients")
        ui.onNodeWithText("Kevin Mwangi").performClick()
        waitText("Record payment")
        shot("8-client")
        ui.onNodeWithText("Record payment").performClick()
        waitText("New payment")
        ui.onNodeWithText("3,500").assertExists() // last amount is carried over
        ui.onNodeWithContentDescription("Back").performClick()
        ui.onNodeWithContentDescription("Delete client").performClick()
        ui.onNodeWithText("Delete client").performClick()
        ui.waitUntil(5000) { ui.onAllNodesWithText("Kevin Mwangi").fetchSemanticsNodes().isEmpty() }
        val left = kotlinx.coroutines.runBlocking { AppDatabase.get(app).openHelper.readableDatabase.query("SELECT count(*) FROM payments").use { it.moveToFirst(); it.getInt(0) } }
        assertEquals("receipts survive deleting a client", 9, left)
        ui.onNodeWithText("My gym").performClick()
        waitText("Saved")
        shot("9-gym")
        scenario.close()
    }

    private val sample = Payment(
        7, 1, "Grace Wanjiru", "0712 345 678", 350000, "KSh", "2026-12-29T17:30", "2026-12-12", "2027-01-11", "MONTH", "Mobile money", "Includes locker rental",
    )
    private val gym = Business("Iron Yard Fitness", "Coach Amani", "0700 111 222", "KSh", "254")

    @Test fun whatsAppIntentCarriesPdfToTheRightChat() {
        // PDF writing needs a real Android device; this checks the addressing and permissions.
        val file = File(app.cacheDir, "receipts").apply { mkdirs() }.resolve("r.pdf").apply { writeText("x") }
        val i = Sharing(app).whatsAppIntent(file, sample, gym, "com.whatsapp")
        assertEquals(Intent.ACTION_SEND, i.action)
        assertEquals("com.whatsapp", i.`package`)
        assertEquals("254712345678@s.whatsapp.net", i.getStringExtra("jid"))
        assertTrue(i.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertEquals("content", (i.getParcelableExtra(Intent.EXTRA_STREAM, android.net.Uri::class.java))!!.scheme)
    }

    @Test fun receiptsFitEvenWithLongDetails() {
        val painter = ReceiptPainter(app)
        painter.writePng(sample, gym, File(screens, "receipt.png"))
        painter.writePng(
            sample.copy(clientName = "Maximiliana Alexandrovna Featherstonehaugh-Cholmondeley the Third", amount = 99999999999, note = "Paid for by the company wellness programme. ".repeat(3).take(140)),
            gym.copy(gym = "The Original Riverside Strength and Conditioni", footer = "No refunds after seven days. Please bring this receipt with you. Thank you for training with us today!"),
            File(screens, "receipt-long.png"),
        )
    }
}
