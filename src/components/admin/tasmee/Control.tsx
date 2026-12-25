/**
 * التحكم: what reaches the phones without an update. A change is a draft until «احفظ»; every saving
 * is kept with its admin and time, and any of them can be put back. Stopping the feature is one press.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { TasmeeConfig, TasmeeSaved, TasmeeTexts } from '@/api/tasmeeAi';
import { DataTable, Loading, Note, Pills, Section, suraAyat } from '@/components/admin/quran/kit';
import { ayahName, n, suraName } from '@/components/admin/quran/words';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { Toggle } from '@/components/ui/Toggle';
import { colors, radius } from '@/constants/theme';
import { suraStart } from '@/hifz/engine/quran';
import { READY, SHARE, STOPPED_HOLD } from '@/hifz/ui/listen/texts';
import { useSetSmartConfig, useSmartConfig } from '@/hooks/useAdminTasmee';
import { arDateTime } from '@/lib/format';
import { toLatinDigits } from '@/mushaf/quran';
import { useQuranText } from '@/mushaf/text';

import { Btn } from './Btn';
import { changed, LENIENT, SYSTEMS } from './words';

const SHARES = [['0', '٠٪'], ['5', '٥٪'], ['20', '٢٠٪'], ['50', '٥٠٪'], ['100', 'الجميع']] as const;
const TEXTS: readonly (readonly [keyof TasmeeTexts, string, string])[] = [
  ['title', 'عنوان النافذة', SHARE.title], ['body', 'سؤال النافذة', SHARE.body], ['thanks', 'خاتمة النافذة', SHARE.thanks],
  ['ready', 'قبل البدء', READY], ['stop', 'عند التوقف', STOPPED_HOLD],
];
const field = { paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.input, backgroundColor: colors.surfaceWhite } as const;

export function Control() {
  const q = useSmartConfig();
  const L = q.data;
  if (!L?.length) return <Loading q={q} />;
  // A saving by another admin begins the form again from what is in force.
  return <Form key={L[0].id} L={L.map((c) => ({ ...c, x: { ...c.x, off: c.x.off ?? [] } }))} />;
}

function Form({ L }: { L: TasmeeSaved[] }) {
  const cur = L[0];
  const save = useSetSmartConfig();
  const [x, setX] = useState<TasmeeConfig>(cur.x);
  const [stop, setStop] = useState(false);
  const set = (p: Partial<TasmeeConfig>) => setX((was) => ({ ...was, ...p }));
  const dirty = JSON.stringify(x) !== JSON.stringify(cur.x);
  const put = (v: TasmeeConfig) => save.mutate({ x: v, from: cur.id }, { onSettled: () => setStop(false) });
  return (
    <View>
      <Section title="التشغيل" hint="يصل التغيير إلى الجوال عند فتح التطبيق أو العودة إليه، خلال ربع ساعة تقريبًا إذا كان متصلًا">
        <Switch t="التسميع الذكي" d="إذا أُوقف عاد الطلاب إلى التسميع اليدوي، ولا يُحذف شيء" v={x.on} onChange={(on) => set({ on })} />
        {SYSTEMS.map(([k, name]) => (
          <Switch key={k} t={`على ${name}`} d={x.on ? undefined : 'متوقف الآن مع الميزة كلها'} v={!x.off?.includes(k)}
            onChange={(open) => set({ off: SYSTEMS.map(([o]) => o).filter((o) => (o === k ? !open : x.off?.includes(o))) })} />
        ))}
        <Label t="يُعرض على" d="نسبة ثابتة من الحسابات. المشرفون يرونه دائمًا ما دام يعمل على نوع جوالهم." />
        <Pills small items={SHARES} value={String(x.pct) as '0'} onPick={(k) => set({ pct: Number(k) })} />
        {cur.x.on ? <Btn bad t="أوقف الميزة الآن" onPress={() => setStop(true)} /> : null}
      </Section>
      <Section title="المشاركة في التحسين" hint="سحبهما لا يحذف تقريرًا وصل">
        <Switch t="نافذة «ساعدنا في التحسين»" d="إذا سُحبت لم تظهر لأحد، ويبقى اختيار من أجاب" v={x.ask} onChange={(ask) => set({ ask })} />
        <Switch t="استقبال التقارير والبلاغات" d="إذا أُوقف لم يُرسل أحد شيئًا، حتى من وافق، ولا تظهر النافذة ولا البلاغ" v={x.collect} onChange={(collect) => set({ collect })} />
      </Section>
      <Section title="دقة التوقف والملاحظات">
        <Label t="التشدد" d="«متسامح»: لا يتوقف إذا ضاعت أصوات قليلة من الكلمة في القراءة السريعة. «متسامح جدًا»: يتجاوز أكثر، وقد يفوته حرف ناقص مثل الواو." />
        <Pills small items={LENIENT} value={String(x.lenient) as '0'} onPick={(k) => set({ lenient: Number(k) as 0 | 1 | 2 })} />
        <Switch t="ملاحظات التشكيل والحروف" d="البرتقالية، بعد «انتهيت»" v={x.letters} onChange={(letters) => set({ letters })} />
        <Switch t="ملاحظات المد" d="الزرقاء، بعد «انتهيت»" v={x.madd} onChange={(madd) => set({ madd })} />
      </Section>
      <Exempt skip={x.skip} onChange={(skip) => set({ skip })} />
      <Phones x={x} set={set} />
      <Section title="النصوص" hint="اترك الخانة فارغة ليبقى نص التطبيق. ما يُرسل وما لا يُرسل ثابت في التطبيق، لأنه وصف لما يفعله.">
        {TEXTS.map(([k, name, own]) => (
          <View key={k} style={{ gap: 4 }}>
            <Label t={name} />
            <TextInput value={x.texts[k] ?? ''} placeholder={own} placeholderTextColor={colors.textGhost} maxLength={400} multiline accessibilityLabel={name} style={field}
              onChangeText={(t) => { const { [k]: _, ...rest } = x.texts; set({ texts: t.trim() ? { ...rest, [k]: t } : rest }); }} />
          </View>
        ))}
      </Section>
      <Section title={dirty ? 'تعديلات لم تُحفظ' : 'محفوظ'} hint={dirty ? changed(x, cur.x) : `آخر حفظ ${arDateTime(cur.at)}${cur.who ? ` · ${cur.who}` : ''}`}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn main t={save.isPending ? 'جارٍ الحفظ…' : 'احفظ وأرسل إلى الجوالات'} disabled={!dirty || save.isPending} onPress={() => put(x)} />
          {dirty ? <Btn t="تراجع" onPress={() => setX(cur.x)} /> : null}
        </View>
        {save.isError ? <Txt size={12.5} color={colors.stateDanger}>{`تعذّر الحفظ. ${(save.error as { message?: string }).message ?? ''}`}</Txt> : null}
      </Section>
      <Section title="سجل التغييرات" hint="المس تغييرًا لتضع إعداداته في النموذج، ثم احفظ">
        <DataTable cols={['ما تغيّر', 'بواسطة', 'الوقت']} widths={[280, 110, 140]} rows={L.map((c, i) => [`${i === 0 ? '(الحالي) ' : ''}${changed(c.x, L[i + 1]?.x)}`, c.who ?? '—', arDateTime(c.at)])} onRow={(i) => setX(L[i].x)} />
      </Section>
      <ConfirmDialog visible={stop} title="إيقاف التسميع الذكي" message="يعود كل الطلاب إلى التسميع اليدوي عند فتح التطبيق. لا يُحذف شيء، ويمكنك تشغيله متى شئت. التعديلات التي لم تحفظها لا تُرسل."
        confirmLabel="أوقفه الآن" pending={save.isPending} onConfirm={() => put({ ...cur.x, on: false })} onCancel={() => setStop(false)} />
    </View>
  );
}

const Label = ({ t, d }: { t: string; d?: string }) => (
  <View style={{ flexShrink: 1 }}>
    <Txt size={13.5} weight="medium" color={colors.textInk}>{t}</Txt>
    {d ? <Txt size={11.5} color={colors.textMuted} style={{ lineHeight: 18 }}>{d}</Txt> : null}
  </View>
);
function Switch({ t, d, v, onChange }: { t: string; d?: string; v: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 6 }}>
      <Label t={t} d={d} />
      <Toggle value={v} onValueChange={onChange} accessibilityLabel={t} />
    </View>
  );
}

/** Words the app does not stop at: the ayah is written, and its words are pressed. */
function Exempt({ skip, onChange }: { skip: TasmeeConfig['skip']; onChange: (s: TasmeeConfig['skip']) => void }) {
  const { text } = useQuranText();
  const [s, setS] = useState('');
  const [y, setY] = useState('');
  const [sura, ayah] = [Number(toLatinDigits(s)), Number(toLatinDigits(y))];
  const g = sura >= 1 && sura <= 114 && ayah >= 1 && ayah <= suraAyat(sura) ? suraStart(sura - 1) + ayah - 1 : null;
  const has = (a: number, w: number) => skip.some((k) => k[0] === a && k[1] === w);
  const flip = (a: number, w: number) => onChange(has(a, w) ? skip.filter((k) => k[0] !== a || k[1] !== w) : [...skip, [a, w]]);
  const word = (a: number, w: number) => text?.[a]?.split(' ')[w] ?? `الكلمة ${n(w + 1)}`;
  const chip = (a: number, w: number, label: string) => (
    <Pressable key={`${a}.${w}`} onPress={() => flip(a, w)} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: has(a, w) }}
      style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: has(a, w) ? colors.primaryTeal : colors.surfaceInset }}>
      <Txt size={13.5} color={has(a, w) ? colors.onTealPrimary : colors.textSlate}>{label}</Txt>
    </Pressable>
  );
  return (
    <Section title="كلمات لا يتوقف عندها" hint="لكلمة يخطئ فيها التطبيق مرارًا. لا يتوقف عندها ولا يكتب عليها ملاحظة، لكل الطلاب.">
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={s} onChangeText={setS} placeholder="رقم السورة" placeholderTextColor={colors.textGhost} keyboardType="number-pad" accessibilityLabel="رقم السورة" style={[field, { width: 110 }]} />
        <TextInput value={y} onChangeText={setY} placeholder="رقم الآية" placeholderTextColor={colors.textGhost} keyboardType="number-pad" accessibilityLabel="رقم الآية" style={[field, { width: 110 }]} />
        {sura >= 1 && sura <= 114 ? <Txt size={12.5} color={colors.textMuted}>{suraName(sura - 1)}</Txt> : null}
      </View>
      {g !== null && text ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{text[g].split(' ').map((t, w) => chip(g, w, t))}</View> : null}
      {skip.length ? (
        <>
          <Label t={`المستثناة الآن (${n(skip.length)})`} d="المس كلمة لتعود إلى الفحص" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{skip.map(([a, w]) => chip(a, w, `${word(a, w)} · ${ayahName(a)}`))}</View>
        </>
      ) : <Note>لا كلمات مستثناة.</Note>}
    </Section>
  );
}

function Phones({ x, set }: { x: TasmeeConfig; set: (p: Partial<TasmeeConfig>) => void }) {
  const [m, setM] = useState('');
  return (
    <Section title="جوالات لا يُعرض عليها" hint="تعود إلى التسميع اليدوي. اكتب الطراز كما في جدول الجوالات.">
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={m} onChangeText={setM} placeholder="مثال: SM-A045F" placeholderTextColor={colors.textGhost} maxLength={60} autoCapitalize="none" accessibilityLabel="طراز الجوال" style={[field, { flex: 1, maxWidth: 320 }]} />
        <Btn t="أضف" disabled={!m.trim() || x.models.includes(m.trim())} onPress={() => { set({ models: [...x.models, m.trim()] }); setM(''); }} />
      </View>
      {x.models.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{x.models.map((k) => <Btn key={k} t={`${k} ✕`} onPress={() => set({ models: x.models.filter((y) => y !== k) })} />)}</View> : null}
      <Label t="أقل ذاكرة مطلوبة" />
      <Pills small items={[['0', 'بلا حد'], ['1800', '٢ ج.ب'], ['2700', '٣ ج.ب'], ['3600', '٤ ج.ب']] as const} value={String(x.ram) as '0'} onPick={(k) => set({ ram: Number(k) })} />
      <Label t="أقل إصدار من التطبيق" d="فارغ: كل الإصدارات" />
      <TextInput value={x.app} onChangeText={(t) => set({ app: toLatinDigits(t).replace(/[^\d.]/g, '') })} placeholder="مثال: 1.3.0" placeholderTextColor={colors.textGhost} maxLength={11} accessibilityLabel="أقل إصدار" style={[field, { width: 150 }]} />
    </Section>
  );
}
