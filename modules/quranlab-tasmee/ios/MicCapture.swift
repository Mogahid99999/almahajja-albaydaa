import AVFoundation
import UIKit

/// The microphone of a take. Ours and not the SDK's own (`model.listen()`): the student's voice is
/// recorded beside the listening and the app may say a word to them, so the audio session is shared,
/// and the SDK's microphone takes it for itself (record only) and leaves it so.
///
/// JS sets the session to play-and-record before the take (src/tasmee/micMode.ts). Whatever then
/// stops the input (headphones in or out, another player ending) starts it again; what was missed
/// is filled with silence, so the take's clock stays the phone's.
final class MicCapture: @unchecked Sendable {
  static let rate = 48_000.0

  enum Notice {
    case interrupted
    case resumed
    case lost
    case background
  }
  struct Unavailable: Error, CustomStringConvertible {
    let description: String
  }

  /// One queue for every take: the one that ends has let the input go before the next opens it.
  private static let queue = DispatchQueue(label: "app.almahajja.tasmee.mic", qos: .userInteractive)
  /// No sound for this long: the input has stopped without telling. Then the longest it is tried again.
  /// Longer than a headset takes to begin after its input is opened.
  private static let quietFor = 1.5
  private static let giveUpAfter = 6.0
  private static let mostFilled = 10.0

  private let deliver: ([Float]) -> Void
  private let notice: (Notice) -> Void
  // All below only on the queue.
  private var engine: AVAudioEngine?
  private var converter: AVAudioConverter?
  private var running = false
  private var paused = false
  private var hushed = false
  private var restarting = false
  private var turn = 0
  private var heardAt = 0.0
  private var openedAt = 0.0
  private var filledTo = 0.0
  private var timer: DispatchSourceTimer?
  private var observers: [NSObjectProtocol] = []

  init(deliver: @escaping ([Float]) -> Void, notice: @escaping (Notice) -> Void) {
    self.deliver = deliver
    self.notice = notice
  }

  private static func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e9 }

  func start() async throws {
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
      Self.queue.async {
        do {
          try self.open()
          self.running = true
          self.heardAt = Self.now()
          self.filledTo = self.heardAt
          self.watch()
          done.resume()
        } catch {
          self.close()
          done.resume(throwing: error)
        }
      }
    }
  }

  /// Nothing is delivered or told after this has run on the queue.
  func stop() {
    Self.queue.async {
      self.running = false
      self.timer?.cancel()
      self.timer = nil
      for o in self.observers { NotificationCenter.default.removeObserver(o) }
      self.observers = []
      self.close()
    }
  }

  /// While the app says a word aloud: silence of the same length is given in place of what the
  /// microphone hears. A word said right after the same word is often not heard at all by the engine
  /// (measured 2026-12-26), so the app's own voice must not reach it.
  func hush(_ on: Bool) {
    Self.queue.async { self.hushed = on }
  }

  private func open() throws {
    let session = AVAudioSession.sharedInstance()
    if session.category != .playAndRecord {
      try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .mixWithOthers])
    }
    // Recording silences the phone's vibration unless the app asks otherwise, and a slip is told by it.
    try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
    try session.setActive(true)

    // A new engine each time: an old one keeps the format of the input it was made with.
    let e = AVAudioEngine()
    let input = e.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw Unavailable(description: "no audio input") }
    turn += 1
    openedAt = Self.now()
    let mine = turn
    input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(format.sampleRate / 50), format: nil) { [weak self] buffer, _ in
      guard let data = buffer.floatChannelData, buffer.frameLength > 0 else { return }
      let samples = Array(UnsafeBufferPointer(start: data[0], count: Int(buffer.frameLength)))
      let rate = buffer.format.sampleRate
      MicCapture.queue.async { self?.take(samples, rate: rate, turn: mine) }
    }
    engine = e
    e.prepare()
    try e.start()
  }

  private func close() {
    turn += 1
    converter = nil
    guard let e = engine else { return }
    engine = nil
    e.inputNode.removeTap(onBus: 0)
    e.stop()
  }

  private func take(_ samples: [Float], rate: Double, turn: Int) {
    guard running, turn == self.turn else { return }
    let now = Self.now()
    let length = Double(samples.count) / rate
    // Sound that never came (the input was being opened again): silence in its place.
    let missing = now - length - filledTo
    if missing > 0.25 {
      deliver([Float](repeating: 0, count: Int(min(missing, Self.mostFilled) * Self.rate)))
      filledTo = now - length
    }
    heardAt = now
    filledTo += length
    if let out = convert(samples, rate: rate), !out.isEmpty {
      deliver(hushed ? [Float](repeating: 0, count: out.count) : out)
    }
  }

  private func convert(_ samples: [Float], rate: Double) -> [Float]? {
    if rate == Self.rate { return samples }
    guard let from = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1),
      let to = AVAudioFormat(standardFormatWithSampleRate: Self.rate, channels: 1) else { return nil }
    if converter == nil || converter!.inputFormat.sampleRate != rate { converter = AVAudioConverter(from: from, to: to) }
    guard let converter,
      let source = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: AVAudioFrameCount(samples.count)),
      let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(Double(samples.count) * Self.rate / rate) + 1024) else { return nil }
    source.frameLength = AVAudioFrameCount(samples.count)
    samples.withUnsafeBufferPointer { p in source.floatChannelData![0].update(from: p.baseAddress!, count: samples.count) }
    var given = false
    var failure: NSError?
    let status = converter.convert(to: out, error: &failure) { _, state in
      if given {
        state.pointee = .noDataNow
        return nil
      }
      given = true
      state.pointee = .haveData
      return source
    }
    if status == .error { return nil }
    return Array(UnsafeBufferPointer(start: out.floatChannelData![0], count: Int(out.frameLength)))
  }

  /// Opens the input again. Left to the timer when it fails: another feature may be holding the session for a moment.
  private func reopen() {
    guard running, !paused else { return }
    close()
    do { try open() } catch { close() }
  }

  private func reopenSoon() {
    guard running, !paused, !restarting else { return }
    restarting = true
    Self.queue.asyncAfter(deadline: .now() + 0.1) {
      self.restarting = false
      // Still being heard: the change did not touch the input.
      if self.engine?.isRunning != true || Self.now() - self.heardAt > 0.09 { self.reopen() }
    }
  }

  private func watch() {
    let t = DispatchSource.makeTimerSource(queue: Self.queue)
    t.schedule(deadline: .now() + 0.5, repeating: 0.5)
    t.setEventHandler { [weak self] in
      guard let self, self.running, !self.paused else { return }
      let quiet = Self.now() - self.heardAt
      if quiet > Self.giveUpAfter {
        self.running = false
        self.close()
        self.notice(.lost)
      } else if quiet > Self.quietFor, Self.now() - self.openedAt > Self.quietFor {
        self.reopen()
      }
    }
    t.resume()
    timer = t

    let center = NotificationCenter.default
    func on(_ name: Notification.Name, _ act: @escaping (MicCapture, Notification) -> Void) {
      observers.append(center.addObserver(forName: name, object: nil, queue: nil) { [weak self] n in
        MicCapture.queue.async {
          guard let self, self.running else { return }
          act(self, n)
        }
      })
    }
    on(.AVAudioEngineConfigurationChange) { me, n in
      if let e = n.object as? AVAudioEngine, e === me.engine { me.reopenSoon() }
    }
    on(AVAudioSession.mediaServicesWereResetNotification) { me, _ in me.reopenSoon() }
    on(AVAudioSession.interruptionNotification) { me, n in
      let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt ?? 0
      if AVAudioSession.InterruptionType(rawValue: raw) == .began {
        guard !me.paused else { return }
        me.paused = true
        me.close()
        me.notice(.interrupted)
      } else if me.paused {
        me.paused = false
        me.heardAt = Self.now()
        me.reopen()
        me.notice(.resumed)
      }
    }
    // The microphone is never open behind the student's back.
    on(UIApplication.didEnterBackgroundNotification) { me, _ in
      me.running = false
      me.close()
      me.notice(.background)
    }
  }
}
