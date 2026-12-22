/**
 * Choosing a passage: what is suggested first, then one search, then suras, juz
 * and pages. Every part is chosen from inside its own whole, and what is chosen
 * stays in sight at the foot (prototype: f.js «اختيار المقطع»).
 */
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { fonts } from '@/constants/theme';
import { useQuranText } from '@/mushaf/text';

import { RUB, suraOf, suraStart } from '../../engine/quran';
import { both, faces, size, type Segs } from '../../engine/segs';
import { keptOf } from '../../engine/plan';
import * as pk from '../../model/picker';
import { lastPick, sourceOf, suggest, wasKept } from '../../model/suggest';
import { anyKept } from '../../model/wird';
import { amount, ar, ayahCount, ayahName, hizbSeg, juzSeg, keptIn, nAyat, nOf, nPages, nSpots, pageNo, pageSeg, pagesText, passage, passages, rubSeg, suraName } from '../../model/words';
import { rememberPick, setPrefs, useHifz } from '../../store';
import { AyahWords, Opening } from '../ayah';
import { begin, leave, pickRequest, swapTo } from '../go';
import { Btn, C, Chips, Chosen, Dot, Empty, H3, Head, Hint, Ic, Li, Link, More, Mut, P, Page, Search, Seg, Select, Two, useBack } from '../kit';
import { START } from '../names';

const TITLE: Record<pk.PickFor, string> = { new: START.new.ask, review: START.review.ask, test: START.test.ask, re: 'غيّر المقطع', goal: 'ما الذي تريد حفظه؟', date: 'أي مقطع تراجع؟', ow: 'أضف مقطعًا', note: 'على أي آية؟', mate: 'ماذا تسمّع لرفيقك؟' };
const QUARTER = ['الأول', 'الثاني', 'الثالث', 'الرابع'];

const Cell = memo(function Cell({ n, look, kept, onPick, w, label, off }: { n: number; look: 'end' | 'in' | ''; kept: boolean; onPick: (n: number) => void; w: number; label: string; off?: boolean }) {
  return (
    <Pressable
      onPress={() => onPick(n)}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${ar(n)}${kept ? '، محفوظ' : ''}`}
      accessibilityState={{ selected: !!look, disabled: !!off }}
      style={({ pressed }) => [s.cell, { width: w }, look === 'in' && s.cellIn, look === 'end' && s.cellEnd, off && { backgroundColor: C.surfaceInset }, pressed && { opacity: 0.7 }]}
    >
      <Txt size={16} weight={look ? 'semibold' : 'regular'} align="center" color={look === 'end' ? C.onTealPrimary : off ? C.textMuted : C.textInk}>{ar(n)}</Txt>
      {kept && look !== 'end' ? <View style={s.keptLine} /> : null}
    </Pressable>
  );
});
/** Numbered buttons; `look` and `kept` answer for each. */
export function Grid({ n, label, look, kept, off, onPick }: { n: number; label: string; look?: (n: number) => 'end' | 'in' | ''; kept: (n: number) => boolean; off?: (n: number) => boolean; onPick: (n: number) => void }) {
  const { width } = useWindowDimensions();
  const [room, setRoom] = useState(width - 28);
  const cols = Math.max(4, Math.floor((room + 6) / 56));
  const w = Math.floor((room - (cols - 1) * 6) / cols) - 0.5;
  const cb = useRef(onPick);
  cb.current = onPick;
  const stable = useRef((x: number) => cb.current(x)).current;
  return (
    <View style={s.grid} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      {Array.from({ length: n }, (_, i) => (
        <Cell key={i} n={i + 1} w={w} label={label} look={look?.(i + 1) ?? ''} kept={kept(i + 1)} off={off?.(i + 1)} onPick={stable} />
      ))}
    </View>
  );
}
export const KeptKey = ({ t }: { t: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={[s.keptLine, { position: 'relative', bottom: 0 }]} /><Mut>{t}</Mut></View>
);
/** A square to tick, for what several may be chosen of. */
export function Tick({ on, t, d, n, onPress, off, strong, children }: { on: boolean; t?: string; d?: string; n?: string; onPress: () => void; off?: boolean; strong?: boolean; children?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="checkbox" accessibilityLabel={[t, d].filter(Boolean).join('، ')} accessibilityState={{ checked: on, disabled: !!off }} style={({ pressed }) => [s.tick, strong && { backgroundColor: C.surfaceInset }, on && { backgroundColor: C.picked }, off && { opacity: 0.55 }, pressed && { opacity: 0.75 }]}>
      <View style={[s.box, on && { backgroundColor: C.primaryTeal, borderColor: C.primaryTeal }]}>{on ? <Ic name="check" size={16} color={C.onTealPrimary} /> : null}</View>
      {n ? <Mut style={{ minWidth: 26 }}>{n}</Mut> : null}
      <View style={{ flex: 1 }}>{t && !children ? <Txt size={15.5} weight={strong ? 'semibold' : 'medium'}>{t}</Txt> : null}{children}</View>
      {d && !children ? <Mut>{d}</Mut> : null}
    </Pressable>
  );
}
/** An ayah found: its approved text around the place, in whole words. */
function HitRow({ h, text, inside, onPress }: { h: pk.Hit; text: readonly string[]; inside?: boolean; onPress: () => void }) {
  const words = text[h.g].split(' ');
  const from = h.x < 0 ? 0 : Math.max(0, h.x - 3);
  const end = Math.min(words.length, h.x < 0 ? 9 : h.y + 6);
  const name = inside ? `الآية ${ar(nOf(h.g))}` : ayahName(h.g);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}، ${words.slice(from, end).join(' ')}`} style={({ pressed }) => [s.hit, pressed && { opacity: 0.75 }]}>
      <Txt size={13} weight="semibold" color={C.accentBrassMuted}>{`${name} · ص ${ar(pageNo(h.g))}`}</Txt>
      <AyahWords quiet text={text} g={h.g} from={from} to={end - 1} size={19} lead={from > 0} tail={end < words.length} look={(w) => (h.x >= 0 && w >= h.x && w <= h.y ? 'mark' : undefined)} />
    </Pressable>
  );
}

export function SuraRows({ list, onPick }: { list: readonly number[]; onPick: (i: number) => void }) {
  return (
    <View>
      {list.map((i) => (
        <Pressable key={i} onPress={() => onPick(i)} accessibilityRole="button" accessibilityLabel={`سورة ${suraName(i)}، ${nAyat(ayahCount(i))}`} style={({ pressed }) => [s.sura, pressed && { opacity: 0.75 }]}>
          <Mut style={{ width: 34 }}>{ar(i + 1)}</Mut>
          <Txt size={17} weight="display" color={C.primaryTeal} style={{ flex: 1, lineHeight: 30 }}>{suraName(i)}</Txt>
          <Mut>{nAyat(ayahCount(i))}</Mut>
        </Pressable>
      ))}
    </View>
  );
}

export default function Pick() {
  const [req] = useState(pickRequest);
  const k = req.k;
  const h = useHifz();
  const { text } = useQuranText();
  const K = useMemo(() => keptOf(h.st), [h.st]);
  const start = pk.isStart(k) ? k : null;
  const sug = useMemo(() => (start ? suggest(h.st, h.plan, h.day, start) : null), [start, h.st, h.plan, h.day]);
  const [p, setP] = useState<pk.Pick>(() => {
    const x = pk.newPick(k, req.cur ?? sug, h.prefs.by);
    return k === 're' && req.cur ? pk.openPassage(x, ...req.cur) : x;
  });
  const scroll = useRef<ScrollView>(null);
  const endsY = useRef(0);
  const deep = pk.isDeep(p);
  const where = `${p.m}${p.s}${p.j}${p.part}`;
  useEffect(() => {
    // The start and end come into view with the ayat under them, also on a short phone.
    const t = setTimeout(() => scroll.current?.scrollTo({ y: p.part && p.m === 'sura' && p.s >= 0 ? Math.max(0, endsY.current - 8) : 0, animated: false }), 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another part opens
  }, [where]);
  const back = () => {
    const up = k === 're' ? null : pk.back(p);
    if (up) setP(up);
    else leave();
  };
  useBack(back);

  const got = pk.picked(p);
  const done = (L: Segs) => {
    if (start) {
      rememberPick(start, L, wasKept(h.st, start, L));
      return begin(start, L, L.length === 1 ? sourceOf(h.plan, start, L[0]) : '', true);
    }
    leave();
    req.onPick?.(L);
  };
  const setBy = (by: pk.By) => {
    setP(pk.setBy(p, by));
    setPrefs({ by });
  };
  const ok = start ? START[start].go : k === 'note' ? 'اختر هذه الآية' : 'اختر هذا المقطع';

  let foot = null;
  if (deep || (p.m === 'page' && !p.q.trim())) {
    if (got.swap) foot = <><Hint t={got.bad!} /><Btn big t="بدّل بينهما" onPress={() => setP(pk.swapEnds(p))} /></>;
    else if (!got.L) foot = <><Mut align="center">لم يكتمل الاختيار بعد.</Mut><Btn big off t={ok} onPress={() => {}} /></>;
    else {
      const L = got.L;
      const n = size(L);
      const share = keptIn(h.st, L) / n;
      const one = L.length === 1 || !(k === 'goal' || k === 'date' || k === 're' || k === 'mate');
      const notes = [
        L.length > 1 && one && k !== 'ow' ? (L.length === 2 ? 'موضعان متفرقان، تبدأ بأولهما.' : `${nSpots(L.length)} متفرقة، تبدأ بأولها.`) : '',
        (k === 'review' || k === 'test') && share < 0.001 ? 'غير مسجّل في محفوظك.' : k === 'new' && share > 0.999 ? 'تحفظه من قبل، وستجدد حفظه.' : '',
      ].filter(Boolean).join(' ');
      const d = [...new Set([nAyat(n), amount(faces(L), n), L.length > 1 ? '' : pagesText(...L[0])])].filter(Boolean).join(' · ');
      foot = (
        <>
          <Chosen t={pk.chosenName(p, L, passages)} d={d} note={notes} onClear={p.m === 'sura' || p.m === 'juz' ? () => setP(pk.clearChoice(p)) : undefined} />
          {one ? <Btn big t={ok} onPress={() => done(L)} /> : <Hint t="اختر هنا أرباعًا متتالية، ليكون مقطعًا واحدًا." />}
        </>
      );
    }
  }

  return (
    <Page head={<Head title={TITLE[k]} sub={req.cur ? `الحالي: ${passage(...req.cur)}` : undefined} onBack={back} />} foot={foot} scrollRef={scroll}>
      {!deep ? (
        <>
          {start && !p.q.trim() ? <Quick k={start} sug={sug} done={done} edit={(a, b) => setP(pk.openPassage(p, a, b))} /> : null}
          <Search v={p.q} onChange={(q) => setP({ ...p, q })} placeholder="سورة، أو جزء من آية" label="بحث باسم السورة أو نص الآية" />
          {p.q.trim() ? <Found p={p} setP={setP} text={text} K={K} /> : <Lists p={p} setP={setP} K={K} />}
        </>
      ) : p.m === 'sura' ? (
        <Sura p={p} setP={setP} setBy={setBy} text={text} K={K} onEnds={(y) => { endsY.current = y; }} />
      ) : p.m === 'juz' ? (
        <Juz p={p} setP={setP} text={text} K={K} />
      ) : (
        <Across p={p} setP={setP} />
      )}
    </Page>
  );
}
type Part = { p: pk.Pick; setP: (p: pk.Pick) => void; K: Segs };

function Quick({ k, sug, done, edit }: { k: pk.Start; sug: [number, number] | null; done: (L: Segs) => void; edit: (a: number, b: number) => void }) {
  const h = useHifz();
  const last = lastPick(h.last, h.st, k, sug);
  const src = sug ? sourceOf(h.plan, k, sug) : '';
  return (
    <>
      {sug ? (
        <View style={s.quick}>
          <Mut color="#d6e2dd">{`${src ? 'من ورد اليوم' : k === 'new' ? 'التالي في حفظك' : 'مقترح لك'} · ${amount(faces([sug]), size([sug]))}`}</Mut>
          <Txt weight="display" size={22} color={C.onTealPrimary} style={{ lineHeight: 36 }}>{passage(...sug)}</Txt>
          <Two>
            <Btn big brass icon="play" t={START[k].go} onPress={() => done([sug])} style={{ flexGrow: 1.5 }} />
            <Btn outline t="عدّله" onPress={() => edit(...sug)} />
          </Two>
        </View>
      ) : (
        <Mut>{k === 'new' ? 'محفوظك كامل. اختر ما تجدد حفظه.' : 'لا محفوظ لك بعد. اختر أي مقطع.'}</Mut>
      )}
      {last ? <Offer d="آخر اختيار لك" t={passages(last)} go="ابدأ" onPress={() => done(last)} /> : null}
      {k === 'test' && anyKept(h.st) ? <Offer icon="shuffle" t="مواضع عشوائية" d="آية من محفوظك، وتكمل ما بعدها" onPress={() => swapTo('quiz')} /> : null}
      <H3>أو اختر غيره</H3>
    </>
  );
}
const Offer = ({ t, d, go, icon, onPress }: { t: string; d: string; go?: string; icon?: 'shuffle'; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${go ?? ''} ${t}، ${d}`.trim()} style={({ pressed }) => [s.offer, pressed && { opacity: 0.75 }]}>
    {icon ? <Dot icon={icon} /> : null}
    <View style={{ flex: 1 }}><Txt size={15.5} weight="semibold" style={{ lineHeight: 25 }}>{t}</Txt><Mut>{d}</Mut></View>
    {go ? <View style={s.go}><Txt size={14} weight="semibold" color={C.onTealPrimary}>{go}</Txt></View> : <Ic name="chevron-left" size={19} color={C.accentBrassMuted} />}
  </Pressable>
);

const EVERY_SURA = Array.from({ length: 114 }, (_, i) => i);
function Lists({ p, setP, K }: Part) {
  const tabs = [['sura', 'السور'], ['juz', 'الأجزاء'], ['page', 'الصفحات']] as const;
  const name = (i: number) => `${ar(i + 1)} · ${suraName(suraOf(pageSeg(i + 1)[0]))}`;
  return (
    <>
      {p.k === 'note' ? null : <Seg L={tabs} v={p.m === 'cust' ? 'sura' : p.m} onPick={(m) => setP(pk.setTab(p, m))} />}
      {p.m === 'juz' ? (
        <>
          <Mut>المس الجزء لترى حزبيه وأرباعه.</Mut>
          <Grid n={30} label="الجزء" kept={(j) => pk.isWhole(K, juzSeg(j))} onPick={(j) => setP(pk.openJuz(p, j))} />
          <KeptKey t="محفوظ كله من قبل" />
        </>
      ) : p.m === 'page' ? (
        <>
          <Two>
            <Select label="من صفحة" n={604} v={p.p1 - 1} text={name} onPick={(i) => setP(pk.setPageFrom(p, i + 1))} />
            <Select label="إلى صفحة" n={604} v={p.p2 - 1} text={name} onPick={(i) => setP({ ...p, p2: i + 1, msg: '' })} />
          </Two>
          <Chips L={[1, 2, 5, 10, 20].map((x) => [x, nPages(x)] as const)} on={(x) => p.p2 - p.p1 + 1 === x} onPick={(x) => setP(pk.setPageCount(p, x))} />
          {p.msg ? <Hint t={p.msg} /> : null}
        </>
      ) : (
        <SuraRows list={EVERY_SURA} onPick={(i) => setP(pk.openSura(p, i, K))} />
      )}
    </>
  );
}

function Found({ p, setP, text, K }: Part & { text: string[] | null }) {
  const q = useDeferredValue(p.q);
  const r = useMemo(() => (text ? pk.search(text, q, p.k) : null), [text, q, p.k]);
  if (!r || !text) return null;
  const hits = (L: pk.Hit[]) => (
    <>
      {L.slice(0, pk.SHOWN).map((x) => <HitRow key={x.g} h={x} text={text} onPress={() => setP(pk.openAyah(p, x.g, K))} />)}
      <More n={L.length} shown={pk.SHOWN} one="اكتب كلمات أكثر لتضييق البحث." />
    </>
  );
  if (r.t === 'juz') return <Li icon="layers" t={`الجزء ${ar(r.n)}`} d="كامل، أو حزب، أو أرباع" onPress={() => setP(pk.openJuz(p, r.n))} />;
  if (r.t === 'hizb') return <Li icon="layers" t={`الحزب ${ar(r.n)}`} d={`من الجزء ${ar(Math.ceil(r.n / 2))}`} onPress={() => setP(pk.openHizb(p, r.n))} />;
  if (r.t === 'ayah') return <><H3>الآية</H3>{hits([{ g: r.g, x: -1, y: -1 }])}</>;
  if (r.t === 'tooFew') return <><Empty t={`سورة ${suraName(r.sura)} ${nAyat(ayahCount(r.sura))} فقط.`} /><SuraRows list={[r.sura]} onPick={(i) => setP(pk.openSura(p, i, K))} /></>;
  if (r.t === 'none') return <Empty t={r.why} />;
  if (r.t !== 'list') return <Li icon="book" t={`صفحة ${ar(r.n)}`} d={suraName(suraOf(pageSeg(r.n)[0]))} onPress={() => setP({ ...pk.setTab(p, 'page'), p1: r.n, p2: r.n })} />;
  return (
    <>
      {r.suras.length ? <><H3>سور</H3><SuraRows list={r.suras} onPick={(i) => setP(pk.openSura(p, i, K))} /></> : null}
      {r.ayat.length ? <><H3>{`في نص الآيات (${ar(r.ayat.length)})`}</H3>{hits(r.ayat)}</> : null}
    </>
  );
}

function Sura({ p, setP, setBy, text, K, onEnds }: Part & { setBy: (b: pk.By) => void; text: string[] | null; onEnds: (y: number) => void }) {
  const n = ayahCount(p.s);
  const o = suraStart(p.s);
  const note = p.k === 'note';
  const aq = useDeferredValue(p.aq);
  const inside = useMemo(() => (p.by === 'find' && text ? pk.searchInSura(text, aq, p.s) : null), [p.by, text, aq, p.s]);
  const ends: ['f' | 't', string, number][] = note ? [['f', 'الآية', p.f]] : [['f', 'من آية', p.f], ['t', 'إلى آية', p.t]];
  return (
    <>
      <View style={s.title}>
        <H3 style={{ fontSize: 21, lineHeight: 34 }}>{`سورة ${suraName(p.s)}`}</H3>
        <Link t="سورة أخرى" onPress={() => setP({ ...p, s: -1, q: '', msg: '' })} />
      </View>
      {note ? null : (
        <Two>
          <Radio on={!p.part} t="السورة كاملة" d={nAyat(n)} onPress={() => setP(pk.wholeSura(p))} />
          <Radio on={p.part} t="آيات منها" d={p.part && pk.picked(p).L ? nAyat(p.t - p.f + 1) : 'من آية إلى آية'} onPress={() => setP(pk.partOfSura(p))} />
        </Two>
      )}
      {p.part ? (
        <>
          <Seg L={[['touch', 'باللمس'], ['num', 'بالأرقام'], ['find', 'بالبحث']] as const} v={p.by} onPick={setBy} />
          <View style={s.two} onLayout={(e) => onEnds(e.nativeEvent.layout.y)}>
            {ends.map(([e, t, v]) =>
              p.by === 'num' ? (
                <View key={e} style={[s.end, { borderColor: C.accentBrass, backgroundColor: C.field }]}>
                  <Mut align="center">{t}</Mut>
                  <TextInput value={e === 'f' ? p.nf : p.nl} onChangeText={(x) => setP(pk.typeNumber(p, e === 'f' ? 'nf' : 'nl', x))} keyboardType="number-pad" maxLength={3} selectTextOnFocus accessibilityLabel={t} style={s.number} />
                </View>
              ) : (
                <Pressable key={e} onPress={() => setP(pk.setEnd(p, e))} accessibilityRole="button" accessibilityLabel={`${t} ${ar(v)}، اضغط لتغييرها`} accessibilityState={{ selected: p.at === e }} style={[s.end, p.at === e && { borderColor: C.accentBrassMuted, backgroundColor: C.field }]}>
                  <Mut align="center">{t}</Mut>
                  <Txt size={20} weight="semibold" align="center" color={C.primaryTeal}>{ar(v)}</Txt>
                </Pressable>
              ),
            )}
          </View>
          <Hint t={pk.hint(p)} />
          {p.by === 'find' ? (
            <>
              <Search v={p.aq} onChange={(x) => setP({ ...p, aq: x })} placeholder="رقم الآية، أو كلمات منها" label="بحث في آيات السورة" />
              {inside?.why ? <Mut>{inside.why}</Mut> : null}
              {text && inside?.hits.slice(0, pk.SHOWN).map((x) => <HitRow key={x.g} h={x} text={text} inside onPress={() => setP(pk.foundInSura(p, x.g))} />)}
            </>
          ) : null}
          {p.by === 'touch' ? (
            <>
              {p.k === 'new' || p.k === 're' ? <Chips L={[5, 10, 20].filter((x) => x < n).map((x) => [x, nAyat(x)] as const)} on={(x) => p.t - p.f + 1 === x} onPick={(x) => setP(pk.setCount(p, x))} /> : null}
              <Grid n={n} label="الآية" kept={(v) => size(both(K, [[o + v - 1, o + v - 1]])) > 0} look={(v) => (v === p.f || v === p.t ? 'end' : v > p.f && v < p.t ? 'in' : '')} onPick={(v) => setP(pk.tapAyah(p, v))} />
            </>
          ) : null}
        </>
      ) : null}
      {note || p.s === 113 ? null : <Link t="المقطع يمتد إلى سورة أخرى" onPress={() => setP(pk.acrossSuras(p))} />}
    </>
  );
}
function Radio({ on, t, d, onPress }: { on: boolean; t: string; d: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityLabel={`${t}، ${d}`} accessibilityState={{ checked: on }} style={[s.radio, on && { borderColor: C.primaryTeal, backgroundColor: '#e6efe9' }]}>
      <View style={[s.radioDot, on && { borderWidth: 7, borderColor: C.primaryTeal, backgroundColor: '#fff' }]} />
      <View style={{ flex: 1 }}><Txt size={15} weight="semibold">{t}</Txt><Mut>{d}</Mut></View>
    </Pressable>
  );
}

function Juz({ p, setP, text, K }: Part & { text: string[] | null }) {
  const all = p.all || p.rubs.length === 8;
  const whole = juzSeg(p.j);
  const kept = (x: [number, number]) => (pk.isWhole(K, x) ? <Txt size={13} weight="semibold" color={C.okInk}>محفوظ</Txt> : null);
  return (
    <>
      <View style={s.title}>
        <H3 style={{ fontSize: 21, lineHeight: 34 }}>{`الجزء ${ar(p.j)}`}</H3>
        <Link t="جزء آخر" onPress={() => setP({ ...p, j: 0, rubs: [] })} />
      </View>
      <Two><Radio on={all} t="الجزء كاملًا" d={amount(faces([whole]), size([whole]))} onPress={() => setP({ ...p, all: true, rubs: [] })} /></Two>
      <P>أو اختر منه حزبًا أو أرباعًا:</P>
      {[0, 1].map((i) => {
        const hz = (p.j - 1) * 2 + 1 + i;
        const L = [0, 1, 2, 3].map((x) => (hz - 1) * 4 + x);
        return (
          <View key={hz} style={s.hizb}>
            <View style={s.tickRow}><View style={{ flex: 1 }}><Tick strong on={!p.all && L.every((x) => p.rubs.includes(x))} t={`الحزب ${ar(hz)} كاملًا`} onPress={() => setP(pk.tapHizb(p, hz))} /></View>{kept(hizbSeg(hz))}</View>
            {L.map((r, q) => (
              <Tick key={r} on={!p.all && p.rubs.includes(r)} t={`الربع ${QUARTER[q]} من الحزب ${ar(hz)}، ${ayahName(RUB[r])}`} onPress={() => setP(pk.tapRub(p, r))}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Mut>{`الربع ${QUARTER[q]} · ${suraName(suraOf(RUB[r]))} ${ar(nOf(RUB[r]))}`}</Mut>{kept(rubSeg(r))}</View>
                <Opening text={text} g={RUB[r]} n={5} />
              </Tick>
            ))}
          </View>
        );
      })}
    </>
  );
}
function Across({ p, setP }: { p: pk.Pick; setP: (p: pk.Pick) => void }) {
  const sura = (i: number) => `${ar(i + 1)}. ${suraName(i)}`;
  const num = (i: number) => ar(i + 1);
  return (
    <>
      <P>من آية في سورة إلى آية في سورة أخرى.</P>
      <H3>البداية</H3>
      <Two>
        <Select label="السورة" n={114} v={p.s} text={sura} onPick={(i) => setP({ ...p, s: i, f: 1 })} />
        <Select label="الآية" n={ayahCount(p.s)} v={p.f - 1} text={num} onPick={(i) => setP({ ...p, f: i + 1 })} />
      </Two>
      <H3>النهاية</H3>
      <Two>
        <Select label="السورة" n={114} v={p.s2} text={sura} onPick={(i) => setP({ ...p, s2: i, t: ayahCount(i) })} />
        <Select label="الآية" n={ayahCount(p.s2)} v={p.t - 1} text={num} onPick={(i) => setP({ ...p, t: i + 1 })} />
      </Two>
    </>
  );
}

const s = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center' },
  cellIn: { backgroundColor: '#cfe0d8', borderColor: '#5b9a87' },
  cellEnd: { backgroundColor: C.primaryTeal, borderColor: C.accentBrass, borderWidth: 2 },
  keptLine: { position: 'absolute', bottom: 5, width: 16, height: 3, borderRadius: 2, backgroundColor: C.primaryTeal600 },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingVertical: 6, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: C.borderSand },
  tickRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingEnd: 12, backgroundColor: C.surfaceInset },
  box: { width: 25, height: 25, borderRadius: 7, borderWidth: 2, borderColor: '#8d7f62', backgroundColor: C.field, alignItems: 'center', justifyContent: 'center' },
  hit: { backgroundColor: C.field, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 15, paddingVertical: 8, paddingHorizontal: 12, gap: 4 },
  sura: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: 1, borderBottomColor: C.borderSand2, paddingHorizontal: 4 },
  quick: { backgroundColor: C.primaryTeal, borderRadius: 22, padding: 14, gap: 6 },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 62, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1.5, borderColor: C.borderSand2, backgroundColor: C.field },
  go: { backgroundColor: C.primaryTeal, borderRadius: 11, paddingVertical: 6, paddingHorizontal: 14 },
  two: { flexDirection: 'row', gap: 8 },
  end: { flex: 1, minHeight: 58, borderRadius: 14, borderWidth: 2, borderColor: 'transparent', backgroundColor: C.surfaceInset, justifyContent: 'center', paddingVertical: 3 },
  number: { minHeight: 44, textAlign: 'center', fontSize: 22, fontFamily: fonts.bodySemibold, color: C.primaryTeal, paddingVertical: 0 },
  radio: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 62, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 15, borderWidth: 2, borderColor: C.borderSand2, backgroundColor: C.field },
  radioDot: { width: 23, height: 23, borderRadius: 12, borderWidth: 2, borderColor: '#8d7f62' },
  hizb: { borderWidth: 1.5, borderColor: C.borderSand2, borderRadius: 18, overflow: 'hidden', backgroundColor: C.field },
});
