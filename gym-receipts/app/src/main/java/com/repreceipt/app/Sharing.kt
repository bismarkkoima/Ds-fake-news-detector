package com.repreceipt.app

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

class Sharing(private val context: Context) {
    private val painter = ReceiptPainter(context)

    fun fileName(p: Payment): String {
        val who = p.clientName.map { if (it.isLetterOrDigit()) it else '-' }.joinToString("").trim('-').take(40)
        return "Receipt-${p.number}-$who.pdf"
    }

    private fun cacheFile(name: String): File {
        val dir = File(context.cacheDir, "receipts").apply { mkdirs() }
        return File(dir, name)
    }

    private fun uri(f: File): Uri = FileProvider.getUriForFile(context, "${context.packageName}.files", f)

    fun pdf(p: Payment, b: Business) = cacheFile(fileName(p)).also { painter.writePdf(p, b, it) }

    private fun picture(p: Payment, b: Business) =
        cacheFile(fileName(p).replace(".pdf", ".png")).also { painter.writePng(p, b, it) }

    private fun send(f: File, type: String, caption: String) = Intent(Intent.ACTION_SEND).apply {
        val u = uri(f)
        this.type = type
        putExtra(Intent.EXTRA_STREAM, u)
        putExtra(Intent.EXTRA_TEXT, caption)
        clipData = ClipData.newRawUri(null, u)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    fun caption(p: Payment, b: Business) =
        "Hi ${p.clientName.substringBefore(' ')}, here is your receipt ${p.number} from ${b.gym}: " +
            "${money(p.currency, p.amount)} for ${periodLabel(p.start, p.end)}."

    /** WhatsApp and WhatsApp Business, whichever are on this phone. */
    fun whatsAppApps() = listOf("com.whatsapp", "com.whatsapp.w4b").filter {
        context.packageManager.getLaunchIntentForPackage(it) != null
    }

    /** Opens the client's chat with the PDF attached. Without a usable number, WhatsApp asks who to send to. */
    fun whatsAppIntent(file: File, p: Payment, b: Business, app: String) =
        send(file, "application/pdf", caption(p, b)).apply {
            setPackage(app)
            internationalDigits(p.phone, b.countryCode)?.let { putExtra("jid", "$it@s.whatsapp.net") }
        }

    fun sharePdf(p: Payment, b: Business) =
        start(Intent.createChooser(send(pdf(p, b), "application/pdf", caption(p, b)), "Send receipt"))

    fun whatsApp(p: Payment, b: Business, app: String?) {
        if (app == null) {
            toast("WhatsApp isn't installed. Choose another app.")
            return sharePdf(p, b)
        }
        start(whatsAppIntent(pdf(p, b), p, b, app))
    }

    fun sharePicture(p: Payment, b: Business) =
        start(Intent.createChooser(send(picture(p, b), "image/png", caption(p, b)), "Share receipt"))

    fun remind(row: ClientRow, b: Business) {
        val number = internationalDigits(row.client.phone, b.countryCode)
            ?: return toast("Add a phone number and your country code first.")
        val first = row.client.name.substringBefore(' ')
        val until = row.paidUntil
        val status = when {
            until == null -> "your gym payment is due"
            until.isBefore(java.time.LocalDate.now()) -> "your gym payment ended on ${until.pretty()}"
            else -> "your gym payment runs until ${until.pretty()}"
        }
        val text = "Hi $first, a reminder from ${b.gym}: $status. Please renew when you can. Thank you!"
        start(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$number?text=${Uri.encode(text)}")))
    }

    fun saveTo(target: Uri, p: Payment, b: Business) {
        val ok = runCatching {
            context.contentResolver.openOutputStream(target)!!.use { out -> pdf(p, b).inputStream().use { it.copyTo(out) } }
        }.isSuccess
        toast(if (ok) "PDF saved" else "Couldn't save the PDF. Try another folder.")
    }

    fun print(p: Payment, b: Business) {
        val file = pdf(p, b)
        val manager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
            ?: return toast("This phone doesn't support printing.")
        val attributes = PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A5).build()
        manager.print(file.name, PdfFileAdapter(file), attributes)
    }

    private fun start(intent: Intent) {
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            toast("No app on this phone can open that.")
        }
    }

    private fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()
}

private class PdfFileAdapter(private val file: File) : PrintDocumentAdapter() {
    override fun onLayout(
        old: PrintAttributes?, new: PrintAttributes?, cancel: CancellationSignal?,
        callback: LayoutResultCallback, extras: Bundle?,
    ) {
        if (cancel?.isCanceled == true) return callback.onLayoutCancelled()
        val info = PrintDocumentInfo.Builder(file.name)
            .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(1).build()
        callback.onLayoutFinished(info, old != new)
    }

    override fun onWrite(
        pages: Array<out PageRange>?, target: ParcelFileDescriptor, cancel: CancellationSignal?,
        callback: WriteResultCallback,
    ) = try {
        file.inputStream().use { input -> FileOutputStream(target.fileDescriptor).use { input.copyTo(it) } }
        callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
    } catch (e: java.io.IOException) {
        callback.onWriteFailed(e.message)
    }
}
