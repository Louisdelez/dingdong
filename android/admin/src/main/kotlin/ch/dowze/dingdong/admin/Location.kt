package ch.dowze.dingdong.admin

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.CancellationSignal
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import ch.dowze.dingdong.core.BlockBtn
import ch.dowze.dingdong.core.ErrorText
import ch.dowze.dingdong.core.Field
import ch.dowze.dingdong.core.Icons
import ch.dowze.dingdong.core.Kind
import ch.dowze.dingdong.core.Link
import ch.dowze.dingdong.core.Segmented
import ch.dowze.dingdong.core.Sheet
import ch.dowze.dingdong.core.Small
import ch.dowze.dingdong.core.Toggle
import ch.dowze.dingdong.core.openUrl
import ch.dowze.dingdong.core.rememberHideKeyboard
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

/** Sonner sur place uniquement : anti-abus, désactivé par défaut. */
fun locationSheet(model: AdminModel, b: Building) = Sheet("Sonner sur place uniquement") { close ->
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val hideKeyboard = rememberHideKeyboard()
    var enabled by remember { mutableStateOf(b.geo) }
    var text by remember { mutableStateOf(b.position?.text.orEmpty()) }
    var position by remember { mutableStateOf(b.position) }
    var radius by remember { mutableStateOf(b.radius) }
    var error by remember { mutableStateOf<String?>(null) }
    var locating by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }

    val locate: () -> Unit = {
        locating = true
        error = null
        scope.launch {
            val here = currentLocation(context)
            locating = false
            when {
                here == null -> error = "Position introuvable. Réessayez."
                here.accuracy > 200 -> error = "Position trop imprécise ici. Collez plutôt les coordonnées du bâtiment."
                else -> Position(here.latitude, here.longitude).let { position = it; text = it.text }
            }
        }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.any { it }) locate() else error = "Autorisez la localisation pour DingDong Admin."
    }

    Row(verticalAlignment = Alignment.CenterVertically) {
        Small("Contre les abus : le visiteur partage sa position et doit être près du bâtiment pour sonner.", Modifier.weight(1f).padding(end = 16.dp))
        Toggle(enabled, "Sonner sur place uniquement") { enabled = it; error = null }
    }
    if (enabled) {
        Field(
            text, { text = it; position = Position.parse(it); error = null },
            "Position du bâtiment",
            placeholder = "Coordonnées ou lien Google Maps",
            max = 2000,
        )
        BlockBtn("Je suis sur place", {
            hideKeyboard()
            if (hasLocation(context)) locate()
            else ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
        }, Kind.Ghost, Icons.pin, enabled = !locating)
        position?.let { p -> Box(Modifier.fillMaxWidth(), Alignment.Center) { Link("Vérifier sur la carte", { context.openUrl(p.map) }) } }
        Column {
            Text("Distance maximale", Modifier.padding(start = 4.dp, bottom = 6.dp), fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold)
            Segmented((RADII + b.radius).distinct().sorted().map { it to radius(it) }, radius) { radius = it }
        }
    }
    ErrorText(error)
    BlockBtn("Enregistrer", {
        hideKeyboard()
        if (enabled && position == null) {
            error = if (text.isBlank()) "Indiquez la position du bâtiment." else "Position non reconnue. Collez des coordonnées, ex. 46.2044, 6.1432."
        } else {
            model.act({ busy = it }) {
                model.setLocation(b.id, enabled, position, radius)
                close()
            }
        }
    }, enabled = !busy)
}

private fun hasLocation(context: Context) = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
    .any { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }

/** Précision suffisante pour s'arrêter de chercher, en mètres. */
private const val PRECISE = 50f

/** Position actuelle : toutes les sources du téléphone cherchent ensemble, la première précise l'emporte, sinon la meilleure. */
private suspend fun currentLocation(context: Context): Location? {
    val manager = context.getSystemService(LocationManager::class.java)
    val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    val sources = listOfNotNull("fused", LocationManager.GPS_PROVIDER.takeIf { fine }, LocationManager.NETWORK_PROVIDER)
        .filter { it in manager.allProviders && manager.isProviderEnabled(it) }
    var best: Location? = null
    withTimeoutOrNull(15_000) {
        sources.map { source -> flow { emit(locationFrom(context, manager, source)) } }.merge().filterNotNull().firstOrNull { here ->
            if (here.accuracy < (best?.accuracy ?: Float.MAX_VALUE)) best = here
            here.accuracy <= PRECISE
        }
    }
    return best
}

@SuppressLint("MissingPermission")
private suspend fun locationFrom(context: Context, manager: LocationManager, source: String): Location? = suspendCancellableCoroutine { c ->
    val cancel = CancellationSignal()
    c.invokeOnCancellation { cancel.cancel() }
    LocationManagerCompat.getCurrentLocation(manager, source, cancel, ContextCompat.getMainExecutor(context)) { if (c.isActive) c.resume(it) }
}
