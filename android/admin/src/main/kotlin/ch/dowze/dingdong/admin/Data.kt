package ch.dowze.dingdong.admin

import ch.dowze.dingdong.core.parseInstant
import ch.dowze.dingdong.core.str
import org.json.JSONObject
import java.time.Instant
import java.util.Locale

data class Summary(val id: String, val name: String, val address: String?, val doorbells: Int, val active: Int) {
    constructor(o: JSONObject) : this(o.getString("id"), o.str("name").orEmpty(), o.str("address"), o.optInt("doorbells"), o.optInt("active"))
}

data class Building(
    val id: String,
    val slug: String,
    val name: String,
    val address: String?,
    val geo: Boolean,
    val position: Position?,
    val radius: Int,
) {
    constructor(o: JSONObject) : this(
        o.getString("id"),
        o.getString("slug"),
        o.str("name").orEmpty(),
        o.str("address"),
        o.optBoolean("geo_enabled"),
        if (o.isNull("latitude") || o.isNull("longitude")) null else Position(o.getDouble("latitude"), o.getDouble("longitude")),
        o.optInt("radius_m", 250),
    )
}

data class Doorbell(
    val id: String,
    val label: String,
    val unit: String,
    val resident: String?,
    val email: String?,
    val active: Boolean,
    val devices: Int,
    val code: String?,
    val expires: Instant?,
) {
    constructor(o: JSONObject) : this(
        o.getString("id"),
        o.str("label").orEmpty(),
        o.str("unit").orEmpty(),
        o.str("resident_name"),
        o.str("resident_email"),
        !o.isNull("user_id"),
        o.optInt("devices"),
        o.str("invite_code"),
        parseInstant(o.str("invite_expires_at")),
    )

    val title get() = label.ifEmpty { unit }.ifEmpty { "Nouvelle sonnette" }
}

class Detail(val building: Building, val doorbells: List<Doorbell>, val joinUrl: String)

data class Position(val lat: Double, val lon: Double) {
    val text get() = String.format(Locale.ROOT, "%.6f, %.6f", lat, lon)
    val map get() = "https://www.openstreetmap.org/?mlat=$lat&mlon=$lon#map=18/$lat/$lon"

    companion object {
        private const val N = """(-?\d{1,3}(?:\.\d+)?)"""
        private val FORMS = listOf(
            "!3d$N!4d$N",
            "@$N,$N",
            """[?&](?:q|ll|query|coordinate)=$N(?:,|%2C)\s*$N""",
            "mlat=$N&mlon=$N",
            """^\s*$N\s*[,; ]\s*$N\s*$""",
        ).map { Regex(it, RegexOption.IGNORE_CASE) }

        /** Coordonnées collées : « 46.2044, 6.1432 » ou lien Google Maps / Plans / OpenStreetMap. */
        fun parse(text: String): Position? {
            val (lat, lon) = FORMS.firstNotNullOfOrNull { it.find(text) }?.destructured ?: return null
            return Position(lat.toDouble(), lon.toDouble()).takeIf { it.lat in -90.0..90.0 && it.lon in -180.0..180.0 }
        }
    }
}

val RADII = listOf(100, 250, 500, 1000)

fun radius(m: Int) = if (m >= 1000) "${String.format(Locale.FRANCE, "%.1f", m / 1000.0).removeSuffix(",0")} km" else "$m m"
