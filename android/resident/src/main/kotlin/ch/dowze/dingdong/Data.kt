package ch.dowze.dingdong

import android.content.Context
import ch.dowze.dingdong.core.Api
import ch.dowze.dingdong.core.ageMinutes
import ch.dowze.dingdong.core.parseInstant
import ch.dowze.dingdong.core.str
import org.json.JSONObject
import java.time.Instant

fun residentApi(context: Context) = Api(context.applicationContext, BuildConfig.SERVER, "dd_session")

data class Doorbell(
    val id: String,
    val label: String,
    val unit: String?,
    val building: String,
    val address: String?,
    val slug: String,
) {
    constructor(o: JSONObject) : this(
        o.getString("id"), o.str("label").orEmpty(), o.str("unit"), o.str("building_name").orEmpty(), o.str("building_address"), o.getString("slug"),
    )
}

data class Ring(
    val id: Long,
    val message: String?,
    val at: Instant,
    val building: String,
    val unit: String?,
    val photo: Boolean,
    val audio: Boolean,
    val reply: Reply?,
) {
    /** Depuis l'historique du serveur, ou depuis une notification (`building`, `at`). */
    constructor(o: JSONObject) : this(
        o.getLong("id"),
        o.str("message"),
        parseInstant(o.str("created_at") ?: o.str("at")) ?: Instant.now(),
        o.str("building_name") ?: o.str("building").orEmpty(),
        o.str("unit"),
        o.optBoolean("photo"),
        o.optBoolean("audio"),
        if (o.isNull("replied_at")) null else Reply(o.str("reply_kind").orEmpty(), o.str("reply_message")),
    )

    val place get() = listOfNotNull(building.ifEmpty { null }, unit).joinToString(" · ")

    fun canReply(window: Int) = reply == null && at.ageMinutes() < window
}

data class Reply(val kind: String, val message: String?) {
    val text
        get() = when (kind) {
            ARRIVING -> "J'arrive"
            ABSENT -> "Je ne suis pas là"
            VOICE -> "Message vocal"
            else -> "« ${message.orEmpty()} »"
        }

    companion object {
        const val ARRIVING = "arriving"
        const val ABSENT = "absent"
        const val MESSAGE = "message"
        const val VOICE = "voice"
    }
}

/** Les sonneries de la PWA, en fichiers (voir android/outils/sonneries.py). */
enum class Sound(val key: String, val title: String, val about: String, val file: Int) {
    Classique("classique", "Classique", "Ding… dong", R.raw.classique),
    Carillon("carillon", "Carillon", "Quatre notes", R.raw.carillon),
    Cloche("cloche", "Cloche", "Grave et ample", R.raw.cloche),
    Douce("douce", "Douce", "Trois notes légères", R.raw.douce),
    Vintage("vintage", "Vintage", "Sonnerie électrique", R.raw.vintage);

    companion object {
        fun of(key: String?) = entries.firstOrNull { it.key == key } ?: Classique
    }
}
