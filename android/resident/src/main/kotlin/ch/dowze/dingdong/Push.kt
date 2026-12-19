package ch.dowze.dingdong

import android.content.Context
import ch.dowze.dingdong.core.ApiException
import ch.dowze.dingdong.core.jsonOf
import ch.dowze.dingdong.core.str
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import org.unifiedpush.android.connector.FailedReason
import org.unifiedpush.android.connector.PushService
import org.unifiedpush.android.connector.UnifiedPush
import org.unifiedpush.android.connector.data.PushEndpoint
import org.unifiedpush.android.connector.data.PushMessage

enum class PushState { On, Off, Denied, Unsupported }

/**
 * Abonnement de ce téléphone aux coups de sonnette.
 *
 * Le serveur parle Web Push (VAPID), comme pour la PWA : les services Google le reçoivent
 * directement, sans projet Firebase. Le contenu est chiffré de bout en bout.
 */
object Push {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var waiting: CompletableDeferred<Unit>? = null

    /** L'app est à l'écran : elle affiche l'alerte elle-même. Renvoie `true` si c'est fait. */
    @Volatile
    var onScreen: ((JSONObject) -> Boolean)? = null

    private fun prefs(context: Context) = context.getSharedPreferences("push", Context.MODE_PRIVATE)
    private fun wanted(context: Context) = prefs(context).getBoolean("wanted", false)

    /** Services Google intégrés à l'app, sinon un autre service UnifiedPush installé. */
    private fun distributor(context: Context): String? {
        val all = UnifiedPush.getDistributors(context)
        return all.firstOrNull { it == context.packageName } ?: all.firstOrNull()
    }

    fun state(context: Context) = when {
        distributor(context) == null -> PushState.Unsupported
        wanted(context) && Notifications.enabled(context) -> PushState.On
        wanted(context) -> PushState.Denied
        else -> PushState.Off
    }

    suspend fun enable(context: Context, vapid: String) {
        val distributor = distributor(context) ?: throw ApiException("Notifications indisponibles sur ce téléphone.", 0)
        val answer = CompletableDeferred<Unit>()
        waiting = answer
        UnifiedPush.saveDistributor(context, distributor)
        UnifiedPush.register(context, vapid = vapid)
        withTimeoutOrNull(25_000) { answer.await() } ?: throw ApiException("Notifications non activées. Réessayez.", 0)
        prefs(context).edit().putBoolean("wanted", true).apply()
    }

    /** À chaque ouverture : l'adresse de l'appareil peut avoir changé. */
    fun sync(context: Context, vapid: String) {
        if (state(context) == PushState.On) UnifiedPush.register(context, vapid = vapid)
    }

    suspend fun disable(context: Context) {
        prefs(context).getString("endpoint", null)?.let { endpoint ->
            runCatching { residentApi(context).send("POST", "/api/push/unsubscribe", "endpoint" to endpoint) }
        }
        forget(context)
    }

    /** Ce téléphone ne doit plus sonner (déconnexion). */
    fun forget(context: Context) {
        if (prefs(context).all.isNotEmpty()) UnifiedPush.unregister(context)
        prefs(context).edit().clear().apply()
    }

    internal fun endpoint(context: Context, e: PushEndpoint) {
        val keys = e.pubKeySet ?: return failed("Notifications non activées. Réessayez.")
        val api = residentApi(context)
        if (!api.signedIn) return
        scope.launch {
            try {
                api.send("POST", "/api/push/subscribe", "endpoint" to e.url, "keys" to jsonOf("p256dh" to keys.pubKey, "auth" to keys.auth))
                prefs(context).edit().putString("endpoint", e.url).apply()
                waiting?.complete(Unit)
            } catch (err: ApiException) {
                waiting?.completeExceptionally(err)
            }
        }
    }

    internal fun failed(text: String) {
        waiting?.completeExceptionally(ApiException(text, 0))
    }
}

class PushReceiver : PushService() {
    override fun onNewEndpoint(endpoint: PushEndpoint, instance: String) = Push.endpoint(applicationContext, endpoint)

    override fun onMessage(message: PushMessage, instance: String) {
        if (!message.decrypted) return
        val data = runCatching { JSONObject(String(message.content)) }.getOrNull() ?: return
        if (data.str("kind") == "ring" && Push.onScreen?.invoke(data) == true) return
        Notifications.show(applicationContext, data)
    }

    override fun onRegistrationFailed(reason: FailedReason, instance: String) = Push.failed(
        if (reason == FailedReason.NETWORK) "Pas de connexion. Vérifiez votre réseau." else "Notifications non activées. Réessayez.",
    )

    override fun onUnregistered(instance: String) {}
}
