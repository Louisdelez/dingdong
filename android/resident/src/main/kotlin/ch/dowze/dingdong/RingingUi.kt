package ch.dowze.dingdong

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventTimeoutCancellationException
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import ch.dowze.dingdong.core.Btn
import ch.dowze.dingdong.core.Field
import ch.dowze.dingdong.core.Ico
import ch.dowze.dingdong.core.Icons
import ch.dowze.dingdong.core.Kind
import ch.dowze.dingdong.core.Link
import ch.dowze.dingdong.core.Title
import ch.dowze.dingdong.core.ageMinutes
import ch.dowze.dingdong.core.palette
import ch.dowze.dingdong.core.relativeTime
import ch.dowze.dingdong.core.rememberHideKeyboard
import kotlinx.coroutines.delay
import kotlin.math.ceil

private val Ink = Color(0xFF141414)

/** Alerte plein écran : « On sonne ! ». */
@Composable
fun RingingScreen(model: ResidentModel, ringing: Ringing) {
    val ring = model.rings.firstOrNull { it.id == ringing.ring.id } ?: ringing.ring
    val accent = palette.accent
    val replyable = ring.canReply(model.replyWindow)
    BackHandler(onBack = model::dismissRinging)
    DarkSystemIcons()
    Box(
        Modifier.fillMaxSize().background(accent)
            .clickable(remember { MutableInteractionSource() }, null) {}
            .semantics { paneTitle = "On sonne" }
            .verticalScroll(rememberScrollState())
            .windowInsetsPadding(WindowInsets.safeDrawing),
        Alignment.Center,
    ) {
        androidx.compose.runtime.CompositionLocalProvider(androidx.compose.material3.LocalContentColor provides Ink) {
            Column(Modifier.padding(28.dp).widthIn(max = 460.dp).fillMaxWidth(), Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally) {
                if (!ring.photo) SwingingBell()
                Title(if (ring.at.ageMinutes() < 3) "On sonne !" else "On a sonné", size = 36)
                ring.message?.let { Text("« $it »", fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center) }
                if (ring.photo) Photo(model, ring.id, Modifier.heightIn(max = 300.dp).clip(RoundedCornerShape(20.dp)), ContentScale.Fit)
                if (ring.audio) VoiceButton(model, ring, big = true)
                if (ring.place.isNotEmpty()) Text(ring.place, textAlign = TextAlign.Center)
                Text(relativeTime(ring.at), fontSize = 14.sp)
                if (replyable) ReplyForm(model, ring, onAccent = true, onBusy = model::replying, onDone = model::dismissRinging)
                Link(if (replyable) "Fermer sans répondre" else "Fermer", model::dismissRinging, Modifier.alpha(.75f))
            }
        }
    }
}

/** Fond jaune : l'heure et la batterie restent lisibles, même en thème sombre. */
@Composable
private fun DarkSystemIcons() {
    val view = LocalView.current
    val window = (LocalContext.current as Activity).window
    DisposableEffect(Unit) {
        val bars = WindowCompat.getInsetsController(window, view)
        val status = bars.isAppearanceLightStatusBars
        val navigation = bars.isAppearanceLightNavigationBars
        bars.isAppearanceLightStatusBars = true
        bars.isAppearanceLightNavigationBars = true
        onDispose {
            bars.isAppearanceLightStatusBars = status
            bars.isAppearanceLightNavigationBars = navigation
        }
    }
}

@Composable
private fun SwingingBell() {
    val angle by rememberInfiniteTransition(label = "cloche").animateFloat(
        0f, 0f,
        infiniteRepeatable(keyframes {
            durationMillis = 1000
            0f at 0
            14f at 150
            -12f at 300
            8f at 450
            -5f at 600
            2f at 750
            0f at 1000
        }),
        label = "angle",
    )
    Ico(Icons.bell, 96.dp, Modifier.graphicsLayer { rotationZ = angle; transformOrigin = TransformOrigin(.5f, .08f) })
}

// ---------- Photo et message vocal du visiteur ----------

@Composable
fun Photo(model: ResidentModel, id: Long, modifier: Modifier, scale: ContentScale) {
    LaunchedEffect(id) { model.loadPhoto(id) }
    val image = model.photos[id]
    val open = modifier.clickable(onClickLabel = "Agrandir la photo") { model.photo = id }
    if (image != null) Image(image, "Photo du visiteur", open, contentScale = scale)
    else Box(modifier.size(96.dp, 76.dp).background(palette.surface2))
}

@Composable
fun PhotoView(model: ResidentModel, id: Long) {
    val close = { model.photo = null }
    BackHandler(onBack = close)
    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .94f)).clickable(onClickLabel = "Fermer la photo", onClick = close), Alignment.Center) {
        model.photos[id]?.let { Image(it, "Photo du visiteur", Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing), contentScale = ContentScale.Fit) }
    }
}

@Composable
fun VoiceButton(model: ResidentModel, ring: Ring, big: Boolean = false) {
    val voice = model.ringer.voice?.takeIf { it.ringId == ring.id }
    val bar = remember { Animatable(0f) }
    LaunchedEffect(voice) {
        bar.snapTo(0f)
        if (voice != null) bar.animateTo(1f, tween(voice.millis.coerceAtLeast(1), easing = LinearEasing))
    }
    val ink = if (big) Ink else palette.ink
    val disc = if (big) palette.accent else palette.bg
    Surface(
        onClick = { model.listen(ring) },
        modifier = Modifier.semantics { contentDescription = if (voice != null) "Arrêter le message vocal" else "Écouter le message vocal" },
        shape = CircleShape,
        color = if (big) Color.White.copy(alpha = .92f) else palette.surface2,
        contentColor = ink,
    ) {
        Row(
            Modifier.heightIn(min = if (big) 58.dp else 46.dp).padding(start = if (big) 7.dp else 6.dp, end = if (big) 20.dp else 14.dp),
            Arrangement.spacedBy(10.dp),
            Alignment.CenterVertically,
        ) {
            Box(Modifier.size(if (big) 44.dp else 34.dp).background(ink, CircleShape), Alignment.Center) {
                Ico(if (voice != null) Icons.stop else Icons.play, 18.dp, tint = disc)
            }
            Box(Modifier.width(if (big) 90.dp else 70.dp).height(4.dp).clip(CircleShape).background(ink.copy(alpha = .22f))) {
                Box(Modifier.fillMaxWidth(bar.value).fillMaxHeight().background(ink))
            }
            if (big) {
                val seconds = voice?.let { (it.millis / 1000f).let(Math::round).coerceAtLeast(1) }
                Text(if (seconds != null) "$seconds s" else "Écouter", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

// ---------- Réponse ----------

/** Réponse façon appel : je ne suis pas là, message vocal, j'arrive, ou quelques mots. */
@Composable
fun ReplyForm(model: ResidentModel, ring: Ring, onAccent: Boolean, onBusy: () -> Unit, onDone: () -> Unit) {
    var text by remember(ring.id) { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var unsent by remember(ring.id) { mutableStateOf<ByteArray?>(null) } // enregistré mais pas parti (réseau coupé)
    val hideKeyboard = rememberHideKeyboard()
    val send = { kind: String ->
        if (kind != Reply.MESSAGE || text.isNotBlank()) {
            hideKeyboard()
            onBusy()
            model.act({ busy = it }) {
                model.reply(ring, kind, if (kind == Reply.MESSAGE) text.trim() else "")
                onDone()
            }
        }
    }
    val sendVoice = { audio: ByteArray ->
        unsent = audio
        model.act({ busy = it }) {
            model.replyVoice(ring, audio)
            unsent = null
            onDone()
        }
    }
    Column(Modifier.widthIn(max = 360.dp).fillMaxWidth().padding(top = 10.dp), Arrangement.spacedBy(22.dp)) {
        val ink = if (onAccent) Ink else palette.ink
        Field(
            text, { text = it; onBusy() },
            placeholder = "Message personnalisé…",
            max = 80,
            keyboard = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
            actions = KeyboardActions(onSend = { send(Reply.MESSAGE) }),
            container = if (onAccent) Color.White.copy(alpha = .92f) else palette.surface,
            ink = ink,
            hint = if (onAccent) Color(0xFF6F6B63) else palette.muted,
            trail = {
                val ready = text.isNotBlank() && !busy
                Box(
                    Modifier.size(42.dp).alpha(if (ready) 1f else .25f).clip(RoundedCornerShape(12.dp)).background(ink)
                        .clickable(ready, "Envoyer le message", Role.Button) { send(Reply.MESSAGE) }
                        .semantics { contentDescription = "Envoyer le message" },
                    Alignment.Center,
                ) { Ico(Icons.send, 19.dp, tint = if (onAccent) palette.accent else palette.bg) }
            },
        )
        Row(Modifier.fillMaxWidth().alpha(if (busy) .5f else 1f)) {
            CallButton("Je ne suis pas là", Icons.close, Color(0xFFE5484D), Color.White, Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).clickable(!busy, role = Role.Button) { send(Reply.ABSENT) })
            SpeakButton(
                model,
                label = if (unsent != null && !busy) "Renvoyer" else "Message vocal",
                enabled = !busy,
                retry = unsent?.let { { sendVoice(it) } },
                onBusy = onBusy,
                onRecorded = sendVoice,
                modifier = Modifier.weight(1f),
            )
            CallButton("J'arrive", Icons.check, Color(0xFF1F9D55), Color.White, Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).clickable(!busy, role = Role.Button) { send(Reply.ARRIVING) })
        }
    }
}

@Composable
private fun CallButton(label: String, icon: ImageVector, color: Color, ink: Color, modifier: Modifier) = Column(
    modifier.padding(4.dp),
    Arrangement.spacedBy(8.dp),
    Alignment.CenterHorizontally,
) {
    Box(Modifier.size(74.dp).shadow(8.dp, CircleShape).background(color, CircleShape), Alignment.Center) { Ico(icon, 34.dp, tint = ink) }
    Text(label, fontSize = 14.5.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
}

private const val HOLD_MS = 450L

/** Un appui enregistre, avec Annuler et Envoyer ; ou on parle doigt appuyé, et le relâcher envoie. */
@Composable
private fun SpeakButton(
    model: ResidentModel,
    label: String,
    enabled: Boolean,
    retry: (() -> Unit)?,
    onBusy: () -> Unit,
    onRecorded: (ByteArray) -> Unit,
    modifier: Modifier,
) {
    val context = LocalContext.current
    val recorded by rememberUpdatedState(onRecorded)
    val start = { held: Boolean ->
        onBusy()
        model.startTalk(held).also { if (it) TalkResult.send = { audio -> recorded(audio) } }
    }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) start(false) else model.toast("Autorisez le micro pour l'utiliser ici.", true)
    }
    val allowed = { ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED }
    val tap by rememberUpdatedState {
        when {
            retry != null -> retry()
            allowed() -> { start(false); Unit }
            else -> { onBusy(); askMic.launch(Manifest.permission.RECORD_AUDIO) }
        }
    }
    val hold by rememberUpdatedState { retry == null && allowed() && start(true) }
    var place by remember { mutableStateOf<LayoutCoordinates?>(null) }
    CallButton(
        label, Icons.mic, Ink, palette.accent,
        modifier.clip(RoundedCornerShape(18.dp))
            .onGloballyPositioned { place = it }
            .semantics { role = Role.Button; onClick { tap(); true } }
            .pointerInput(enabled) {
                if (!enabled) return@pointerInput
                awaitEachGesture {
                    val down = awaitFirstDown()
                    val long = try {
                        val up = withTimeout(HOLD_MS) { waitForUpOrCancellation() }
                        if (up != null) { up.consume(); tap() }
                        false
                    } catch (_: PointerEventTimeoutCancellationException) {
                        true
                    }
                    if (!long) return@awaitEachGesture
                    if (!hold()) {
                        tap()
                        return@awaitEachGesture
                    }
                    var last = down.position
                    while (true) {
                        val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                        last = change.position
                        change.consume()
                        if (!change.pressed) break
                    }
                    release(model, (last - down.position).getDistance() > 40.dp.toPx(), place?.takeIf { it.isAttached }?.localToRoot(last))
                }
            },
    )
}

/** Où va le message une fois enregistré, et où se trouve le bouton Annuler. */
private object TalkResult {
    var send: (ByteArray) -> Unit = {}
    var cancel: Rect = Rect.Zero
}

private fun finish(model: ResidentModel) {
    model.finishTalk()?.let(TalkResult.send)
}

private fun release(model: ResidentModel, slid: Boolean, at: Offset?) {
    val talk = model.talk ?: return
    when {
        // Annuler demande un vrai glissement : le bouton peut être apparu juste sous le doigt immobile.
        slid && at != null && TalkResult.cancel.contains(at) -> model.cancelTalk()
        talk.recorder.seconds > .7f -> finish(model)
        else -> talk.held = false // trop court : on continue avec les boutons
    }
}

/** Enregistrement : compte à rebours de 15 s, puis envoi. */
@Composable
fun TalkScreen(model: ResidentModel, talk: Talk) {
    val p = palette
    val left = remember(talk) { Animatable(1f) }
    var seconds by remember(talk) { mutableStateOf(Recorder.MAX_SECONDS) }
    LaunchedEffect(talk) { left.animateTo(0f, tween(Recorder.MAX_SECONDS * 1000, easing = LinearEasing)) }
    LaunchedEffect(talk) {
        while (true) {
            val rest = Recorder.MAX_SECONDS - talk.recorder.seconds
            seconds = ceil(rest).toInt().coerceAtLeast(0)
            if (rest <= 0) return@LaunchedEffect finish(model)
            delay(100)
        }
    }
    BackHandler(onBack = model::cancelTalk)
    Column(
        Modifier.fillMaxSize().background(p.bg).clickable(remember { MutableInteractionSource() }, null) {}
            .semantics { paneTitle = "Message vocal" }
            .windowInsetsPadding(WindowInsets.safeDrawing).padding(24.dp),
        Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
        Alignment.CenterHorizontally,
    ) {
        Title("Votre réponse", size = 19)
        Box(Modifier.padding(top = 14.dp).size(168.dp), Alignment.Center) {
            Canvas(Modifier.fillMaxSize().padding(8.dp)) {
                val stroke = Stroke(10.dp.toPx(), cap = StrokeCap.Round)
                drawCircle(p.line, style = stroke)
                drawArc(p.danger, -90f, 360f * left.value, false, style = stroke)
            }
            Ico(Icons.mic, 62.dp, tint = p.danger)
        }
        Text("$seconds s", fontSize = 34.sp, lineHeight = 40.sp, fontWeight = FontWeight.Bold)
        if (talk.held) Text("Relâchez pour envoyer", color = p.muted)
        Row(Modifier.padding(top = 22.dp).widthIn(max = 360.dp).fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
            Btn("Annuler", model::cancelTalk, Modifier.weight(1f).onGloballyPositioned { TalkResult.cancel = it.boundsInRoot() }, Kind.Ghost)
            if (!talk.held) Btn("Envoyer", { finish(model) }, Modifier.weight(1f), icon = Icons.send)
        }
    }
}
