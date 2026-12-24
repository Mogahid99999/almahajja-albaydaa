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

/** One ayah as recited: its path units, where it was said, and its madd sites. */
export type QlSegment = {
  units: number[];
  startMs: number;
  endMs: number;
  madd: { pos: number; cls: string; accepted: number[] }[];
};

/** Per unit: the best single-edit alternative and whether a validated site class flags it. */
export type QlSite = {
  pos: number;
  cls: string;
  exp: number;
  got: number;
  kind: 'sub' | 'del' | 'ins';
  fused: number;
  site: boolean;
  /** The alternative of a validated class that passes its threshold by the widest margin. */
  flag?: { cls: string; got: number; kind: 'sub' | 'del' | 'ins'; fused: number; margin: number } | null;
};

export type QlJudgement = {
  segments: {
    sites: QlSite[];
    tajweed: {
      madd?: { pos: number; cls: string; ratio: number; count: number; flagged: boolean }[];
      qalqalah?: { pos: number; p: number; flagged: boolean }[];
      qalqalahStatus?: string;
    };
  }[];
  wordTaus: Record<string, number>;
};

export type QlEvent =
  | { type: 'speechStarted'; atMs: number }
  | { type: 'speechEnded'; atMs: number; silenceMs: number }
  | { type: 'interrupted' }
  | { type: 'resumed' }
  | { type: 'backendChanged'; backend: string; fromChunk: number }
  | { type: 'ended'; reason: string; error: string | null }
  | { type: 'batch'; done: number; total: number; name: string }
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
  /** Ends the take; returns the heads' shapes (the values stay native, for judge()). */
  finish(): Promise<Record<string, { frameMs: number; frames: number; classes: number }> | null>;
  /** Quran Lab's documented readout on the last finished take. */
  judge(segments: QlSegment[], preset: string): Promise<QlJudgement>;
  cancel(): void;
  /** LAB ONLY: runs the mp3 files under <external files>/tasmee-in through the model. */
  runFiles(outName: string, limit: number): Promise<string>;
  /** LAB ONLY: keeps the last take (record JSON + heads) under <external files>/tasmee-takes. */
  saveTake(name: string, record: string): Promise<string>;
  addListener(event: 'onProgress', fn: (e: { done: number; total: number }) => void): Sub;
  addListener(event: 'onChunk', fn: (e: QlChunk) => void): Sub;
  addListener(event: 'onEvent', fn: (e: QlEvent) => void): Sub;
};

export const quranLabTasmee = requireOptionalNativeModule<QuranLabTasmeeNative>('QuranLabTasmee');
