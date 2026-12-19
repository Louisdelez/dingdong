package ch.dowze.dingdong.core

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

private val NameKeyboard = KeyboardOptions(KeyboardCapitalization.Words, imeAction = ImeAction.Next)

/** Connexion ou création de compte. `prefix` : racine de l'API de l'app (`/api` ou `/api/admin`). */
@Composable
fun AuthScreen(
    shell: Shell,
    prefix: String,
    tagline: String,
    icon: ImageVector,
    iconBg: Color,
    iconInk: Color,
    startWithSignup: Boolean = false,
    badge: @Composable (() -> Unit)? = null,
    banner: @Composable (() -> Unit)? = null,
    footer: @Composable () -> Unit,
) {
    var signup by rememberSaveable(startWithSignup) { mutableStateOf(startWithSignup) }
    var first by rememberSaveable { mutableStateOf("") }
    var last by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val hideKeyboard = rememberHideKeyboard()
    val submit: () -> Unit = {
        hideKeyboard()
        error = null
        busy = true
        scope.launch {
            try {
                if (signup) {
                    shell.authenticate("$prefix/auth/signup", "first_name" to first, "last_name" to last, "email" to email, "password" to password)
                } else {
                    shell.authenticate("$prefix/auth/login", "email" to email, "password" to password)
                }
            } catch (e: ApiException) {
                error = e.message
            } finally {
                busy = false
            }
        }
    }
    Box(
        Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).verticalScroll(rememberScrollState()),
        Alignment.Center,
    ) {
        Column(Modifier.widthIn(max = 560.dp).fillMaxWidth().padding(20.dp), Arrangement.spacedBy(12.dp), Alignment.CenterHorizontally) {
            Box(Modifier.size(84.dp).background(iconBg, RoundedCornerShape(28.dp)), Alignment.Center) { Ico(icon, 44.dp, tint = iconInk) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Title("DingDong", size = 30)
                badge?.invoke()
            }
            Text(tagline, Modifier.padding(bottom = 14.dp), color = palette.muted, textAlign = TextAlign.Center)
            banner?.invoke()
            Segmented(listOf(false to "Connexion", true to "Créer un compte"), signup) { signup = it; error = null }
            if (signup) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Field(first, { first = it }, "Prénom", Modifier.weight(1f), max = 40, autofill = ContentType.PersonFirstName, keyboard = NameKeyboard)
                    Field(last, { last = it }, "Nom", Modifier.weight(1f), max = 40, autofill = ContentType.PersonLastName, keyboard = NameKeyboard)
                }
            }
            Field(
                email, { email = it }, "E-mail",
                autofill = ContentType.EmailAddress,
                keyboard = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
            )
            Field(
                password, { password = it }, "Mot de passe",
                password = true,
                autofill = if (signup) ContentType.NewPassword else ContentType.Password,
                keyboard = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Password, imeAction = ImeAction.Go),
                actions = KeyboardActions(onGo = { submit() }),
            )
            Box(Modifier.fillMaxWidth()) { ErrorText(error) }
            BlockBtn(if (signup) "Créer mon compte" else "Se connecter", submit, enabled = !busy)
            Box(Modifier.padding(top = 12.dp)) { footer() }
        }
    }
}

/** Prénom et nom ; « Enregistrer » n'apparaît qu'après une modification. */
@Composable
fun ProfileSection(shell: Shell, user: User, save: suspend (first: String, last: String) -> Unit) = Section("Profil", first = true) {
    var first by rememberSaveable(user.firstName) { mutableStateOf(user.firstName) }
    var last by rememberSaveable(user.lastName) { mutableStateOf(user.lastName) }
    var busy by remember { mutableStateOf(false) }
    val hideKeyboard = rememberHideKeyboard()
    Card {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Field(first, { first = it }, "Prénom", Modifier.weight(1f), max = 40, keyboard = NameKeyboard)
            Field(last, { last = it }, "Nom", Modifier.weight(1f), max = 40, keyboard = NameKeyboard.copy(imeAction = ImeAction.Done))
        }
        Small(user.email)
        if (first != user.firstName || last != user.lastName) {
            BlockBtn("Enregistrer", {
                hideKeyboard()
                shell.act({ busy = it }) {
                    save(first, last)
                    shell.toast("Profil enregistré")
                }
            }, Kind.Ink, enabled = !busy)
        }
    }
}

@Composable
fun AccountSection(shell: Shell, deleteWarning: String, logout: suspend () -> Unit, delete: suspend (password: String) -> Unit) = Section("Compte") {
    Rows(listOf(false, true)) { remove ->
        if (remove) {
            Item("Supprimer mon compte", titleColor = palette.danger, onClick = {
                shell.sheet = Sheet("Supprimer mon compte ?") { close -> DeleteAccount(shell, deleteWarning, close, delete) }
            })
        } else {
            Item("Se déconnecter", onClick = { shell.act { logout(); shell.signedOut() } })
        }
    }
}

@Composable
private fun ColumnScope.DeleteAccount(shell: Shell, warning: String, close: () -> Unit, delete: suspend (String) -> Unit) {
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    Text(warning, color = palette.muted)
    Field(
        password, { password = it }, "Mot de passe",
        password = true,
        autofill = ContentType.Password,
        keyboard = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
    )
    BlockBtn("Supprimer définitivement", {
        shell.act({ busy = it }) {
            delete(password)
            shell.signedOut()
            shell.toast("Compte supprimé")
        }
    }, Kind.DangerFill, enabled = !busy && password.isNotEmpty())
    BlockBtn("Annuler", close, Kind.Ghost)
}
