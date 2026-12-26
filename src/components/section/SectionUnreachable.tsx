/**
 * A section that could not be loaded and was never kept on this phone. Without internet it is not
 * «not found»: what the student downloaded of it is here, and plays.
 */
import { useMemo } from 'react';
import { ScrollView, View } from 'react-native';

import { DownloadedLectureRow } from '@/components/downloads/DownloadedLectureRow';
import { Card } from '@/components/ui/Card';
import { Divider } from '@/components/ui/Divider';
import { Txt } from '@/components/ui/Txt';
import { colors } from '@/constants/theme';
import { useDownloadedIds } from '@/hooks/useDownloads';
import { getDownloadedCards } from '@/lib/downloads';

export function SectionUnreachable({ sectionId, gone }: { sectionId: string; gone: boolean }) {
  const key = useDownloadedIds().join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const kept = useMemo(() => (sectionId ? getDownloadedCards(sectionId) : []), [sectionId, key]);
  if (!kept.length)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Txt size={15} weight="semibold" color={colors.textMuted} align="center">
          {gone ? 'القسم غير موجود' : 'تعذّر تحميل القسم الآن'}
        </Txt>
        <Txt size={12} color={colors.textGhost} align="center">
          {gone ? 'لا يمكن تحميل بيانات هذا القسم' : 'تحقّق من اتصالك بالإنترنت ثم افتح القسم مرة أخرى.'}
        </Txt>
      </View>
    );
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingTop: 12 }} showsVerticalScrollIndicator={false}>
      <Txt size={13} color={colors.textMuted}>
        {gone ? 'لم يعد هذا القسم موجودًا، وهذه محاضراته المحمّلة على جوالك.' : 'تعذّر تحميل القسم الآن، وهذه محاضراته المحمّلة على جوالك.'}
      </Txt>
      <Card padded={false} style={{ overflow: 'hidden' }}>
        {kept.map((lecture, i) => (
          <View key={lecture.id}>
            {i > 0 ? <Divider /> : null}
            <DownloadedLectureRow lecture={lecture} />
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}
