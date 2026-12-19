package ch.dowze.dingdong

import android.app.Application
import android.graphics.BitmapFactory
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.lifecycle.viewModelScope
import ch.dowze.dingdong.core.ApiException
import ch.dowze.dingdong.core.Shell
import ch.dowze.dingdong.core.Stage
import ch.dowze.dingdong.core.User
import ch.dowze.dingdong.core.ageMinutes
import ch.dowze.dingdong.core.list
import ch.dowze.dingdong.core.str
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

enum class Screen { Home, History, Settings }

class Invite(val code: String, val building: String, val address: String?, val unit: String?)

/** Coup de sonnette affiché en plein écran. */
class Ringing(val ring: Ring)

/** Enregistrement en cours. `held` : le doigt est encore appuyé, le relâcher envoie. */
class Talk(val recorder: Recorder, held: Boolean) {
    var held by mutableStateOf(held)
}

class ResidentModel(app: Application) : Shell(app, residentApi(app)) {
    var user by mutableStateOf<User?>(null)
        private set
    var doorbells by mutableStateOf(emptyList<Doorbell>())
        private set
    var rings by mutableStateOf(emptyList<Ring>())
        private set
    var hasMore by mutableStateOf(false)
        private set
    var replyWindow by mutableStateOf(15)
        private set
    var push by mutableStateOf(Push.state(app))
        private set
    var screen by mutableStateOf(Screen.Home)
    var invite by mutableStateOf<Invite?>(null)
    var ringing by mutableStateOf<Ringing?>(null)
        private set
    var talk by mutableStateOf<Talk?>(null)
        private set
    var photo by mutableStateOf<Long?>(null)
    val photos = mutableStateMapOf<Long, ImageBitmap>()
    val ringer = Ringer(app, viewModelScope) { api.bytes("/api/me/rings/$it/audio") }
    private var vapid = ""
    private var closing: Job? = null

    init {
        start()
    }

    // ---------- Données ----------

    private suspend fun loadMe() {
        val me = api.get("/api/me")
        user = User(me.getJSONObject("user"))
        doorbells = me.list("doorbells", ::Doorbell)
        vapid = me.str("vapid_public_key").orEmpty()
    }

    private suspend fun loadRings() {
        val r = api.get("/api/me/rings?limit=30")
        rings = r.list("rings", ::Ring)
        hasMore = r.optBoolean("has_more")
        replyWindow = r.optInt("reply_window_minutes", 15)
    }

    override suspend fun load() {
        loadMe()
        loadRings()
        refreshPush()
        Push.sync(context, vapid)
    }

    override fun forgetAccount() {
        Push.forget(context)
        dismissRinging()
        user = null
        doorbells = emptyList()
        rings = emptyList()
        photos.clear()
        screen = Screen.Home
    }

    /** Retour dans l'app : l'historique a pu changer. */
    fun refresh() {
        refreshPush()
        if (stage == Stage.Ready) viewModelScope.launch { runCatching { loadRings() } }
    }

    suspend fun loadMore() {
        val r = api.get("/api/me/rings?limit=30&before=${rings.last().id}")
        rings = rings + r.list("rings", ::Ring)
        hasMore = r.optBoolean("has_more")
    }

    fun loadPhoto(id: Long) {
        if (id in photos) return
        viewModelScope.launch {
            val bytes = runCatching { api.bytes("/api/me/rings/$id/photo") }.getOrNull() ?: return@launch
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { photos[id] = it.asImageBitmap() }
        }
    }

    fun listen(ring: Ring) {
        if (ringer.voice?.ringId == ring.id) ringer.stop() else ringer.listen(ring.id) { toast(it, true) }
    }

    // ---------- On sonne ----------

    private var watching: Job? = null
    private var lastSeen = 0L

    /**
     * Sans notifications (téléphone trop ancien pour les services Google, borne de sonnette) :
     * tant que l'app est à l'écran, elle demande au serveur toutes les 3 s si quelqu'un a sonné.
     */
    fun watch(on: Boolean) {
        watching?.cancel()
        watching = null
        if (!on || push == PushState.On) return
        watching = viewModelScope.launch {
            while (true) {
                if (stage == Stage.Ready) {
                    runCatching { api.get("/api/me/rings?limit=1") }.getOrNull()?.optJSONArray("rings")?.optJSONObject(0)?.let { o ->
                        val ring = Ring(o)
                        val isNew = if (lastSeen == 0L) ring.at.ageMinutes() < 1 else ring.id > lastSeen && ring.at.ageMinutes() < 3
                        if (isNew && ring.reply == null && ringing?.ring?.id != ring.id) ringReceived(o)
                        lastSeen = maxOf(lastSeen, ring.id)
                    }
                }
                delay(3_000)
            }
        }
    }

    /** Notification reçue pendant que l'app est à l'écran. */
    fun ringReceived(data: JSONObject): Boolean {
        if (stage != Stage.Ready) return false
        viewModelScope.launch {
            // Un message vocal s'enregistre : l'alerte attend, pour ne pas sonner dans le micro.
            while (talk != null) delay(300)
            val ring = Ring(data)
            show(ring)
            ringer.alert(Sound.of(user?.sound ?: data.str("sound")), ring.id.takeIf { ring.audio }) { toast(it, true) }
            runCatching { loadRings() }
        }
        return true
    }

    /** Ouverture depuis la notification : le message vocal part aussitôt. */
    fun openRing(data: JSONObject) {
        val ring = Ring(data)
        Notifications.cancel(context, ring.id)
        if (!api.signedIn) return
        show(ring)
        if (ring.audio) ringer.listen(ring.id) { toast(it, true) }
    }

    private fun show(ring: Ring) {
        ringer.stop()
        sheet = null
        photo = null
        ringing = Ringing(ring)
        closing?.cancel()
        closing = viewModelScope.launch {
            delay(90_000)
            dismissRinging()
        }
    }

    /** Le résident prépare sa réponse : la sonnerie se tait et l'alerte ne se ferme plus seule. */
    fun replying() {
        closing?.cancel()
        if (ringer.voice == null) ringer.stop()
    }

    fun dismissRinging() {
        closing?.cancel()
        ringer.stop()
        ringing?.let { Notifications.cancel(context, it.ring.id) }
        ringing = null
    }

    // ---------- Réponse au visiteur ----------

    suspend fun reply(ring: Ring, kind: String, message: String = "") {
        api.send("POST", "/api/me/rings/${ring.id}/reply", "kind" to kind, "message" to message)
        replied(ring, Reply(kind, message))
        toast(if (kind == Reply.MESSAGE) "Message envoyé au visiteur" else "« ${Reply(kind, null).text} » envoyé au visiteur")
    }

    suspend fun replyVoice(ring: Ring, audio: ByteArray) {
        api.upload("/api/me/rings/${ring.id}/voice", audio)
        replied(ring, Reply(Reply.VOICE, null))
        toast("Message vocal envoyé au visiteur")
    }

    private fun replied(ring: Ring, reply: Reply) {
        Notifications.cancel(context, ring.id)
        rings = rings.map { if (it.id == ring.id) it.copy(reply = reply) else it }
    }

    fun startTalk(held: Boolean): Boolean {
        if (talk != null) return false
        ringer.stop() // le micro ne doit pas enregistrer une lecture en cours
        return try {
            talk = Talk(Recorder(context), held)
            true
        } catch (e: ApiException) {
            toast(e.message.orEmpty(), true)
            false
        }
    }

    /** Termine l'enregistrement ; `null` si rien n'a pu être enregistré. */
    fun finishTalk(): ByteArray? {
        val t = talk ?: return null
        talk = null
        return try {
            t.recorder.stop()
        } catch (e: ApiException) {
            toast(e.message.orEmpty(), true)
            null
        }
    }

    fun cancelTalk() {
        talk?.recorder?.cancel()
        talk = null
    }

    // ---------- Notifications ----------

    private fun refreshPush() {
        push = Push.state(context)
    }

    suspend fun enablePush() {
        Push.enable(context, vapid)
        user?.let { Notifications.channel(context, Sound.of(it.sound)) }
        refreshPush()
        toast("Notifications activées")
    }

    suspend fun disablePush() {
        Push.disable(context)
        refreshPush()
    }

    suspend fun testPush() {
        val n = api.send("POST", "/api/push/test").optInt("delivered")
        toast(if (n > 1) "Envoyée sur $n appareils" else "Notification envoyée")
    }

    // ---------- Compte et sonnettes ----------

    suspend fun saveProfile(first: String, last: String) {
        api.send("PATCH", "/api/me", "first_name" to first, "last_name" to last)
        loadMe()
    }

    suspend fun chooseSound(sound: Sound) {
        user = User(api.send("PATCH", "/api/me", "sound" to sound.key).getJSONObject("user"))
        if (push == PushState.On) Notifications.channel(context, sound)
    }

    suspend fun logout() {
        Push.disable(context)
        // Même sans réseau : ce téléphone ne sonne déjà plus, on ne reste pas à moitié connecté.
        runCatching { api.send("POST", "/api/auth/logout") }
    }

    suspend fun deleteAccount(password: String) {
        api.send("DELETE", "/api/me", "password" to password)
    }

    suspend fun findInvite(code: String) {
        val o = api.get("/api/invites/${android.net.Uri.encode(code)}").getJSONObject("invite")
        invite = Invite(code, o.str("building_name").orEmpty(), o.str("building_address"), o.str("unit"))
    }

    /** Lien d'invitation ouvert sur ce téléphone. */
    fun openInvite(code: String) = act { findInvite(code) }

    suspend fun acceptInvite(i: Invite) {
        val r = api.send("POST", "/api/invites/${android.net.Uri.encode(i.code)}/accept")
        loadMe()
        toast("Sonnette activée : ${r.str("building_name").orEmpty()}")
    }

    suspend fun leave(d: Doorbell) {
        api.send("POST", "/api/me/doorbells/${d.id}/leave")
        loadMe()
        toast("Sonnette quittée")
    }

    override fun onCleared() {
        cancelTalk()
        ringer.stop()
    }
}
