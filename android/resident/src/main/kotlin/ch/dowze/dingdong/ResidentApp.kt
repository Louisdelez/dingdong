package ch.dowze.dingdong

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ch.dowze.dingdong.core.AccountSection
import ch.dowze.dingdong.core.AuthScreen
import ch.dowze.dingdong.core.Avatar
import ch.dowze.dingdong.core.Banner
import ch.dowze.dingdong.core.BlockBtn
import ch.dowze.dingdong.core.Brand
import ch.dowze.dingdong.core.Btn
import ch.dowze.dingdong.core.Card
import ch.dowze.dingdong.core.Dot
import ch.dowze.dingdong.core.Empty
import ch.dowze.dingdong.core.Field
import ch.dowze.dingdong.core.Ico
import ch.dowze.dingdong.core.IconBtn
import ch.dowze.dingdong.core.Icons
import ch.dowze.dingdong.core.Item
import ch.dowze.dingdong.core.Kind
import ch.dowze.dingdong.core.Link
import ch.dowze.dingdong.core.Page
import ch.dowze.dingdong.core.ProfileSection
import ch.dowze.dingdong.core.Radio
import ch.dowze.dingdong.core.Rows
import ch.dowze.dingdong.core.Section
import ch.dowze.dingdong.core.Sheet
import ch.dowze.dingdong.core.ShellFrame
import ch.dowze.dingdong.core.Small
import ch.dowze.dingdong.core.Stage
import ch.dowze.dingdong.core.Tab
import ch.dowze.dingdong.core.TabBar
import ch.dowze.dingdong.core.Title
import ch.dowze.dingdong.core.Toggle
import ch.dowze.dingdong.core.TopBar
import ch.dowze.dingdong.core.dayLabel
import ch.dowze.dingdong.core.hour
import ch.dowze.dingdong.core.openUrl
import ch.dowze.dingdong.core.palette
import ch.dowze.dingdong.core.relativeTime

@Composable
fun ResidentApp(model: ResidentModel) = ShellFrame(
    model,
    signedOut = { SignedOut(model) },
    overlay = {
        model.ringing?.let { RingingScreen(model, it) }
        model.photo?.let { PhotoView(model, it) }
        model.talk?.let { TalkScreen(model, it) }
    },
) {
    val invite = model.invite
    LaunchedEffect(invite) {
        if (invite != null && model.stage == Stage.Ready) {
            model.invite = null
            model.sheet = Sheet("Activer votre sonnette") { AcceptInvite(model, invite, it) }
        }
    }
    BackHandler(model.screen != Screen.Home) { model.screen = Screen.Home }
    Column(Modifier.fillMaxSize()) {
        // La barre d'onglets occupe déjà la marge du bas.
        Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.navigationBars)) {
            when (model.screen) {
                Screen.Home -> Home(model)
                Screen.History -> History(model)
                Screen.Settings -> SettingsPage(model)
            }
        }
        TabBar(
            listOf(Tab(Screen.Home, "Accueil", Icons.bellLine), Tab(Screen.History, "Historique", Icons.clock), Tab(Screen.Settings, "Réglages", Icons.gear)),
            model.screen,
        ) { model.ringer.stop(); model.screen = it }
    }
}

// ---------- Connexion ----------

@Composable
private fun SignedOut(model: ResidentModel) {
    val context = LocalContext.current
    val invite = model.invite
    AuthScreen(
        model, "/api", "La sonnette qui sonne dans votre poche.", Icons.bell, palette.accent, palette.accentInk,
        startWithSignup = invite != null,
        banner = invite?.let {
            {
                Banner(ok = true) {
                    Column {
                        Text("Invitation : ${it.building}", fontWeight = FontWeight.Bold)
                        Small(listOfNotNull(it.unit, "Créez votre compte ou connectez-vous pour activer votre sonnette.").joinToString(" · "))
                    }
                }
            }
        },
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Small("Vous gérez une maison ou un immeuble ?")
            Link("DingDong Admin", { context.openUrl("${model.api.server}/admin/telecharger") })
        }
    }
}

// ---------- Invitation ----------

@Composable
private fun ColumnScope.AcceptInvite(model: ResidentModel, invite: Invite, close: () -> Unit) {
    var busy by remember { mutableStateOf(false) }
    Text(listOfNotNull(invite.building, invite.address, invite.unit).joinToString("\n"), color = palette.muted)
    Small("Les visiteurs verront « ${model.user?.fullName.orEmpty()} » sur la page de la sonnette.")
    BlockBtn("Activer", { model.act({ busy = it }) { model.acceptInvite(invite); close() } }, enabled = !busy)
    BlockBtn("Plus tard", close, Kind.Ghost)
}

private fun joinSheet(model: ResidentModel) = Sheet("Rejoindre une sonnette") { close ->
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val next = { if (code.isNotBlank()) model.act({ busy = it }) { model.findInvite(code.trim()) } }
    Text("Saisissez le code reçu de votre gestionnaire.", color = palette.muted)
    Field(
        code, { code = it.uppercase() },
        placeholder = "XXXX-XXXX",
        max = 9,
        keyboard = KeyboardOptions(KeyboardCapitalization.Characters, autoCorrectEnabled = false, imeAction = ImeAction.Go),
        actions = KeyboardActions(onGo = { next() }),
        style = TextStyle(letterSpacing = 2.4.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center),
    )
    BlockBtn("Continuer", next, enabled = !busy && code.isNotBlank())
}

// ---------- Notifications ----------

/** Demande l'autorisation d'Android si besoin, puis abonne ce téléphone. */
@Composable
private fun rememberEnablePush(model: ResidentModel, busy: (Boolean) -> Unit): () -> Unit {
    val context = LocalContext.current
    val enable = { model.act(busy) { model.enablePush() } }
    val openSettings = {
        context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        // Refusée pour de bon : Android ne repose plus la question, il faut passer par ses réglages.
        if (granted) enable()
        else if (Build.VERSION.SDK_INT >= 33 && !(context as Activity).shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) openSettings()
    }
    return {
        when {
            Notifications.enabled(context) -> enable()
            Build.VERSION.SDK_INT >= 33 -> ask.launch(Manifest.permission.POST_NOTIFICATIONS)
            else -> openSettings()
        }
    }
}

@Composable
private fun PushCard(model: ResidentModel) {
    var busy by remember { mutableStateOf(false) }
    val enable = rememberEnablePush(model) { busy = it }
    when (model.push) {
        PushState.On -> Card(padding = PaddingValues(18.dp, 14.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Dot()
                Text("Notifications actives", Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                Btn("Tester", { model.act({ busy = it }) { model.testPush() } }, kind = Kind.Ghost, small = true, enabled = !busy)
            }
        }
        PushState.Unsupported -> Card {
            Text("Notifications indisponibles", fontWeight = FontWeight.SemiBold)
            Small("Ce téléphone n'a pas les services Google.")
        }
        else -> Card {
            Column {
                Text(if (model.push == PushState.Denied) "Notifications bloquées" else "Activez les notifications", fontWeight = FontWeight.SemiBold)
                Small("C'est ainsi que vous saurez qu'on sonne.")
            }
            BlockBtn("Activer", enable, icon = Icons.bellLine, enabled = !busy)
        }
    }
}

// ---------- Accueil ----------

@Composable
private fun Home(model: ResidentModel) = Page {
    val many = model.doorbells.size > 1
    Box(Modifier.padding(bottom = 24.dp)) { Brand() }
    Title("Bonjour ${model.user?.firstName.orEmpty()}", size = 30)
    Section { PushCard(model) }
    Section("Mes sonnettes", { Link("Ajouter un code", { model.sheet = joinSheet(model) }) }) {
        if (model.doorbells.isEmpty()) {
            Empty("Aucune sonnette pour l'instant.", "Saisissez le code envoyé par votre gestionnaire.") {
                Btn("Saisir un code", { model.sheet = joinSheet(model) }, kind = Kind.Ghost, icon = Icons.key, small = true)
            }
        } else {
            Rows(model.doorbells) { d ->
                Item(
                    d.building, listOfNotNull(d.label, d.unit).joinToString(" · "), { model.sheet = doorbellSheet(model, d) },
                    chevron = true,
                    lead = { Avatar(true) { Ico(Icons.bell, 24.dp) } },
                )
            }
        }
    }
    Section("Derniers coups de sonnette", { if (model.rings.isNotEmpty()) Link("Tout voir", { model.screen = Screen.History }) }) {
        if (model.rings.isEmpty()) Empty("Personne n'a encore sonné.") else Rows(model.rings.take(3)) { RingRow(model, it, many, relative = true) }
    }
}

private fun doorbellSheet(model: ResidentModel, d: Doorbell) = Sheet(d.building) { close ->
    val context = LocalContext.current
    d.address?.let { Text(it, color = palette.muted) }
    Rows(listOfNotNull("Nom affiché aux visiteurs" to d.label, d.unit?.let { "Logement" to it })) { (what, value) ->
        Column(Modifier.padding(16.dp, 12.dp)) {
            Small(what)
            Text(value, fontWeight = FontWeight.SemiBold)
        }
    }
    BlockBtn("Voir la page visiteur", { context.openUrl("${model.api.server}/b/${d.slug}") }, Kind.Ghost, Icons.eye)
    BlockBtn("Quitter cette sonnette", {
        close()
        model.confirm("Quitter cette sonnette ?", "Vous ne recevrez plus les coups de sonnette de cette adresse.", "Quitter", danger = true) { model.leave(d) }
    }, Kind.Danger)
}

// ---------- Historique ----------

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RingRow(model: ResidentModel, ring: Ring, many: Boolean, relative: Boolean) = Row(
    Modifier.fillMaxWidth().padding(16.dp, 14.dp),
    Arrangement.spacedBy(14.dp),
) {
    if (!relative) Text(hour(ring.at), fontWeight = FontWeight.Bold)
    Column(Modifier.weight(1f)) {
        Text(ring.message?.let { "« $it »" } ?: "Quelqu'un a sonné", fontWeight = FontWeight.SemiBold)
        val sub = listOfNotNull(if (relative) relativeTime(ring.at) else null, if (many) ring.place else null).joinToString(" · ")
        if (sub.isNotEmpty()) Small(sub)
        if (ring.photo || ring.audio) {
            FlowRow(Modifier.padding(top = 8.dp), Arrangement.spacedBy(10.dp), Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                if (ring.photo) Photo(model, ring.id, Modifier.height(76.dp).widthIn(max = 130.dp).clip(RoundedCornerShape(12.dp)), ContentScale.Crop)
                if (ring.audio) VoiceButton(model, ring)
            }
        }
        ring.reply?.let { r ->
            val color = when (r.kind) {
                Reply.ARRIVING -> palette.ok
                Reply.ABSENT -> palette.danger
                else -> palette.muted
            }
            Row(Modifier.padding(top = 6.dp), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
                Ico(Icons.reply, 15.dp, tint = color)
                Text("Vous : ${r.text}", color = color, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
    if (ring.canReply(model.replyWindow)) {
        Btn("Répondre", { model.sheet = replySheet(model, ring) }, Modifier.align(Alignment.CenterVertically), Kind.Ghost, small = true)
    }
}

private fun replySheet(model: ResidentModel, ring: Ring) = Sheet("Répondre au visiteur") { close ->
    Small(listOfNotNull(ring.message?.let { "« $it »" }, relativeTime(ring.at)).joinToString(" · "))
    if (ring.photo) Photo(model, ring.id, Modifier.height(120.dp).clip(RoundedCornerShape(12.dp)), ContentScale.Fit)
    if (ring.audio) VoiceButton(model, ring)
    Box(Modifier.fillMaxWidth(), Alignment.Center) {
        ReplyForm(model, ring, onAccent = false, onBusy = {}, onDone = close)
    }
}

@Composable
private fun History(model: ResidentModel) {
    val many = model.doorbells.size > 1
    val days = remember(model.rings) { model.rings.groupBy { dayLabel(it.at) }.toList() }
    var busy by remember { mutableStateOf(false) }
    LazyColumn(
        Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing),
        contentPadding = PaddingValues(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item { Box(Modifier.widthIn(max = 520.dp)) { TopBar("Historique") } }
        if (days.isEmpty()) item { Empty("Personne n'a encore sonné.") }
        items(days, { it.first }) { (day, rings) ->
            Column(Modifier.widthIn(max = 520.dp).padding(bottom = 24.dp)) {
                Text("$day · ${rings.size}", Modifier.padding(start = 4.dp, bottom = 8.dp), fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Rows(rings) { RingRow(model, it, many, relative = false) }
            }
        }
        if (model.hasMore) {
            item { Box(Modifier.widthIn(max = 520.dp)) { BlockBtn("Afficher plus", { model.act({ busy = it }) { model.loadMore() } }, Kind.Ghost, enabled = !busy) } }
        }
    }
}

// ---------- Réglages ----------

@Composable
private fun SettingsPage(model: ResidentModel) = Page {
    val user = model.user ?: return@Page
    TopBar("Réglages")
    ProfileSection(model, user, model::saveProfile)
    Section("Sonnerie") {
        Rows(Sound.entries) { s ->
            val on = user.sound == s.key
            Row(
                Modifier.fillMaxWidth().selectable(on, role = Role.RadioButton) {
                    model.ringer.preview(s)
                    if (!on) model.act { model.chooseSound(s) }
                }.padding(16.dp, 12.dp),
                Arrangement.spacedBy(14.dp),
                Alignment.CenterVertically,
            ) {
                Radio(on)
                Column(Modifier.weight(1f)) {
                    Text(s.title, fontWeight = FontWeight.SemiBold)
                    Small(s.about)
                }
                Box(Modifier.clip(RoundedCornerShape(99.dp)).clickable(onClickLabel = "Écouter ${s.title}") { model.ringer.preview(s) }.padding(11.dp)) {
                    Ico(Icons.play, 18.dp)
                }
            }
        }
    }
    Section("Cet appareil") {
        var busy by remember { mutableStateOf(false) }
        val enable = rememberEnablePush(model) { busy = it }
        val on = model.push == PushState.On
        Rows(listOfNotNull("toggle", if (on) "test" else null)) { row ->
            if (row == "test") {
                Item("Envoyer une notification de test", onClick = { model.act { model.testPush() } }, chevron = true)
            } else {
                Item(
                    "Notifications",
                    when (model.push) {
                        PushState.On -> "Actives"
                        PushState.Off -> "Désactivées"
                        PushState.Denied -> "Bloquées dans les réglages du téléphone"
                        PushState.Unsupported -> "Ce téléphone n'a pas les services Google"
                    },
                    trail = {
                        if (model.push != PushState.Unsupported) {
                            Toggle(on, "Notifications", !busy) { if (it) enable() else model.act({ b -> busy = b }) { model.disablePush() } }
                        }
                    },
                )
            }
        }
    }
    AccountSection(
        model,
        "Vos sonnettes${if (user.manager) ", ainsi que vos bâtiments dans DingDong Admin," else ""} seront définitivement supprimées. Cette action est irréversible.",
        model::logout,
        model::deleteAccount,
    )
}
