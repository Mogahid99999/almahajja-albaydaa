import AVFoundation
import AudioToolbox
import CoreHaptics
import ExpoModulesCore
import TajweedFormer

struct MaddRecord: Record {
  @Field var pos: Int = 0
  @Field var cls: String = ""
  @Field var accepted: [Int] = []
}

struct SegmentRecord: Record {
  @Field var units: [Int] = []
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var madd: [MaddRecord] = []
}

/// The تسميع engine on iPhone: the same bridge as android/…/QuranLabTasmeeModule.kt, with the same
/// names and the same shapes, so everything above it (src/tasmee) is one code for both.
///
/// The SDK only HEARS; judging is done in JS and in Readout.swift. Sharing and telemetry: as
/// written in the Android module.
public class QuranLabTasmeeModule: Module {
  private let lock = NSLock()
  private var take: Take?
  /// The take given up last: the SDK holds one session at a time, so the next waits for it to close.
  private var closing: Task<Void, Never>?
  private var haptics: CHHapticEngine?

  public func definition() -> ModuleDefinition {
    Name("QuranLabTasmee")

    Events("onProgress", "onChunk", "onEvent")

    Function("isSupported") { () -> Bool in
      !TasmeeEngine.key.isEmpty
    }

    AsyncFunction("prepare") { (promise: Promise) in
      self.run(promise) {
        try await Self.info(self.model())
      }
    }

    AsyncFunction("sharingOff") { (promise: Promise) in
      self.run(promise) {
        try await TasmeeEngine.shared.sharingOff()
      }
    }

    /// The stop at a slip, felt in the hand. False = this phone cannot.
    Function("buzz") { (ms: Int) -> Bool in
      self.buzz(ms)
    }

    /// What may keep this phone from vibrating. iOS tells no app of the silent switch.
    Function("buzzState") { () -> [String: Any] in
      let motor = CHHapticEngine.capabilitiesForHardware().supportsHaptics
      return ["motor": motor, "strength": motor, "ringer": NSNull(), "saving": ProcessInfo.processInfo.isLowPowerModeEnabled]
    }

    // Android's alone: how the system ended the app, and a folder read over the cable.
    Function("lastExits") { () -> [[String: Any]] in
      []
    }

    AsyncFunction("diagnose") { (promise: Promise) in
      self.run(promise) {
        await TasmeeEngine.shared.diagnosis()
      }
    }

    /// The expected units of one ayah, word by word, with what the reference says about tajweed.
    AsyncFunction("reference") { (surah: Int, ayah: Int, promise: Promise) in
      self.run(promise) {
        guard let ref = try await self.model().reference else { throw TasmeeFailure(code: "reference_missing", message: "no reference") }
        if !ref.isDownloaded { try await ref.fetch() }
        return try ref.words(surah: surah, ayah: ayah).map(Self.word)
      }
    }

    AsyncFunction("calibration") { (promise: Promise) in
      self.run(promise) {
        try await self.model().calibration.flatMap { String(data: $0.data, encoding: .utf8) }
      }
    }

    /// Starts one take. source: "mic", or "sample" (the model's first clip, no microphone). Resolves once it is running.
    AsyncFunction("start") { (source: String, context: String?, promise: Promise) in
      self.run(promise) {
        let model = try await self.model()
        self.giveUp()
        await self.closed()
        let begun = try await Take.begin(
          model, source: source, context: context,
          onChunk: { [weak self] in self?.sendEvent("onChunk", $0) },
          onEvent: { [weak self] in self?.sendEvent("onEvent", $0) })
        self.swap(begun)
        let chunk: [String: Any] = ["chunkMs": try model.chunkMs(context ?? model.defaultContext)]
        return chunk
      }
    }

    /// Ends the take and keeps the whole take's heads for judge(); returns their shapes.
    AsyncFunction("finish") { (promise: Promise) in
      self.run(promise) {
        guard let t = self.swap(nil) else { return nil }
        let ending = Task { try await t.finish() }
        self.wait(for: Task { _ = try? await ending.value })
        let heads = try await ending.value
        await TasmeeEngine.shared.keep(heads)
        var shapes: [String: Any] = [:]
        for name in TasmeeEngine.heads {
          guard let h = heads[name] else { continue }
          let shape: [String: Any] = ["frameMs": h.frameMs, "frames": h.frames, "classes": h.classes]
          shapes[name] = shape
        }
        return shapes
      }
    }

    /// Judges the last finished take, one ayah as recited at a time.
    AsyncFunction("judge") { (segments: [SegmentRecord], preset: String, promise: Promise) in
      self.run(promise) {
        guard let heads = await TasmeeEngine.shared.lastHeads else { throw TasmeeFailure(code: "no_take", message: "no take") }
        guard let cal = try await self.model().calibration else { throw TasmeeFailure(code: "calibration_missing", message: "no calibration") }
        let readout = try Readout(cal, context: cal.defaultContext.isEmpty ? "c16_l64" : cal.defaultContext)
        var out: [[String: Any]] = []
        for s in segments {
          let madd = s.madd.map { Readout.MaddSite(pos: $0.pos, cls: $0.cls, accepted: $0.accepted) }
          let judged: [String: Any] = [
            "sites": try readout.judge(heads, units: s.units, startMs: s.startMs, endMs: s.endMs, preset: preset),
            "tajweed": try readout.tajweed(heads, units: s.units, startMs: s.startMs, endMs: s.endMs, preset: preset, madd: madd),
          ]
          out.append(judged)
        }
        let all: [String: Any] = ["segments": out, "wordTaus": readout.wordTaus()]
        return all
      }
    }

    /// While the app says a word aloud the engine is given silence: see MicCapture.
    Function("hush") { (on: Bool) in
      self.current()?.hush(on)
    }

    Function("cancel") {
      self.giveUp()
    }

    OnDestroy {
      self.giveUp()
    }
  }

  // MARK: the take

  @discardableResult
  private func swap(_ next: Take?) -> Take? {
    lock.lock()
    defer { lock.unlock() }
    let was = take
    take = next
    return was
  }

  private func current() -> Take? {
    lock.lock()
    defer { lock.unlock() }
    return take
  }

  private func giveUp() {
    lock.lock()
    defer { lock.unlock() }
    guard let t = take else { return }
    take = nil
    closing = t.cancel()
  }

  /// The next take waits for this one's end too.
  private func wait(for end: Task<Void, Never>) {
    lock.lock()
    defer { lock.unlock() }
    closing = end
  }

  private func last() -> Task<Void, Never>? {
    lock.lock()
    defer { lock.unlock() }
    return closing
  }

  private func closed() async { await last()?.value }

  private func model() async throws -> TajweedModel {
    try await TasmeeEngine.shared.model { [weak self] done, total in
      self?.sendEvent("onProgress", ["done": done, "total": total])
    }
  }

  /// Runs the work off the caller's thread and answers the promise, with the SDK's own error code when it has one.
  private func run(_ promise: Promise, _ work: @escaping () async throws -> Any?) {
    Task.detached(priority: .userInitiated) {
      do {
        let value = try await work()
        promise.resolve(value)
      } catch let e as TajweedError {
        let cause = e.cause.map { c in " [\(c.stage)/\(c.reason)\(c.needs.map { " needs=\($0)" } ?? "")]" } ?? ""
        promise.reject(e.code, "\(e.message)\(cause) — \(e.fix)")
      } catch let e as TasmeeFailure {
        promise.reject(e.code, e.message)
      } catch {
        promise.reject("tasmee_failed", "\(error)")
      }
    }
  }

  // MARK: the vibration

  private func buzz(_ ms: Int) -> Bool {
    // The session's category may have been set again since the take began, and that takes the leave back.
    try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)
    guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return false }
    do {
      let e = try haptics ?? CHHapticEngine()
      e.playsHapticsOnly = true
      e.isAutoShutdownEnabled = true
      haptics = e
      try e.start()
      let event = CHHapticEvent(
        eventType: .hapticContinuous,
        parameters: [CHHapticEventParameter(parameterID: .hapticIntensity, value: 1), CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.5)],
        relativeTime: 0, duration: Double(ms) / 1000)
      try e.makePlayer(with: CHHapticPattern(events: [event], parameters: [])).start(atTime: CHHapticTimeImmediate)
      return true
    } catch {
      // The engine is made again next time; now the system's own vibration.
      haptics = nil
      AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
      return true
    }
  }

  // MARK: the shapes JavaScript reads

  private static func info(_ m: TajweedModel) async throws -> [String: Any] {
    let names = (0..<m.tokens.count).map { m.tokens.name($0) }
    let clips = m.sampleClips.map { c -> [String: Any] in ["name": c.name, "kind": c.kind, "durationMs": c.durationMs] }
    let backend = await m.backend
    return [
      "id": m.id,
      "version": m.version,
      "build": m.build,
      "contexts": m.contexts,
      "defaultContext": m.defaultContext,
      "chunkMs": try m.chunkMs(m.defaultContext),
      "backend": backend.name,
      "tokens": names,
      "blank": m.tokens.blank,
      "wordBar": m.tokens.wordBar ?? -1,
      "hasReference": m.reference != nil,
      "hasCalibration": m.calibration != nil,
      "sampleClips": clips,
    ]
  }

  private static func word(_ w: TajweedReferenceWord) -> [String: Any] {
    // The names are Android's (its enums are in capitals).
    let madd = w.madd.map { m -> [String: Any] in
      [
        "unit": m.unit, "maddClass": m.maddClass.rawValue.uppercased(), "kind": m.kind.rawValue.uppercased(),
        "allowed": m.allowed, "accepted": m.accepted, "canonical": m.canonical, "maddLetter": m.maddLetter,
      ]
    }
    let forms = w.forms.map { f -> [String: Any] in
      let wajh: Any = f.wajh ?? NSNull()
      return [
        "start": f.start.rawValue.uppercased(), "end": f.end.rawValue.uppercased(), "mode": f.mode.rawValue.uppercased(),
        "crossAyah": f.crossAyah, "wajh": wajh, "units": f.units,
      ]
    }
    return [
      "index": w.index,
      "offset": w.offset,
      "units": w.units,
      "geminate": w.flags.map { $0.geminate },
      "qalqalah": w.flags.map { $0.qalqalah },
      "qalqalahSite": w.flags.map { $0.qalqalahSite },
      "ghunna": w.flags.map { $0.ghunna },
      "tafkheem": w.flags.map { $0.tafkheem },
      "madd": madd,
      "stoppableAfter": w.stoppableAfter,
      "forms": forms,
    ]
  }
}
