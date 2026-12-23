/**
 * تسميع engine on the phone (Quran Lab TajweedFormer SDK). Android only for now.
 *
 * Reached BY NAME (requireOptionalNativeModule), so an OTA running on a binary
 * without this module simply gets null and the app falls back to the plain تسميع.
 *
 * Owner decision 2026-12-23: only signed-in MALE students may use it, because the
 * SDK shows Quran Lab's own «share your recitations» sheet to whoever uses it.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';

export type QlToken = { id: number; name: string; firstMs: number; peakMs: number; lastMs: number; confidence: number };

export type QlHead = { frameMs: number; frames: number; classes: number; classNames: string[]; values: number[] };

export type QlChunk = {
  index: number;
  startMs: number;
  endMs: number;
  /** ms since the take started, on the phone's clock, when the chunk reached the bridge. */
  wallMs: number;
  speech: boolean;
  backend: string;
  /** tokens[0] is token number `from` of the take; tokens before `from` are settled and were sent before. */
  from: number;
  settled: number;
  isFinal: boolean;
  tokens: QlToken[];
  firstFrame: number;
  heads: Record<string, QlHead>;
};

export type QlEvent =
  | { type: 'speechStarted'; atMs: number }
  | { type: 'speechEnded'; atMs: number; silenceMs: number }
  | { type: 'interrupted' }
  | { type: 'resumed' }
  | { type: 'backendChanged'; backend: string; fromChunk: number }
  | { type: 'ended'; reason: string; error: string | null }
  | { type: 'other' };

export type QlModelInfo = {
  id: string;
  version: string;
  build: string;
  contexts: string[];
  defaultContext: string;
  chunkMs: number;
  backend: string;
  tokens: string[];
  blank: number;
  wordBar: number;
  hasReference: boolean;
  hasCalibration: boolean;
  sampleClips: { name: string; kind: string; durationMs: number }[];
};

export type QlRefMadd = {
  unit: number;
  maddClass: string;
  kind: string;
  allowed: number[];
  accepted: number[];
  canonical: number;
  maddLetter: boolean;
};

export type QlRefWord = {
  index: number;
  offset: number;
  units: number[];
  geminate: boolean[];
  qalqalah: number[];
  qalqalahSite: boolean[];
  ghunna: number[];
  tafkheem: number[];
  madd: QlRefMadd[];
  stoppableAfter: boolean;
  /** Every legal form of the word: وصل / وقف / ابتداء (rawm, ishmam), cross-ayah wasl. */
  forms: { start: 'IBTIDA' | 'WASL'; end: 'WAQF' | 'WASL'; mode: string; crossAyah: boolean; wajh: string | null; units: number[] }[];
};

type Sub = { remove(): void };

export type QuranLabTasmeeNative = {
  isSupported(): boolean;
  prepare(): Promise<QlModelInfo>;
  diagnose(): Promise<string | null>;
  reference(surah: number, ayah: number): Promise<QlRefWord[]>;
  calibration(): Promise<string | null>;
  start(source: 'mic' | 'sample', context: string | null): Promise<{ chunkMs: number }>;
  finish(): Promise<Record<string, QlHead> | null>;
  cancel(): void;
  addListener(event: 'onProgress', fn: (e: { done: number; total: number }) => void): Sub;
  addListener(event: 'onChunk', fn: (e: QlChunk) => void): Sub;
  addListener(event: 'onEvent', fn: (e: QlEvent) => void): Sub;
};

export const quranLabTasmee = requireOptionalNativeModule<QuranLabTasmeeNative>('QuranLabTasmee');
