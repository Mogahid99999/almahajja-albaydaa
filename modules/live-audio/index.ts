/**
 * Instant mic without an audio cut (owner 2026-12-14). Android only.
 *
 * src/lib/liveClient.ts reaches this module BY NAME (requireOptionalNativeModule
 * 'LiveAudio'), never by importing this file, so the OTA for 1.1.8 / 1.1.9 —
 * binaries without it — carries no native code and simply falls back.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';

export type LiveAudioNative = {
  /** Restart WebRTC's playout AudioTrack locally (new AudioAttributes). false = couldn't. */
  restartPlayout(): Promise<boolean>;
  /**
   * 1.2.0: report when Android silences a recording on this phone (a call, or
   * another app taking the microphone). false = Android 9 or older, no report.
   */
  startMicWatch?(): boolean;
  stopMicWatch?(): void;
  addListener?(event: 'onMicSilenced', fn: (e: { silenced: boolean }) => void): { remove(): void };
};

export const liveAudio = requireOptionalNativeModule<LiveAudioNative>('LiveAudio');
