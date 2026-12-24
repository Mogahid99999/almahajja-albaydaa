package expo.modules.quranlabtasmee

import ai.quranlab.tajweedformer.TajweedChunk
import ai.quranlab.tajweedformer.TajweedClient
import ai.quranlab.tajweedformer.TajweedError
import ai.quranlab.tajweedformer.TajweedEvent
import ai.quranlab.tajweedformer.TajweedHeads
import ai.quranlab.tajweedformer.TajweedModel
import ai.quranlab.tajweedformer.TajweedSession
import ai.quranlab.tajweedformer.TajweedSessionOptions
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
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
import org.json.JSONArray
import org.json.JSONObject
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * The تسميع engine on the phone: a thin bridge over the Quran Lab TajweedFormer SDK.
 *
 * The SDK only HEARS (sound units + tajweed heads per chunk); judging the recitation
 * (following the words, flagging mistakes) is done in JS against model.reference.
 *
 * Owner decision 2026-12-23: the SDK shows Quran Lab's own «share your recitations»
 * sheet to whoever uses it, so the app must only call prepare() for signed-in male
 * students. This module does not decide that; the JS caller does.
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

    /** LAB ONLY: see runFiles. dir is a folder the app can read (its external files dir). */
    AsyncFunction("runFiles") { outName: String, limit: Int, promise: Promise ->
      scope.launch {
        try {
          val ctx = appContext.reactContext?.applicationContext ?: throw IllegalStateException("no_context")
          val dir = File(ctx.getExternalFilesDir(null), "tasmee-in")
          runFiles(dir, outName, limit)
          promise.resolve(dir.absolutePath)
        } catch (e: Throwable) {
          reject(promise, e)
        }
      }
    }

    /**
     * LAB ONLY: keeps the last take on the phone (<external files>/tasmee-takes/<name>.json with
     * the lab's own record, .bin with the heads) so it can be judged again on the computer.
     */
    AsyncFunction("saveTake") { name: String, record: String, promise: Promise ->
      scope.launch {
        try {
          val heads = lastHeads ?: throw IllegalStateException("no_take")
          val ctx = appContext.reactContext?.applicationContext ?: throw IllegalStateException("no_context")
          val dir = File(ctx.getExternalFilesDir(null), "tasmee-takes").apply { mkdirs() }
          val meta = JSONObject(record)
          meta.put("heads", writeHeads(File(dir, "$name.bin"), heads))
          File(dir, "$name.json").writeText(meta.toString())
          promise.resolve(File(dir, "$name.json").absolutePath)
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

  /**
   * LAB ONLY. Runs every <dir>/<reciter>_<sss><aaa>.mp3 through the model, no microphone,
   * and writes for each one <dir>/../tasmee-out/<reciter>_<sss><aaa>.json (the tokens heard, the
   * ayah's reference words) and .bin (the take's heads as float32, for judging on the
   * computer). Used to measure how often correct recitation gets flagged.
   */
  private suspend fun runFiles(dir: File, outName: String, limit: Int) {
    val m = ensureModel()
    // Next to the input, not inside it: adb creates the input folder and the app cannot write there.
    val outDir = File(dir.parentFile, outName).apply { mkdirs() }
    // Flat <reciter>_<sss><aaa>.mp3 files in a folder the app made itself: folders that adb
    // creates belong to the shell user and the app cannot list them.
    dir.mkdirs()
    val files = dir.listFiles { f -> f.name.endsWith(".mp3") }.orEmpty()
      .map { f -> f.nameWithoutExtension.substringBefore('_') to f }
      .sortedBy { it.second.name }
      .let { if (limit > 0) it.take(limit) else it }
    val cal = m.calibration?.json
    if (cal != null) File(outDir, "calibration.json").writeText(cal)
    files.forEachIndexed { k, (reciter, f) ->
      val tag = f.nameWithoutExtension
      sendEvent("onEvent", mapOf("type" to "batch", "done" to k, "total" to files.size, "name" to tag))
      if (File(outDir, "$tag.json").exists()) return@forEachIndexed
      try {
        val code = f.nameWithoutExtension.substringAfter('_')
        val surah = code.take(3).toInt()
        val ayah = code.drop(3).toInt()
        val (pcm, rate) = decodeMono(f)
        val opts = TajweedSessionOptions(context = null, heads = takeHeads)
        val s = m.listen(pcm, rate, opts)
        var last: TajweedChunk? = null
        val all = ArrayList<Map<String, Any?>>()
        s.chunks.collect { c ->
          last = c
        }
        val heads = s.finish()
        last?.decoded?.tokens?.forEach { t ->
          all.add(mapOf("id" to t.id, "name" to t.name, "firstMs" to t.firstMs, "lastMs" to t.lastMs, "confidence" to t.confidence))
        }
        val meta = JSONObject()
        meta.put("reciter", reciter).put("surah", surah).put("ayah", ayah)
        meta.put("durationMs", pcm.size * 1000L / rate)
        meta.put("tokens", JSONArray(all.map { JSONObject(it) }))
        meta.put("reference", JSONArray(refWords(m, surah, ayah).map { JSONObject(it) }))
        meta.put("heads", writeHeads(File(outDir, "$tag.bin"), heads))
        // The readout run here too, on a plain path (first word started, last word stopped,
        // canonical otherwise), so the phone's numbers can be checked against the computer's.
        val cal = m.calibration
        if (cal != null) {
          val ref = refWords(m, surah, ayah)
          val path = ArrayList<Int>()
          ref.forEachIndexed { k, w ->
            @Suppress("UNCHECKED_CAST")
            val forms = w["forms"] as List<Map<String, Any?>>
            val want = Pair(if (k == 0) "IBTIDA" else "WASL", if (k == ref.size - 1) "WAQF" else "WASL")
            val f = forms.firstOrNull { it["start"] == want.first && it["end"] == want.second && it["mode"] == "PLAIN" && it["crossAyah"] == false }
            @Suppress("UNCHECKED_CAST")
            val units = (f?.get("units") ?: w["units"]) as List<Int>
            path.addAll(units.filter { it > 1 })
          }
          val ro = Readout(cal, cal.defaultContext ?: "c16_l64")
          val sites = ro.judge(heads, path.toIntArray(), 0.0, pcm.size * 1000.0 / rate, "strict")
          meta.put("check", JSONObject().put("units", JSONArray(path)).put("sites", JSONArray(sites.map { JSONObject(it) })))
        }
        File(outDir, "$tag.json").writeText(meta.toString())
      } catch (e: Throwable) {
        File(outDir, "$tag.error.txt").writeText("${e.javaClass.simpleName}: ${e.message}")
      }
    }
    sendEvent("onEvent", mapOf("type" to "batch", "done" to files.size, "total" to files.size, "name" to "done"))
  }

  /** mp3 → mono float PCM at the file's own rate (the SDK resamples). */
  /** The heads as float32 little-endian, one after the other; returns where each one is. */
  private fun writeHeads(file: File, heads: TajweedHeads): JSONArray {
    val headMeta = JSONArray()
    DataOutputStream(FileOutputStream(file).buffered()).use { out ->
      var offset = 0L
      for (n in takeHeads) {
        val h = heads[n] ?: continue
        val bb = ByteBuffer.allocate(h.values.size * 4).order(ByteOrder.LITTLE_ENDIAN)
        h.values.forEach { bb.putFloat(it) }
        out.write(bb.array())
        headMeta.put(JSONObject().put("name", n).put("frames", h.frames).put("classes", h.classes)
          .put("frameMs", h.frameMs).put("offset", offset).put("classNames", JSONArray(h.classNames)))
        offset += h.values.size * 4L
      }
    }
    return headMeta
  }

  private fun decodeMono(f: File): Pair<FloatArray, Int> {
    val ex = MediaExtractor()
    ex.setDataSource(f.absolutePath)
    val track = (0 until ex.trackCount).first { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith("audio/") }
    ex.selectTrack(track)
    val fmt = ex.getTrackFormat(track)
    val codec = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME)!!)
    codec.configure(fmt, null, null, 0)
    codec.start()
    var rate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
    var channels = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    val out = ArrayList<Float>(rate * 30)
    val info = MediaCodec.BufferInfo()
    var inDone = false
    var outDone = false
    while (!outDone) {
      if (!inDone) {
        val i = codec.dequeueInputBuffer(10_000)
        if (i >= 0) {
          val n = ex.readSampleData(codec.getInputBuffer(i)!!, 0)
          if (n < 0) {
            codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inDone = true
          } else {
            codec.queueInputBuffer(i, 0, n, ex.sampleTime, 0)
            ex.advance()
          }
        }
      }
      val o = codec.dequeueOutputBuffer(info, 10_000)
      if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        rate = codec.outputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        channels = codec.outputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      } else if (o >= 0) {
        val b = codec.getOutputBuffer(o)!!.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        b.position(info.offset / 2)
        val count = info.size / 2
        var c = 0
        while (c + channels <= count) {
          var sum = 0f
          for (ch in 0 until channels) sum += b.get()
          out.add(sum / channels / 32768f)
          c += channels
        }
        codec.releaseOutputBuffer(o, false)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outDone = true
      }
    }
    codec.stop(); codec.release(); ex.release()
    return out.toFloatArray() to rate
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
