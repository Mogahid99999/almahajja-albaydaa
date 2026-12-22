/**
 * التشغيل: the live recitations' state (their full controls stay on their own page), the
 * reciters (offered, withdrawn, renamed, default — no app update), syncing and storage.
 * Nothing here polls except the live state, every 15 s while this section is open.
 */
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { colors, radius } from '@/constants/theme';
import type { ReciterSet } from '@/api/adminQuran';
import { readCatalog, readIndex, type Catalog, type Reciter } from '@/hifz/recite/catalog';
import { usePairAdmin } from '@/hooks/useHifzPair';
import { useQuranOps, useQuranReciters, useSetQuranReciter } from '@/hooks/useAdminQuran';
import { arDateTime } from '@/lib/format';
import { env } from '@/lib/env';

import { Col, DataTable, fillDays, Grid, Kpi, KpiRow, Lines, Loading, Note, Section, useQuranFilters } from './kit';
import { dayOfIso, makkahToday, minutes, n, pct, size } from './words';

/** Where the recitations are; the address the app itself uses. */
const AUDIO = env.hifzAudioUrl ?? 'https://audio.almahajja.app:8443';
const WARN_SYNC_FAIL = 0.05;

export function Ops() {
  const f = useQuranFilters();
  const q = useQuranOps(f.span);
  const d = q.data;
  const sync = d?.sync ?? [];
  const ok = sync.reduce((a, x) => a + x[1], 0);
  const fail = sync.reduce((a, x) => a + x[2], 0);
  const lo = f.span.from ? dayOfIso(f.span.from) : Math.min(makkahToday(), ...sync.map((x) => x[0]));
  const { days, cols } = fillDays(sync, lo, dayOfIso(f.span.to!), 3);
  return (
    <View>
      <LiveState />
      <Reciters />
      {!d ? <Loading q={q} /> : (
        <Grid>
          <Col>
            <Section title="مزامنة سجل الحفظ" hint="كما أبلغت الهواتف. ما لم يُرسل بعد لا يُعرف حتى يتصل الهاتف.">
              {ok + fail > 0 && fail / (ok + fail) > WARN_SYNC_FAIL ? (
                <Txt size={12.5} color={colors.stateDanger}>{`⚠ نسبة الإخفاق ${pct(fail, ok + fail)} تتجاوز الحد المعتمد (٥٪).`}</Txt>
              ) : null}
              <KpiRow>
                <Kpi label="ناجحة" value={ok} />
                <Kpi label="أخفقت" value={fail} hint={pct(fail, ok + fail)} />
                <Kpi label="متوسط الزمن" text={ok ? `${n(sync.reduce((a, x) => a + (x[3] ?? 0) * x[1], 0) / ok)} م.ث` : '—'} />
                <Kpi label="هواتف تخفق دون نجاح (٣ أيام)" value={d.sync_users.with_fail} />
              </KpiRow>
              <Lines days={days} series={[{ name: 'ناجحة', values: cols[0] }, { name: 'أخفقت', values: cols[1] }]} height={140} />
            </Section>
          </Col>
          <Col>
            <Section title="قاعدة البيانات" hint={`آخر سجل وصل: ${d.last ? arDateTime(d.last) : '—'} · حُدِّث ${arDateTime(d.now)}`}>
              <KpiRow>
                <Kpi label="حجم القاعدة كلها" text={size(d.db / 1024)} />
                <Kpi label="سجلات حفظ في ٧ أيام" value={d.growth.events} />
              </KpiRow>
              <DataTable cols={['الجدول', 'الحجم', 'الصفوف (تقريبًا)']}
                rows={Object.entries(d.tables).sort((a, b) => b[1][0] - a[1][0]).map(([t, [b, r]]) => [t, size(b / 1024), r < 0 ? '—' : n(r)])} widths={[200, 90, 110]} />
            </Section>
            <Section title="التلاوات: الحركة" hint="ما نزّلته الهواتف من خادم التلاوات في الفترة">
              <KpiRow>
                <Kpi label="ملفات" value={d.audio.dl} />
                <Kpi label="حجمها" text={size(d.audio.kb)} />
                <Kpi label="أخطاء تشغيل أو تنزيل" value={d.audio.err} />
                <Kpi label="مدة الاستماع" text={minutes(d.audio.sec)} />
              </KpiRow>
              <Note>معالج الخادم وذاكرته وقرصه وعرض نطاقه لا تُقاس من هنا بعد؛ المتاح حمل خادم صوت التسميع (أعلاه).</Note>
            </Section>
          </Col>
        </Grid>
      )}
    </View>
  );
}

function LiveState() {
  const router = useRouter();
  const q = usePairAdmin();
  const v = q.data && 'view' in q.data ? q.data.view : null;
  return (
    <Section title="التسميع المباشر الآن" hint="من منسّق الجلسات، كل ١٥ ثانية"
      right={<Pressable onPress={() => router.push('/admin/pair-sessions' as never)} style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.primaryTeal }}>
        <Txt size={12} color={colors.onTealPrimary}>التحكم والإيقاف الطارئ</Txt></Pressable>}>
      {!q.data ? <Loading q={q} /> : !v ? (
        <Txt size={12.5} color={colors.stateDanger}>المنسّق لا يجيب الآن.</Txt>
      ) : (
        <KpiRow>
          <Kpi label="جلسات قائمة" value={v.on} hint={`الحد ${n(v.cap)}`} />
          <Kpi label="في الانتظار" value={v.queue} />
          <Kpi label="حمل خادم الصوت" text={`${n(v.cpu)}٪`} />
          <Kpi label="حماية المحاضرات" text={v.lecture ? 'محاضرة مباشرة الآن: لا جلسات جديدة' : v.soon?.length ? 'محاضرة قريبة' : v.set.on ? 'تقبل جلسات جديدة' : 'الجلسات الجديدة موقوفة'} />
        </KpiRow>
      )}
    </Section>
  );
}

// ── Reciters ────────────────────────────────────────────────────────────────
function useCatalog() {
  return useQuery({
    queryKey: ['admin', 'quran', 'catalog'],
    queryFn: async (): Promise<Catalog | null> => readCatalog(await (await fetch(`${AUDIO}/catalog.json`, { cache: 'no-store' })).json()),
    staleTime: 60_000,
    retry: 1,
  });
}
/** The files are all there: an index with every ayah and every page, for this version. */
async function check(r: Reciter): Promise<{ ok: boolean; pages: number; ayat: number }> {
  const x = readIndex(await (await fetch(`${AUDIO}/${r.id}/${r.version}/index.json`, { cache: 'no-store' })).json(), r);
  return { ok: !!x, pages: x?.pages.length ?? 0, ayat: x?.len.filter((b) => b > 0).length ?? 0 };
}

function Reciters() {
  const f = useQuranFilters();
  const cat = useCatalog();
  const rc = useQuranReciters(f.span);
  const set = useSetQuranReciter();
  const [checked, setChecked] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const by = new Map((rc.data?.set ?? []).map((x) => [x.id, x]));
  const def = rc.data?.default ?? cat.data?.default ?? null;
  const save = (r: Reciter, x: Partial<ReciterSet> & { default?: boolean }) => {
    const o = by.get(r.id);
    set.mutate({ id: r.id, enabled: x.enabled !== undefined ? x.enabled : o?.enabled ?? null, name: x.name !== undefined ? x.name : o?.name ?? null,
      sort: o?.sort ?? null, checked: x.checked ?? o?.checked ?? null, ...(x.default ? { default: true } : {}) });
  };
  return (
    <Section title="القرّاء" hint="الفهرس على خادمنا. التغيير هنا يصل إلى الهواتف عند فتح التطبيق، دون تحديث.">
      {cat.isError ? <Txt size={12.5} color={colors.stateDanger}>تعذّرت قراءة فهرس القرّاء من خادم التلاوات من المتصفح. يلزم نشر إعداد الخادم الجديد (vps/audio).</Txt> : null}
      {!cat.data ? (cat.isLoading ? <Loading q={cat} /> : null) : (
        <View style={{ gap: 10 }}>
          {cat.data.reciters.map((r) => {
            const o = by.get(r.id);
            const on = o?.enabled === true ? o.checked === r.version : o?.enabled === false ? false : r.enabled;
            const use = rc.data?.use[r.id];
            const verified = checked[r.id] === r.version || o?.checked === r.version;
            return (
              <View key={r.id} style={{ gap: 6, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderHair }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <Txt size={14} weight="semibold" color={on ? colors.textInk : colors.textGhost}>{o?.name ?? r.name}</Txt>
                  <Txt size={11.5} color={colors.textGhost}>{`${r.id} · ${r.riwaya} · الإصدار ${r.version} · ${size(r.bytes / 1024)} · ${r.source}`}</Txt>
                  {def === r.id ? <Txt size={11} color={colors.primaryTeal}>الافتراضي</Txt> : null}
                  <Txt size={11} color={on ? colors.stateSuccess : colors.textGhost}>{on ? 'معروض للطلاب' : 'غير معروض'}</Txt>
                </View>
                <Txt size={11.5} color={colors.textMuted}>
                  {use ? `في الفترة: ${n(use.users)} مستمع · ${minutes(use.sec)} · ${n(use.dl)} ملف (${size(use.kb)}) · ${n(use.err)} خطأ` : 'لا استماع مسجَّل في الفترة'}
                </Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <Btn t={verified ? 'الملفات كاملة ✓' : 'افحص الملفات'} onPress={async () => {
                    const x = await check(r).catch(() => null);
                    if (x?.ok) {
                      setChecked((c) => ({ ...c, [r.id]: r.version }));
                      save(r, { checked: r.version });
                    } else alert(x ? `الملفات ناقصة: ${x.ayat} آية و${x.pages} صفحة.` : 'تعذّر الفحص.');
                  }} />
                  {on ? <Btn t="اسحبه" onPress={() => save(r, { enabled: false })} /> : (
                    <Btn t="اعرضه للطلاب" disabled={!verified} onPress={() => save(r, { enabled: true, checked: r.version })} />
                  )}
                  {on && def !== r.id ? <Btn t="اجعله الافتراضي" onPress={() => save(r, { default: true })} /> : null}
                  <TextInput value={names[r.id] ?? o?.name ?? ''} onChangeText={(t) => setNames((x) => ({ ...x, [r.id]: t }))} placeholder="اسم آخر للعرض"
                    style={{ minWidth: 160, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.input, backgroundColor: colors.surfaceWhite }} />
                  {names[r.id] !== undefined && names[r.id] !== (o?.name ?? '') ? <Btn t="احفظ الاسم" onPress={() => save(r, { name: names[r.id].trim() || null })} /> : null}
                </View>
              </View>
            );
          })}
          <Note>{`التخزين على الخادم: ${size(cat.data.reciters.reduce((a, r) => a + r.bytes, 0) / 1024)}. يُضاف القارئ برفع ملفاته وفهرسه إلى الخادم (scripts/hifz/recitations) غير معروض، ثم يُفحص هنا ويُعرض. لا يُعرض قارئ لم تكتمل ملفاته، ولا إصدار غير الذي فُحص.`}</Note>
        </View>
      )}
      {set.isError ? <Txt size={12} color={colors.stateDanger}>تعذّر الحفظ.</Txt> : null}
      {rc.data?.log.length ? (
        <DataTable cols={['التغيير', 'بواسطة', 'الوقت']} rows={rc.data.log.slice(0, 6).map((l) => [`${String(l.x.id)}: ${l.x.default ? 'افتراضي' : l.x.enabled === true ? 'معروض' : l.x.enabled === false ? 'مسحوب' : l.x.checked ? 'فُحص' : 'تعديل'}`, l.who, arDateTime(l.at)])} widths={[220, 120, 140]} />
      ) : null}
    </Section>
  );
}
function Btn({ t, onPress, disabled }: { t: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.surfaceInset, opacity: disabled ? 0.45 : 1 }}>
      <Txt size={12} color={colors.textSlate}>{t}</Txt>
    </Pressable>
  );
}
