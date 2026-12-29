package com.repreceipt.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import androidx.core.content.res.ResourcesCompat
import java.io.File

/** Draws a receipt on an A5 page (in points). The preview, the PDF and the picture all come from here. */
class ReceiptPainter(private val context: Context) {
    private fun font(id: Int) = ResourcesCompat.getFont(context, id) ?: Typeface.DEFAULT
    private val heavy = font(R.font.archivo_display)
    private val label = font(R.font.archivo_label)
    private val body = font(R.font.archivo_medium)
    private val bold = font(R.font.archivo_semibold)

    private fun paint(face: Typeface, size: Float, color: Int) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = face
        textSize = size
        isSubpixelText = true
        this.color = color
    }

    private fun fill(color: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }

    /** Draws wrapped text and returns the height used. */
    private fun Canvas.block(
        text: String, p: TextPaint, x: Float, y: Float, width: Float, lines: Int,
        align: Layout.Alignment = Layout.Alignment.ALIGN_NORMAL,
    ): Float {
        val l = StaticLayout.Builder.obtain(text, 0, text.length, p, width.toInt())
            .setAlignment(align).setMaxLines(lines).setEllipsize(TextUtils.TruncateAt.END)
            .setIncludePad(false).build()
        save(); translate(x, y); l.draw(this); restore()
        return l.height.toFloat()
    }

    private fun TextPaint.shrinkTo(text: String, width: Float, min: Float) = apply {
        while (textSize > min && measureText(text) > width) textSize -= 1f
    }

    fun draw(c: Canvas, p: Payment, b: Business) {
        c.drawRect(0f, 0f, W, H, fill(Color.WHITE))

        // Header
        c.drawRect(0f, 0f, W, HEAD, fill(INK))
        val slash = Path()
        for ((x, w) in listOf(W - 96f to 30f, W - 54f to 16f, W - 26f to 8f)) {
            slash.moveTo(x + 34f, 0f); slash.lineTo(x + 34f + w, 0f)
            slash.lineTo(x + w - 14f, HEAD); slash.lineTo(x - 14f, HEAD); slash.close()
        }
        c.save(); c.clipRect(0f, 0f, W, HEAD); c.drawPath(slash, fill(PLATE)); c.restore()
        val gym = b.gym.ifBlank { "My Gym" }
        val gymPaint = paint(heavy, 27f, Color.WHITE).shrinkTo(gym, 270f, 18f)
        val used = c.block(gym, gymPaint, M, 24f, 275f, 2)
        val contact = listOf(b.instructor, b.phone).filter { it.isNotBlank() }.joinToString("  ·  ")
        c.block(contact, paint(body, 11f, 0xFFC9CDD2.toInt()), M, 24f + used + 5f, 275f, 1)

        // Number and amount
        var y = HEAD + 20f
        val small = paint(label, 10.5f, GREY)
        c.drawText("Payment receipt", M, y + 10f, paint(label, 13f, INK))
        val no = "No. ${p.number}"
        val noPaint = paint(label, 13f, INK)
        c.drawText(no, W - M - noPaint.measureText(no), y + 10f, noPaint)
        y += 28f
        val amount = money(p.currency, p.amount)
        val amountPaint = paint(heavy, 40f, INK).shrinkTo(amount, 262f, 18f)
        c.drawText(amount, M, y + 42f, amountPaint)
        stamp(c, W - M - 40f, y + 24f)
        y += 66f

        // Details
        val col = (W - 2 * M - 16f) / 2
        fun cell(name: String, value: String, x: Float, w: Float, lines: Int): Float {
            c.drawText(name, x, y + 10f, small)
            return 16f + c.block(value, paint(bold, 13.5f, INK), x, y + 15f, w, lines)
        }
        fun rule() { c.drawRect(M, y, W - M, y + 0.7f, fill(0xFFD9DCDF.toInt())); y += 11f }

        rule()
        y += maxOf(
            cell("Received from", p.clientName, M, col, 3),
            if (p.phone.isBlank()) 0f else cell("Phone", p.phone, M + col + 16f, col, 1),
        ) + 11f
        rule()
        y += cell("Paid for (${planName(p.plan)})", periodLabel(p.start, p.end), M, W - 2 * M, 2) + 11f
        rule()
        y += maxOf(
            cell("Date and time", "${p.paid.toLocalDate().pretty()}, ${p.timeText}", M, col, 2),
            cell("Paid by", p.method, M + col + 16f, col, 1),
        ) + 11f
        rule()
        if (p.note.isNotBlank()) y += cell("Note", p.note, M, W - 2 * M, 3) + 11f

        // Footer, pinned to the bottom of the page
        val foot = H - 74f
        c.drawRect(M, foot, M + 150f, foot + 0.7f, fill(INK))
        c.drawText("Received by", M, foot + 13f, small)
        c.block(b.instructor.ifBlank { gym }, paint(bold, 12f, INK), M, foot + 17f, 150f, 1)
        c.block(b.footer, paint(body, 11f, GREY), M + 166f, foot - 2f, W - 2 * M - 166f, 3, Layout.Alignment.ALIGN_OPPOSITE)
        c.drawRect(0f, H - 8f, W, H, fill(PLATE))
    }

    private fun stamp(c: Canvas, cx: Float, cy: Float) {
        val line = fill(GREEN).apply { style = Paint.Style.STROKE; strokeWidth = 2.6f }
        val text = paint(heavy, 21f, GREEN).apply { textAlign = Paint.Align.CENTER }
        c.save()
        c.rotate(-9f, cx, cy)
        c.drawRoundRect(cx - 38f, cy - 19f, cx + 38f, cy + 19f, 7f, 7f, line)
        c.drawText("PAID", cx - 1f, cy + 7.6f, text)
        c.restore()
    }

    private fun planName(plan: String) = Plan.entries.firstOrNull { it.name == plan }
        ?.takeIf { it != Plan.CUSTOM }?.label ?: "chosen dates"

    fun writePdf(p: Payment, b: Business, out: File) {
        val doc = PdfDocument()
        try {
            val page = doc.startPage(PdfDocument.PageInfo.Builder(W.toInt(), H.toInt(), 1).create())
            draw(page.canvas, p, b)
            doc.finishPage(page)
            out.outputStream().use { doc.writeTo(it) }
        } finally {
            doc.close()
        }
    }

    fun writePng(p: Payment, b: Business, out: File) {
        val scale = 3
        val bitmap = Bitmap.createBitmap(W.toInt() * scale, H.toInt() * scale, Bitmap.Config.ARGB_8888)
        Canvas(bitmap).run { scale(scale.toFloat(), scale.toFloat()); draw(this, p, b) }
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
    }

    companion object {
        const val W = 420f
        const val H = 595f
        private const val M = 30f
        private const val HEAD = 112f
        private val INK = 0xFF0C0F12.toInt()
        private val PLATE = 0xFFFF5A36.toInt()
        private val GREEN = 0xFF14804A.toInt()
        private val GREY = 0xFF626A72.toInt()
    }
}
