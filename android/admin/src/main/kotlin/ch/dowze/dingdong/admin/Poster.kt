package ch.dowze.dingdong.admin

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.util.Xml
import androidx.core.content.FileProvider
import androidx.core.graphics.PathParser
import ch.dowze.dingdong.core.Icons
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min

/**
 * Affiche A4 « Sonnez ici », dessinée en millimètres comme celle de la PWA (static/js/print.js).
 * Le PDF est vectoriel : le QR code reste net à toutes les tailles.
 */
class Poster(private val building: Building, qrSvg: String) {
    private class Shape(val path: Path, val color: Int)

    private val shapes = ArrayList<Shape>()
    private var qrSize = 1f

    private val fill = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { isLinearText = true }
    private val medium = typeface(500, false)
    private val semibold = typeface(600, true)
    private val heavy = typeface(800, true)

    init {
        val xml = Xml.newPullParser()
        xml.setInput(qrSvg.reader())
        while (xml.next() != XmlPullParser.END_DOCUMENT) {
            if (xml.eventType != XmlPullParser.START_TAG) continue
            when (xml.name) {
                "svg" -> qrSize = xml.getAttributeValue(null, "viewBox")?.trim()?.split(Regex("[\\s,]+"))?.getOrNull(2)?.toFloatOrNull()
                    ?: xml.getAttributeValue(null, "width")?.toFloatOrNull() ?: 1f
                "path" -> shapes += Shape(
                    PathParser.createPathFromPathData(xml.getAttributeValue(null, "d").orEmpty()),
                    runCatching { Color.parseColor(xml.getAttributeValue(null, "fill")) }.getOrDefault(INK),
                )
            }
        }
        require(shapes.isNotEmpty()) { "QR code vide" }
    }

    val title get() = "Affiche DingDong - ${building.name}"
    val fileName get() = title.replace(Regex("[\\\\/:*?\"<>|]+"), " ").replace(Regex("\\s+"), " ").trim().take(80) + ".pdf"

    fun preview(width: Int): Bitmap {
        val bitmap = Bitmap.createBitmap(width, (width * H / W).toInt(), Bitmap.Config.ARGB_8888)
        draw(Canvas(bitmap).apply { scale(width / W, width / W) })
        return bitmap
    }

    fun writePdf(file: File) {
        val pdf = PdfDocument()
        val page = pdf.startPage(PdfDocument.PageInfo.Builder(595, 842, 1).create())
        draw(page.canvas.apply { scale(595 / W, 842 / H) })
        pdf.finishPage(page)
        file.parentFile?.mkdirs()
        try {
            file.outputStream().use(pdf::writeTo)
        } finally {
            pdf.close()
        }
    }

    /** Dessine la page ; l'unité du canevas est le millimètre. */
    private fun draw(c: Canvas) {
        val margin = 20f
        val inner = W - 2 * margin
        c.drawColor(Color.WHITE)

        // En-tête : marque, « Sonnez ici », nom et adresse
        var y = 22f
        val mark = 10.6f
        val gap = 2.6f
        font(heavy, 5.8f)
        val bx = (W - (mark + gap + fill.measureText("DingDong"))) / 2
        fill.color = YELLOW
        c.drawRoundRect(bx, y, bx + mark, y + mark, 3.2f, 3.2f, fill)
        c.save()
        c.translate(bx + mark / 2 - 3.2f, y + mark / 2 - 3.2f)
        c.scale(6.4f / 24, 6.4f / 24)
        fill.color = INK
        listOf(Icons.BELL_TOP, Icons.BELL_CLAPPER).forEach { c.drawPath(PathParser.createPathFromPathData(it), fill) }
        c.restore()
        fill.textAlign = Paint.Align.LEFT
        c.drawText("DingDong", bx + mark + gap, y + mark / 2 + 2.05f, fill)
        y += mark

        fill.textAlign = Paint.Align.CENTER
        val cx = W / 2
        y += 14 + 12.6f
        font(heavy, 17f)
        c.drawText("Sonnez ici", cx, y, fill)
        y += 3

        val name = fit(building.name, semibold, 6.9f, inner, 4.8f)
        fill.color = 0xFF444444.toInt()
        y += 5
        name.lines.forEach {
            y += name.size * .95f
            c.drawText(it, cx, y, fill)
            y += name.size * .25f
        }
        building.address?.let { address ->
            val fitted = fit(address, medium, 5f, inner, 4f)
            fill.color = 0xFF666666.toInt()
            y += 1
            fitted.lines.forEach {
                y += fitted.size * .98f
                c.drawText(it, cx, y, fill)
                y += fitted.size * .27f
            }
        }
        val headerBottom = y

        // Pied de page, placé depuis le bas
        val footSize = 3.7f
        val footLead = 5f
        font(medium, footSize)
        val foot = wrap("Aucune application à installer · un message facultatif peut accompagner votre coup de sonnette", inner)
        val footTop = H - 16 - (foot.size - 1) * footLead - footSize
        fill.color = 0xFF777777.toInt()
        foot.forEachIndexed { i, line -> c.drawText(line, cx, footTop + footSize + i * footLead, fill) }

        // Étapes 1-2-3
        val colGap = 8f
        val colW = (inner - 2 * colGap) / 3
        val stepSize = 4.5f
        val stepLead = 5.85f
        val dot = 12f
        font(semibold, stepSize)
        val steps = listOf("Scannez avec l'appareil photo", "Choisissez la personne", "Appuyez sur la sonnette").map { wrap(it, colW) }
        val stepsTop = footTop - 9 - (dot + 3.5f + steps.maxOf { it.size } * stepLead)
        steps.forEachIndexed { i, lines ->
            val sx = margin + colW / 2 + i * (colW + colGap)
            fill.color = YELLOW
            c.drawCircle(sx, stepsTop + dot / 2, dot / 2, fill)
            fill.color = INK
            font(heavy, 5.3f)
            c.drawText("${i + 1}", sx, stepsTop + dot / 2 + 1.9f, fill)
            font(semibold, stepSize)
            lines.forEachIndexed { j, line -> c.drawText(line, sx, stepsTop + dot + 3.5f + stepSize * .8f + j * stepLead, fill) }
        }

        // QR code : le plus grand possible entre l'en-tête et les étapes
        val zoneTop = headerBottom + 9
        val zoneBottom = stepsTop - 9
        val box = max(70f, min(123f, zoneBottom - zoneTop))
        val pad = box * 9 / 123
        val qx = (W - box) / 2
        val qy = zoneTop + (zoneBottom - zoneTop - box) / 2
        val radius = 10 * box / 123
        val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = .8f; color = INK }
        c.drawRoundRect(qx, qy, qx + box, qy + box, radius, radius, stroke)
        c.save()
        c.translate(qx + pad, qy + pad)
        c.scale((box - 2 * pad) / qrSize, (box - 2 * pad) / qrSize)
        shapes.forEach {
            fill.color = it.color
            c.drawPath(it.path, fill)
        }
        c.restore()
    }

    private fun font(face: Typeface, size: Float) {
        fill.typeface = face
        fill.textSize = size
    }

    private fun wrap(text: String, width: Float): List<String> {
        val lines = ArrayList<String>()
        var line = ""
        text.split(Regex("\\s+")).filter { it.isNotEmpty() }.forEach { word ->
            val test = if (line.isEmpty()) word else "$line $word"
            if (line.isNotEmpty() && fill.measureText(test) > width) {
                lines += line
                line = word
            } else {
                line = test
            }
        }
        if (line.isNotEmpty()) lines += line
        return lines
    }

    private class Fitted(val size: Float, val lines: List<String>)

    /** Deux lignes au plus : réduit la taille si besoin, puis coupe avec « … ». */
    private fun fit(text: String, face: Typeface, size: Float, width: Float, smallest: Float): Fitted {
        var s = size
        while (s >= smallest) {
            font(face, s)
            val lines = wrap(text, width)
            if (lines.size <= 2 && lines.all { fill.measureText(it) <= width }) return Fitted(s, lines)
            s *= .94f
        }
        font(face, smallest)
        val lines = wrap(text, width).take(2).toMutableList()
        var last = lines.last()
        while (last.length > 1 && fill.measureText("$last…") > width) last = last.dropLast(1)
        lines[lines.lastIndex] = "${last.trimEnd()}…"
        return Fitted(smallest, lines)
    }

    private fun typeface(weight: Int, bold: Boolean): Typeface =
        if (Build.VERSION.SDK_INT >= 28) Typeface.create(Typeface.SANS_SERIF, weight, false)
        else Typeface.create(Typeface.SANS_SERIF, if (bold) Typeface.BOLD else Typeface.NORMAL)

    private companion object {
        const val W = 210f
        const val H = 297f
        const val INK = 0xFF111111.toInt()
        const val YELLOW = 0xFFFFC21A.toInt()
    }
}

fun printPoster(context: Context, poster: Poster, pdf: File) {
    val adapter = object : PrintDocumentAdapter() {
        override fun onLayout(old: PrintAttributes?, new: PrintAttributes?, cancel: CancellationSignal?, done: LayoutResultCallback, extras: Bundle?) {
            if (cancel?.isCanceled == true) return done.onLayoutCancelled()
            done.onLayoutFinished(
                PrintDocumentInfo.Builder(poster.fileName).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(1).build(),
                old != new,
            )
        }

        override fun onWrite(pages: Array<out PageRange>?, out: ParcelFileDescriptor, cancel: CancellationSignal?, done: WriteResultCallback) {
            try {
                pdf.inputStream().use { input -> FileOutputStream(out.fileDescriptor).use { input.copyTo(it) } }
                done.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
            } catch (_: java.io.IOException) {
                done.onWriteFailed("Impossible de préparer l'affiche.")
            }
        }
    }
    context.getSystemService(PrintManager::class.java).print(
        poster.title,
        adapter,
        PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build(),
    )
}

fun sharePoster(context: Context, poster: Poster, pdf: File) {
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fichiers", pdf)
    val send = Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_SUBJECT, poster.title)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    send.clipData = ClipData.newRawUri(poster.title, uri)
    context.startActivity(Intent.createChooser(send, null))
}
