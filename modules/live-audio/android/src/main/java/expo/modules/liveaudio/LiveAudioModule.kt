package expo.modules.liveaudio

import android.content.Context
import android.media.AudioManager
import android.media.AudioRecordingConfiguration
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Instant mic without an audio cut (owner 2026-12-14: «عندما اضغط على زر فتح
 * المايك اثناء البث يتم كتم البث … ثانية او ثانيتين»).
 *
 * Opening the mic switches the live audio profile media → communication (the
 * hardware echo canceller needs the voice-call stream). WebRTC's playout
 * AudioTrack keeps the attributes it was created with, so it must be re-created.
 * Until now the app did that by unsubscribing every remote track and
 * subscribing again — two network round trips, 1–2 s of silence.
 *
 * restartPlayout() does what WebRTC's own audio thread does on a playout
 * restart — stopPlayout(), initPlayout(rate, channels, 1.0), startPlayout() — on
 * the phone, in ~0.1 s. initPlayout reads the CURRENT attributes (set by
 * LiveKit's configureAudio), and re-registers its buffer with the native side.
 *
 * Everything is reached by reflection (no Gradle dependency on LiveKit /
 * WebRTC): any failure answers false and the app falls back to the network
 * re-subscribe. The WebRTC ThreadChecker is detached before and after, so
 * WebRTC's own thread may call these methods again afterwards.
 */
class LiveAudioModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LiveAudio")

    Events("onMicSilenced")

    Function("startMicWatch") { startMicWatch() }

    Function("stopMicWatch") { stopMicWatch() }

    OnDestroy { stopMicWatch() }

    AsyncFunction("restartPlayout") {
      restartPlayout()
    }
  }

  private var micWatch: AudioManager.AudioRecordingCallback? = null
  private var micSilenced = false

  private fun audioManager(): AudioManager? =
    appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as AudioManager?

  /**
   * During a call Android keeps the app's recorder running but feeds it silence,
   * and tells nobody. The list covers every app's recordings and does not say
   * whose each one is, so this only raises the question: the caller checks its
   * own recorder's level before acting on it.
   */
  private fun startMicWatch(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    if (micWatch != null) return true
    val manager = audioManager() ?: return false
    val watch = object : AudioManager.AudioRecordingCallback() {
      override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>?) {
        val silenced = configs.orEmpty().any { it.isClientSilenced }
        if (silenced == micSilenced) return
        micSilenced = silenced
        sendEvent("onMicSilenced", mapOf("silenced" to silenced))
      }
    }
    manager.registerAudioRecordingCallback(watch, Handler(Looper.getMainLooper()))
    micWatch = watch
    return true
  }

  private fun stopMicWatch() {
    micWatch?.let { audioManager()?.unregisterAudioRecordingCallback(it) }
    micWatch = null
    micSilenced = false
  }

  private fun restartPlayout(): Boolean {
    val t0 = SystemClock.elapsedRealtime()
    return try {
      val holder = Class.forName("com.livekit.reactnative.LiveKitReactNative")
      val instance = holder.getField("INSTANCE").get(null)
      val adm = holder.getMethod("getAudioDeviceModule").invoke(instance)
        ?: return fail("no audio device module")
      val track = adm.javaClass.getField("audioOutput").get(adm) ?: return fail("no audioOutput")
      val cls = track.javaClass

      fun field(name: String) = cls.getDeclaredField(name).apply { isAccessible = true }
      val audioTrack = field("audioTrack").get(track) as AudioTrack?
      val audioThread = field("audioThread").get(track)
      if (audioTrack == null && audioThread == null) {
        // Playout isn't running: the next start already takes the new attributes.
        Log.i(TAG, "restart: playout not running, nothing to do")
        return true
      }
      if (audioTrack == null || audioThread == null) return fail("playout half-initialised")
      val sampleRate = audioTrack.sampleRate
      val channels = audioTrack.channelCount

      val checker = field("threadChecker").get(track)
      val detach = checker.javaClass.getMethod("detachThread")
      val stop = cls.getDeclaredMethod("stopPlayout").apply { isAccessible = true }
      val init = cls.getDeclaredMethod(
        "initPlayout",
        Int::class.javaPrimitiveType,
        Int::class.javaPrimitiveType,
        Double::class.javaPrimitiveType,
      ).apply { isAccessible = true }
      val start = cls.getDeclaredMethod("startPlayout").apply { isAccessible = true }

      // Precheck (review I1): the new attributes must give a working AudioTrack
      // BEFORE we stop the running one — a stop with no start after it would
      // leave WebRTC asserting on its next stopPlayout (SIGABRT).
      if (!probeTrack(track, cls, sampleRate, channels)) return fail("probe track refused")

      try {
        detach.invoke(checker)
        if (stop.invoke(track) != true) return fail("stopPlayout refused")
        // Stopped: from here playout MUST come back (WebRTC still thinks it is
        // playing), so a failed start is tried once more before giving up.
        var ok = false
        for (attempt in 1..2) {
          val frames = init.invoke(track, sampleRate, channels, 1.0) as Int
          if (frames >= 0 && start.invoke(track) == true) {
            ok = true
            break
          }
          Log.w(TAG, "restart: attempt $attempt did not start (frames=$frames)")
          detach.invoke(checker)
        }
        if (!ok) {
          parkSafely(track, cls, sampleRate, channels)
          return fail("playout did not start again")
        }
      } finally {
        detach.invoke(checker)
      }
      Log.i(TAG, "restart ok ${SystemClock.elapsedRealtime() - t0} ms (${sampleRate} Hz, $channels ch)")
      true
    } catch (e: Throwable) {
      fail("${e.javaClass.simpleName}: ${e.cause?.message ?: e.message}")
    }
  }

  /** A throw-away AudioTrack with the attributes initPlayout will use: proof it can be created. */
  private fun probeTrack(track: Any, cls: Class<*>, sampleRate: Int, channels: Int): Boolean {
    var probe: AudioTrack? = null
    return try {
      val attrsField = runCatching { cls.getDeclaredField("audioAttributes") }.getOrNull()
        ?.apply { isAccessible = true }
      val attrs = attrsField?.get(track) as android.media.AudioAttributes?
        ?: return true // unknown field layout: initPlayout's own checks remain
      val mask = if (channels == 1) android.media.AudioFormat.CHANNEL_OUT_MONO
        else android.media.AudioFormat.CHANNEL_OUT_STEREO
      val min = AudioTrack.getMinBufferSize(sampleRate, mask, android.media.AudioFormat.ENCODING_PCM_16BIT)
      if (min <= 0) return false
      probe = AudioTrack.Builder()
        .setAudioAttributes(attrs)
        .setAudioFormat(
          android.media.AudioFormat.Builder()
            .setEncoding(android.media.AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(sampleRate)
            .setChannelMask(mask)
            .build(),
        )
        .setBufferSizeInBytes(min)
        .setTransferMode(AudioTrack.MODE_STREAM)
        .build()
      probe.state == AudioTrack.STATE_INITIALIZED
    } catch (e: Throwable) {
      Log.w(TAG, "probe: ${e.javaClass.simpleName}: ${e.message}")
      false
    } finally {
      runCatching { probe?.release() }
    }
  }

  /**
   * Stopped but could not start again: leave the object in a state WebRTC's own
   * stopPlayout accepts (a non-null, unstarted thread and track), so the next
   * native stop is a no-op instead of an assertion crash.
   */
  private fun parkSafely(track: Any, cls: Class<*>, sampleRate: Int, channels: Int) {
    try {
      fun field(name: String) = cls.getDeclaredField(name).apply { isAccessible = true }
      val mask = if (channels == 1) android.media.AudioFormat.CHANNEL_OUT_MONO
        else android.media.AudioFormat.CHANNEL_OUT_STEREO
      val min = AudioTrack.getMinBufferSize(sampleRate, mask, android.media.AudioFormat.ENCODING_PCM_16BIT)
      @Suppress("DEPRECATION")
      val dummy = AudioTrack(
        android.media.AudioManager.STREAM_MUSIC, sampleRate, mask,
        android.media.AudioFormat.ENCODING_PCM_16BIT, maxOf(min, 1024), AudioTrack.MODE_STREAM,
      )
      if (field("audioTrack").get(track) == null) field("audioTrack").set(track, dummy)
      else dummy.release()
      if (field("audioThread").get(track) == null) {
        val threadCls = cls.declaredClasses.first { it.simpleName == "AudioTrackThread" }
        val ctor = threadCls.getDeclaredConstructor(cls, String::class.java).apply { isAccessible = true }
        field("audioThread").set(track, ctor.newInstance(track, "LiveAudioParked"))
      }
      Log.w(TAG, "parked playout safely")
    } catch (e: Throwable) {
      Log.w(TAG, "park failed: ${e.javaClass.simpleName}: ${e.message}")
    }
  }

  private fun fail(why: String): Boolean {
    Log.w(TAG, "restart failed: $why")
    return false
  }

  private companion object {
    const val TAG = "LiveAudio"
  }
}
