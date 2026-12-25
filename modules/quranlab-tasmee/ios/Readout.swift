import Foundation
import TajweedFormer

/// Quran Lab's documented readout for consonants and vowels, madd length and qalqalah, run on the
/// heads of a finished take. The same as android/…/Readout.kt, line for line in what it computes:
/// a change in one is made in the other. The method and its check are described there.
final class Readout {
  private static let blank = 0
  private static let bar = 1
  private static let neg = -1e30
  /// ب ج د ط ق
  private static let qalqalahUnits: Set<Int> = [3, 6, 9, 17, 22]

  struct MaddSite {
    let pos: Int
    let cls: String
    let accepted: [Int]
  }
  enum Failure: Error { case missing(String) }

  private let cal: TajweedCalibration
  private let context: String
  private let ctx: [String: Any]
  private let clipLo: Double
  private let clipHi: Double

  init(_ cal: TajweedCalibration, context: String) throws {
    self.cal = cal
    self.context = context
    let root = try JSONSerialization.jsonObject(with: cal.data) as? [String: Any]
    guard let ctx = (root?["contexts"] as? [String: Any])?[context] as? [String: Any],
      let clip = (ctx["fusion"] as? [String: Any])?["clip"] as? [NSNumber], clip.count >= 2 else {
      throw Failure.missing("calibration_context")
    }
    self.ctx = ctx
    clipLo = clip[0].doubleValue
    clipHi = clip[1].doubleValue
  }

  private static func number(_ x: Any?) -> Double? { (x as? NSNumber)?.doubleValue }

  func wordTaus() -> [String: Double] {
    let presets = (ctx["word"] as? [String: Any])?["presets"] as? [String: Any] ?? [:]
    return presets.compactMapValues { Self.number(($0 as? [String: Any])?["tau"]) }
  }

  private static func kindName(_ k: Int) -> String { k == 0 ? "sub" : k == 1 ? "del" : "ins" }
  private static func isCons(_ u: Int) -> Bool { u >= 2 && u <= 30 }
  private static func isVowel(_ u: Int) -> Bool { u >= 31 && u <= 36 }
  @inline(__always) fileprivate static func lse(_ a: Double, _ b: Double) -> Double {
    let m = a > b ? a : b
    if m <= neg / 2 { return neg }
    return m + log(exp(a - m) + exp(b - m))
  }

  /// Per unit position: the best single edit, and the validated site class that passes its threshold by the widest margin.
  func judge(_ heads: TajweedHeads, units: [Int], startMs: Double, endMs: Double, preset: String) throws -> [[String: Any]] {
    guard let h1 = heads["log_probs"] else { throw Failure.missing("no_log_probs") }
    guard let h2 = heads["inter1_log_probs"] else { throw Failure.missing("no_inter1") }
    let C = h1.classes
    let f0 = max(0, Int(startMs / Double(h1.frameMs)) - 2)
    let f1 = min(h1.frames, h2.frames, Int(endMs / Double(h1.frameMs)) + 3)
    let T = f1 - f0
    if T <= 1 || units.isEmpty { return [] }
    let v1 = h1.values
    let v2 = h2.values
    var lpA = [Double](repeating: 0, count: T * C)
    var lpB = [Double](repeating: 0, count: T * C)
    for i in 0..<(T * C) {
      lpA[i] = Double(v1[f0 * C + i])
      lpB[i] = Double(v2[f0 * C + i])
    }
    for t in 0..<T { // inter1: '|' merged into blank, then never
      lpB[t * C + Self.blank] = Self.lse(lpB[t * C + Self.blank], lpB[t * C + Self.bar])
      lpB[t * C + Self.bar] = Self.neg
    }
    let pa = Path(lpA, T: T, C: C, units: units)
    let pb = Path(lpB, T: T, C: C, units: units)

    // Each class's weight and threshold once per call, not once per alternative.
    var known: [String: (w: Double, th: Double?)] = [:]
    func facts(_ cls: String) -> (w: Double, th: Double?) {
      if let k = known[cls] { return k }
      let on = cal.status(context: context, class: cls) == "validated"
      let k = (w: cal.fusionWeight(context: context, class: cls) ?? 0.8, th: on ? cal.threshold(context: context, class: cls, preset: preset) : nil)
      known[cls] = k
      return k
    }

    var out: [[String: Any]] = []
    let n = units.count
    for p in 0..<n {
      let u = units[p]
      var best: (f: Double, got: Int, kind: Int, cls: String)?
      var flag: (f: Double, got: Int, kind: Int, cls: String, margin: Double)?
      func consider(_ cls: String, _ a: Int, _ mid: Int?, _ b: Int, _ got: Int, _ kind: Int) {
        let k = facts(cls)
        let raw = k.w * (pa.alt(a, mid, b) - pa.ll) + (1 - k.w) * (pb.alt(a, mid, b) - pb.ll)
        let f = min(max(raw, clipLo), clipHi)
        if let th = k.th, f > th, flag == nil || f - th > flag!.margin {
          flag = (f: f, got: got, kind: kind, cls: cls, margin: f - th)
        }
        if best == nil || f > best!.f { best = (f: f, got: got, kind: kind, cls: cls) }
      }
      if Self.isCons(u) {
        for c in 2...30 where c != u { consider("cons_sub", p, c, p + 1, c, 0) }
        consider("cons_del", p, nil, p + 1, -1, 1)
        if p + 1 >= n || !Self.isVowel(units[p + 1]) {
          for v in 31...36 { consider("vowel_ins", p + 1, v, p + 1, v, 2) }
        }
      } else if Self.isVowel(u) {
        for v in 31...36 where v != u {
          let cls = v - 3 == u ? "short_to_long" : v + 3 == u ? "long_to_short" : "vowel_sub"
          consider(cls, p, v, p + 1, v, 0)
        }
        consider("vowel_del", p, nil, p + 1, -1, 1)
      }
      guard let b = best else { continue }
      var site: [String: Any] = [
        "pos": p, "cls": b.cls, "exp": u, "got": b.got, "kind": Self.kindName(b.kind), "fused": b.f, "site": flag != nil,
      ]
      if let g = flag {
        let mark: [String: Any] = ["cls": g.cls, "got": g.got, "kind": Self.kindName(g.kind), "fused": g.f, "margin": g.margin]
        site["flag"] = mark
      } else {
        site["flag"] = NSNull()
      }
      out.append(site)
    }
    return out
  }

  /// Madd length and qalqalah (calibration `madd` and `qalqalah` blocks) from the timing head.
  func tajweed(_ heads: TajweedHeads, units: [Int], startMs: Double, endMs: Double, preset: String, madd sites: [MaddSite]) throws -> [String: Any] {
    guard let th = heads["timing_log_probs"] else { throw Failure.missing("no_timing") }
    let C = th.classes
    let f0 = max(0, Int(startMs / Double(th.frameMs)) - 4)
    let f1 = min(th.frames, Int(endMs / Double(th.frameMs)) + 6)
    let T = f1 - f0
    if T <= 1 || units.isEmpty { return [:] }
    let values = th.values
    var lp = [Double](repeating: 0, count: T * C)
    for i in 0..<(T * C) { lp[i] = Double(values[f0 * C + i]) }
    let span = viterbiSpans(lp, T, C, units) // per unit: first and last frame (local), or -1

    let shorts = units.indices.filter { units[$0] >= 31 && units[$0] <= 33 && span[$0].first >= 0 }
      .map { Double(span[$0].last - span[$0].first + 1) }.sorted()
    var madd: [[String: Any]] = []
    let m = ctx["madd"] as? [String: Any] ?? [:]
    let minShort = Int(Self.number(m["min_short_vowels"]) ?? 3)
    if m["status"] as? String == "validated", !shorts.isEmpty, shorts.count >= minShort {
      let mid = shorts.count / 2
      let median = shorts.count % 2 == 1 ? shorts[mid] : (shorts[mid - 1] + shorts[mid]) / 2
      let cutsAll = (m["preset_cuts"] as? [String: Any])?[preset] as? [String: Any] ?? m["cuts"] as? [String: Any] ?? [:]
      for s in sites where units.indices.contains(s.pos) {
        guard let cuts = cutsAll[s.cls.lowercased()] as? [String: Any], cuts["status"] as? String != "off", span[s.pos].first >= 0,
          let c24 = Self.number(cuts["2|4"]), let c46 = Self.number(cuts["4|6"]) else { continue }
        let r = Double(span[s.pos].last - span[s.pos].first + 1) / median
        let count = r < c24 ? 2 : r < c46 ? 4 : 6
        madd.append(["pos": s.pos, "cls": s.cls, "ratio": r, "count": count, "flagged": !s.accepted.contains(count)])
      }
    }

    var qal: [[String: Any]] = []
    let q = ctx["qalqalah"] as? [String: Any]
    if let q, let qh = heads["attr_qalqalah"], q["status"] as? String != "off",
      let tau = Self.number((q["preset_tau"] as? [String: Any])?[preset]) ?? Self.number(q["tau"]) {
      let qv = qh.values
      for pos in units.indices {
        if !Self.qalqalahUnits.contains(units[pos]) || (pos + 1 < units.count && Self.isVowel(units[pos + 1])) || span[pos].first < 0 { continue }
        let e = f0 + span[pos].last
        let a = e + 2
        let b = min(qh.frames, e + 14)
        if b <= a { continue }
        var sum = 0.0
        for f in a..<b { sum += Double(qv[f * qh.classes + 1] + qv[f * qh.classes + 2]) }
        let burst = sum / Double(b - a)
        qal.append(["pos": pos, "p": burst, "flagged": burst < tau])
      }
    }
    return ["madd": madd, "qalqalah": qal, "qalqalahStatus": q?["status"] as? String ?? "off"]
  }

  /// Best single alignment of the expected path on the timing head: frames each unit holds.
  private func viterbiSpans(_ lp: [Double], _ T: Int, _ C: Int, _ U: [Int]) -> [(first: Int, last: Int)] {
    let S = 2 * U.count + 1
    let E = (0..<S).map { $0 % 2 == 1 ? U[$0 / 2] : Self.blank }
    var v = [Double](repeating: Self.neg, count: T * S)
    var bp = [Int](repeating: 0, count: T * S)
    v[0] = lp[E[0]]
    if S > 1 { v[1] = lp[E[1]] }
    for t in 1..<T {
      for s in 0..<S {
        var best = v[(t - 1) * S + s]
        var from = s
        if s >= 1, v[(t - 1) * S + s - 1] > best {
          best = v[(t - 1) * S + s - 1]
          from = s - 1
        }
        if s >= 2, E[s] != Self.blank, E[s] != E[s - 2], v[(t - 1) * S + s - 2] > best {
          best = v[(t - 1) * S + s - 2]
          from = s - 2
        }
        if best > Self.neg / 2 {
          v[t * S + s] = best + lp[t * C + E[s]]
          bp[t * S + s] = from
        }
      }
    }
    var s = S > 1 && v[(T - 1) * S + S - 2] > v[(T - 1) * S + S - 1] ? S - 2 : S - 1
    var spans = [(first: Int, last: Int)](repeating: (first: -1, last: -1), count: U.count)
    for t in stride(from: T - 1, through: 0, by: -1) {
      if s % 2 == 1 {
        let k = s / 2
        if spans[k].last < 0 { spans[k].last = t }
        spans[k].first = t
      }
      if t > 0 { s = bp[t * S + s] }
    }
    return spans
  }

  /// Forward/backward of the expected path on one head, and single-edit alternatives from them.
  /// Plain memory: every alternative of every unit runs through it.
  private final class Path {
    let T: Int
    let C: Int
    let n: Int
    let S: Int
    let ll: Double
    private let lp: UnsafeMutablePointer<Double>
    private let E: UnsafeMutablePointer<Int>
    private let al: UnsafeMutablePointer<Double>
    private let be: UnsafeMutablePointer<Double>
    /// The states of one alternative's edited stretch: two at most, per frame.
    private let loc: UnsafeMutablePointer<Double>

    init(_ probs: [Double], T: Int, C: Int, units: [Int]) {
      let neg = Readout.neg
      let blank = Readout.blank
      let S = 2 * units.count + 1
      let lp = UnsafeMutablePointer<Double>.allocate(capacity: T * C)
      let E = UnsafeMutablePointer<Int>.allocate(capacity: S)
      let al = UnsafeMutablePointer<Double>.allocate(capacity: T * S)
      let be = UnsafeMutablePointer<Double>.allocate(capacity: T * S)
      let loc = UnsafeMutablePointer<Double>.allocate(capacity: T * 2)
      for i in 0..<(T * C) { lp[i] = probs[i] }
      for s in 0..<S { E[s] = s % 2 == 1 ? units[s / 2] : blank }
      al.initialize(repeating: neg, count: T * S)
      be.initialize(repeating: neg, count: T * S)
      loc.initialize(repeating: neg, count: T * 2)
      al[0] = lp[E[0]]
      if S > 1 { al[1] = lp[E[1]] }
      for t in 1..<T {
        for s in 0..<S {
          var v = al[(t - 1) * S + s]
          if s >= 1 { v = Readout.lse(v, al[(t - 1) * S + s - 1]) }
          if s >= 2, E[s] != blank, E[s] != E[s - 2] { v = Readout.lse(v, al[(t - 1) * S + s - 2]) }
          al[t * S + s] = v > neg / 2 ? v + lp[t * C + E[s]] : neg
        }
      }
      be[(T - 1) * S + S - 1] = 0
      if S > 1 { be[(T - 1) * S + S - 2] = 0 }
      for t in stride(from: T - 2, through: 0, by: -1) {
        for s in 0..<S {
          var v = be[(t + 1) * S + s] + lp[(t + 1) * C + E[s]]
          if s + 1 < S { v = Readout.lse(v, be[(t + 1) * S + s + 1] + lp[(t + 1) * C + E[s + 1]]) }
          if s + 2 < S, E[s + 2] != blank, E[s + 2] != E[s] { v = Readout.lse(v, be[(t + 1) * S + s + 2] + lp[(t + 1) * C + E[s + 2]]) }
          be[t * S + s] = v
        }
      }
      self.T = T
      self.C = C
      self.S = S
      self.lp = lp
      self.E = E
      self.al = al
      self.be = be
      self.loc = loc
      n = units.count
      ll = S > 1 ? Readout.lse(al[(T - 1) * S + S - 1], al[(T - 1) * S + S - 2]) : al[(T - 1) * S]
    }

    deinit {
      lp.deallocate()
      E.deallocate()
      al.deallocate()
      be.deallocate()
      loc.deallocate()
    }

    /// Log-likelihood of units[0..<a] + mid + units[b..<n]; `mid` is one unit, or none for a deletion.
    func alt(_ a: Int, _ mid: Int?, _ b: Int) -> Double {
      let neg = Readout.neg
      let blank = Readout.blank
      let lp = self.lp, E = self.E, al = self.al, be = self.be, loc = self.loc
      let T = self.T, C = self.C, S = self.S
      let extra = mid == nil ? 0 : 2 // local states 2a+1...K
      let K = 2 * a + extra
      let one = mid ?? blank
      @inline(__always) func lab(_ s: Int) -> Int {
        if s <= 2 * a { return E[s] }
        if s <= K { return s == 2 * a + 1 ? one : blank }
        return E[s - K + 2 * b]
      }
      @inline(__always) func at(_ t: Int, _ s: Int) -> Double {
        if s < 0 { return neg }
        if s <= 2 * a { return al[t * S + s] }
        return loc[t * 2 + (s - 2 * a - 1)]
      }
      if extra > 0 {
        for t in 0..<T {
          for s in (2 * a + 1)...K {
            let i = t * 2 + (s - 2 * a - 1)
            if t == 0 {
              loc[i] = s <= 1 ? lp[lab(s)] : neg
              continue
            }
            var v = Readout.lse(at(t - 1, s), at(t - 1, s - 1))
            if s >= 2, lab(s) != blank, lab(s) != lab(s - 2) { v = Readout.lse(v, at(t - 1, s - 2)) }
            loc[i] = v > neg / 2 ? v + lp[t * C + lab(s)] : neg
          }
        }
      }
      if b == n { return Readout.lse(at(T - 1, K), at(T - 1, K - 1)) }
      let first = lab(K + 1)
      let skip = K - 1 >= 0 && lab(K - 1) != first
      var acc = neg
      for t in 0..<T {
        var into: Double
        if t == 0 {
          into = K == 0 ? 0 : neg
        } else {
          into = at(t - 1, K)
          if skip { into = Readout.lse(into, at(t - 1, K - 1)) }
        }
        if into > neg / 2 { acc = Readout.lse(acc, into + lp[t * C + first] + be[t * S + 2 * b + 1]) }
      }
      return acc
    }
  }
}
