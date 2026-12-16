/**
 * Phase 0 experiments (plan م0, ت1–ت5), for an internal build only:
 * app/hifz-lab.tsx opens it when EXPO_PUBLIC_HIFZ_LAB=1. Every result is also
 * printed to the device log with the tag HIFZLAB. Deleted in phase م7.
 */
import {
  AudioQuality,
  createAudioPlayer,
  createAudioPlaylist,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioPlaylist,
} from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import * as Font from 'expo-font';
import * as SQLite from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { MushafPage } from '@/components/mushaf/MushafPage';
import { EMPTY_SETUP, type HifzEvent } from '@/hifz/engine/events';
import { DEFAULT_WIRD, fold } from '@/hifz/engine/fold';
import { dayPlan } from '@/hifz/engine/plan';
import { WordMask } from '@/hifz/wordMask';
import { activePackUri, cachedGlyphIndex } from '@/mushaf/pack';
import { pageLines } from '@/mushaf/quran';
import { useQuranText } from '@/mushaf/text';
import { liveAudio } from '../../modules/live-audio';

const PAGE = 205;
const AYAH = 'https://everyayah.com/data/Maher_AlMuaiqly_64kbps/112001.mp3';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let sink: (line: string) => void = () => {};
function log(line: string) {
  console.log(`HIFZLAB ${line}`);
  sink(line);
}

// ── ت2 ──
const DB = 'hifz-lab.db';
async function openDb() {
  const db = await SQLite.openDatabaseAsync(DB);
  await db.execAsync(
    'pragma journal_mode = wal; pragma synchronous = full;' +
      'create table if not exists e (id text primary key, day text, body text, dirty int) without rowid;',
  );
  return db;
}
async function dbSpeed() {
  const db = await openDb();
  await db.execAsync('delete from e');
  const body = JSON.stringify({ nw: [[255, 260]], ks: [], self: 2, dur: 600 });
  let t = Date.now();
  await db.withTransactionAsync(async () => {
    const st = await db.prepareAsync('insert into e values (?, ?, ?, 1)');
    for (let i = 0; i < 5000; i++) await st.executeAsync(`s${i}`, '2026-12-17', body);
    await st.finalizeAsync();
  });
  log(`t2 insert 5000 in one transaction: ${Date.now() - t} ms`);
  t = Date.now();
  const rows = await db.getAllAsync<{ body: string }>('select * from e');
  rows.forEach((r) => JSON.parse(r.body));
  log(`t2 read + parse ${rows.length}: ${Date.now() - t} ms`);
  t = Date.now();
  for (let i = 0; i < 50; i++) await db.runAsync('insert into e values (?, ?, ?, 1)', `one${i}`, 'd', body);
  log(`t2 one durable save: ${((Date.now() - t) / 50).toFixed(1)} ms`);
}
/** Kill the app while this runs; the last ACK in the log must be in the file afterwards. */
async function dbWriteUntilKilled() {
  const db = await openDb();
  await db.execAsync('delete from e');
  for (let i = 1; ; i++) {
    await db.runAsync('insert into e values (?, ?, ?, 1)', `k${i}`, String(i), 'x'.repeat(300));
    console.log(`HIFZLAB ACK ${i}`);
  }
}
async function dbCheck() {
  const db = await openDb();
  const r = await db.getFirstAsync<{ n: number; m: number }>(
    "select count(*) n, max(cast(day as int)) m from e where id like 'k%'",
  );
  const ok = await db.getFirstAsync<{ integrity_check: string }>('pragma integrity_check');
  log(`t2 after kill: rows ${r?.n}, highest ${r?.m}, integrity ${ok?.integrity_check}`);
}

// ── م1: the engine's own limits (TRD 5) ──
async function engineSpeed() {
  const D = 20800;
  const events: HifzEvent[] = Array.from({ length: 5000 }, (_, i) => {
    const a = (i * 911) % 6100;
    const id = `0${String(i).padStart(8, '0')}`;
    const day = D - 1000 + Math.floor(i / 5);
    return i < 300
      ? { id, day, kind: 'prior', nw: [[i * 20, i * 20 + 19]], self: 2, edited_at: 0 }
      : { id, day, kind: 'review', ks: [[a, a + 30 + (i % 70)]], src: i % 2 ? 'far' : 'near', self: 2, edited_at: 0 };
  });
  const setup = {
    ...EMPTY_SETUP,
    wird: { ...DEFAULT_WIRD, pos: 5999, posFrom: '1', near: { on: true, n: 20, k: 4 }, far: { ...DEFAULT_WIRD.far, on: true } },
  };
  for (let i = 0; i < 3; i++) {
    let t = performance.now();
    const st = fold(events, setup);
    const f = performance.now() - t;
    t = performance.now();
    const p = dayPlan(st, D);
    log(`m1 fold of 5000: ${f.toFixed(0)} ms, day plan: ${(performance.now() - t).toFixed(0)} ms (${st.ranges.length} ranges, ${p.items.length} items)`);
    await wait(100);
  }
}

// ── ت3 ──
const ADTS = {
  directory: 'document' as const,
  extension: '.aac',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 48000,
  isMeteringEnabled: true,
  android: { outputFormat: 'aac_adts' as const, audioEncoder: 'aac' as const },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {},
};
async function listTakes(play: boolean) {
  const dir = new Directory(Paths.document, 'Audio');
  const files = dir.exists ? dir.list().filter((f): f is File => f instanceof File) : [];
  if (!files.length) log('t3 no takes on disk');
  for (const f of files) {
    const head = f.bytesSync().slice(0, 2);
    const p = createAudioPlayer({ uri: f.uri });
    await wait(1200);
    log(`t3 ${f.name.slice(-12)} ${f.size} B, head ${[...head].map((b) => b.toString(16)).join('')}, loaded ${p.isLoaded}, ${p.duration.toFixed(1)} s`);
    if (play) {
      p.play();
      await wait(3000);
      log(`t3 played to ${p.currentTime.toFixed(1)} s`);
    }
    p.remove();
  }
}

// ── ت5 ──
let list: AudioPlaylist | null = null;
async function repeatAyah() {
  list?.destroy();
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  const dest = new File(Paths.cache, 'lab-ayah.mp3');
  if (!dest.exists) await File.downloadFileAsync(AYAH, dest);
  list = createAudioPlaylist({ sources: Array.from({ length: 20 }, () => ({ uri: dest.uri })), updateInterval: 500 });
  let last = Date.now();
  list.addListener('trackChanged', (e) => {
    log(`t5 track ${e.currentIndex + 1}/20 after ${Date.now() - last} ms`);
    last = Date.now();
  });
  await wait(500);
  list.play();
  log('t5 started — lock the screen now');
}

function WordsTest() {
  const { width } = useWindowDimensions();
  const { text } = useQuranText();
  const [mode, setMode] = useState<'print' | 'simple' | 'flex'>('simple');
  const mask = useMemo(() => new WordMask(() => 'hidden'), []);
  const session = useMemo(
    () => ({
      mask,
      onWord: (words: readonly (readonly [number, number])[]) => {
        const t = performance.now();
        mask.set(words, mask.get(...words[0]) === 'hidden' ? 'plain' : 'hidden');
        requestAnimationFrame(() => log(`t1 one word: ${(performance.now() - t).toFixed(1)} ms to the next frame`));
      },
    }),
    [mask],
  );
  const whole = (look: 'hidden' | 'plain') => {
    const t = performance.now();
    mask.reset(() => look);
    requestAnimationFrame(() => log(`t1 whole page ${look}: ${(performance.now() - t).toFixed(1)} ms`));
  };
  /** Reveal word after word, as fast as frames allow; the slowest frame is what a student would feel. */
  async function sweep() {
    const words = pageLines(PAGE).flatMap((l) =>
      l.t === 'x' ? l.tokens.flatMap((k) => (k.k === 'w' ? Array.from({ length: k.to - k.from + 1 }, (_, i) => [k.g, k.from + i] as const) : [])) : [],
    );
    mask.reset(() => 'hidden');
    await wait(500);
    const frames: number[] = [];
    let t = performance.now();
    for (const w of words) {
      mask.set([w], 'plain');
      await new Promise((r) => requestAnimationFrame(r));
      frames.push(performance.now() - t);
      t = performance.now();
    }
    frames.sort((a, b) => a - b);
    log(`t1 ${mode}: ${words.length} reveals, median ${frames[frames.length >> 1].toFixed(1)} ms, p95 ${frames[Math.floor(frames.length * 0.95)].toFixed(1)}, worst ${frames[frames.length - 1].toFixed(1)}`);
  }
  if (!text) return <Text>…</Text>;
  const pack = activePackUri();
  return (
    <View>
      <Row items={[['simple', () => setMode('simple')], ['flex', () => setMode('flex')], [`print${pack ? '' : ' (no pack)'}`, () => pack && setMode('print')], ['hide', () => whole('hidden')], ['show', () => whole('plain')], ['sweep', sweep]]} />
      <MushafPage page={PAGE} mode={mode} level={1} text={text} glyphs={cachedGlyphIndex()} packUri={pack} width={width} height={width * 1.6} session={session} />
    </View>
  );
}

function RecordTest() {
  const rec = useAudioRecorder(ADTS);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  async function start() {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return log('t3 no microphone permission');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await rec.prepareToRecordAsync();
    rec.record();
    log(`t3 recording; mic watch ${liveAudio?.startMicWatch?.() ?? 'n/a'}`);
    const sub = liveAudio?.addListener?.('onMicSilenced', (e) => log(`t3 silenced=${e.silenced}, level ${rec.getStatus().metering}`));
    timer.current = setInterval(() => {
      const s = rec.getStatus();
      console.log(`HIFZLAB t3 ${Math.round(s.durationMillis / 1000)} s, level ${s.metering?.toFixed(0)}`);
      if (!s.isRecording) {
        clearInterval(timer.current!);
        sub?.remove();
        log('t3 the recorder stopped by itself');
      }
    }, 2000);
  }
  async function stop() {
    if (timer.current) clearInterval(timer.current);
    liveAudio?.stopMicWatch?.();
    await rec.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    log('t3 stopped');
  }
  return <Row items={[['record', start], ['stop', stop], ['list takes', () => listTakes(false)], ['play takes', () => listTakes(true)]]} />;
}

function FontTest() {
  const [family, setFamily] = useState<string | null>(null);
  const url = process.env.EXPO_PUBLIC_HIFZ_LAB_FONT;
  return (
    <View>
      <Row
        items={[['load colour font', async () => {
          if (!url) return log('t4 EXPO_PUBLIC_HIFZ_LAB_FONT not set');
          await Font.loadAsync({ LabColour: { uri: url } });
          setFamily('LabColour');
          log(`t4 loaded on ${Platform.OS} ${Platform.Version} — are the letters coloured?`);
        }]]}
      />
      {family ? <Text style={{ fontFamily: family, fontSize: 34 }}>{Array.from({ length: 12 }, (_, i) => String.fromCharCode(0xfc41 + i)).join(' ')}</Text> : null}
    </View>
  );
}

function Row({ items }: { items: [string, () => unknown][] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 }}>
      {items.map(([label, fn]) => (
        <Pressable
          key={label}
          testID={`lab-${label}`}
          accessibilityLabel={label}
          onPress={() => void Promise.resolve().then(fn).catch((e: unknown) => log(`ERROR ${label}: ${String(e)}`))}
          style={{ backgroundColor: '#16352f', padding: 12, borderRadius: 8 }}
        >
          <Text style={{ color: '#fff' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function HifzLab() {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    sink = (l) => setLines((x) => [l, ...x].slice(0, 40));
    return () => {
      sink = () => {};
    };
  }, []);
  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 50 }}>
      <Text>T2 database</Text>
      <Row items={[['db speed', dbSpeed], ['db write until killed', dbWriteUntilKilled], ['db check', dbCheck], ['engine', engineSpeed]]} />
      <Text>T3 recording</Text>
      <RecordTest />
      <Text>T5 repeat</Text>
      <Row items={[['repeat 20', repeatAyah], ['stop repeat', () => list?.pause()]]} />
      <Text>T4 colour font</Text>
      <FontTest />
      <View style={{ backgroundColor: '#eee', padding: 8 }}>
        {lines.map((l, i) => (
          <Text key={i} selectable style={{ fontSize: 12, writingDirection: 'ltr', textAlign: 'left' }}>{l}</Text>
        ))}
      </View>
      <Text>T1 words</Text>
      <WordsTest />
    </ScrollView>
  );
}
