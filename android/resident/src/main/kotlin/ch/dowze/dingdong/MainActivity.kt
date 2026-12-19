package ch.dowze.dingdong

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private val model: ResidentModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) open(intent)
        setContent { ResidentApp(model) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        open(intent)
    }

    private fun open(intent: Intent) {
        // Reprise depuis les apps récentes : l'alerte a déjà été vue.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        intent.getStringExtra(Notifications.EXTRA_RING)?.let { data -> runCatching { JSONObject(data) }.onSuccess(model::openRing) }
        intent.data?.pathSegments?.let { if (it.size == 2 && it[0] == "join") model.openInvite(it[1]) }
    }

    override fun onResume() {
        super.onResume()
        Push.onScreen = model::ringReceived
        model.refresh()
        model.watch(true)
    }

    override fun onPause() {
        Push.onScreen = null
        model.watch(false)
        super.onPause()
    }

    override fun onStop() {
        model.cancelTalk() // jamais d'enregistrement quand l'app n'est plus à l'écran
        super.onStop()
    }
}
