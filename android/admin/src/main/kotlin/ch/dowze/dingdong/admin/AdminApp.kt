package ch.dowze.dingdong.admin

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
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
import ch.dowze.dingdong.core.Btn
import ch.dowze.dingdong.core.Card
import ch.dowze.dingdong.core.Chip
import ch.dowze.dingdong.core.Dot
import ch.dowze.dingdong.core.Empty
import ch.dowze.dingdong.core.Field
import ch.dowze.dingdong.core.Ico
import ch.dowze.dingdong.core.IconBtn
import ch.dowze.dingdong.core.Icons
import ch.dowze.dingdong.core.Initials
import ch.dowze.dingdong.core.Item
import ch.dowze.dingdong.core.Kind
import ch.dowze.dingdong.core.Link
import ch.dowze.dingdong.core.Page
import ch.dowze.dingdong.core.ProfileSection
import ch.dowze.dingdong.core.Rows
import ch.dowze.dingdong.core.Section
import ch.dowze.dingdong.core.Sheet
import ch.dowze.dingdong.core.ShellFrame
import ch.dowze.dingdong.core.Small
import ch.dowze.dingdong.core.Tab
import ch.dowze.dingdong.core.TabBar
import ch.dowze.dingdong.core.Tone
import ch.dowze.dingdong.core.TopBar
import ch.dowze.dingdong.core.dayMonth
import ch.dowze.dingdong.core.inviteCode
import ch.dowze.dingdong.core.openUrl
import ch.dowze.dingdong.core.palette
import ch.dowze.dingdong.core.rememberHideKeyboard

private val Words = KeyboardOptions(KeyboardCapitalization.Words, imeAction = ImeAction.Next)
private val LastWords = Words.copy(imeAction = ImeAction.Done)

@Composable
fun AdminApp(model: AdminModel) = ShellFrame(model, signedOut = { SignedOut(model) }) {
    BackHandler(model.screen != Screen.Buildings || model.opened != null) {
        if (model.screen != Screen.Buildings) model.screen = Screen.Buildings else model.back()
    }
    val tabs = !model.printing || model.screen == Screen.Settings
    Column(Modifier.fillMaxSize()) {
        // La barre d'onglets occupe déjà la marge du bas.
        Box(Modifier.weight(1f).then(if (tabs) Modifier.consumeWindowInsets(WindowInsets.navigationBars) else Modifier)) {
            when {
                model.screen == Screen.Settings -> SettingsPage(model)
                model.printing -> PrintPage(model)
                model.opened != null -> BuildingPage(model)
                else -> Buildings(model)
            }
        }
        if (tabs) {
            TabBar(listOf(Tab(Screen.Buildings, "Immeubles", Icons.building), Tab(Screen.Settings, "Réglages", Icons.gear)), model.screen) {
                if (it == Screen.Buildings && model.screen == it && model.opened != null) model.back()
                model.screen = it
            }
        }
    }
}

// ---------- Connexion ----------

@Composable
private fun SignedOut(model: AdminModel) {
    val context = LocalContext.current
    AuthScreen(
        model, "/api/admin", "Gérez vos immeubles, vos sonnettes et vos résidents.", Icons.building, Color(0xFF17171A), palette.accent,
        badge = {
            Text(
                "Admin",
                Modifier.background(palette.accent, RoundedCornerShape(10.dp)).padding(horizontal = 9.dp, vertical = 2.dp),
                color = palette.accentInk,
                fontSize = 17.sp,
                fontWeight = FontWeight.Bold,
            )
        },
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Small("Pour recevoir les coups de sonnette :")
            Link("App DingDong", { context.openUrl("${model.api.server}/app/telecharger") })
        }
    }
}

// ---------- Immeubles ----------

@Composable
private fun Buildings(model: AdminModel) = Page {
    val create = { model.sheet = newBuildingSheet(model) }
    TopBar("Immeubles") { IconBtn(Icons.plus, "Nouveau bâtiment", create) }
    if (model.buildings.isEmpty()) {
        Empty("Créez votre premier bâtiment : une maison ou un immeuble.") { Btn("Nouveau bâtiment", create, icon = Icons.plus) }
    } else {
        Rows(model.buildings) { b ->
            Item(
                b.name, b.address ?: "Sans adresse", { model.open(b) },
                chevron = true,
                lead = { Avatar(false) { Ico(Icons.building, 22.dp) } },
                trail = { Chip("${b.active}/${b.doorbells}", if (b.doorbells > 0 && b.active == b.doorbells) Tone.Ok else Tone.Neutral) },
            )
        }
    }
}

private fun newBuildingSheet(model: AdminModel) = Sheet("Nouveau bâtiment") { close ->
    var home by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val hideKeyboard = rememberHideKeyboard()
    val homeName = "Maison ${model.user?.lastName.orEmpty()}".trim()
    Row(Modifier.height(IntrinsicSize.Max).fillMaxWidth(), Arrangement.spacedBy(10.dp)) {
        Choice("Immeuble", "Plusieurs logements. J'invite les résidents.", !home, Modifier.weight(1f)) { home = false }
        Choice("Maison", "Une seule sonnette : la mienne.", home, Modifier.weight(1f)) { home = true }
    }
    Field(name, { name = it }, "Nom", placeholder = if (home) "Ex. $homeName" else "Ex. Résidence des Tilleuls", max = 60, keyboard = Words)
    Field(address, { address = it }, "Adresse (facultatif)", max = 120, keyboard = LastWords)
    BlockBtn("Créer", {
        hideKeyboard()
        model.act({ busy = it }) {
            model.createBuilding(name.trim().ifEmpty { if (home) homeName else "" }, address, home)
            close()
        }
    }, enabled = !busy)
}

@Composable
private fun Choice(title: String, text: String, on: Boolean, modifier: Modifier, select: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier.fillMaxHeight().clip(shape).background(palette.surface)
            .border(2.dp, if (on) palette.accent else palette.line, shape)
            .selectable(on, role = Role.RadioButton, onClick = select).padding(14.dp),
    ) {
        Text(title, fontWeight = FontWeight.Bold)
        Small(text)
    }
}

@Composable
private fun BuildingPage(model: AdminModel) = Page {
    val context = LocalContext.current
    val detail = model.detail
    val b = detail?.building
    TopBar(b?.name ?: model.opened?.name.orEmpty(), model::back) {
        if (b != null) IconBtn(Icons.edit, "Modifier") { model.sheet = editBuildingSheet(model, b) }
    }
    if (b == null) return@Page
    b.address?.let { Text(it, Modifier.offset(y = (-8).dp).padding(bottom = 10.dp), color = palette.muted) }
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Btn("Affiche QR", { model.openPrint(b) }, Modifier.weight(1f), icon = Icons.print)
        Btn("Aperçu", { context.openUrl("${model.api.server}/b/${b.slug}") }, Modifier.weight(1f), Kind.Ghost, Icons.eye)
    }
    Section("Sonnettes · ${detail.doorbells.size}", { Btn("Ajouter", { model.sheet = addDoorbellSheet(model, b) }, kind = Kind.Ghost, icon = Icons.plus, small = true) }) {
        if (detail.doorbells.isEmpty()) {
            Empty("Ajoutez une sonnette par logement, puis invitez chaque résident.")
        } else {
            Rows(detail.doorbells) { d ->
                Item(
                    d.title,
                    if (d.active) d.unit.ifEmpty { d.email.orEmpty() } else listOfNotNull("En attente", d.code?.let(::inviteCode)).joinToString(" · "),
                    { model.sheet = doorbellSheet(model, d) },
                    lead = { Avatar(d.active) { Initials(d.title) } },
                    trail = {
                        when {
                            !d.active -> Chip("Invitation")
                            d.devices == 0 -> Chip("Notif. off", Tone.Warn)
                            else -> Chip("Active", Tone.Ok)
                        }
                    },
                )
            }
        }
    }
    Section {
        Rows(listOf(b)) {
            Item(
                "Sonner sur place uniquement",
                if (b.geo) "Activé · ${radius(b.radius)} autour du bâtiment" else "Désactivé",
                { model.sheet = locationSheet(model, b) },
                chevron = true,
                lead = { Avatar(b.geo) { Ico(Icons.pin, 22.dp) } },
            )
        }
    }
}

private fun editBuildingSheet(model: AdminModel, b: Building) = Sheet("Modifier le bâtiment") { close ->
    var name by remember { mutableStateOf(b.name) }
    var address by remember { mutableStateOf(b.address.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    val hideKeyboard = rememberHideKeyboard()
    Field(name, { name = it }, "Nom", max = 60, keyboard = Words)
    Field(address, { address = it }, "Adresse", max = 120, keyboard = LastWords)
    BlockBtn("Enregistrer", { hideKeyboard(); model.act({ busy = it }) { model.editBuilding(b.id, name, address); close() } }, enabled = !busy)
    BlockBtn("Supprimer ce bâtiment", {
        model.confirm("Supprimer ce bâtiment ?", "Toutes ses sonnettes seront supprimées et l'affiche QR ne fonctionnera plus.", "Supprimer", danger = true) { model.deleteBuilding(b.id) }
    }, Kind.Danger)
}

// ---------- Sonnettes ----------

private fun addDoorbellSheet(model: AdminModel, b: Building) = Sheet("Nouvelle sonnette") { _ ->
    var unit by remember { mutableStateOf("") }
    var label by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val hideKeyboard = rememberHideKeyboard()
    Small("Une sonnette par logement. Le nom du résident s'affichera automatiquement quand il aura activé son invitation.")
    Field(unit, { unit = it }, "Logement (facultatif)", placeholder = "Ex. 2e étage gauche", max = 40, keyboard = Words.copy(capitalization = KeyboardCapitalization.Sentences))
    Field(label, { label = it }, "Nom du résident (facultatif)", placeholder = "Ex. Marie Dupont", max = 60, keyboard = LastWords)
    BlockBtn("Créer et inviter", {
        hideKeyboard()
        model.act({ busy = it }) { model.sheet = model.addDoorbell(b.id, unit, label)?.let { doorbellSheet(model, it) } }
    }, enabled = !busy)
}

private fun editDoorbellSheet(model: AdminModel, d: Doorbell) = Sheet("Modifier la sonnette") { close ->
    var label by remember { mutableStateOf(d.label) }
    var unit by remember { mutableStateOf(d.unit) }
    var busy by remember { mutableStateOf(false) }
    val hideKeyboard = rememberHideKeyboard()
    Field(label, { label = it }, "Nom affiché", max = 60, keyboard = Words)
    Field(unit, { unit = it }, "Logement", placeholder = "Ex. 2e étage gauche", max = 40, keyboard = LastWords.copy(capitalization = KeyboardCapitalization.Sentences))
    BlockBtn("Enregistrer", { hideKeyboard(); model.act({ busy = it }) { model.editDoorbell(d.id, label, unit); close() } }, enabled = !busy)
}

private fun doorbellSheet(model: AdminModel, d: Doorbell): Sheet = Sheet(d.title) { _ ->
    if (d.label.isNotEmpty() && d.unit.isNotEmpty()) Text(d.unit, color = palette.muted)
    if (d.active) Resident(d) else Invitation(model, d)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Btn("Modifier", { model.sheet = editDoorbellSheet(model, d) }, Modifier.weight(1f), Kind.Ghost, Icons.edit, small = true)
        if (d.active) {
            Btn("Retirer le résident", {
                model.confirm(
                    "Retirer le résident ?",
                    "${d.resident ?: d.title} ne recevra plus les coups de sonnette. Un nouveau code d'invitation sera créé.",
                    "Retirer",
                    danger = true,
                ) { model.doorbellAction(d.id, "unlink") }
            }, Modifier.weight(1f), Kind.Ghost, small = true)
        }
    }
    BlockBtn("Supprimer la sonnette", {
        model.confirm("Supprimer la sonnette ?", "Elle disparaîtra de la page visiteur.", "Supprimer", danger = true) { model.deleteDoorbell(d.id) }
    }, Kind.Danger)
}

@Composable
private fun ColumnScope.Resident(d: Doorbell) {
    Rows(listOf(d)) { Item(d.resident ?: d.title, d.email, lead = { Avatar(true) { Initials(d.resident) } }) }
    Banner(d.devices > 0) {
        if (d.devices > 0) Dot()
        Text(
            if (d.devices > 0) "Notifications actives sur ${d.devices} appareil${if (d.devices > 1) "s" else ""}."
            else "Ce résident n'a pas encore activé les notifications : il ne sera pas prévenu.",
            fontSize = 14.sp,
            lineHeight = 20.sp,
        )
    }
}

@Composable
private fun ColumnScope.Invitation(model: AdminModel, d: Doorbell) {
    val context = LocalContext.current
    var busy by remember { mutableStateOf(false) }
    val renew = {
        model.act({ busy = it }) {
            model.doorbellAction(d.id, "invite")
            model.sheet = model.doorbell(d.id)?.let { doorbellSheet(model, it) }
        }
    }
    Text("Envoyez cette invitation au résident : il crée son compte (ou se connecte) et sa sonnette s'active.", color = palette.muted)
    if (d.code != null) {
        val link = model.detail?.joinUrl.orEmpty() + d.code
        Text(
            inviteCode(d.code),
            Modifier.fillMaxWidth().background(palette.surface2, RoundedCornerShape(16.dp)).padding(14.dp),
            fontSize = 26.sp,
            lineHeight = 32.sp,
            letterSpacing = 3.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
        )
        d.expires?.let { Small("Valable jusqu'au ${dayMonth(it)}", Modifier.fillMaxWidth(), align = TextAlign.Center) }
        BlockBtn("Envoyer l'invitation", {
            val text = "Bonjour ! Voici votre invitation pour activer votre sonnette DingDong — ${model.detail?.building?.name.orEmpty()}. Code : ${inviteCode(d.code)}\n$link"
            context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))
        }, icon = Icons.share)
        BlockBtn("Copier le lien", { context.copy(link) { model.toast("Copié") } }, Kind.Ghost, Icons.copy)
    } else {
        BlockBtn("Créer un code d'invitation", renew, enabled = !busy)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        if (d.code != null) Btn("Nouveau code", renew, Modifier.weight(1f), Kind.Ghost, small = true, enabled = !busy)
        Btn("C'est ma sonnette", {
            model.confirm("Relier à votre compte ?", "Vous recevrez les coups de sonnette de « ${d.title} ». Votre nom sera affiché aux visiteurs.", "Relier") {
                model.doorbellAction(d.id, "claim")
                model.toast("Sonnette reliée. Pour être prévenu, connectez-vous à l'app DingDong avec ce compte.")
            }
        }, Modifier.weight(1f), Kind.Ghost, small = true)
    }
}

/** Android 13 et plus confirment déjà la copie à l'écran. */
private fun Context.copy(text: String, confirm: () -> Unit) {
    getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("DingDong", text))
    if (Build.VERSION.SDK_INT < 33) confirm()
}

// ---------- Affiche ----------

@Composable
private fun PrintPage(model: AdminModel) = Page {
    val context = LocalContext.current
    val print = model.print
    val preview = remember(print) { print?.poster?.preview(1240)?.asImageBitmap() }
    TopBar("Affiche", model::back)
    Box(Modifier.fillMaxWidth().aspectRatio(210f / 297f).shadow(4.dp).background(Color.White)) {
        if (preview != null) Image(preview, "Affiche « Sonnez ici »", Modifier.fillMaxSize())
    }
    Row(Modifier.padding(top = 20.dp), Arrangement.spacedBy(12.dp)) {
        Btn("Imprimer", { print?.let { printPoster(context, it.poster, it.pdf) } }, Modifier.weight(1f), icon = Icons.print, enabled = print != null)
        Btn("Partager", { print?.let { sharePoster(context, it.poster, it.pdf) } }, Modifier.weight(1f), Kind.Ghost, Icons.share, enabled = print != null)
    }
}

// ---------- Réglages ----------

@Composable
private fun SettingsPage(model: AdminModel) = Page {
    val user = model.user ?: return@Page
    val context = LocalContext.current
    TopBar("Réglages")
    ProfileSection(model, user, model::saveProfile)
    if (model.linkedDoorbells > 0) {
        Section("Mes sonnettes") {
            Card {
                Small(
                    (if (model.linkedDoorbells > 1) "${model.linkedDoorbells} sonnettes sont reliées" else "Une sonnette est reliée") +
                        " à votre compte. Pour être prévenu quand on sonne, installez l'app DingDong et connectez-vous avec le même compte.",
                    color = palette.ink,
                )
                BlockBtn("Télécharger DingDong", { context.openUrl("${model.api.server}/app/telecharger") }, Kind.Ghost, Icons.bellLine)
            }
        }
    }
    AccountSection(
        model,
        "Vos bâtiments, leurs sonnettes et leurs affiches seront définitivement supprimés. Ce compte sera aussi supprimé de l'app DingDong. Cette action est irréversible.",
        model::logout,
        model::deleteAccount,
    )
}
