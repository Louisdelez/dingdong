package ch.dowze.dingdong.core

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Fenêtre glissée depuis le bas. Son contenu reçoit de quoi la fermer. */
class Sheet(val title: String, val content: @Composable ColumnScope.(close: () -> Unit) -> Unit)

class Notice(val text: String, val error: Boolean)

enum class Stage { Loading, SignedOut, Ready, Offline }

/** Ce que les deux apps ont en commun : session, erreurs, messages et fenêtres. */
abstract class Shell(app: Application, val api: Api) : AndroidViewModel(app) {
    var stage by mutableStateOf(Stage.Loading)
    var notice by mutableStateOf<Notice?>(null)
        private set
    var sheet by mutableStateOf<Sheet?>(null)
    var offlineMessage by mutableStateOf("")
        private set
    protected val context: Context get() = getApplication()

    /** Charge tout ce dont l'app a besoin après la connexion. */
    protected abstract suspend fun load()

    /** Oublie les données du compte. */
    protected abstract fun forgetAccount()

    fun toast(text: String, error: Boolean = false) {
        notice = Notice(text, error)
    }

    fun dismissNotice(n: Notice) {
        if (notice === n) notice = null
    }

    private var starting: Job? = null

    fun start() {
        if (!api.signedIn) {
            stage = Stage.SignedOut
            return
        }
        stage = Stage.Loading
        starting?.cancel()
        starting = viewModelScope.launch {
            // Sans réseau ou serveur indisponible (téléphone qui vient de démarrer, Wi-Fi pas encore
            // connecté…) : on réessaie seul toutes les 5 s, l'app ne reste pas bloquée sur l'erreur.
            while (true) {
                try {
                    load()
                    stage = Stage.Ready
                    return@launch
                } catch (e: ApiException) {
                    if (expired(e)) return@launch signedOut()
                    offlineMessage = e.message.orEmpty()
                    stage = Stage.Offline
                }
                delay(5_000)
                if (stage != Stage.Offline) return@launch
            }
        }
    }

    private fun expired(e: ApiException) = e.status == 401 || e.status == 403

    fun signedOut() {
        api.forgetSession()
        sheet = null
        stage = Stage.SignedOut
        forgetAccount()
    }

    /** Action de l'utilisateur : l'erreur éventuelle s'affiche, une session expirée ramène à la connexion. */
    fun act(busy: (Boolean) -> Unit = {}, block: suspend () -> Unit) {
        viewModelScope.launch {
            busy(true)
            try {
                block()
            } catch (e: ApiException) {
                if (expired(e)) signedOut() else toast(e.message.orEmpty(), true)
            } catch (e: CancellationException) {
                throw e
            } finally {
                busy(false)
            }
        }
    }

    suspend fun authenticate(path: String, vararg fields: Pair<String, Any?>) {
        api.send("POST", path, *fields)
        load()
        stage = Stage.Ready
    }

    fun confirm(title: String, text: String, ok: String, danger: Boolean = false, action: suspend () -> Unit) {
        sheet = Sheet(title) { close ->
            Text(text, color = palette.muted)
            BlockBtn(ok, { close(); act { action() } }, if (danger) Kind.DangerFill else Kind.Accent)
            BlockBtn("Annuler", close, Kind.Ghost)
        }
    }
}

fun Context.openUrl(url: String) {
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}

/** Cadre de l'app : contenu, fenêtre du bas, puis message bref par-dessus. */
@Composable
fun ShellFrame(shell: Shell, signedOut: @Composable () -> Unit, overlay: @Composable () -> Unit = {}, ready: @Composable () -> Unit) {
    DingDongTheme {
        Box(Modifier.fillMaxSize().background(palette.bg)) {
            when (shell.stage) {
                Stage.Loading -> {}
                Stage.SignedOut -> signedOut()
                Stage.Ready -> ready()
                Stage.Offline -> Box(Modifier.fillMaxSize().padding(20.dp), Alignment.Center) {
                    Empty(shell.offlineMessage) { Btn("Réessayer", shell::start, kind = Kind.Ghost, small = true) }
                }
            }
            SheetHost(shell)
            overlay()
            NoticeHost(shell)
        }
    }
}

@Composable
private fun SheetHost(shell: Shell) {
    val wanted = shell.sheet
    var shown by remember { mutableStateOf<Sheet?>(null) }
    val visible = remember { MutableTransitionState(false) }
    if (wanted != null) shown = wanted
    visible.targetState = wanted != null
    val sheet = shown ?: return
    if (wanted == null && visible.isIdle && !visible.currentState) {
        shown = null
        return
    }
    val close = { if (shell.sheet === sheet) shell.sheet = null }
    BackHandler(wanted != null, close)
    AnimatedVisibility(visible, enter = fadeIn(), exit = fadeOut()) {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .38f)).pointerInput(sheet) { detectTapGestures { close() } })
    }
    Box(Modifier.fillMaxSize().statusBarsPadding().imePadding(), Alignment.BottomCenter) {
        AnimatedVisibility(visible, enter = slideInVertically { it }, exit = slideOutVertically { it }) {
            Column(
                Modifier.widthIn(max = 560.dp).fillMaxWidth()
                    .background(palette.bg, RoundedCornerShape(26.dp, 26.dp))
                    .pointerInput(Unit) { detectTapGestures {} }
                    .semantics { paneTitle = sheet.title }
                    .verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(start = 20.dp, top = 10.dp, end = 20.dp, bottom = 24.dp),
                Arrangement.spacedBy(12.dp),
            ) {
                Box(Modifier.size(38.dp, 5.dp).background(palette.line, CircleShape).align(Alignment.CenterHorizontally))
                Title(sheet.title, size = 20)
                sheet.content(this, close)
            }
        }
    }
}

@Composable
private fun NoticeHost(shell: Shell) {
    val notice = shell.notice ?: return
    LaunchedEffect(notice) {
        delay(3200)
        shell.dismissNotice(notice)
    }
    Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(horizontal = 20.dp, vertical = 14.dp), Alignment.TopCenter) {
        Text(
            notice.text,
            Modifier.background(if (notice.error) palette.danger else palette.ink, RoundedCornerShape(14.dp))
                .clickable { shell.dismissNotice(notice) }
                .semantics { liveRegion = LiveRegionMode.Polite }
                .padding(horizontal = 18.dp, vertical = 12.dp),
            color = if (notice.error) Color.White else palette.bg,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

/** Retire le clavier quand une action part. */
@Composable
fun rememberHideKeyboard(): () -> Unit {
    val focus = LocalFocusManager.current
    return { focus.clearFocus() }
}
