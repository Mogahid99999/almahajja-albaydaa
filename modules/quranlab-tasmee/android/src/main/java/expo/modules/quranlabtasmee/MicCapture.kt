package expo.modules.quranlabtasmee

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioRecordingConfiguration
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import androidx.annotation.RequiresApi
import kotlinx.coroutines.channels.Channel
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min

/**
 * The microphone of a take. Ours and not the SDK's own (`model.listen()`), as on the iPhone: what
 * the app says aloud must not reach the engine. A word said right after the same word is often not
 * heard at all by it (measured 2026-12-26: the owner's «الذين» after the app's «الذين», lost in
 * every replay of the recording, and heard whole once the app's voice was taken out).
 *
 * Opened exactly as the SDK opens it (source, rate, format, audio focus), so what the engine is
 * given is otherwise what it was given before. The take's clock stays the phone's: hushed or
 * interrupted, silence of the same length goes in.
 */
@RequiresApi(Build.VERSION_CODES.O)
internal class MicCapture(context: Context, private val notice: (Notice) -> Unit) {
  enum class Notice { INTERRUPTED, RESUMED, LOST }
  class Unavailable(message: String) : Exception(message)

  private val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  /** The phone's own rate; the engine converts. */
  val rate: Int = audio.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE)?.toIntOrNull()?.takeIf { it in 8000..48000 } ?: 48000
  private val frame = rate / FRAMES_A_SECOND
  /** What was heard, 20 ms at a time. Closed once the microphone is. */
  val sound = Channel<FloatArray>(MOST_WAITING_S * FRAMES_A_SECOND)

  /** While the app says a word: silence is given in place of what the microphone hears. */
  @Volatile var hushed = false
  @Volatile private var running = false
  @Volatile private var record: AudioRecord? = null
  private val reopen = AtomicBoolean(false)
  private val main = Handler(Looper.getMainLooper())

  // Another app has the sound (a call), or the system gives this one silence.
  private var focusLost = false
  private var silenced = false
  @Volatile private var interrupted = false

  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    when (change) {
      AudioManager.AUDIOFOCUS_LOSS, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> signal { focusLost = true }
      AudioManager.AUDIOFOCUS_GAIN -> signal { focusLost = false }
    }
  }
  private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
    .setOnAudioFocusChangeListener(focusListener, main)
    .build()
  private val recordings = object : AudioManager.AudioRecordingCallback() {
    override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>?) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
      val id = record?.audioSessionId ?: return
      val mine = configs?.firstOrNull { it.clientAudioSessionId == id } ?: return
      signal { silenced = mine.isClientSilenced }
    }
  }
  private val devices = object : AudioDeviceCallback() {
    /** The first call tells of what is already there. */
    private var first = true
    override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>?) {
      if (first) first = false
      else if (added?.any { it.isSource } == true) reopen.set(true)
    }
    override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>?) {
      if (removed?.any { it.isSource } == true) reopen.set(true)
    }
  }

  @Synchronized private fun signal(change: () -> Unit) {
    change()
    if (!running) return
    val now = focusLost || silenced
    if (now == interrupted) return
    interrupted = now
    notice(if (now) Notice.INTERRUPTED else Notice.RESUMED)
  }

  fun start() {
    record = open()
    running = true
    try { audio.requestAudioFocus(focus) } catch (_: Exception) { }
    try { audio.registerAudioRecordingCallback(recordings, main) } catch (_: Exception) { }
    try { audio.registerAudioDeviceCallback(devices, main) } catch (_: Exception) { }
    Thread(::run, "tasmee-mic").start()
  }

  /** Nothing is told after this. What was already heard stays in `sound`, which then closes. */
  fun stop() {
    synchronized(this) {
      if (!running) return
      running = false
    }
    try { audio.unregisterAudioDeviceCallback(devices) } catch (_: Exception) { }
    try { audio.unregisterAudioRecordingCallback(recordings) } catch (_: Exception) { }
    try { audio.abandonAudioFocusRequest(focus) } catch (_: Exception) { }
    // Lets the read under way return; the thread gives the recorder back.
    try { record?.stop() } catch (_: Exception) { }
  }

  // The permission is asked for in JavaScript before a take.
  @SuppressLint("MissingPermission")
  private fun open(): AudioRecord {
    val least = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_FLOAT)
    if (least <= 0) throw Unavailable("no input at $rate Hz")
    val r = try {
      AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_FLOAT, max(least, frame * 4 * 4))
    } catch (e: Exception) {
      throw Unavailable(e.message ?: e.javaClass.simpleName)
    }
    try {
      if (r.state != AudioRecord.STATE_INITIALIZED) throw Unavailable("the recorder did not start (no input device, or another app holds it)")
      r.startRecording()
      if (r.recordingState != AudioRecord.RECORDSTATE_RECORDING) throw Unavailable("another app holds the microphone")
    } catch (e: Exception) {
      r.release()
      throw if (e is Unavailable) e else Unavailable(e.message ?: "the recorder did not start")
    }
    return r
  }

  private fun close() {
    val r = record
    record = null
    try { r?.stop() } catch (_: Exception) { }
    try { r?.release() } catch (_: Exception) { }
  }

  private fun run() {
    try { Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO) } catch (_: Exception) { }
    /** When the last sound came, once the input had to be opened again; 0 otherwise. */
    var lostAt = 0L
    var heardAt = SystemClock.elapsedRealtime()
    try {
      while (running) {
        if (reopen.getAndSet(false) && lostAt == 0L) lostAt = heardAt
        if (lostAt != 0L) {
          close()
          try {
            record = open()
          } catch (e: Unavailable) {
            // Another feature may be holding it for a moment.
            if (SystemClock.elapsedRealtime() - lostAt > GIVE_UP_MS) throw e
            Thread.sleep(100)
            continue
          }
        }
        val x = FloatArray(frame)
        val n = record?.read(x, 0, frame, AudioRecord.READ_BLOCKING) ?: -1
        if (!running) break
        val now = SystemClock.elapsedRealtime()
        if (n <= 0) {
          if (lostAt == 0L) lostAt = heardAt
          if (now - lostAt > GIVE_UP_MS) throw Unavailable("the microphone stopped ($n)")
          Thread.sleep(20)
          continue
        }
        if (lostAt != 0L) {
          // What was missed while the input was being opened again.
          var missing = min(now - lostAt - 1000L * n / rate, MOST_FILLED_MS) * rate / 1000
          while (missing > 0) {
            val m = min(missing, frame.toLong()).toInt()
            give(FloatArray(m))
            missing -= m
          }
          lostAt = 0L
        }
        heardAt = now
        give(if (hushed || interrupted) FloatArray(n) else if (n == frame) x else x.copyOf(n))
      }
    } catch (_: Exception) {
      if (running) {
        stop()
        notice(Notice.LOST)
      }
    } finally {
      close()
      sound.close()
    }
  }

  private fun give(x: FloatArray) {
    if (sound.trySend(x).isFailure) throw Unavailable("the engine is too far behind")
  }

  private companion object {
    const val FRAMES_A_SECOND = 50
    /** As the SDK keeps for a phone that listens slower than the student reads. */
    const val MOST_WAITING_S = 60
    const val GIVE_UP_MS = 6000L
    const val MOST_FILLED_MS = 10_000L
  }
}
