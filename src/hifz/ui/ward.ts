/** Changes to the plan, each one document or one event, each with its way back. */
import { newId, type WirdDoc } from '../engine/events';
import { sessionEvent } from '../engine/fold';
import type { PlanItem, Wird } from '../engine/plan';
import { minus, some, type Segs } from '../engine/segs';
import { keptOf } from '../engine/plan';
import { passages } from '../model/words';
import { act, actWithUndo, endSession, say, setDoc, useHifz, wirdOf } from '../store';
import type { Change } from '../db/store';

/**
 * The settings as a document. The place is written again only when it, or the
 * direction, was changed: otherwise the one on record goes on moving by itself.
 */
export function wirdDoc(rv: Wird): WirdDoc {
  const { st, docs } = useHifz.getState();
  const was = wirdOf(docs);
  if (was && st.rv.pos === rv.pos && was.dir === rv.dir) return { ...rv, pos: was.pos, posFrom: was.posFrom };
  return { ...rv, posFrom: rv.pos === null && !was ? '' : newId() };
}
export const saveWird = (rv: Wird, text: string, more: Change['docs'] = []) =>
  actWithUndo({ docs: [...(setDoc('wird', 'main', wirdDoc(rv)).docs ?? []), ...more] }, text);
export const setEase = (until: number): Change => setDoc('ease', 'main', { until });

/** Done away from the app: recorded without a rating. */
export async function recordOutside(x: PlanItem): Promise<void> {
  const { st, day, resume } = useHifz.getState();
  const events = x.segs.map(([a, b]) => ({ ...sessionEvent(st, { id: newId(), day, kind: 'external', a, b, ...(x.k === 'new' ? { status: 'kept' as const } : {}) }), src: x.key }));
  const undo = await act({ events });
  if (resume?.src === x.key) endSession(null);
  say(`سُجّل منجزًا: ${passages(x.segs)}`, 'تراجع', () => {
    void act(undo).then(() => {
      if (resume?.src === x.key) endSession(resume);
      say('أُعيد كما كان');
    }, () => {});
  });
}
/** What was memorized before, less what is recorded already. */
export function addPrior(L: Segs, self: 1 | 2 | 3, text: string): Promise<void> {
  const { st, day } = useHifz.getState();
  const nw = minus(L, keptOf(st));
  return some(nw) ? actWithUndo({ events: [{ id: newId(), day, kind: 'prior', nw, self, edited_at: 0 }] }, text) : Promise.resolve();
}
export const removeKept = (rm: Segs): Promise<void> => {
  const { day } = useHifz.getState();
  return actWithUndo({ events: [{ id: newId(), day, kind: 'remove', rm, edited_at: 0 }] }, 'أُزيل من محفوظك');
};
