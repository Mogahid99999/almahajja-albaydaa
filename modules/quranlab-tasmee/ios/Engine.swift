import Foundation
import TajweedFormer

struct TasmeeFailure: Error {
  let code: String
  let message: String
}

/// The SDK's client and model, one for the life of the app: the SDK allows a single client, and a
/// reload of the JavaScript makes the module again.
actor TasmeeEngine {
  static let shared = TasmeeEngine()

  /// Written into Info.plist by plugins/withQuranLabTasmee.js at build time.
  static let key: String = (Bundle.main.object(forInfoDictionaryKey: "QuranLabKey") as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  private static let sharingOffKey = "quranlab_tasmee.sharing_off"

  /// Heads asked of every take: the CTC heads for following and judging, the attribute heads for tajweed.
  static let heads = [
    "log_probs", "inter1_log_probs", "timing_log_probs",
    "gem", "attr_qalqalah", "attr_ghunna", "attr_tafkheem", "conf",
  ]

  private var client: TajweedClient?
  private var opening: Task<TajweedModel, Error>?
  /// The heads of the last finished take: judged after it ends, never chunk by chunk.
  private(set) var lastHeads: TajweedHeads?

  func keep(_ heads: TajweedHeads) { lastHeads = heads }

  private func open() throws -> TajweedClient {
    if let client { return client }
    guard !Self.key.isEmpty else { throw TasmeeFailure(code: "invalid_key", message: "no key in this build") }
    let c = try TajweedClient(key: Self.key)
    client = c
    return c
  }

  func model(progress: (@Sendable (Double, Double) -> Void)? = nil) async throws -> TajweedModel {
    if let opening { return try await opening.value }
    let c = try open()
    let task = Task { () async throws -> TajweedModel in
      try await c.prefetch { done, total in progress?(Double(done), Double(total)) }
      return try await c.model()
    }
    opening = task
    do {
      return try await task.value
    } catch {
      opening = nil
      throw error
    }
  }

  /// Turns Quran Lab's sharing off on this install through the SDK's own setting: the SDK then never
  /// shows its sheet. Never called with `true`: that would be consent given in the student's place.
  func sharingOff() async throws -> Bool {
    if UserDefaults.standard.bool(forKey: Self.sharingOffKey) { return true }
    let c = try open()
    do {
      try await c.sharing.setOn(false)
    } catch {
      // Not offered yet: nothing to turn off, and no sheet either. Asked again before every take.
      if (error as Error as? TajweedError)?.code == "sharing_unavailable" { return false }
      throw error
    }
    UserDefaults.standard.set(true, forKey: Self.sharingOffKey)
    return true
  }

  func diagnosis() async -> String? { await client?.diagnose().json }
}

/// One take: the microphone, the SDK's session, and what they say.
final class Take {
  private let session: TajweedSession
  private var mic: MicCapture?
  private var readers: [Task<Void, Never>] = []

  private init(_ session: TajweedSession) { self.session = session }

  static func begin(
    _ model: TajweedModel, source: String, context: String?,
    onChunk: @escaping ([String: Any]) -> Void, onEvent: @escaping ([String: Any]) -> Void
  ) async throws -> Take {
    // Measured from before the take opens: the delay shown is never better than the truth.
    let from = DispatchTime.now().uptimeNanoseconds
    let session: TajweedSession
    if source == "sample" {
      guard let clip = model.sampleClips.first else { throw TasmeeFailure(code: "no_sample_clip", message: "no sample clip") }
      session = try await model.listen(from: clip, options: TajweedSessionOptions(context: context, heads: TasmeeEngine.heads))
    } else {
      session = try await model.session(options: TajweedSessionOptions(context: context, sampleRate: MicCapture.rate, heads: TasmeeEngine.heads))
    }
    let take = Take(session)
    if source != "sample" {
      let mic = MicCapture(
        // Past the longest take the SDK closes the session and says so itself.
        deliver: { samples in try? session.push(samples) },
        notice: { n in
          switch n {
          case .interrupted: onEvent(["type": "interrupted"])
          case .resumed: onEvent(["type": "resumed"])
          case .lost: onEvent(["type": "ended", "reason": "error", "error": "microphone_unavailable"])
          case .background: onEvent(["type": "ended", "reason": "background", "error": NSNull()])
          }
        })
      take.mic = mic
      do {
        try await mic.start()
      } catch {
        await session.cancel()
        throw TasmeeFailure(code: "microphone_unavailable", message: "\(error)")
      }
    }
    take.readers = [
      Task {
        for await e in session.events {
          if Task.isCancelled { return }
          onEvent(Self.map(e))
        }
      },
      Task {
        var sent = 0
        for await c in session.chunks {
          if Task.isCancelled { return }
          onChunk(Self.map(c, sent: &sent, from: from))
        }
      },
    ]
    return take
  }

  func finish() async throws -> TajweedHeads {
    mic?.stop()
    return try await session.finish()
  }

  /// While the app says a word aloud: see MicCapture.
  func hush(_ on: Bool) { mic?.hush(on) }

  /// Silent at once; the task ends when the SDK has closed the session.
  func cancel() -> Task<Void, Never> {
    readers.forEach { $0.cancel() }
    mic?.stop()
    let session = self.session
    return Task { await session.cancel() }
  }

  /// Only the tokens JavaScript does not have yet: from the first one that was not settled.
  private static func map(_ chunk: TajweedChunk, sent: inout Int, from start: UInt64) -> [String: Any] {
    let d = chunk.decoded
    let first = min(sent, d.tokens.count)
    let tail = d.tokens[first...].map { t -> [String: Any] in
      ["id": t.id, "name": t.name, "firstMs": t.firstMs, "peakMs": t.peakMs, "lastMs": t.lastMs, "confidence": t.confidence ?? 0]
    }
    sent = d.settled
    let none: [String: Any] = [:]
    return [
      "index": chunk.index,
      "startMs": chunk.startMs,
      "endMs": chunk.endMs,
      "wallMs": Double(DispatchTime.now().uptimeNanoseconds - start) / 1e6,
      "speech": chunk.speech,
      "backend": chunk.backend.name,
      "from": first,
      "settled": d.settled,
      "isFinal": d.isFinal,
      "tokens": tail,
      "firstFrame": chunk.firstFrame,
      // JavaScript reads no head of a chunk; they stay here for judge().
      "heads": none,
    ]
  }

  private static func map(_ e: TajweedEvent) -> [String: Any] {
    switch e {
    case .speechStarted(let atMs): return ["type": "speechStarted", "atMs": atMs]
    case .speechEnded(let atMs, let silenceMs): return ["type": "speechEnded", "atMs": atMs, "silenceMs": silenceMs]
    case .interrupted: return ["type": "interrupted"]
    case .resumed: return ["type": "resumed"]
    case .backendChanged(let backend, let fromChunk): return ["type": "backendChanged", "backend": backend.name, "fromChunk": fromChunk]
    case .ended(let why):
      var reason = "other"
      var error: Any = NSNull()
      switch why {
      case .silence: reason = "silence"
      case .background: reason = "background"
      case .hidden: reason = "hidden"
      case .interrupted: reason = "interrupted"
      case .sourceEnd: reason = "sourceEnd"
      case .limit: reason = "limit"
      case .error(let e):
        reason = "error"
        error = e.code
      }
      return ["type": "ended", "reason": reason, "error": error]
    }
  }
}
