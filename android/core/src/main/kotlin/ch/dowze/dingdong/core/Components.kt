package ch.dowze.dingdong.core

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val CardShape = RoundedCornerShape(22.dp)
private val FieldShape = RoundedCornerShape(15.dp)

// ---------- Textes ----------

@Composable
fun Title(text: String, modifier: Modifier = Modifier, size: Int = 26) = Text(
    text,
    modifier.semantics { heading() },
    fontSize = size.sp,
    lineHeight = (size * 1.15).sp,
    letterSpacing = (-0.5).sp,
    fontWeight = FontWeight.Bold,
)

@Composable
fun Small(text: String, modifier: Modifier = Modifier, color: Color = palette.muted, align: TextAlign? = null) =
    Text(text, modifier, color = color, fontSize = 14.sp, lineHeight = 20.sp, textAlign = align)

@Composable
fun Ico(icon: ImageVector, size: Dp = 20.dp, modifier: Modifier = Modifier, tint: Color = LocalContentColor.current) =
    Icon(icon, null, modifier.size(size), tint)

// ---------- Mise en page ----------

/** Page défilante, centrée sur grand écran. */
@Composable
fun Page(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Box(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).windowInsetsPadding(WindowInsets.safeDrawing),
        Alignment.TopCenter,
    ) {
        Column(Modifier.widthIn(max = 560.dp).fillMaxWidth().padding(20.dp), content = content)
    }
}

@Composable
fun TopBar(title: String, onBack: (() -> Unit)? = null, action: @Composable (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(bottom = 20.dp),
        Arrangement.spacedBy(12.dp),
        Alignment.CenterVertically,
    ) {
        onBack?.let { IconBtn(Icons.back, "Retour", it) }
        Text(
            title,
            Modifier.weight(1f).semantics { heading() },
            fontSize = 26.sp,
            lineHeight = 30.sp,
            letterSpacing = (-0.5).sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        action?.invoke()
    }
}

@Composable
fun Section(title: String? = null, action: @Composable (() -> Unit)? = null, first: Boolean = false, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = if (first) 0.dp else 28.dp)) {
        if (title != null) {
            Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Title(title, Modifier.weight(1f), 17)
                action?.invoke()
            }
        }
        content()
    }
}

@Composable
fun Brand() = Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    Box(Modifier.size(28.dp).background(palette.accent, RoundedCornerShape(9.dp)), Alignment.Center) {
        Ico(Icons.bell, 17.dp, tint = palette.accentInk)
    }
    Text("DingDong", fontWeight = FontWeight.Bold)
}

// ---------- Cartes et listes ----------

@Composable
fun Card(modifier: Modifier = Modifier, padding: PaddingValues = PaddingValues(18.dp), content: @Composable ColumnScope.() -> Unit) =
    Surface(modifier.fillMaxWidth(), CardShape, palette.surface, LocalContentColor.current, shadowElevation = 1.dp) {
        Column(Modifier.padding(padding), Arrangement.spacedBy(12.dp), content = content)
    }

/** Lignes séparées par un filet, dans une même carte. */
@Composable
fun <T> Rows(items: List<T>, modifier: Modifier = Modifier, row: @Composable (T) -> Unit) =
    Surface(modifier.fillMaxWidth(), CardShape, palette.surface, LocalContentColor.current, shadowElevation = 1.dp) {
        Column {
            items.forEachIndexed { i, item ->
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(palette.line))
                row(item)
            }
        }
    }

@Composable
fun Item(
    title: String,
    sub: String? = null,
    onClick: (() -> Unit)? = null,
    titleColor: Color = LocalContentColor.current,
    chevron: Boolean = false,
    lead: @Composable (() -> Unit)? = null,
    trail: @Composable (() -> Unit)? = null,
) = Row(
    (if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
        .fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp, vertical = 14.dp),
    Arrangement.spacedBy(14.dp),
    Alignment.CenterVertically,
) {
    lead?.invoke()
    Column(Modifier.weight(1f)) {
        Text(title, color = titleColor, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (!sub.isNullOrEmpty()) {
            Text(sub, color = palette.muted, fontSize = 14.sp, lineHeight = 20.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
    trail?.invoke()
    if (chevron) Ico(Icons.chevron, 22.dp, tint = palette.muted)
}

@Composable
fun Avatar(on: Boolean, content: @Composable () -> Unit) {
    val p = palette
    Surface(Modifier.size(42.dp), CircleShape, if (on) p.accent else p.surface2, if (on) p.accentInk else p.ink) {
        Box(contentAlignment = Alignment.Center) { content() }
    }
}

@Composable
fun Initials(label: String?) = Text(initials(label), fontSize = 15.sp, fontWeight = FontWeight.Bold)

enum class Tone { Neutral, Ok, Warn }

@Composable
fun Chip(text: String, tone: Tone = Tone.Neutral) {
    val p = palette
    val (bg, ink) = when (tone) {
        Tone.Neutral -> p.surface2 to p.muted
        Tone.Ok -> p.okSoft to p.ok
        Tone.Warn -> p.warnSoft to p.warn
    }
    Text(
        text,
        Modifier.background(bg, CircleShape).padding(horizontal = 9.dp, vertical = 3.dp),
        color = ink,
        fontSize = 12.5.sp,
        lineHeight = 18.sp,
        fontWeight = FontWeight.SemiBold,
        maxLines = 1,
    )
}

/** Point vert : actif. */
@Composable
fun Dot() = Box(Modifier.size(17.dp).background(palette.okSoft, CircleShape), Alignment.Center) {
    Box(Modifier.size(9.dp).background(palette.ok, CircleShape))
}

@Composable
fun Banner(ok: Boolean, content: @Composable RowScope.() -> Unit) = Row(
    Modifier.fillMaxWidth().background(if (ok) palette.okSoft else palette.warnSoft, RoundedCornerShape(16.dp))
        .padding(horizontal = 16.dp, vertical = 14.dp),
    Arrangement.spacedBy(12.dp),
    Alignment.CenterVertically,
    content,
)

@Composable
fun Empty(text: String, sub: String? = null, action: @Composable (() -> Unit)? = null) = Card(padding = PaddingValues(18.dp, 26.dp)) {
    Text(text, Modifier.fillMaxWidth(), color = palette.muted, textAlign = TextAlign.Center)
    if (sub != null) Small(sub, Modifier.fillMaxWidth(), align = TextAlign.Center)
    if (action != null) Box(Modifier.fillMaxWidth(), Alignment.Center) { action() }
}

// ---------- Boutons ----------

enum class Kind { Accent, Ink, Ghost, Danger, DangerFill }

@Composable
fun Btn(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    kind: Kind = Kind.Accent,
    icon: ImageVector? = null,
    small: Boolean = false,
    enabled: Boolean = true,
) {
    val p = palette
    val (bg, ink) = when (kind) {
        Kind.Accent -> p.accent to p.accentInk
        Kind.Ink -> p.ink to p.bg
        Kind.Ghost -> p.surface2 to p.ink
        Kind.Danger -> Color.Transparent to p.danger
        Kind.DangerFill -> p.danger to Color.White
    }
    Surface(
        onClick,
        modifier.alpha(if (enabled) 1f else .45f),
        enabled,
        RoundedCornerShape(if (small) 12.dp else 16.dp),
        bg,
        ink,
    ) {
        Row(
            Modifier.heightIn(min = if (small) 40.dp else 50.dp).padding(horizontal = if (small) 14.dp else 20.dp),
            Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            Alignment.CenterVertically,
        ) {
            icon?.let { Ico(it, 19.dp) }
            Text(text, fontSize = if (small) 14.5.sp else 16.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun BlockBtn(
    text: String,
    onClick: () -> Unit,
    kind: Kind = Kind.Accent,
    icon: ImageVector? = null,
    enabled: Boolean = true,
) = Btn(text, onClick, Modifier.fillMaxWidth(), kind, icon, enabled = enabled)

@Composable
fun IconBtn(icon: ImageVector, label: String, onClick: () -> Unit) =
    Surface(
        onClick,
        Modifier.size(44.dp).semantics { contentDescription = label },
        shape = CircleShape,
        color = palette.surface,
        contentColor = palette.ink,
        shadowElevation = 1.dp,
    ) { Box(contentAlignment = Alignment.Center) { Ico(icon) } }

/** Lien souligné. */
@Composable
fun Link(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color = LocalContentColor.current) = Text(
    text,
    modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = onClick).padding(6.dp),
    color = color,
    fontWeight = FontWeight.SemiBold,
    fontSize = 15.sp,
    textDecoration = TextDecoration.Underline,
    textAlign = TextAlign.Center,
)

// ---------- Champs ----------

@Composable
fun Field(
    value: String,
    onChange: (String) -> Unit,
    label: String? = null,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    max: Int = 254,
    password: Boolean = false,
    autofill: ContentType? = null,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
    actions: KeyboardActions = KeyboardActions.Default,
    style: TextStyle = TextStyle.Default,
    container: Color = palette.surface,
    ink: Color = palette.ink,
    hint: Color = palette.muted,
    trail: @Composable (() -> Unit)? = null,
) {
    val focus = remember { MutableInteractionSource() }
    val focused by focus.collectIsFocusedAsState()
    Column(modifier) {
        if (label != null) {
            Text(label, Modifier.padding(start = 4.dp, bottom = 6.dp), fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold)
        }
        BasicTextField(
            value,
            { if (it.length <= max) onChange(it) },
            Modifier.fillMaxWidth().semantics {
                contentDescription = label ?: placeholder
                autofill?.let { contentType = it }
            },
            textStyle = LocalTextStyle.current.merge(TextStyle(color = ink)).merge(style),
            keyboardOptions = keyboard,
            keyboardActions = actions,
            singleLine = true,
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            interactionSource = focus,
            cursorBrush = SolidColor(ink),
        ) { inner ->
            Row(
                Modifier.heightIn(min = 52.dp).background(container, FieldShape)
                    .border(BorderStroke(1.5.dp, if (focused) ink else palette.line), FieldShape)
                    .padding(start = 16.dp, end = if (trail == null) 16.dp else 5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.weight(1f), if (style.textAlign == TextAlign.Center) Alignment.Center else Alignment.CenterStart) {
                    if (value.isEmpty()) {
                        Text(placeholder, color = hint, maxLines = 1, overflow = TextOverflow.Ellipsis, style = LocalTextStyle.current.merge(style))
                    }
                    inner()
                }
                trail?.invoke()
            }
        }
    }
}

@Composable
fun <T> Segmented(options: List<Pair<T, String>>, selected: T, onSelect: (T) -> Unit) = Row(
    Modifier.fillMaxWidth().background(palette.surface2, RoundedCornerShape(15.dp)).padding(4.dp),
    Arrangement.spacedBy(4.dp),
) {
    options.forEach { (value, label) ->
        val on = value == selected
        Box(
            Modifier.weight(1f).heightIn(min = 42.dp)
                .then(if (on) Modifier.shadow(1.dp, RoundedCornerShape(12.dp)).background(palette.surface) else Modifier)
                .clip(RoundedCornerShape(12.dp))
                .selectable(on, role = Role.Tab) { onSelect(value) },
            Alignment.Center,
        ) {
            Text(label, color = if (on) palette.ink else palette.muted, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun Toggle(on: Boolean, label: String, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    val x by animateDpAsState(if (on) 23.dp else 3.dp, label = "interrupteur")
    Box(
        Modifier.size(50.dp, 30.dp).alpha(if (enabled) 1f else .5f).clip(CircleShape)
            .background(if (on) palette.ok else palette.line)
            .toggleable(on, enabled, role = Role.Switch, onValueChange = onChange)
            .semantics { contentDescription = label },
    ) {
        Box(Modifier.offset(x, 3.dp).size(24.dp).shadow(1.dp, CircleShape).background(Color.White))
    }
}

/** Bouton radio dessiné comme dans la PWA. */
@Composable
fun Radio(on: Boolean) = Box(
    Modifier.size(20.dp).border(2.dp, if (on) palette.ink else palette.muted, CircleShape),
    Alignment.Center,
) { if (on) Box(Modifier.size(10.dp).background(palette.ink, CircleShape)) }

@Composable
fun ErrorText(text: String?) {
    if (!text.isNullOrEmpty()) Text(text, color = palette.danger, fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium)
}

// ---------- Navigation basse ----------

class Tab<T>(val key: T, val label: String, val icon: ImageVector)

@Composable
fun <T> TabBar(tabs: List<Tab<T>>, selected: T, onSelect: (T) -> Unit) = Column(Modifier.fillMaxWidth().background(palette.bg)) {
    Spacer(Modifier.fillMaxWidth().height(1.dp).background(palette.line))
    Row(
        Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).padding(vertical = 6.dp),
        Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
    ) {
        tabs.forEach { tab ->
            val on = tab.key == selected
            val color = if (on) palette.ink else palette.muted
            Column(
                Modifier.widthIn(max = 120.dp).weight(1f).clip(RoundedCornerShape(14.dp))
                    .selectable(on, role = Role.Tab) { onSelect(tab.key) }.padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Ico(tab.icon, 24.dp, tint = color)
                Text(tab.label, color = color, fontSize = 11.5.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}
