package ch.dowze.dingdong

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.annotation.RequiresApi
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.suspendCancellableCoroutine
import ch.dowze.dingdong.core.ApiException
import java.io.File
import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Sonnerie et messages vocaux, l'un après l'autre. */
class Ringer(private val context: Context, private val scope: CoroutineScope, private val load: suspend (ringId: Long) -> ByteArray) {
    /** Message vocal en cours de lecture. */
    class Voice(val ringId: Long, val millis: Int)

    var voice by mutableStateOf<Voice?>(null)
        private set
    private var job: Job? = null
    private val audio = context.getSystemService(AudioManager::class.java)

    fun stop() {
        job?.cancel()
        job = null
        context.getSystemService(Vibrator::class.java).cancel()
    }

    fun preview(sound: Sound) = play { ring(sound) }

    /** On sonne, l'app est ouverte : sonnerie, une seule fois si un message vocal suit. */
    fun alert(sound: Sound, ringId: Long?, onError: (String) -> Unit) = play {
        vibrate()
        if (ringId == null) {
            repeat(3) {
                ring(sound)
                delay(600)
            }
        } else {
            supervisorScope {
                val bytes = async { load(ringId) }
                ring(sound)
                speak(ringId, onError) { bytes.await() }
            }
        }
    }

    fun listen(ringId: Long, onError: (String) -> Unit) = play { speak(ringId, onError) { load(ringId) } }

    private fun play(block: suspend () -> Unit) {
        stop()
        job = scope.launch {
            // `Any?` : sur Android 6 et 7, la classe AudioFocusRequest n'existe pas ; un champ de ce type
            // dans la coroutine ferait planter l'app au premier son.
            val focus: Any? = Compat.requestFocus(audio, VOICE)
            try {
                block()
            } finally {
                Compat.abandonFocus(audio, focus)
            }
        }
    }

    private fun vibrate() = Compat.vibrate(context.getSystemService(Vibrator::class.java), longArrayOf(0, 400, 150, 400, 150, 800))

    private suspend fun ring(sound: Sound) = playToEnd(RING, { p ->
        context.resources.openRawResourceFd(sound.file).use { p.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
    })

    private suspend fun speak(ringId: Long, onError: (String) -> Unit, bytes: suspend () -> ByteArray) {
        try {
            val source = Bytes(bytes())
            playToEnd(VOICE, { it.setDataSource(source) }) { voice = Voice(ringId, it) }
        } catch (e: ApiException) {
            onError(if (e.status == 404) "Ce message a été effacé." else e.message.orEmpty())
        } catch (_: IOException) {
            onError("Ce téléphone ne peut pas lire ce message vocal.")
        } finally {
            voice = null
        }
    }

    private suspend fun playToEnd(attributes: AudioAttributes, source: (MediaPlayer) -> Unit, onStart: (Int) -> Unit = {}) {
        val player = MediaPlayer()
        try {
            suspendCancellableCoroutine { c ->
                player.setAudioAttributes(attributes)
                player.setOnPreparedListener {
                    it.start()
                    onStart(it.duration)
                }
                player.setOnCompletionListener { if (c.isActive) c.resume(Unit) }
                player.setOnErrorListener { _, _, _ ->
                    if (c.isActive) c.resumeWithException(IOException("lecture"))
                    true
                }
                source(player)
                player.prepareAsync()
            }
        } finally {
            player.release()
        }
    }

    /** Son lu depuis la mémoire : jamais écrit sur le téléphone. */
    private class Bytes(private val data: ByteArray) : MediaDataSource() {
        override fun getSize() = data.size.toLong()
        override fun close() {}
        override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
            if (position >= data.size) return -1
            val n = minOf(size, data.size - position.toInt())
            data.copyInto(buffer, offset, position.toInt(), position.toInt() + n)
            return n
        }
    }

    private companion object {
        val RING: AudioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        val VOICE: AudioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    }
}

/** Message vocal de 15 s au plus, en AAC à 24 kb/s : environ 45 Ko. */
class Recorder(context: Context) {
    private val file = File.createTempFile("reponse", ".m4a", context.cacheDir)

    @Suppress("DEPRECATION")
    private val recorder = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
    private val started: Long

    init {
        try {
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC)
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            recorder.setAudioChannels(1)
            recorder.setAudioSamplingRate(22_050)
            recorder.setAudioEncodingBitRate(24_000)
            recorder.setOutputFile(file.path)
            recorder.prepare()
            recorder.start()
        } catch (e: Exception) {
            cancel()
            throw ApiException("Impossible d'ouvrir le micro.", 0)
        }
        started = SystemClock.elapsedRealtime()
    }

    val seconds get() = (SystemClock.elapsedRealtime() - started) / 1000f

    fun stop(): ByteArray = try {
        recorder.stop()
        file.readBytes().also { if (it.isEmpty()) throw IOException("vide") }
    } catch (_: Exception) {
        throw ApiException("Message vocal non enregistré. Réessayez.", 0)
    } finally {
        cancel()
    }

    fun cancel() {
        recorder.release()
        file.delete()
    }

    companion object {
        const val MAX_SECONDS = 15
    }
}

/** Appels propres à Android 8+, isolés ici pour que les anciennes versions ne chargent jamais ces classes. */
private object Compat {
    fun requestFocus(audio: AudioManager, attributes: AudioAttributes): Any? =
        if (Build.VERSION.SDK_INT >= 26) Api26.requestFocus(audio, attributes) else {
            @Suppress("DEPRECATION")
            audio.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            null
        }

    fun abandonFocus(audio: AudioManager, focus: Any?) {
        if (Build.VERSION.SDK_INT >= 26 && focus != null) Api26.abandonFocus(audio, focus) else @Suppress("DEPRECATION") audio.abandonAudioFocus(null)
    }

    fun vibrate(v: Vibrator, pattern: LongArray) {
        if (Build.VERSION.SDK_INT >= 26) Api26.vibrate(v, pattern) else @Suppress("DEPRECATION") v.vibrate(pattern, -1)
    }

    @RequiresApi(26)
    private object Api26 {
        fun requestFocus(audio: AudioManager, attributes: AudioAttributes): Any =
            AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).build()
                .also { audio.requestAudioFocus(it) }

        fun abandonFocus(audio: AudioManager, focus: Any) {
            audio.abandonAudioFocusRequest(focus as AudioFocusRequest)
        }

        fun vibrate(v: Vibrator, pattern: LongArray) = v.vibrate(VibrationEffect.createWaveform(pattern, -1))
    }
}
