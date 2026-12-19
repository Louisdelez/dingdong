package ch.dowze.dingdong.admin

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.viewModelScope
import ch.dowze.dingdong.core.Api
import ch.dowze.dingdong.core.Shell
import ch.dowze.dingdong.core.Stage
import ch.dowze.dingdong.core.User
import ch.dowze.dingdong.core.jsonOf
import ch.dowze.dingdong.core.list
import ch.dowze.dingdong.core.str
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

enum class Screen { Buildings, Settings }

class Print(val poster: Poster, val pdf: File)

class AdminModel(app: Application) : Shell(app, Api(app, BuildConfig.SERVER, "dd_admin")) {
    var user by mutableStateOf<User?>(null)
        private set
    var linkedDoorbells by mutableStateOf(0)
        private set
    var buildings by mutableStateOf(emptyList<Summary>())
        private set
    var screen by mutableStateOf(Screen.Buildings)

    /** Bâtiment ouvert ; `detail` arrive juste après. */
    var opened by mutableStateOf<Summary?>(null)
        private set
    var detail by mutableStateOf<Detail?>(null)
        private set
    var printing by mutableStateOf(false)
        private set
    var print by mutableStateOf<Print?>(null)
        private set

    init {
        start()
    }

    private suspend fun loadMe() {
        val me = api.get("/api/admin/me")
        user = User(me.getJSONObject("user"))
        linkedDoorbells = me.optInt("resident_doorbells")
    }

    private suspend fun loadBuildings() {
        buildings = api.get("/api/admin/buildings").list("buildings", ::Summary)
    }

    private suspend fun loadDetail(id: String) {
        val o = api.get("/api/admin/buildings/$id")
        val d = Detail(Building(o.getJSONObject("building")), o.list("doorbells", ::Doorbell), o.str("join_base_url").orEmpty())
        if (opened?.id == id) detail = d
    }

    override suspend fun load() {
        loadMe()
        loadBuildings()
    }

    override fun forgetAccount() {
        user = null
        buildings = emptyList()
        back()
        back()
        screen = Screen.Buildings
        File(context.cacheDir, "affiches").deleteRecursively()
    }

    /** Retour dans l'app : un résident a pu activer sa sonnette. */
    fun refresh() {
        if (stage == Stage.Ready) viewModelScope.launch { runCatching { reload() } }
    }

    private suspend fun reload() {
        opened?.let { loadDetail(it.id) }
        loadBuildings()
    }

    fun open(b: Summary) {
        opened = b
        detail = null
        act { loadDetail(b.id) }
    }

    /** Affiche → bâtiment → liste. */
    fun back() {
        if (printing) {
            printing = false
            print = null
        } else {
            opened = null
            detail = null
        }
    }

    // ---------- Bâtiments ----------

    suspend fun createBuilding(name: String, address: String, home: Boolean) {
        val id = api.send("POST", "/api/admin/buildings", "name" to name, "address" to address, "is_my_home" to home).getString("id")
        loadBuildings()
        if (home) {
            loadMe()
            toast("Pour recevoir vos coups de sonnette, connectez-vous à l'app DingDong.")
        }
        buildings.firstOrNull { it.id == id }?.let(::open)
    }

    suspend fun editBuilding(id: String, name: String, address: String) {
        api.send("PATCH", "/api/admin/buildings/$id", "name" to name, "address" to address)
        reload()
    }

    suspend fun deleteBuilding(id: String) {
        api.send("DELETE", "/api/admin/buildings/$id")
        back()
        loadBuildings()
    }

    suspend fun setLocation(id: String, enabled: Boolean, position: Position?, radius: Int) {
        val location = jsonOf("enabled" to enabled, "latitude" to position?.lat, "longitude" to position?.lon, "radius_m" to radius)
        api.send("PATCH", "/api/admin/buildings/$id", "location" to location)
        reload()
        toast(if (enabled) "Activé : il faut être sur place pour sonner" else "Désactivé")
    }

    // ---------- Sonnettes ----------

    fun doorbell(id: String) = detail?.doorbells?.firstOrNull { it.id == id }

    suspend fun addDoorbell(building: String, unit: String, label: String): Doorbell? {
        val id = api.send("POST", "/api/admin/buildings/$building/doorbells", "unit" to unit, "label" to label).getString("id")
        reload()
        return doorbell(id)
    }

    suspend fun editDoorbell(id: String, label: String, unit: String) {
        api.send("PATCH", "/api/admin/doorbells/$id", "label" to label, "unit" to unit)
        reload()
    }

    /** `invite`, `claim` ou `unlink`. */
    suspend fun doorbellAction(id: String, action: String) {
        api.send("POST", "/api/admin/doorbells/$id/$action")
        reload()
        if (action != "invite") loadMe()
    }

    suspend fun deleteDoorbell(id: String) {
        api.send("DELETE", "/api/admin/doorbells/$id")
        reload()
    }

    // ---------- Affiche ----------

    fun openPrint(b: Building) {
        printing = true
        print = null
        act {
            val svg = String(api.bytes("/api/admin/buildings/${b.id}/qr.svg"))
            val ready = withContext(Dispatchers.Default) {
                val dir = File(context.cacheDir, "affiches")
                dir.deleteRecursively()
                val poster = Poster(b, svg)
                Print(poster, File(dir, poster.fileName).also(poster::writePdf))
            }
            if (printing) print = ready
        }
    }

    // ---------- Compte ----------

    suspend fun saveProfile(first: String, last: String) {
        api.send("PATCH", "/api/admin/me", "first_name" to first, "last_name" to last)
        loadMe()
    }

    suspend fun logout() {
        api.send("POST", "/api/admin/auth/logout")
    }

    suspend fun deleteAccount(password: String) {
        api.send("DELETE", "/api/admin/me", "password" to password)
    }
}
