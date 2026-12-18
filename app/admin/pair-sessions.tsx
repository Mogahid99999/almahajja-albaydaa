/**
 * التسميع المشترك — /admin/pair-sessions (admin only, TRD 11.4).
 *
 * What the coordinator of the live recitations is doing now, its settings (open
 * or closed with a message, the number of sessions at once, closed windows ahead
 * of time, lectures expected to be crowded), what admins did, and the emergency
 * end of every session. All of it goes through the pair-admin function, which
 * checks the role and records each change before the coordinator hears of it.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type TextStyle, type ViewStyle } from 'react-native';

import { AdminShell } from '@/components/admin/AdminShell';
import { Card, Divider, Toggle, Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { colors, radius } from '@/constants/theme';
import { useAdminOnly } from '@/hooks/useAdminGuard';
import { usePairAdmin, usePairAdminChange } from '@/hooks/useHifzPair';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { arNum } from '@/lib/format';
import { notify } from '@/lib/notify';
import type { PairSettings, PairView } from '@/api/hifzPair';

const two = (n: number) => String(n).padStart(2, '0');
const stamp = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
/** «2026-12-20» and «18:30», as typed; null: not a time. */
function timeOf(day: string, hm: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(day.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m || !t || +t[1] > 23 || +t[2] > 59) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +t[1], +t[2]);
  return d.getMonth() === +m[2] - 1 ? +d : null;
}
const REASON: Record<string, string> = {
  '': 'مفتوح',
  off: 'مغلق من الإدارة',
  live: 'درس مباشر قائم',
  cool: 'بعد درس مباشر بقليل',
  soon: 'درس مباشر قريب',
  full: 'المقاعد ممتلئة',
  busy: 'الخادم مشغول',
  pace: 'يُفتح تدريجيًا',
};
const OP: Record<string, string> = { set: 'غيّر الإعدادات', kill: 'أنهى كل الجلسات', get: 'اطّلع' };

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card style={styles.stat}>
      <Txt weight="display" size={24} color={colors.primaryTeal}>{value}</Txt>
      <Txt size={12} color={colors.textMuted}>{label}</Txt>
    </Card>
  );
}
function Btn({ t, onPress, danger, disabled }: { t: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t}
      disabled={disabled}
      onPress={onPress}
      style={[styles.btn, danger && styles.btnDanger, disabled && { opacity: 0.45 }]}
    >
      <Txt size={14} weight="semibold" color={danger ? colors.onTealPrimary : colors.primaryTeal}>{t}</Txt>
    </Pressable>
  );
}

export default function AdminPairSessions() {
  useAdminOnly();
  const { data, isLoading, refetch } = usePairAdmin();
  const { refreshing, onRefresh } = usePullToRefresh([refetch]);
  const view = data?.view;
  return (
    <AdminShell active="quran" breadcrumb="القرآن الكريم · التسميع المباشر" refreshing={refreshing} onRefresh={onRefresh}>
      <Txt weight="display" size={27} color={colors.primaryTeal} style={styles.title}>التسميع المشترك</Txt>
      <Txt size={13} color={colors.textMuted} style={styles.sub}>جلسات التسميع الصوتية بين الرفيقين: حالتها الآن، وإعداداتها، والإيقاف عند الحاجة</Txt>
      {isLoading ? (
        <View style={styles.loading}><ActivityIndicator color={colors.primaryTeal} /></View>
      ) : !view ? (
        <Card style={styles.card}>
          <Txt size={15} weight="semibold">تعذّر الوصول إلى منسّق الجلسات</Txt>
          <Txt size={13} color={colors.textMuted}>قد يكون الخادم متوقفًا. لا تبدأ جلسات جديدة حتى يعود.</Txt>
        </Card>
      ) : (
        <Body view={view} />
      )}
      {data?.log?.length ? (
        <Card style={styles.card}>
          <Txt size={16} weight="semibold" style={styles.h}>ما فعلته الإدارة</Txt>
          {data.log.map((x, i) => (
            <View key={`${x.at}${i}`}>
              {i ? <Divider /> : null}
              <View style={styles.row}>
                <Txt size={13} style={{ flex: 1 }}>{OP[x.op] ?? x.op}{x.op === 'kill' && x.x.reason ? `: ${String(x.x.reason)}` : ''}</Txt>
                <Txt size={12} color={colors.textMuted}>{x.who} · {stamp(x.at * 1000)}</Txt>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </AdminShell>
  );
}

function Body({ view }: { view: PairView }) {
  const change = usePairAdminChange();
  const [msg, setMsg] = useState(view.set.msg);
  const [cap, setCap] = useState(String(view.set.cap));
  const [day, setDay] = useState(stamp(Date.now()).slice(0, 10));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState('');
  useEffect(() => setMsg(view.set.msg), [view.set.msg]);
  useEffect(() => setCap(String(view.set.cap)), [view.set.cap]);
  const save = (set: Partial<PairSettings>, ok: string) =>
    change.mutate({ set }, { onSuccess: () => notify(ok), onError: () => notify('تعذّر الحفظ', 'حاول مرة أخرى') });
  const n = Number(cap);
  const capOk = Number.isInteger(n) && n >= 1 && n <= 60;
  const a = timeOf(day, from);
  const b = timeOf(day, to);
  const killing = view.kill > 0;
  return (
    <>
      <View style={styles.stats}>
        <Stat label="الحالة" value={REASON[view.why] ?? view.why} />
        <Stat label="جلسات قائمة" value={arNum(view.on)} />
        <Stat label="في الانتظار" value={arNum(view.queue)} />
        <Stat label="المقاعد الآن" value={`${arNum(view.cap)} من ${arNum(view.set.cap)}`} />
        <Stat label="حمل المعالج" value={`${arNum(view.cpu)}٪`} />
      </View>
      {view.reason ? <Txt size={13} color={colors.textMuted} style={styles.sub}>سبب تخفيف الحمل: {view.reason}</Txt> : null}

      <Card style={styles.card}>
        <View style={styles.row}>
          <Txt size={16} weight="semibold" style={{ flex: 1 }}>{view.set.on ? 'التسميع المشترك مفتوح' : 'التسميع المشترك مغلق'}</Txt>
          <Toggle
            accessibilityLabel="التسميع المشترك مفتوح"
            value={view.set.on}
            disabled={change.isPending}
            onValueChange={(on) => save({ on }, on ? 'فُتح التسميع المشترك' : 'أُغلق التسميع المشترك. الجلسات القائمة تكمل وقتها.')}
          />
        </View>
        <Txt size={13} color={colors.textMuted}>الإغلاق يمنع الجلسات الجديدة فقط، والقائمة تكمل وقتها.</Txt>
        <Txt size={13} style={styles.label}>ما يقرؤه الطلاب وهو مغلق (اختياري)</Txt>
        <TextInput value={msg} onChangeText={setMsg} maxLength={200} placeholder="نعتذر، التسميع المشترك متوقف مؤقتًا…" style={styles.input} />
        <Btn t="احفظ الرسالة" disabled={msg.trim() === view.set.msg} onPress={() => save({ msg: msg.trim() }, 'حُفظت الرسالة')} />
      </Card>

      <Card style={styles.card}>
        <Txt size={16} weight="semibold" style={styles.h}>عدد الجلسات في وقت واحد</Txt>
        <Txt size={13} color={colors.textMuted}>يُرفع تدريجيًا: ٨ ثم ١٢ ثم ١٦ ثم ٢٠، بعد التأكد من جودة الصوت في كل مرحلة.</Txt>
        <View style={styles.row}>
          <TextInput value={cap} onChangeText={setCap} keyboardType="number-pad" maxLength={2} accessibilityLabel="عدد الجلسات" style={[styles.input, { width: 90 }]} />
          <Btn t="احفظ" disabled={!capOk || n === view.set.cap} onPress={() => save({ cap: n }, 'حُفظ عدد الجلسات')} />
        </View>
      </Card>

      <Card style={styles.card}>
        <Txt size={16} weight="semibold" style={styles.h}>أوقات الإغلاق المسبقة</Txt>
        <Txt size={13} color={colors.textMuted}>لا تبدأ فيها جلسات جديدة، كوقت درس كبير أو صيانة.</Txt>
        {view.set.windows.map((w, i) => (
          <View key={`${w.from}`} style={styles.row}>
            <Txt size={14} style={{ flex: 1 }}>{stamp(w.from)} ← {stamp(w.to).slice(11)}</Txt>
            <Btn t="احذف" onPress={() => save({ windows: view.set.windows.filter((_, j) => j !== i) }, 'حُذف الوقت')} />
          </View>
        ))}
        <View style={styles.row}>
          <TextInput value={day} onChangeText={setDay} placeholder="2026-12-20" accessibilityLabel="اليوم" style={[styles.input, { width: 130 }]} />
          <TextInput value={from} onChangeText={setFrom} placeholder="18:00" accessibilityLabel="من الساعة" style={[styles.input, { width: 80 }]} />
          <TextInput value={to} onChangeText={setTo} placeholder="20:00" accessibilityLabel="إلى الساعة" style={[styles.input, { width: 80 }]} />
          <Btn t="أضف" disabled={a === null || b === null || b <= a || b < Date.now()} onPress={() => {
            save({ windows: [...view.set.windows.filter((w) => w.to > Date.now()), { from: a!, to: b! }] }, 'أُضيف وقت الإغلاق');
            setFrom('');
            setTo('');
          }} />
        </View>
      </Card>

      {view.soon.length ? (
        <Card style={styles.card}>
          <Txt size={16} weight="semibold" style={styles.h}>الدروس المباشرة القادمة</Txt>
          <Txt size={13} color={colors.textMuted}>الدرس المتوقع أن يكون كبيرًا لا تُبدأ قبله جلسة تمتد إليه.</Txt>
          {view.soon.map((l) => {
            const big = view.set.big.includes(l.id);
            return (
              <View key={l.id} style={styles.row}>
                <Txt size={14} style={{ flex: 1 }}>{l.title ?? 'درس مباشر'} · {stamp(l.at)}</Txt>
                <Txt size={12} color={colors.textMuted}>كبير</Txt>
                <Toggle
                  accessibilityLabel={`${l.title ?? 'درس مباشر'} كبير`}
                  value={big}
                  onValueChange={(on) => save({ big: on ? [...view.set.big, l.id] : view.set.big.filter((x) => x !== l.id) }, 'حُفظ')}
                />
              </View>
            );
          })}
        </Card>
      ) : null}

      <Card style={[styles.card, { borderColor: colors.stateDanger }]}>
        <Txt size={16} weight="semibold" style={styles.h}>إنهاء كل الجلسات فورًا</Txt>
        <Txt size={13} color={colors.textMuted}>للطوارئ فقط. يُنبَّه الطلاب ثم تنتهي جلساتهم خلال دقيقة، ويُحفظ ملخص كل جلسة، ويُغلق التسميع المشترك.</Txt>
        {killing ? (
          <Txt size={14} weight="semibold" color={colors.stateDanger}>تنتهي الجلسات الساعة {stamp(view.kill).slice(11)}</Txt>
        ) : (
          <>
            <TextInput value={reason} onChangeText={setReason} maxLength={300} placeholder="السبب" accessibilityLabel="السبب" style={styles.input} />
            <TextInput value={sure} onChangeText={setSure} placeholder="اكتب «إنهاء» للتأكيد" accessibilityLabel="التأكيد" style={styles.input} />
            <Btn
              t="أنهِ كل الجلسات"
              danger
              disabled={reason.trim().length < 3 || sure.trim() !== 'إنهاء' || change.isPending}
              onPress={() => change.mutate({ reason: reason.trim() }, {
                onSuccess: () => { notify('تنتهي كل الجلسات خلال دقيقة'); setSure(''); },
                onError: () => notify('تعذّر الإنهاء', 'حاول مرة أخرى'),
              })}
            />
          </>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  title: { marginBottom: 4 } as TextStyle,
  sub: { marginBottom: 16 } as TextStyle,
  h: { marginBottom: 4 } as TextStyle,
  label: { marginTop: 6 } as TextStyle,
  loading: { paddingVertical: 60, alignItems: 'center' } as ViewStyle,
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 } as ViewStyle,
  stat: { flexGrow: 1, flexBasis: 130, maxWidth: 220, gap: 2 } as ViewStyle,
  card: { maxWidth: 680, gap: 12, marginBottom: 12, padding: 16 } as ViewStyle,
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' } as ViewStyle,
  input: { borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, textAlign: 'right', backgroundColor: colors.surfaceInset } as TextStyle,
  btn: { alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: colors.surfaceInset } as ViewStyle,
  btnDanger: { backgroundColor: colors.stateDanger } as ViewStyle,
});
