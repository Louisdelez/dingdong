package ch.dowze.dingdong

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import ch.dowze.dingdong.core.ApiException
import ch.dowze.dingdong.core.str
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Notifications « On sonne à la porte », avec la sonnerie choisie par le résident. */
object Notifications {
    const val EXTRA_RING = "ring"
    const val EXTRA_KIND = "kind"
    private const val PREFIX = "ring_"
    private val VIBRATION = longArrayOf(0, 400, 150, 400, 150, 800)

    fun enabled(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

    /** Android fige le son d'un canal à sa création : il en faut un par sonnerie, on ne garde que le bon. */
    fun channel(context: Context, sound: Sound): String {
        val id = PREFIX + sound.key
        if (Build.VERSION.SDK_INT < 26) return id // avant Android 8 : son et vibration posés sur la notification
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.notificationChannels.filter { it.id.startsWith(PREFIX) && it.id != id }.forEach { manager.deleteNotificationChannel(it.id) }
        if (manager.getNotificationChannel(id) == null) {
            val channel = NotificationChannel(id, "Coups de sonnette", NotificationManager.IMPORTANCE_HIGH)
            channel.setSound(
                soundUri(context, sound),
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build(),
            )
            channel.enableVibration(true)
            channel.vibrationPattern = VIBRATION
            channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            manager.createNotificationChannel(channel)
        }
        return id
    }

    private fun soundUri(context: Context, sound: Sound): Uri = Uri.parse(
        "${ContentResolver.SCHEME_ANDROID_RESOURCE}://${context.packageName}/raw/${context.resources.getResourceEntryName(sound.file)}",
    )

    fun show(context: Context, data: JSONObject) {
        val isRing = data.str("kind") == "ring"
        val id = if (isRing) data.getLong("id").toInt() else 0
        val open = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (isRing) open.putExtra(EXTRA_RING, data.toString())
        val sound = Sound.of(data.str("sound"))
        val n = NotificationCompat.Builder(context, channel(context, sound))
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFFF5B400.toInt())
            .setSound(soundUri(context, sound))
            .setVibrate(VIBRATION)
            .setContentTitle(data.str("title") ?: "On sonne à la porte")
            .setContentText(data.str("body"))
            .setCategory(if (isRing) NotificationCompat.CATEGORY_CALL else NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        if (isRing) {
            n.addAction(0, "J'arrive", quick(context, data, Reply.ARRIVING, id * 2))
            n.addAction(0, "Je ne suis pas là", quick(context, data, Reply.ABSENT, id * 2 + 1))
        }
        post(context, id, n.build())
    }

    private fun quick(context: Context, data: JSONObject, kind: String, code: Int) = PendingIntent.getBroadcast(
        context,
        code,
        Intent(context, QuickReply::class.java).putExtra(EXTRA_RING, data.toString()).putExtra(EXTRA_KIND, kind),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** La réponse rapide n'est pas partie : on le dit, sans resonner. */
    fun showFailure(context: Context, data: JSONObject, reason: String) {
        val id = data.getLong("id").toInt()
        val open = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(EXTRA_RING, data.toString())
        val n = NotificationCompat.Builder(context, channel(context, Sound.of(data.str("sound"))))
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFFF5B400.toInt())
            .setContentTitle("Réponse non envoyée")
            .setContentText(reason)
            .setSilent(true)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        post(context, id, n.build())
    }

    private fun post(context: Context, id: Int, n: Notification) {
        try {
            NotificationManagerCompat.from(context).notify(id, n)
        } catch (_: SecurityException) {
            // Autorisation retirée entre-temps : rien à afficher.
        }
    }

    fun cancel(context: Context, ringId: Long) = NotificationManagerCompat.from(context).cancel(ringId.toInt())
}

/** « J'arrive » ou « Je ne suis pas là » depuis la notification, sans ouvrir l'app. */
class QuickReply : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val data = JSONObject(intent.getStringExtra(Notifications.EXTRA_RING) ?: return)
        val kind = intent.getStringExtra(Notifications.EXTRA_KIND) ?: return
        val done = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                residentApi(context).send("POST", "/api/me/rings/${data.getLong("id")}/reply", "kind" to kind, "message" to "")
                Notifications.cancel(context, data.getLong("id"))
            } catch (e: ApiException) {
                Notifications.showFailure(context, data, e.message.orEmpty())
            } finally {
                done.finish()
            }
        }
    }
}
