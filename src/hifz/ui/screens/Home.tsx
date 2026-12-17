/** «حفظ القرآن»: today, what is memorized, and the plans. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';

import { leave, to } from '../go';
import { C, Head, IconBtn, Page } from '../kit';
import { Mine } from './Mine';
import { Plans } from './Plans';
import { Today } from './Today';

const TABS = [['now', 'اليوم'], ['mine', 'محفوظي'], ['plans', 'خططي']] as const;
export default function Home() {
  const router = useRouter();
  const { t } = useLocalSearchParams<{ t?: string }>();
  const tab = t === 'mine' || t === 'plans' ? t : 'now';
  return (
    <Page key={tab} bar head={<Head title="حفظ القرآن" onBack={leave} end={<IconBtn icon="settings" label="إعدادات الحفظ" onPress={() => to('settings')} />} />}>
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.borderSand2 }} accessibilityRole="tablist">
        {TABS.map(([k, t]) => (
          <Pressable key={k} onPress={() => router.setParams({ t: k })} accessibilityRole="tab" accessibilityLabel={t} accessibilityState={{ selected: k === tab }} style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 4, borderBottomColor: k === tab ? C.accentBrass : 'transparent' }}>
            <Txt size={15.5} weight={k === tab ? 'semibold' : 'regular'} color={k === tab ? C.primaryTeal : C.textSlate}>{t}</Txt>
          </Pressable>
        ))}
      </View>
      {tab === 'now' ? <Today /> : tab === 'mine' ? <Mine /> : <Plans />}
    </Page>
  );
}
