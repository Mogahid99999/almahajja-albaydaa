/**
 * «اختبار» on Home (0185, owner 2026-12-14: «وضع الاختبار كبطاقة في الصفحة
 * الرئيسية بحيث يمكن الوصول للاختبار و فتحه من الصفحة الرئيسية مباشرة»).
 *
 * The quizzes the admin pinned (up to 3, newest pin first), each a calm card:
 * its title, section and size, my state («لم تبدأ بعد» / «أتممته · ٨٥٪») and one
 * button to the quiz page (/quiz/[id], which handles attempts, time limits and
 * guests). Hides itself when nothing is pinned.
 */
import Feather from '@expo/vector-icons/Feather';
import { useRouter, type Href } from 'expo-router';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import type { HomeQuiz } from '@/api/quizzes';
import { Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useHomeQuizzes } from '@/hooks/useHomeQuizzes';
import { arNum } from '@/lib/format';

/** «سؤال واحد» · «سؤالان» · «٥ أسئلة» · «٢٠ سؤالًا». */
export function questionCountLabel(n: number): string {
  if (n === 1) return 'سؤال واحد';
  if (n === 2) return 'سؤالان';
  if (n >= 3 && n <= 10) return `${arNum(n)} أسئلة`;
  return `${arNum(n)} سؤالًا`;
}

function stateLine(q: HomeQuiz): string {
  if (q.status === 'none') return 'لم تبدأ بعد';
  return q.percent == null ? 'أتممته' : `أتممته · ${arNum(q.percent)}٪`;
}

function QuizCard({ q }: { q: HomeQuiz }) {
  const router = useRouter();
  const open = () => router.push(`/quiz/${q.id}` as Href);
  const done = q.status === 'done';
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`اختبار: ${q.title}`}
      style={({ pressed }) => ({
        backgroundColor: colors.surfaceCard,
        borderWidth: 1,
        borderColor: colors.borderSand,
        borderRadius: 18,
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 10,
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Feather name="edit-3" size={16} color={colors.accentBrassMuted} />
        <Txt size={12} weight="semibold" color={colors.accentBrassMuted}>
          اختبار
        </Txt>
      </View>
      <View style={{ gap: 4 }}>
        <Txt size={16} weight="bold" color={colors.primaryTeal} numberOfLines={2} style={{ alignSelf: 'stretch', lineHeight: 26 }}>
          {q.title}
        </Txt>
        <Txt size={12.5} color={colors.textMuted} numberOfLines={1} style={{ alignSelf: 'stretch' }}>
          {q.sectionTitle ? `${q.sectionTitle} · ${questionCountLabel(q.questionCount)}` : questionCountLabel(q.questionCount)}
        </Txt>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
          {done ? <Feather name="check-circle" size={14} color={colors.primaryTeal600} /> : null}
          <Txt size={12.5} weight="medium" color={done ? colors.primaryTeal600 : colors.textFaint}>
            {stateLine(q)}
          </Txt>
        </View>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          style={({ pressed }) => ({
            minHeight: 38,
            paddingHorizontal: 16,
            borderRadius: radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: done ? colors.surfaceInset : colors.primaryTeal,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Txt size={13} weight="semibold" color={done ? colors.textSlate : colors.onTealPrimary}>
            {done ? 'عرض الاختبار' : 'ابدأ الاختبار'}
          </Txt>
        </Pressable>
      </View>
    </Pressable>
  );
}

export function HomeQuizCard({ containerStyle }: { containerStyle?: StyleProp<ViewStyle> }) {
  const { data } = useHomeQuizzes();
  if (!data || data.length === 0) return null;
  return (
    <View style={[{ gap: 12 }, containerStyle]}>
      {data.map((q) => (
        <QuizCard key={q.id} q={q} />
      ))}
    </View>
  );
}
