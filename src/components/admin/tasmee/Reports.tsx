/** البلاغات and التقارير: one by one, without names. A complaint is judged here, and its word may be exempted at once. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { ReportState, TasmeeFull, TasmeeRow } from '@/api/tasmeeAi';
import { DataTable, Empty, Loading, Note, Pager, Pills, Section, useQuranFilters } from '@/components/admin/quran/kit';
import { ayahName, minutes, n } from '@/components/admin/quran/words';
import { Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { colors, radius } from '@/constants/theme';
import { useMarkSmart, useSetSmartConfig, useSmartConfig, useSmartReport, useSmartReports } from '@/hooks/useAdminTasmee';
import { arDateTime } from '@/lib/format';

import { Btn } from './Btn';
import { HOW, STATE, WHY } from './words';

const SIZE = 25;
const KINDS = [['', 'كل الأنواع'], ...Object.entries(WHY)] as [string, string][];
const STATES = [['', 'الكل'], ...Object.entries(STATE)] as [string, string][];

export function Reports({ complaints }: { complaints: boolean }) {
  const f = useQuranFilters();
  const [state, setState] = useState('');
  const [why, setWhy] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const q = useSmartReports(f.span, { kind: complaints ? '2' : '1', ...(state ? { state } : null), ...(why ? { why } : null), page, size: SIZE });
  const d = q.data;
  return (
    <Section title={complaints ? 'البلاغات' : 'تقارير التسميع'} hint={complaints ? 'المس بلاغًا لتراجعه وتصنّفه' : 'ما سمعه التطبيق مكتوبًا في كل تسميع ممن وافق على المشاركة'}>
      {complaints ? <Pills small items={STATES} value={state} onPick={(s) => { setState(s); setPage(0); setOpen(null); }} /> : null}
      {complaints ? <Pills small items={KINDS} value={why} onPick={(k) => { setWhy(k); setPage(0); setOpen(null); }} /> : null}
      {!d ? <Loading q={q} /> : !d.rows.length ? <Empty t={complaints ? 'لا بلاغات في هذه الفترة.' : 'لا تقارير في هذه الفترة.'} /> : complaints ? (
        <DataTable cols={['الكلمة', 'الموضع', 'ماذا قال', 'ما سمعه التطبيق', 'الحالة', 'الجوال', 'الوقت']} widths={[90, 130, 120, 170, 100, 100, 130]}
          rows={d.rows.map((r) => [r.word ?? '—', ayahName(r.g ?? r.a), r.why ? WHY[r.why] : '—', r.heard ?? r.said ?? '—', STATE[r.state], r.model ?? '—', arDateTime(r.at)])} onRow={(i) => setOpen(d.rows[i].id)} />
      ) : (
        <DataTable cols={['المقطع', 'آيات', 'كلمات', 'وقفات', 'التأخر', 'الجوال', 'الوقت']} widths={[190, 55, 60, 60, 80, 100, 130]}
          rows={d.rows.map((r) => [`${ayahName(r.a)} ← ${ayahName(r.b)}`, n(r.ayat), n(r.words), n(r.stops), r.late === null ? '—' : `${n(r.late)} م.ث`, r.model ?? '—', arDateTime(r.at)])} onRow={(i) => setOpen(d.rows[i].id)} />
      )}
      {d ? <Pager page={page} total={d.total} size={SIZE} onPage={(p) => { setPage(p); setOpen(null); }} /> : null}
      {open !== null ? <One key={open} id={open} row={d?.rows.find((r) => r.id === open)} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}

type Stop = { g: number; word: string; ms: number; tries: number; how: string; heard: string };
type Told = { g: number; word: string; mark: string; madd?: unknown[] };
const MARK: Record<string, string> = { wrong: 'قرأ غيرها', skipped: 'تركها', slip: 'تشكيل أو حرف', tajweed: 'مد' };
/** What a report holds of its take: its own, or the take's sent along with a complaint. */
const takeOf = (r: TasmeeFull): { stops: Stop[]; notes: Told[]; sec: number | null } => {
  const x = (r.x.of ?? r.x) as { stops?: Stop[]; notes?: Told[]; sec?: number };
  return { stops: Array.isArray(x.stops) ? x.stops : [], notes: Array.isArray(x.notes) ? x.notes : [], sec: typeof x.sec === 'number' ? x.sec : null };
};

function One({ id, row, onClose }: { id: number; row?: TasmeeRow; onClose: () => void }) {
  const q = useSmartReport(id);
  const mark = useMarkSmart();
  const cfg = useSmartConfig();
  const save = useSetSmartConfig();
  const [note, setNote] = useState(row?.note ?? '');
  const r = q.data;
  if (!r) return <Loading q={q} />;
  const t = takeOf(r);
  const cur = cfg.data?.[0];
  const { g, w } = r;
  const exempt = !!cur && g !== null && w !== null && cur.x.skip.some(([a, b]) => a === g && b === w);
  return (
    <View style={{ gap: 10, marginTop: 12, padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: colors.borderSand, backgroundColor: colors.surfaceWhite }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt size={14} weight="semibold" color={colors.textInk}>{r.kind === 2 ? `بلاغ ${n(r.id)}${r.word ? ` · ${r.word} · ${ayahName(r.g ?? r.a)}` : ''}` : `تقرير ${n(r.id)}`}</Txt>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق"><Txt size={12.5} color={colors.primaryTeal}>إغلاق</Txt></Pressable>
      </View>
      <Txt size={12} color={colors.textMuted}>{`جوال ${r.inst.slice(0, 8)} · ${r.model ?? '—'} · ${/^(iPhone|iPad)/.test(r.model ?? '') ? `آيفون (iOS ${n(r.os)})` : `أندرويد (واجهة ${n(r.os)})`} · الإصدار ${r.app ?? '—'} · المدة ${minutes(t.sec)}`}</Txt>
      {typeof r.x.heard === 'string' ? <Txt size={15} color={colors.textInk}>{`سمع التطبيق: ${r.x.heard}`}</Txt> : null}
      {typeof r.x.said === 'string' ? <Txt size={13.5} color={colors.textInk}>{`كتب الطالب: ${r.x.said}`}</Txt> : null}
      {t.stops.length ? <DataTable cols={['توقف عند', 'الموضع', 'ما سمعه', 'محاولات', 'ثم']} widths={[90, 130, 190, 65, 140]} rows={t.stops.map((s) => [s.word, ayahName(s.g), s.heard, n(s.tries), HOW[s.how] ?? s.how])} /> : null}
      {t.notes.length ? <DataTable cols={['ملاحظة على', 'الموضع', 'نوعها']} widths={[110, 140, 120]} rows={t.notes.map((s) => [s.word, ayahName(s.g), MARK[s.mark] ?? s.mark])} /> : null}
      {r.kind === 2 ? (
        <>
          <TextInput value={note} onChangeText={setNote} maxLength={500} placeholder="ملاحظة للفريق (اختيارية)" placeholderTextColor={colors.textGhost} accessibilityLabel="ملاحظة للفريق"
            style={{ paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.input }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.entries(STATE) as [ReportState, string][]).map(([k, name]) => <Btn key={k} t={name} on={r.state === k} disabled={mark.isPending} onPress={() => mark.mutate({ id, state: k, note })} />)}
          </View>
          {g !== null && w !== null && cur ? (
            <Btn t={exempt ? 'أعد فحص هذه الكلمة' : 'لا يتوقف التطبيق عند هذه الكلمة'} disabled={save.isPending}
              onPress={() => save.mutate({ from: cur.id, x: { ...cur.x, skip: exempt ? cur.x.skip.filter(([a, b]) => a !== g || b !== w) : [...cur.x.skip, [g, w]] } })} />
          ) : null}
          {exempt ? <Note>الكلمة مستثناة الآن: لا يتوقف عندها ولا يكتب عليها ملاحظة، لكل الطلاب. لن يُنبَّه إليها من أخطأ فيها حقًا.</Note> : null}
        </>
      ) : null}
      {mark.isError || save.isError ? <Txt size={12} color={colors.stateDanger}>{`تعذّر الحفظ. ${String((mark.error ?? save.error as { message?: string } | null)?.message ?? '')}`}</Txt> : null}
    </View>
  );
}
