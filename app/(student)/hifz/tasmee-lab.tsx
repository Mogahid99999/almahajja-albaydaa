/**
 * تسميع lab (technical spike, not linked from the app): runs the Quran Lab
 * TajweedFormer SDK on the phone and follows the recitation word by word.
 * Open with: adb shell am start -d "riwaqalilm://hifz/tasmee-lab"
 *
 * Measures: download + open, the delay between the voice and the chunk reaching
 * JS, whether following works, and what the tajweed heads give.
 */
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, fonts } from '@/constants/theme';
import { loadQuranText } from '@/mushaf/text';
import { SURAS } from '@/mushaf/quran';
import { follow, type Edit, type WordMark } from '@/tasmee/follow';
import { AI_NOTE, explainWord } from '@/tasmee/explain';

import { quranLabTasmee as ql, type QlChunk, type QlModelInfo, type QlRefWord, type QlToken } from '../../../modules/quranlab-tasmee';

type LabWord = { text: string; ayah: number; ref: QlRefWord; forms: number[][] };

// Colour scheme approved by the owner 2026-12-23: red = a memorization mistake (wrong or
// skipped word), orange = a likely vowel/letter mistake, blue (later) = a tajweed note.
const MARK_COLOR: Record<WordMark, string> = {
  pending: 'transparent',
  current: '#c9a227',
  ok: '#2c6157',
  slip: '#c77d16',
  wrong: '#b23a2e',
  skipped: '#b23a2e',
};

// The engine names vowels a/i/u/aa/ii/uu: show them as Arabic marks, so the heard line
// reads as Arabic (the Latin names mixed into an RTL line looked like «aaaa», owner 2026-12-23).
const VOWEL_AR: Record<string, string> = { a: '\u064E', i: '\u0650', u: '\u064F', aa: '\u064Eا', ii: '\u0650ي', uu: '\u064Fو' };
const heardArabic = (names: string[]) => names.map((n) => VOWEL_AR[n] ?? n).join('');

// Ready passages for trying the engine (owner 2026-12-23: «ضع جزء من البقرة ايضا»).
const PRESETS: { label: string; at: [number, number, number] }[] = [
  { label: 'الفاتحة', at: [1, 1, 7] },
  { label: 'البقرة ١–٥', at: [2, 1, 5] },
  // Mushaf pages 2–6 (layout.json P: page 7 starts at 2:38).
  { label: 'البقرة ٥ صفحات', at: [2, 1, 37] },
  { label: 'آية الكرسي', at: [2, 255, 255] },
  { label: 'خواتيم البقرة', at: [2, 285, 286] },
];

// The key shown to the student above the text.
const LEGEND: { color: string; label: string }[] = [
  { color: MARK_COLOR.ok, label: 'قرأتها صحيحة' },
  { color: MARK_COLOR.wrong, label: 'خطأ في الحفظ: كلمة مختلفة أو متروكة' },
  { color: MARK_COLOR.slip, label: 'يُرجَّح خطأ في حركة أو حرف' },
];

export default function TasmeeLab() {
  const [info, setInfo] = useState<QlModelInfo | null>(null);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState('');
  const [diag, setDiag] = useState('');
  const [surah, setSurah] = useState('1');
  const [from, setFrom] = useState('1');
  const [to, setTo] = useState('7');
  const [words, setWords] = useState<LabWord[]>([]);
  const [marks, setMarks] = useState<WordMark[]>([]);
  const [edits, setEdits] = useState<Edit[][]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [hide, setHide] = useState(true);
  const [heardText, setHeardText] = useState('');
  const [running, setRunning] = useState(false);
  const [lat, setLat] = useState<{ last: number; avg: number; max: number; n: number; backend: string }>({ last: 0, avg: 0, max: 0, n: 0, backend: '' });
  const [after, setAfter] = useState('');

  const tokens = useRef<QlToken[]>([]);
  const lastPos = useRef(0);
  const latSum = useRef(0);
  const wordsRef = useRef<LabWord[]>([]);
  const infoRef = useRef<QlModelInfo | null>(null);
  wordsRef.current = words;
  infoRef.current = info;

  const supported = !!ql?.isSupported();

  useEffect(() => {
    if (!ql) return;
    const subs = [
      ql.addListener('onProgress', (e) => setProgress(`${(e.done / 1048576).toFixed(1)} / ${(e.total / 1048576).toFixed(1)} MB`)),
      ql.addListener('onChunk', (c: QlChunk) => onChunk(c)),
      ql.addListener('onEvent', (e) => {
        if (e.type === 'ended') {
          setStatus(`انتهى التسميع: ${e.reason}${e.error ? ` (${e.error})` : ''}`);
          setRunning(false);
        } else if (e.type !== 'other') setStatus(`حدث: ${e.type}`);
      }),
    ];
    return () => subs.forEach((s) => s.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChunk = useCallback((c: QlChunk) => {
    const inf = infoRef.current;
    const all = tokens.current.slice(0, c.from).concat(c.tokens);
    tokens.current = all;
    const skip = new Set([inf?.blank ?? -1, inf?.wordBar ?? -1]);
    const heard = all.filter((t) => !skip.has(t.id)).map((t) => t.id);
    const ws = wordsRef.current;
    if (ws.length) {
      // Align only up to 80 words past where the student was: a chunk stays cheap on long passages.
      const r = follow(ws, heard, { maxWord: lastPos.current + 80 });
      lastPos.current = r.current;
      setMarks(ws.map((_, k) => r.marks[k] ?? 'pending'));
      setEdits(r.edits);
    }
    // The model marks where a word ends (wordBar): show it as a space, drop the blanks.
    setHeardText(
      heardArabic(all.filter((t) => t.id !== inf?.blank).map((t) => (t.id === inf?.wordBar ? ' ' : t.name)))
        .replace(/ +/g, ' ')
        .trim(),
    );
    const l = c.wallMs - c.endMs;
    latSum.current += l;
    setLat((p) => ({ last: l, n: p.n + 1, avg: latSum.current / (p.n + 1), max: Math.max(p.max, l), backend: c.backend }));
  }, []);

  const prepare = async () => {
    if (!ql) return;
    setStatus('جارٍ التجهيز (أول مرة يحمّل النموذج)…');
    const t0 = Date.now();
    try {
      const i = await ql.prepare();
      setInfo(i);
      infoRef.current = i;
      await loadPassage();
      setStatus(`جاهز خلال ${((Date.now() - t0) / 1000).toFixed(1)} ث — النموذج ${i.version} (${i.backend})`);
    } catch (e) {
      setStatus(`خطأ: ${(e as Error).message}`);
    }
  };

  const loadPassage = async (pick?: [number, number, number]) => {
    if (!ql) return;
    const [s, a1, a2] = pick ?? [Number(surah), Number(from), Number(to)];
    if (pick) {
      setSurah(String(s));
      setFrom(String(a1));
      setTo(String(a2));
    }
    try {
      const text = await loadQuranText();
      const out: LabWord[] = [];
      const notes: string[] = [];
      for (let a = a1; a <= a2; a++) {
        const ref = await ql.reference(s, a);
        const line = text[SURAS[s - 1][0] + a - 1].split(' ');
        if (line.length !== ref.length) notes.push(`آية ${a}: النص ${line.length} كلمة، المرجع ${ref.length}`);
        ref.forEach((w, k) => {
          const skip = new Set([infoRef.current?.blank ?? -1, infoRef.current?.wordBar ?? -1]);
          const clean = (u: number[]) => u.filter((x) => !skip.has(x));
          const forms: number[][] = [clean(w.units)];
          const seen = new Set([forms[0].join(',')]);
          for (const f of w.forms) {
            const units = clean(f.units);
            const key = units.join(',');
            if (!seen.has(key)) {
              seen.add(key);
              forms.push(units);
            }
          }
          out.push({ text: line[k] ?? `[${k + 1}]`, ayah: a, ref: w, forms });
        });
      }
      wordsRef.current = out; // start() may use them before the next render
      setWords(out);
      setMarks(out.map((_, k) => (k === 0 ? 'current' : 'pending')));
      setStatus(notes.length ? `حُمّلت ${out.length} كلمة. تنبيه: ${notes.join('، ')}` : `حُمّلت ${out.length} كلمة`);
    } catch (e) {
      setStatus(`خطأ في المرجع: ${(e as Error).message}`);
    }
  };

  const start = async (source: 'mic' | 'sample') => {
    if (!ql) return;
    if (source === 'mic') {
      const p = await requestRecordingPermissionsAsync();
      if (!p.granted) return setStatus('لا إذن للمايك');
    }
    if (!wordsRef.current.length) await loadPassage();
    tokens.current = [];
    lastPos.current = 0;
    latSum.current = 0;
    setLat({ last: 0, avg: 0, max: 0, n: 0, backend: '' });
    setMarks(wordsRef.current.map((_, k) => (k === 0 ? 'current' : 'pending')));
    setEdits([]);
    setPicked(null);
    setHeardText('');
    setAfter('');
    try {
      const r = await ql.start(source, null);
      setRunning(true);
      setStatus(source === 'mic' ? `اقرأ الآن… (مقطع كل ${r.chunkMs} ملّي ث)` : 'تشغيل العيّنة…');
    } catch (e) {
      setStatus(`خطأ: ${(e as Error).message}`);
    }
  };

  const stop = async () => {
    if (!ql) return;
    try {
      const heads = await ql.finish();
      setRunning(false);
      // Lab log (adb logcat -s ReactNativeJS): what was heard and how each word was judged.
      const inf = infoRef.current;
      const skipIds = new Set([inf?.blank ?? -1, inf?.wordBar ?? -1]);
      const heard = tokens.current.filter((t) => !skipIds.has(t.id)).map((t) => t.id);
      const r = follow(wordsRef.current, heard);
      // The whole take, judged once more without the window: the final marks.
      setMarks(wordsRef.current.map((_, k) => r.marks[k] ?? 'pending'));
      setEdits(r.edits);
      const nm = (ids: number[]) => ids.map((i) => inf?.tokens[i] ?? i).join(' ');
      const payload = JSON.stringify({
            heard: nm(heard),
            words: wordsRef.current.map((w, k) => ({
              t: w.text,
              mark: r.marks[k],
              diff: r.diffs[k],
              form: r.form[k] >= 0 ? nm(w.forms[r.form[k]]) : null,
              canon: nm(w.forms[0]),
              // every legal form, so a take can be replayed exactly on the computer
              forms: w.forms.map(nm),
            })),
            extra: r.extra,
          });
      // logcat cuts a line at ~4 KB: send it in numbered pieces.
      const take = Date.now();
      const parts = Math.ceil(payload.length / 3000);
      for (let k = 0; k < parts; k++) console.log(`TASMEE_LAB ${take} ${k + 1}/${parts} ${payload.slice(k * 3000, (k + 1) * 3000)}`);
      if (heads) {
        setAfter(
          Object.entries(heads)
            .map(([k, h]) => `${k}: ${h.frames}×${h.classes} (${h.frameMs}ms)`)
            .join('\n'),
        );
      }
    } catch (e) {
      setStatus(`خطأ: ${(e as Error).message}`);
    }
  };

  const diagnose = async () => {
    if (!ql) return;
    try {
      setDiag((await ql.diagnose()) ?? 'لا يوجد');
    } catch (e) {
      setDiag(`خطأ: ${(e as Error).message}`);
    }
  };

  const tokName = useCallback((id: number) => info?.tokens[id] ?? '', [info]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    marks.forEach((m) => (c[m] = (c[m] ?? 0) + 1));
    return c;
  }, [marks]);

  if (!ql || !supported) {
    return (
      <View style={st.page}>
        <Text style={st.h}>المحرك غير متاح في هذه النسخة (يحتاج أندرويد 8+ ومفتاح QuranLab).</Text>
      </View>
    );
  }

  return (
    <ScrollView style={st.page} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={st.h}>مختبر التسميع — QuranLab</Text>
      <Text style={st.small}>{status}</Text>
      {!!progress && <Text style={st.small}>التحميل: {progress}</Text>}

      <View style={st.row}>
        <Btn label="تجهيز النموذج" onPress={prepare} />
        <Btn label="تشخيص" onPress={diagnose} />
      </View>

      <View style={st.row}>
        <Field label="سورة" value={surah} onChange={setSurah} />
        <Field label="من آية" value={from} onChange={setFrom} />
        <Field label="إلى آية" value={to} onChange={setTo} />
        <Btn label="حمّل" onPress={() => loadPassage()} disabled={!info} />
      </View>

      <View style={st.row}>
        {PRESETS.map((p) => (
          <Btn key={p.label} label={p.label} onPress={() => loadPassage(p.at)} disabled={!info || running} />
        ))}
      </View>

      <View style={st.row}>
        <Btn label={running ? 'جارٍ الاستماع…' : 'ابدأ التسميع'} onPress={() => start('mic')} disabled={!info || running} />
        <Btn label="أوقف" onPress={stop} disabled={!running} />
        <Btn label="عيّنة" onPress={() => start('sample')} disabled={!info || running} />
        <Btn label={hide ? 'أظهر النص' : 'أخفِ النص'} onPress={() => setHide((h) => !h)} />
      </View>

      <Text style={st.small}>
        التأخير: آخر {lat.last.toFixed(0)} · متوسط {lat.avg.toFixed(0)} · أقصى {lat.max.toFixed(0)} ملّي ث · مقاطع {lat.n} · {lat.backend}
      </Text>
      <Text style={st.small}>
        صحيح {counts.ok ?? 0} · تنبيه {counts.slip ?? 0} · خطأ {counts.wrong ?? 0} · متروك {counts.skipped ?? 0}
      </Text>

      <View style={st.legend}>
        {LEGEND.map((l) => (
          <View key={l.label} style={st.legendItem}>
            <View style={[st.dot, { backgroundColor: l.color }]} />
            <Text style={st.small}>{l.label}</Text>
          </View>
        ))}
        <Text style={st.small}>اضغط على الكلمة الملوّنة لترى السبب.</Text>
      </View>

      <View style={st.mushaf}>
        {words.map((w, k) => {
          const m = marks[k] ?? 'pending';
          // The word the student is on stays hidden too: it is shown only once he has said it
          // (owner 2026-12-23: showing it gave away the first word of the next ayah).
          const hidden = hide && (m === 'pending' || m === 'current');
          const newAyah = k > 0 && words[k - 1].ayah !== w.ayah;
          return (
            <Text key={k} onPress={explainWord(m, edits[k] ?? [], tokName) ? () => setPicked(k) : undefined} style={[st.word, { color: hidden ? colors.surfaceTrack : m === 'pending' ? colors.primaryTeal : MARK_COLOR[m] }, hidden && st.hiddenWord, m === 'current' && st.current]}>
              {newAyah ? '۝ ' : ''}
              {w.text}
            </Text>
          );
        })}
      </View>

      {picked !== null && words[picked] && (
        <Pressable onPress={() => setPicked(null)} style={st.explain}>
          <Text style={st.explainWord}>{words[picked].text}</Text>
          <Text style={st.explainText}>{explainWord(marks[picked] ?? 'pending', edits[picked] ?? [], tokName)}</Text>
          <Text style={st.small}>{AI_NOTE}</Text>
        </Pressable>
      )}

      <Text style={st.small}>ما سمعه النموذج:</Text>
      <Text style={st.heard}>{heardText}</Text>
      {!!after && <Text style={st.mono}>{after}</Text>}
      {!!diag && <Text style={st.mono}>{diag}</Text>}
    </ScrollView>
  );
}

function Btn({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[st.btn, disabled && { opacity: 0.4 }]}>
      <Text style={st.btnText}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={st.small}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} keyboardType="number-pad" style={st.input} />
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgSand },
  h: { fontFamily: fonts.bodyBold, fontSize: 18, color: colors.primaryTeal, textAlign: 'right' },
  small: { fontFamily: fonts.body, fontSize: 13, color: colors.primaryTealDeep, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  btn: { backgroundColor: colors.primaryTeal, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  btnText: { fontFamily: fonts.bodySemibold, color: '#fff', fontSize: 14 },
  input: { width: 64, height: 40, borderRadius: 10, backgroundColor: '#fff', textAlign: 'center', fontSize: 16 },
  mushaf: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, backgroundColor: colors.surfaceCard, borderRadius: 16, padding: 14 },
  word: { fontFamily: fonts.displayRegular, fontSize: 26, lineHeight: 52 },
  hiddenWord: { backgroundColor: colors.surfaceTrack, borderRadius: 6 },
  // Where the student is: a gold frame around the still-hidden word, no text.
  current: { borderWidth: 2, borderColor: '#c9a227', borderRadius: 6 },
  legend: { gap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  explain: { borderWidth: 1, borderColor: '#c77d16', borderRadius: 10, padding: 12, gap: 6, backgroundColor: '#fff8ee' },
  explainWord: { fontFamily: fonts.displayRegular, fontSize: 24 },
  explainText: { fontSize: 16, color: '#333' },
  heard: { fontSize: 16, color: '#444', textAlign: 'left' },
  mono: { fontFamily: 'monospace', fontSize: 11, color: '#333' },
});
