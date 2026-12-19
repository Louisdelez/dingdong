package ch.dowze.dingdong.core

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/** Erreur à montrer telle quelle ; `status` vaut 0 sans réseau. */
class ApiException(message: String, val status: Int) : Exception(message)

/** Accès au serveur DingDong. Chaque app garde sa propre session, sous forme de cookie. */
class Api(context: Context, val server: String, private val cookie: String) {
    private val app = context.applicationContext
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)

    val signedIn get() = prefs.contains(cookie)

    fun forgetSession() = prefs.edit().remove(cookie).apply()

    suspend fun get(path: String) = json(request("GET", path))

    suspend fun send(method: String, path: String, vararg fields: Pair<String, Any?>) =
        json(request(method, path, jsonOf(*fields).toString().toByteArray(), "application/json"))

    suspend fun upload(path: String, data: ByteArray) =
        json(request("POST", path, data, "application/octet-stream"))

    suspend fun bytes(path: String) = request("GET", path)

    private fun json(body: ByteArray) =
        runCatching { JSONObject(String(body)) }.getOrElse { throw ApiException("Une erreur est survenue.", 0) }

    private suspend fun request(
        method: String,
        path: String,
        body: ByteArray? = null,
        type: String? = null,
    ): ByteArray = withContext(Dispatchers.IO) {
        val c = URL(server + path).openConnection() as HttpURLConnection
        if (c is HttpsURLConnection) Tls.factory(app)?.let { c.sslSocketFactory = it }
        try {
            c.requestMethod = method
            c.connectTimeout = 10_000
            c.readTimeout = 20_000
            c.useCaches = false
            prefs.getString(cookie, null)?.let { c.setRequestProperty("Cookie", "$cookie=$it") }
            if (body != null) {
                c.setRequestProperty("Content-Type", type)
                c.setFixedLengthStreamingMode(body.size)
                c.doOutput = true
                c.outputStream.use { it.write(body) }
            }
            val status = c.responseCode
            if (status in 200..299) {
                saveSession(c)
                return@withContext c.inputStream.use { it.readBytes() }
            }
            val error = c.errorStream?.use { String(it.readBytes()) }.orEmpty()
            val message = runCatching { JSONObject(error).str("error") }.getOrNull()
            throw ApiException(message ?: "Une erreur est survenue.", status)
        } catch (_: IOException) {
            throw ApiException("Pas de connexion. Vérifiez votre réseau.", 0)
        } finally {
            c.disconnect()
        }
    }

    private fun saveSession(c: HttpURLConnection) {
        val set = c.headerFields.entries.firstOrNull { it.key.equals("Set-Cookie", true) }?.value.orEmpty()
        val value = set.firstOrNull { it.startsWith("$cookie=") }?.substringAfter('=')?.substringBefore(';') ?: return
        if (value.isEmpty()) forgetSession() else prefs.edit().putString(cookie, value).apply()
    }
}

fun jsonOf(vararg fields: Pair<String, Any?>) =
    JSONObject().apply { fields.forEach { (k, v) -> put(k, v ?: JSONObject.NULL) } }

/** Texte, ou `null` si le champ est absent, nul ou vide. */
fun JSONObject.str(key: String): String? = if (isNull(key)) null else optString(key).ifEmpty { null }

fun <T> JSONObject.list(key: String, read: (JSONObject) -> T): List<T> =
    (optJSONArray(key) ?: JSONArray()).let { a -> List(a.length()) { read(a.getJSONObject(it)) } }

data class User(val firstName: String, val lastName: String, val email: String, val sound: String, val manager: Boolean) {
    val fullName get() = "$firstName $lastName".trim()

    constructor(o: JSONObject) : this(
        o.str("first_name").orEmpty(),
        o.str("last_name").orEmpty(),
        o.str("email").orEmpty(),
        o.str("sound") ?: "classique",
        o.optBoolean("is_manager"),
    )
}
