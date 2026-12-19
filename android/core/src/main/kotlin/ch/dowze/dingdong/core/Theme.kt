package ch.dowze.dingdong.core

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.sp

/** Palette de la PWA (static/css/style.css). */
@Immutable
class Palette(
    val bg: Color,
    val surface: Color,
    val surface2: Color,
    val ink: Color,
    val muted: Color,
    val line: Color,
    val okSoft: Color,
    val warnSoft: Color,
) {
    val accent = Color(0xFFFFC21A)
    val accentInk = Color(0xFF141414)
    val ok = Color(0xFF1F9D55)
    val warn = Color(0xFFB7791F)
    val danger = Color(0xFFD64545)
}

private val Light = Palette(
    bg = Color(0xFFF5F3EE),
    surface = Color.White,
    surface2 = Color(0xFFEFECE5),
    ink = Color(0xFF141414),
    muted = Color(0xFF6F6B63),
    line = Color(0xFFE6E2D9),
    okSoft = Color(0xFFE3F5EA),
    warnSoft = Color(0xFFFDF1DC),
)

private val Dark = Palette(
    bg = Color(0xFF0E0E0F),
    surface = Color(0xFF19191B),
    surface2 = Color(0xFF232326),
    ink = Color(0xFFF4F2EC),
    muted = Color(0xFF9C988F),
    line = Color(0xFF2B2B2E),
    okSoft = Color(0xFF12301F),
    warnSoft = Color(0xFF33270F),
)

val LocalPalette = staticCompositionLocalOf { Light }

val palette @Composable get() = LocalPalette.current

@Composable
fun DingDongTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val p = if (dark) Dark else Light
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = p.ink,
        onPrimary = p.bg,
        background = p.bg,
        onBackground = p.ink,
        surface = p.surface,
        onSurface = p.ink,
    )
    MaterialTheme(colorScheme = scheme) {
        CompositionLocalProvider(
            LocalPalette provides p,
            LocalContentColor provides p.ink,
            LocalTextStyle provides TextStyle(fontSize = 16.sp, lineHeight = 23.sp),
            LocalTextSelectionColors provides TextSelectionColors(p.accent, p.accent.copy(alpha = .4f)),
            content = content,
        )
    }
}
