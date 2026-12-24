package expo.modules.quranlabtasmee

import ai.quranlab.tajweedformer.TajweedCalibration
import ai.quranlab.tajweedformer.TajweedHeads
import org.json.JSONObject
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max

/**
 * Quran Lab's documented readout for consonants and vowels (the calibration's `sites` and
 * `word` blocks), run on the heads of a finished take.
 *
 * For each unit of the expected path, every single edit (substitute, delete, insert a vowel
 * after a vowel-less consonant) is scored by the exact full-sequence CTC log-likelihood ratio
 * against the expected path, on `log_probs` and on `inter1_log_probs` ('|' merged into blank),
 * fused a*llr1 + (1-a)*llr2 and clipped. Thresholds, statuses and fusion weights are read from
 * the model's calibration, never copied into code.
 *
 * Speed: one forward and one backward pass of the expected path per head; each alternative
 * then costs O(frames) (its prefix reuses the forward, its suffix the backward). Checked against
 * the plain full forward per alternative: equal to 1e-14 nats.
 */
internal class Readout(private val cal: TajweedCalibration, private val context: String) {
  private val ctx: JSONObject = JSONObject(cal.json).getJSONObject("contexts").getJSONObject(context)
  private val clipLo: Double
  private val clipHi: Double

  init {
    val clip = ctx.getJSONObject("fusion").getJSONArray("clip")
    clipLo = clip.getDouble(0)
    clipHi = clip.getDouble(1)
  }

  fun wordTaus(): Map<String, Double> {
    val p = ctx.getJSONObject("word").getJSONObject("presets")
    return p.keys().asSequence().associateWith { p.getJSONObject(it).getDouble("tau") }
  }

  private fun weight(cls: String): Double = cal.fusionWeight(context, cls) ?: 0.8
  private fun siteOn(cls: String): Boolean = cal.status(context, cls) == "validated"
  private fun threshold(cls: String, preset: String): Double? = cal.threshold(context, cls, preset)

  /**
   * One segment (one stretch of speech said once). Returns, per unit position, the best
   * alternative (largest fused value) and, when a validated site class passes its threshold at
   * `preset`, `flag`: the alternative that passes it by the widest margin (the documented
   * per-site readout; this is what the student is shown).
   */
  fun judge(heads: TajweedHeads, units: IntArray, startMs: Double, endMs: Double, preset: String): List<Map<String, Any?>> {
    val h1 = heads["log_probs"] ?: throw IllegalStateException("no_log_probs")
    val h2 = heads["inter1_log_probs"] ?: throw IllegalStateException("no_inter1")
    val C = h1.classes
    val f0 = max(0, (startMs / h1.frameMs).toInt() - 2)
    val f1 = minOf(h1.frames, (endMs / h1.frameMs).toInt() + 3)
    val T = f1 - f0
    if (T <= 1 || units.isEmpty()) return emptyList()
    val lpA = DoubleArray(T * C) { h1.values[f0 * C + it].toDouble() }
    val lpB = DoubleArray(T * C) { h2.values[f0 * C + it].toDouble() }
    for (t in 0 until T) { // inter1: '|' merged into blank, then never
      lpB[t * C + BLANK] = lse(lpB[t * C + BLANK], lpB[t * C + BAR])
      lpB[t * C + BAR] = NEG
    }
    val pa = Path(lpA, T, C, units)
    val pb = Path(lpB, T, C, units)
    val out = ArrayList<Map<String, Any?>>()
    val n = units.size
    for (p in 0 until n) {
      val u = units[p]
      var best: DoubleArray? = null // fused, got, kind (0 sub, 1 del, 2 ins)
      var bestCls = ""
      var flag: Map<String, Any?>? = null
      var flagMargin = 0.0
      fun consider(cls: String, a: Int, mid: IntArray, b: Int, got: Int, kind: Int) {
        val w = weight(cls)
        val f = (w * (pa.alt(a, mid, b) - pa.ll) + (1 - w) * (pb.alt(a, mid, b) - pb.ll)).coerceIn(clipLo, clipHi)
        if (siteOn(cls)) {
          val th = threshold(cls, preset)
          if (th != null && f > th && (flag == null || f - th > flagMargin)) {
            flagMargin = f - th
            flag = mapOf("cls" to cls, "got" to got, "kind" to kindName(kind), "fused" to f, "margin" to f - th)
          }
        }
        if (best == null || f > best!![0]) {
          best = doubleArrayOf(f, got.toDouble(), kind.toDouble())
          bestCls = cls
        }
      }
      if (isCons(u)) {
        for (c in 2..30) if (c != u) consider("cons_sub", p, intArrayOf(c), p + 1, c, 0)
        consider("cons_del", p, IntArray(0), p + 1, -1, 1)
        if (p + 1 >= n || !isVowel(units[p + 1])) {
          for (v in 31..36) consider("vowel_ins", p + 1, intArrayOf(v), p + 1, v, 2)
        }
      } else if (isVowel(u)) {
        for (v in 31..36) {
          if (v == u) continue
          val cls = when {
            v - 3 == u -> "short_to_long"
            v + 3 == u -> "long_to_short"
            else -> "vowel_sub"
          }
          consider(cls, p, intArrayOf(v), p + 1, v, 0)
        }
        consider("vowel_del", p, IntArray(0), p + 1, -1, 1)
      }
      val b = best ?: continue
      out.add(mapOf(
        "pos" to p,
        "cls" to bestCls,
        "exp" to u,
        "got" to b[1].toInt(),
        "kind" to kindName(b[2].toInt()),
        "fused" to b[0],
        "site" to (flag != null),
        "flag" to flag,
      ))
    }
    return out
  }

  /**
   * Madd length and qalqalah (calibration `madd` and `qalqalah` blocks) from the timing head.
   * maddSites: position in `units` of a long vowel, its madd class (FIXED2/MUTTASIL/FREE/LAZIM)
   * and the counts the reference accepts. Returns the measured count per madd site and the
   * qalqalah burst per qalqalah site (a qalqalah letter with no vowel after it).
   */
  fun tajweed(
    heads: TajweedHeads, units: IntArray, startMs: Double, endMs: Double, preset: String,
    maddSites: List<Triple<Int, String, IntArray>>,
  ): Map<String, Any?> {
    val th = heads["timing_log_probs"] ?: throw IllegalStateException("no_timing")
    val C = th.classes
    val f0 = max(0, (startMs / th.frameMs).toInt() - 4)
    val f1 = minOf(th.frames, (endMs / th.frameMs).toInt() + 6)
    val T = f1 - f0
    if (T <= 1 || units.isEmpty()) return emptyMap()
    val lp = DoubleArray(T * C) { th.values[f0 * C + it].toDouble() }
    val span = viterbiSpans(lp, T, C, units) // per unit: [first, last] frame (local), or -1
    val shorts = units.indices.filter { units[it] in 31..33 && span[it][0] >= 0 }
      .map { (span[it][1] - span[it][0] + 1).toDouble() }.sorted()
    val madd = ArrayList<Map<String, Any?>>()
    val m = ctx.getJSONObject("madd")
    val minShort = m.optInt("min_short_vowels", 3)
    if (m.optString("status") == "validated" && shorts.size >= minShort) {
      val median = if (shorts.size % 2 == 1) shorts[shorts.size / 2] else (shorts[shorts.size / 2 - 1] + shorts[shorts.size / 2]) / 2
      val cutsAll = m.optJSONObject("preset_cuts")?.optJSONObject(preset) ?: m.getJSONObject("cuts")
      for ((pos, cls, accepted) in maddSites) {
        val key = cls.lowercase()
        val cuts = cutsAll.optJSONObject(key) ?: continue
        if (cuts.optString("status") == "off" || span[pos][0] < 0) continue
        val r = (span[pos][1] - span[pos][0] + 1) / median
        val count = when {
          r < cuts.getDouble("2|4") -> 2
          r < cuts.getDouble("4|6") -> 4
          else -> 6
        }
        madd.add(mapOf("pos" to pos, "cls" to cls, "ratio" to r, "count" to count, "flagged" to (count !in accepted)))
      }
    }
    val qal = ArrayList<Map<String, Any?>>()
    val q = ctx.optJSONObject("qalqalah")
    val qh = heads["attr_qalqalah"]
    if (q != null && qh != null && q.optString("status") != "off") {
      val tau = q.optJSONObject("preset_tau")?.optDouble(preset, q.getDouble("tau")) ?: q.getDouble("tau")
      for (pos in units.indices) {
        if (units[pos] !in QALQALAH || (pos + 1 < units.size && isVowel(units[pos + 1])) || span[pos][0] < 0) continue
        val e = f0 + span[pos][1]
        val a = e + 2
        val b = minOf(qh.frames, e + 14)
        if (b <= a) continue
        var sum = 0.0
        for (f in a until b) sum += qh.values[f * qh.classes + 1] + qh.values[f * qh.classes + 2]
        val pb = sum / (b - a)
        qal.add(mapOf("pos" to pos, "p" to pb, "flagged" to (pb < tau)))
      }
    }
    return mapOf(
      "madd" to madd,
      "qalqalah" to qal,
      "qalqalahStatus" to (q?.optString("status") ?: "off"),
    )
  }

  /** Best single alignment of the expected path on the timing head: frames each unit holds. */
  private fun viterbiSpans(lp: DoubleArray, T: Int, C: Int, U: IntArray): Array<IntArray> {
    val S = 2 * U.size + 1
    val E = IntArray(S) { if (it % 2 == 1) U[it / 2] else BLANK }
    val v = DoubleArray(T * S) { NEG }
    val bp = IntArray(T * S)
    v[0] = lp[E[0]]
    if (S > 1) v[1] = lp[E[1]]
    for (t in 1 until T) for (s in 0 until S) {
      var best = v[(t - 1) * S + s]; var from = s
      if (s >= 1 && v[(t - 1) * S + s - 1] > best) { best = v[(t - 1) * S + s - 1]; from = s - 1 }
      if (s >= 2 && E[s] != BLANK && E[s] != E[s - 2] && v[(t - 1) * S + s - 2] > best) { best = v[(t - 1) * S + s - 2]; from = s - 2 }
      if (best > NEG / 2) { v[t * S + s] = best + lp[t * C + E[s]]; bp[t * S + s] = from }
    }
    var s = if (S > 1 && v[(T - 1) * S + S - 2] > v[(T - 1) * S + S - 1]) S - 2 else S - 1
    val spans = Array(U.size) { intArrayOf(-1, -1) }
    for (t in T - 1 downTo 0) {
      if (s % 2 == 1) {
        val k = s / 2
        if (spans[k][1] < 0) spans[k][1] = t
        spans[k][0] = t
      }
      if (t > 0) s = bp[t * S + s]
    }
    return spans
  }

  /** Forward/backward of the expected path on one head, and single-edit alternatives from them. */
  private class Path(val lp: DoubleArray, val T: Int, val C: Int, val U: IntArray) {
    val S = 2 * U.size + 1
    val E = IntArray(S) { if (it % 2 == 1) U[it / 2] else BLANK }
    val al = DoubleArray(T * S) { NEG }
    val be = DoubleArray(T * S) { NEG }
    val ll: Double

    init {
      al[0] = lp[E[0]]
      if (S > 1) al[1] = lp[E[1]]
      for (t in 1 until T) for (s in 0 until S) {
        var v = al[(t - 1) * S + s]
        if (s >= 1) v = lse(v, al[(t - 1) * S + s - 1])
        if (s >= 2 && E[s] != BLANK && E[s] != E[s - 2]) v = lse(v, al[(t - 1) * S + s - 2])
        al[t * S + s] = if (v > NEG / 2) v + lp[t * C + E[s]] else NEG
      }
      be[(T - 1) * S + S - 1] = 0.0
      if (S > 1) be[(T - 1) * S + S - 2] = 0.0
      for (t in T - 2 downTo 0) for (s in 0 until S) {
        var v = be[(t + 1) * S + s] + lp[(t + 1) * C + E[s]]
        if (s + 1 < S) v = lse(v, be[(t + 1) * S + s + 1] + lp[(t + 1) * C + E[s + 1]])
        if (s + 2 < S && E[s + 2] != BLANK && E[s + 2] != E[s]) v = lse(v, be[(t + 1) * S + s + 2] + lp[(t + 1) * C + E[s + 2]])
        be[t * S + s] = v
      }
      ll = if (S > 1) lse(al[(T - 1) * S + S - 1], al[(T - 1) * S + S - 2]) else al[(T - 1) * S]
    }

    /** log-likelihood of U[0 until a] + mid + U[b until n]. */
    fun alt(a: Int, mid: IntArray, b: Int): Double {
      val n = U.size
      val K = 2 * a + 2 * mid.size
      val extra = K - 2 * a // local states 2a+1..K
      fun lab(s: Int): Int = when {
        s <= 2 * a -> E[s]
        s <= K -> { val j = s - 2 * a - 1; if (j % 2 == 0) mid[j / 2] else BLANK }
        else -> E[s - K + 2 * b]
      }
      val loc = DoubleArray(T * max(extra, 1)) { NEG }
      fun A(t: Int, s: Int): Double = when {
        s < 0 -> NEG
        s <= 2 * a -> al[t * S + s]
        else -> loc[t * extra + (s - 2 * a - 1)]
      }
      for (t in 0 until T) for (s in 2 * a + 1..K) {
        val idx = t * extra + (s - 2 * a - 1)
        if (t == 0) { loc[idx] = if (s <= 1) lp[lab(s)] else NEG; continue }
        var v = lse(A(t - 1, s), A(t - 1, s - 1))
        if (s >= 2 && lab(s) != BLANK && lab(s) != lab(s - 2)) v = lse(v, A(t - 1, s - 2))
        loc[idx] = if (v > NEG / 2) v + lp[t * C + lab(s)] else NEG
      }
      if (b == n) return lse(A(T - 1, K), A(T - 1, K - 1))
      val first = lab(K + 1)
      val skip = K - 1 >= 0 && lab(K - 1) != first
      var acc = NEG
      for (t in 0 until T) {
        var inn = if (t == 0) (if (K + 1 == 1) 0.0 else NEG) else {
          var x = A(t - 1, K)
          if (skip) x = lse(x, A(t - 1, K - 1))
          x
        }
        if (inn > NEG / 2) acc = lse(acc, inn + lp[t * C + first] + be[t * S + 2 * b + 1])
      }
      return acc
    }
  }

  companion object {
    const val BLANK = 0
    const val BAR = 1
    const val NEG = -1e30
    /** ب ج د ط ق */
    val QALQALAH = setOf(3, 6, 9, 17, 22)
    fun kindName(k: Int) = when (k) { 0 -> "sub"; 1 -> "del"; else -> "ins" }
    fun isCons(u: Int) = u in 2..30
    fun isVowel(u: Int) = u in 31..36
    fun lse(a: Double, b: Double): Double {
      val m = max(a, b)
      if (m <= NEG / 2) return NEG
      return m + ln(exp(a - m) + exp(b - m))
    }
  }
}
