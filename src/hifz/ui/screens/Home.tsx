/** «حفظ القرآن»: today, what is memorized, the plans, and what is done with others. */
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { refreshSocial } from '../../social';

import { leave, to } from '../go';
import { C, Head, IconBtn, Page } from '../kit';
import { Mine } from './Mine';
import { Plans } from './Plans';
import { Today } from './Today';
import { Together } from './Together';

const TABS = [['now', 'اليوم'], ['mine', 'محفوظي'], ['plans', 'خططي'], ['tog', 'معًا']] as const;
export default function Home() {
  const router = useRouter();
  const { t } = useLocalSearchParams<{ t?: string }>();
  const social = useHifzFlagsStore((s) => s.social);
  // An invitation is seen here without opening «معًا»; asked at most every ten minutes.
  useFocusEffect(useCallback(() => void refreshSocial(false, 600_000), []));
  const tab = t === 'mine' || t === 'plans' || (t === 'tog' && social) ? t : 'now';
  return (
    <Page key={tab} bar head={<Head title="حفظ القرآن" onBack={leave} end={<View style={{ flexDirection: 'row' }}><IconBtn icon="help-circle" label="دليل الاستخدام" onPress={() => to('guide')} /><IconBtn icon="settings" label="إعدادات الحفظ" onPress={() => to('settings')} /></View>} />}>
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.borderSand2 }} accessibilityRole="tablist">
        {TABS.filter(([k]) => k !== 'tog' || social).map(([k, t]) => (
          <Pressable key={k} onPress={() => router.setParams({ t: k })} accessibilityRole="tab" accessibilityLabel={t} accessibilityState={{ selected: k === tab }} style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 4, borderBottomColor: k === tab ? C.accentBrass : 'transparent' }}>
            <Txt size={15.5} weight={k === tab ? 'semibold' : 'regular'} color={k === tab ? C.primaryTeal : C.textSlate}>{t}</Txt>
          </Pressable>
        ))}
      </View>
      {tab === 'now' ? <Today /> : tab === 'mine' ? <Mine /> : tab === 'plans' ? <Plans /> : <Together />}
    </Page>
  );
}
