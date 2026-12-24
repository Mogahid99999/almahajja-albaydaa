package expo.modules.quranlabtasmee

import ai.quranlab.tajweedformer.TajweedChunk
import ai.quranlab.tajweedformer.TajweedClient
import ai.quranlab.tajweedformer.TajweedError
import ai.quranlab.tajweedformer.TajweedEvent
import ai.quranlab.tajweedformer.TajweedHeads
import ai.quranlab.tajweedformer.TajweedModel
import ai.quranlab.tajweedformer.TajweedSession
import ai.quranlab.tajweedformer.TajweedSessionOptions
import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The تسميع engine on the phone: a thin bridge over the Quran Lab TajweedFormer SDK.
 *
 * The SDK only HEARS (sound units + tajweed heads per chunk); judging the recitation
 * (following the words, flagging mistakes) is done in JS against model.reference.
 *
 * Sharing (2026-12-24): everyone may use the engine. Quran Lab allowed the app to turn their
 * «share your recitations» sheet off for women and for guests (gender unknown); the JS caller
 * decides who that is and calls sharingOff() before the model is opened. For signed-in men
 * nothing is touched: the SDK asks them itself. Usage telemetry is never touched for anyone.
 *
 * Chunks are sent to JS incrementally: tokens from the first one JS does not have yet
 * (`from`), so a long take never re-sends what is settled.
 */
class QuranLabTasmeeModule : Module() {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  private val lock = Mutex()
  private var client: TajweedClient? = null
  private var model: TajweedModel? = null
  private var session: TajweedSession? = null
  private var take: Job? = null
  private var sentSettled = 0
  private var takeStartWall = 0L
  /** The heads of the last finished take: judged after it ends, never chunk by chunk. */
  private var lastHeads: TajweedHeads? = null

  /** Heads asked of every take: the CTC heads for following/judging, the attribute heads for tajweed. */
  private val takeHeads = listOf(
    "log_probs", "inter1_log_probs", "timing_log_probs",
    "gem", "attr_qalqalah", "attr_ghunna", "attr_tafkheem", "conf",
  )

  /** Small heads sent with every chunk (20 ms frames), for live tajweed hints. */
  private val liveHeads = listOf("gem", "attr_qalqalah", "attr_ghunna", "attr_tafkheem")

  override fun definition() = ModuleDefinition {
    Name("QuranLabTasmee")

    Events("onProgress", "onChunk", "onEvent")

    Function("isSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && BuildConfig.QURANLAB_KEY.isNotEmpty()
    }

    AsyncFunction("prepare") { promise: Promise ->
      scope.launch {
        try {
          val m = ensureModel()
          promise.resolve(modelInfo(m))
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    /**
     * Turns Quran Lab's sharing off on this install through the SDK's own setting
     * (TajweedSharing.setOn(false)): consent becomes «final» and the SDK never shows its sheet.
     * Never called with `true`: that would grant consent in the student's place.
     * Resolves false while the SDK does not offer sharing yet (nothing to turn off, no sheet either);
     * it is asked again before every take until it has been done once.
     */
    AsyncFunction("sharingOff") { promise: Promise ->
      scope.launch {
        try {
          val ctx = appContext.reactContext?.applicationContext ?: throw IllegalStateException("no_context")
          val prefs = ctx.getSharedPreferences("quranlab_tasmee", android.content.Context.MODE_PRIVATE)
          if (prefs.getBoolean("sharing_off", false)) {
            promise.resolve(true)
            return@launch
          }
          val c = lock.withLock { client ?: TajweedClient(ctx, BuildConfig.QURANLAB_KEY).also { client = it } }
          val done = try {
            c.sharing.setOn(false)
            true
          } catch (e: TajweedError) {
            // The SDK's own «sharing not offered yet» error; its class is not open to us, its code is.
            if (e.code != "sharing_unavailable") throw e
            false
          }
          if (done) prefs.edit().putBoolean("sharing_off", true).apply()
          promise.resolve(done)
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    AsyncFunction("diagnose") { promise: Promise ->
      scope.launch {
        try {
          val c = client
          promise.resolve(c?.diagnose()?.toJson())
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    /** The expected units of one ayah, word by word, with what the reference says about tajweed. */
    AsyncFunction("reference") { surah: Int, ayah: Int, promise: Promise ->
      scope.launch {
        try {
          val words = refWords(ensureModel(), surah, ayah)
          promise.resolve(words)
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    AsyncFunction("calibration") { promise: Promise ->
      scope.launch {
        try {
          promise.resolve(ensureModel().calibration?.json)
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    /**
     * Starts one take. source: "mic" (the SDK records the microphone itself) or "sample"
     * (the model's first sample clip, no microphone). Resolves once the take is running.
     */
    AsyncFunction("start") { source: String, context: String?, promise: Promise ->
      scope.launch {
        try {
          val m = ensureModel()
          lock.withLock {
            session?.cancel()
            take?.cancel()
            sentSettled = 0
            val opts = TajweedSessionOptions(context = context, heads = takeHeads)
            // Measured from before the take opens: the delay shown is never better than the truth.
            takeStartWall = SystemClock.elapsedRealtime()
            val s = if (source == "sample") {
              val clip = m.sampleClips.firstOrNull() ?: throw IllegalStateException("no_sample_clip")
              m.listen(clip, opts)
            } else {
              m.listen(opts)
            }
            session = s
            take = scope.launch {
              launch { s.events.collect { sendEvent("onEvent", eventMap(it)) } }
              s.chunks.collect { sendEvent("onChunk", chunkMap(it)) }
            }
          }
          promise.resolve(mapOf("chunkMs" to m.chunkMs(context ?: m.defaultContext)))
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    /** Ends the take and returns the whole take's heads (for judging tajweed after it). */
    AsyncFunction("finish") { promise: Promise ->
      scope.launch {
        try {
          val s = lock.withLock { session.also { session = null } }
          if (s == null) {
            promise.resolve(null)
            return@launch
          }
          val heads = s.finish()
          lastHeads = heads
          // Shapes only: the values stay on the native side for judge().
          promise.resolve(takeHeads.mapNotNull { n -> heads[n]?.let { h -> n to mapOf("frameMs" to h.frameMs, "frames" to h.frames, "classes" to h.classes) } }.toMap())
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    /**
     * Judges the last finished take, segment by segment (one ayah as recited each):
     * consonants/vowels (calibration sites + word readout), madd length and qalqalah.
     * segment = { units: number[], startMs, endMs, madd: { pos, cls, accepted: number[] }[] }
     */
    AsyncFunction("judge") { segments: List<Map<String, Any?>>, preset: String, promise: Promise ->
      scope.launch {
        try {
          val m = ensureModel()
          val heads = lastHeads ?: throw IllegalStateException("no_take")
          val cal = m.calibration ?: throw IllegalStateException("calibration_missing")
          val ro = Readout(cal, cal.defaultContext ?: "c16_l64")
          val out = segments.map { seg ->
            val units = (seg["units"] as List<*>).map { (it as Number).toInt() }.toIntArray()
            val start = (seg["startMs"] as Number).toDouble()
            val end = (seg["endMs"] as Number).toDouble()
            val madd = (seg["madd"] as? List<*>).orEmpty().map { x ->
              val mm = x as Map<*, *>
              Triple((mm["pos"] as Number).toInt(), mm["cls"] as String, (mm["accepted"] as List<*>).map { (it as Number).toInt() }.toIntArray())
            }
            mapOf(
              "sites" to ro.judge(heads, units, start, end, preset),
              "tajweed" to ro.tajweed(heads, units, start, end, preset, madd),
            )
          }
          promise.resolve(mapOf("segments" to out, "wordTaus" to ro.wordTaus()))
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    Function("cancel") {
      session?.cancel()
      session = null
      take?.cancel()
    }

    OnDestroy {
      session?.cancel()
      take?.cancel()
    }
  }

  private suspend fun ensureModel(): TajweedModel = lock.withLock {
    model?.let { return@withLock it }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) throw IllegalStateException("runtime_unsupported")
    val ctx = appContext.reactContext?.applicationContext ?: throw IllegalStateException("no_context")
    val c = client ?: TajweedClient(ctx, BuildConfig.QURANLAB_KEY).also { client = it }
    c.prefetch { done, total ->
      sendEvent("onProgress", mapOf("done" to done.toDouble(), "total" to total.toDouble()))
    }
    val m = c.model()
    model = m
    m
  }

  private suspend fun refWords(m: TajweedModel, surah: Int, ayah: Int): List<Map<String, Any?>> {
    val ref = m.reference ?: throw IllegalStateException("reference_missing")
    if (!ref.isDownloaded) ref.fetch()
    return ref.words(surah, ayah).map { w ->
            mapOf(
              "index" to w.index,
              "offset" to w.offset,
              "units" to w.units.toList(),
              "geminate" to w.flags.map { it.geminate },
              "qalqalah" to w.flags.map { it.qalqalah },
              "qalqalahSite" to w.flags.map { it.qalqalahSite },
              "ghunna" to w.flags.map { it.ghunna },
              "tafkheem" to w.flags.map { it.tafkheem },
              "madd" to w.madd.map { md ->
                mapOf(
                  "unit" to md.unit,
                  "maddClass" to md.maddClass.name,
                  "kind" to md.kind.name,
                  "allowed" to md.allowed.toList(),
                  "accepted" to md.accepted.toList(),
                  "canonical" to md.canonical,
                  "maddLetter" to md.maddLetter,
                )
              },
              "stoppableAfter" to w.stoppableAfter,
              // Every legal form (وصل / وقف / ابتداء, rawm, ishmam, cross-ayah wasl).
              "forms" to w.forms.map { f ->
                mapOf(
                  "start" to f.start.name,
                  "end" to f.end.name,
                  "mode" to f.mode.name,
                  "crossAyah" to f.crossAyah,
                  "wajh" to f.wajh,
                  "units" to f.units.toList(),
                )
              },
            )
          }
  }

  private fun modelInfo(m: TajweedModel): Map<String, Any?> = mapOf(
    "id" to m.id,
    "version" to m.version,
    "build" to m.build,
    "contexts" to m.contexts,
    "defaultContext" to m.defaultContext,
    "chunkMs" to m.chunkMs(),
    "backend" to m.backend.name,
    "tokens" to m.tokens.names,
    "blank" to m.tokens.blank,
    "wordBar" to m.tokens.wordBar,
    "hasReference" to (m.reference != null),
    "hasCalibration" to (m.calibration != null),
    "sampleClips" to m.sampleClips.map { mapOf("name" to it.name, "kind" to it.kind, "durationMs" to it.durationMs.toDouble()) },
  )

  private fun chunkMap(chunk: TajweedChunk): Map<String, Any?> {
    val d = chunk.decoded
    val from = sentSettled.coerceAtMost(d.tokens.size)
    val tail = d.tokens.subList(from, d.tokens.size).map { t ->
      mapOf(
        "id" to t.id,
        "name" to t.name,
        "firstMs" to t.firstMs.toDouble(),
        "peakMs" to t.peakMs.toDouble(),
        "lastMs" to t.lastMs.toDouble(),
        "confidence" to t.confidence.toDouble(),
      )
    }
    sentSettled = d.settled
    return mapOf(
      "index" to chunk.index,
      "startMs" to chunk.startMs.toDouble(),
      "endMs" to chunk.endMs.toDouble(),
      "wallMs" to (SystemClock.elapsedRealtime() - takeStartWall).toDouble(),
      "speech" to chunk.speech,
      "backend" to chunk.backend.name,
      "from" to from,
      "settled" to d.settled,
      "isFinal" to d.isFinal,
      "tokens" to tail,
      "firstFrame" to chunk.firstFrame,
      "heads" to headsMap(chunk.heads, liveHeads),
    )
  }

  private fun headsMap(heads: TajweedHeads, names: List<String>): Map<String, Any?> =
    names.mapNotNull { n ->
      val h = heads[n] ?: return@mapNotNull null
      n to mapOf(
        "frameMs" to h.frameMs,
        "frames" to h.frames,
        "classes" to h.classes,
        "classNames" to h.classNames,
        "values" to h.values.map { it.toDouble() },
      )
    }.toMap()

  private fun eventMap(e: TajweedEvent): Map<String, Any?> = when (e) {
    is TajweedEvent.SpeechStarted -> mapOf("type" to "speechStarted", "atMs" to e.atMs.toDouble())
    is TajweedEvent.SpeechEnded -> mapOf("type" to "speechEnded", "atMs" to e.atMs.toDouble(), "silenceMs" to e.silenceMs.toDouble())
    is TajweedEvent.Interrupted -> mapOf("type" to "interrupted")
    is TajweedEvent.Resumed -> mapOf("type" to "resumed")
    is TajweedEvent.BackendChanged -> mapOf("type" to "backendChanged", "backend" to e.backend.name, "fromChunk" to e.fromChunk)
    is TajweedEvent.Ended -> mapOf("type" to "ended", "reason" to e.reason.name, "error" to e.error?.code)
    else -> mapOf("type" to "other")
  }

  private fun reject(promise: Promise, e: Throwable) {
    if (e is TajweedError) {
      val cause = e.errorCause?.let { " [${it.stage}/${it.reason}${it.needs?.let { n -> " needs=$n" } ?: ""}]" } ?: ""
      promise.reject(e.code, "${e.message}$cause — ${e.fix}", e)
    } else {
      promise.reject("tasmee_failed", e.message ?: e.javaClass.simpleName, e)
    }
  }
}
