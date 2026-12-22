/** «دليل الاستخدام»: the written guide, kept in the app so it reads without a connection. */
import { Pressable, View } from 'react-native';

import { FullScreenButton, InlineVideo } from '@/components/media/InlineVideo';
import { Txt } from '@/components/ui';

import { DAY, DAY_INTRO, EXAMPLES, EXAMPLES_INTRO, GROUPS, VIDEO, WELCOME, type Example, type Part } from '../../guide';
import { leave } from '../go';
import { C, Card, Dot, H3, Head, Ic, Page, useFolds } from '../kit';

/** The guide is set in Amiri throughout: bold for headings, regular (lighter) for the text. */
const P = ({ children, style }: { children: React.ReactNode; style?: object }) => <Txt weight="displayRegular" size={16.5} style={[{ lineHeight: 30 }, style]}>{children}</Txt>;
const Mut = ({ children }: { children: React.ReactNode }) => <Txt weight="displayRegular" size={14.5} color={C.textMuted} style={{ lineHeight: 25 }}>{children}</Txt>;
const Hint = ({ t }: { t: string; icon?: string }) => (
  <View style={{ flexDirection: 'row', gap: 8, backgroundColor: C.hint, borderRadius: 12, padding: 10 }}>
    <Ic name="info" size={17} color={C.hintInk} />
    <Txt weight="displayRegular" size={15.5} color={C.hintInk} style={{ flex: 1, lineHeight: 27 }}>{t}</Txt>
  </View>
);

type FoldState = ReturnType<ReturnType<typeof useFolds>['is']>;

/** A part that opens in place; its title is in the same face as the other side headings. */
function Open({ icon, title, brief, open, onToggle, children }: { icon: Part['icon']; title: string; brief: string } & FoldState & { children: React.ReactNode }) {
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={`${title}، ${brief}`} accessibilityState={{ expanded: open }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingVertical: 6 }, pressed && { opacity: 0.75 }]}>
        <Dot icon={icon} />
        <View style={{ flex: 1 }}>
          <Txt weight="display" size={17} color={C.primaryTeal} style={{ lineHeight: 28 }}>{title}</Txt>
          <Mut>{brief}</Mut>
        </View>
        <Ic name={open ? 'chevron-up' : 'chevron-down'} size={19} color={C.accentBrassMuted} />
      </Pressable>
      {open ? <View style={{ gap: 10, paddingBottom: 12 }}>{children}</View> : null}
    </Card>
  );
}

function Steps({ L, numbered = true }: { L: readonly string[]; numbered?: boolean }) {
  return (
    <View style={{ gap: 8 }}>
      {L.map((t, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: C.surfaceInset, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
            <Txt weight="semibold" size={13} color={C.primaryTeal} style={{ lineHeight: 24, height: 24, textAlign: "center", textAlignVertical: "center", includeFontPadding: false }}>{numbered ? String(i + 1).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) : '•'}</Txt>
          </View>
          <P style={{ flex: 1 }}>{t}</P>
        </View>
      ))}
    </View>
  );
}

function PartBody({ x }: { x: Part }) {
  return (
    <>
      <View style={{ gap: 2 }}>
        <Txt weight="display" size={15} color={C.accentBrassMuted} style={{ lineHeight: 24 }}>لماذا؟</Txt>
        <P>{x.why}</P>
      </View>
      <P>{x.intro}</P>
      <Steps L={x.steps} />
      {x.tip ? <Hint icon="info" t={x.tip} /> : null}
    </>
  );
}

function ExampleBody({ x }: { x: Example }) {
  return (
    <>
      <P>{x.who}</P>
      <View style={{ gap: 8 }}>
        {x.plan.map(([k, v]) => (
          <View key={k} style={{ gap: 2 }}>
            <Txt weight="display" size={15} color={C.accentBrassMuted} style={{ lineHeight: 24 }}>{k}</Txt>
            <P>{v}</P>
          </View>
        ))}
      </View>
      <Hint icon="info" t={x.tip} />
    </>
  );
}

/**
 * «شاهد الشرح»: the tutorial plays here, in place, with «ملء الشاشة» for the
 * vertical video. Builds without the in-app player open the link instead.
 * The written guide below still reads offline.
 */
export function GuideVideo({ url = VIDEO.url }: { url?: string }) {
  if (!url) return null;
  return (
    <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <InlineVideo url={url} vertical label={`${VIDEO.title}، ${VIDEO.brief}`}>
        {({ expand, failed }) => (
          <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt weight="display" size={18} color={C.primaryTeal} style={{ lineHeight: 30 }}>{VIDEO.title}</Txt>
              <Mut>{failed ? 'تعذّر تشغيله هنا · اضغط الصورة لفتحه في يوتيوب' : VIDEO.brief}</Mut>
            </View>
            {expand ? <FullScreenButton onPress={expand} /> : null}
          </View>
        )}
      </InlineVideo>
    </Card>
  );
}

export default function Guide() {
  const folds = useFolds();
  return (
    <Page bar head={<Head title="دليل الاستخدام" onBack={leave} />}>
      <GuideVideo />
      <Card>
        <Txt weight="display" size={20} color={C.primaryTeal} style={{ lineHeight: 34 }} accessibilityRole="header">{WELCOME.title}</Txt>
        {WELCOME.body.map((t) => <P key={t}>{t}</P>)}
      </Card>
      {GROUPS.map((g) => (
        <View key={g.id} style={{ gap: 10 }}>
          <H3>{g.title}</H3>
          {g.parts.map((x) => (
            <Open key={x.id} icon={x.icon} title={x.title} brief={x.brief} {...folds.is(x.id)}><PartBody x={x} /></Open>
          ))}
        </View>
      ))}
      <View style={{ gap: 10 }}>
        <H3>يومك مع المنظومة</H3>
        <Mut>{DAY_INTRO}</Mut>
        <Open icon={DAY.icon} title={DAY.title} brief={DAY.who} {...folds.is(DAY.id)}><ExampleBody x={DAY} /></Open>
      </View>
      <View style={{ gap: 10 }}>
        <H3>نماذج تطبيقية</H3>
        <Mut>{EXAMPLES_INTRO}</Mut>
        {EXAMPLES.map((x) => (
          <Open key={x.id} icon={x.icon} title={x.title} brief={x.who} {...folds.is(x.id)}><ExampleBody x={x} /></Open>
        ))}
      </View>
    </Page>
  );
}
