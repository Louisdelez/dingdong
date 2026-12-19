package ch.dowze.dingdong.core

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** Les mêmes icônes que la PWA (static/js/common.js). */
object Icons {
    const val BELL_TOP =
        "M12 2.5a6.5 6.5 0 0 0-6.5 6.5v3.7l-1.6 2.6A1.2 1.2 0 0 0 4.9 17h14.2a1.2 1.2 0 0 0 1-1.7l-1.6-2.6V9A6.5 6.5 0 0 0 12 2.5Z"
    const val BELL_CLAPPER = "M9.2 18.5a2.9 2.9 0 0 0 5.6 0Z"

    val bell by lazy { filled(BELL_TOP, BELL_CLAPPER) }
    val bellLine by lazy { line("M6 9a6 6 0 1 1 12 0v3.6l1.6 2.7a.8.8 0 0 1-.7 1.2H5.1a.8.8 0 0 1-.7-1.2L6 12.6Z", "M9.5 19.5a2.6 2.6 0 0 0 5 0") }
    val building by lazy { line(rect(4f, 3f, 16f, 18f, 2f), "M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3") }
    val gear by lazy { line(circle(12f, 12f, 3f), "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z") }
    val plus by lazy { line("M12 5v14M5 12h14") }
    val back by lazy { line("M15 18l-6-6 6-6") }
    val chevron by lazy { line("M9 18l6-6-6-6") }
    val check by lazy { line("M20 6 9 17l-5-5") }
    val share by lazy { line("M12 3v12M7 8l5-5 5 5", "M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6") }
    val copy by lazy { line(rect(9f, 9f, 12f, 12f, 2f), "M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1") }
    val print by lazy { line("M6 9V3h12v6", rect(3f, 9f, 18f, 8f, 2f), "M6 14h12v7H6z") }
    val eye by lazy { line("M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z", circle(12f, 12f, 3f)) }
    val play by lazy { filled("M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.7L9.5 4.6A1 1 0 0 0 8 5.5Z") }
    val stop by lazy { filled(rect(6.5f, 6.5f, 11f, 11f, 2f)) }
    val key by lazy { line(circle(8f, 15f, 4f), "m11 12 9-9M17 6l3 3M14 9l2 2") }
    val edit by lazy { line("M12 20h9", "M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z") }
    val close by lazy { line("M18 6 6 18M6 6l12 12") }
    val send by lazy { line("M22 2 11 13", "m22 2-7 20-4-9-9-4Z") }
    val mic by lazy { line(rect(9f, 2.5f, 6f, 11.5f, 3f), "M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5") }
    val pin by lazy { line("M12 21.5s7-6.1 7-11.5a7 7 0 1 0-14 0c0 5.4 7 11.5 7 11.5Z", circle(12f, 10f, 2.6f)) }
    val clock by lazy { line(circle(12f, 12f, 9f), "M12 7v5l3 2") }
    val reply by lazy { line("m9 14-5-5 5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11") }

    private fun circle(x: Float, y: Float, r: Float) = "M${x - r} ${y}a$r $r 0 1 0 ${2 * r} 0a$r $r 0 1 0 ${-2 * r} 0Z"

    private fun rect(x: Float, y: Float, w: Float, h: Float, r: Float) =
        "M${x + r} ${y}h${w - 2 * r}a$r $r 0 0 1 $r ${r}v${h - 2 * r}a$r $r 0 0 1 ${-r} ${r}h${2 * r - w}a$r $r 0 0 1 ${-r} ${-r}v${2 * r - h}a$r $r 0 0 1 $r ${-r}Z"

    private fun builder() = ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)

    private fun filled(vararg paths: String) = builder().apply {
        paths.forEach { addPath(addPathNodes(it), fill = SolidColor(Color.Black)) }
    }.build()

    private fun line(vararg paths: String) = builder().apply {
        paths.forEach {
            addPath(
                addPathNodes(it),
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 2f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
        }
    }.build()
}
