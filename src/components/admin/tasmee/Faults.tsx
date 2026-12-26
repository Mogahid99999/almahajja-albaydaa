/** الأعطال: listening that could not start, and failures of the app itself, from who agreed to share. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { DataTable, Empty, Loading, Pager, Section, useQuranFilters } from '@/components/admin/quran/kit';
import { ayahName } from '@/components/admin/quran/words';
import { Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useSmartReport, useSmartReports } from '@/hooks/useAdminTasmee';
import { arDateTime } from '@/lib/format';

const SIZE = 25;
const kindOf = (why: string | null) => (why === 'crash' ? 'عطل في التطبيق' : 'تعذّر الاستماع');
/** Android's reasons, where the phone gave no words of its own. */
const EXIT: Record<number, string> = { 4: 'توقف مفاجئ', 5: 'توقف مفاجئ في المحرّك', 6: 'التطبيق لا يستجيب', 7: 'لم يكتمل فتح التطبيق' };

export function Faults() {
  const f = useQuranFilters();
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const q = useSmartReports(f.span, { kind: '3', page, size: SIZE });
  const d = q.data;
  return (
    <Section title="الأعطال" hint="تعذّر الاستماع وأعطال التطبيق، ممن وافق على المشاركة. المس عطلًا لترى مكانه">
      {!d ? <Loading q={q} /> : !d.rows.length ? <Empty t="لا أعطال في هذه الفترة." /> : (
        <DataTable cols={['النوع', 'الرسالة', 'الجوال', 'النظام', 'الإصدار', 'الوقت']} widths={[120, 280, 120, 70, 70, 130]}
          rows={d.rows.map((r) => [kindOf(r.why), r.said || '—', r.model ?? '—', r.os ? String(r.os) : '—', r.app ?? '—', arDateTime(r.at)])} onRow={(i) => setOpen(d.rows[i].id)} />
      )}
      {d ? <Pager page={page} total={d.total} size={SIZE} onPage={(p) => { setPage(p); setOpen(null); }} /> : null}
      {open !== null ? <One key={open} id={open} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}

function One({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useSmartReport(id);
  const r = q.data;
  if (!r) return <Loading q={q} />;
  const { said, stack, exit, of } = r.x as { said?: string; stack?: string; exit?: number; of?: unknown };
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.card, padding: 14, marginTop: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt size={14} weight="semibold" color={colors.textInk}>{kindOf(r.why)}</Txt>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق"><Txt size={13} color={colors.textMuted}>إغلاق</Txt></Pressable>
      </View>
      {said || exit ? <Txt size={13.5} color={colors.textInk}>{[exit ? EXIT[exit] : null, said].filter(Boolean).join(': ')}</Txt> : null}
      {of ? <Txt size={12.5} color={colors.textMuted}>{`أثناء التسميع: ${ayahName(r.a)} ← ${ayahName(r.b)}`}</Txt> : null}
      {stack ? <Txt size={11.5} color={colors.textMuted} style={{ writingDirection: 'ltr', textAlign: 'left' }}>{stack}</Txt> : null}
    </View>
  );
}
