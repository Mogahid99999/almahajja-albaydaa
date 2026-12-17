/** What hifz_social (0190) takes and answers. */
export type Why = 'gone' | 'self' | 'taken' | 'no' | 'limit' | 'many' | 'words' | 'bad';
export type Op =
  | 'invite' | 'cancel' | 'accept' | 'decline' | 'block' | 'unblock' | 'prefs' | 'join' | 'leave'
  | 'end' | 'rem' | 'msg' | 'rx' | 'goal' | 'goal_yes' | 'goal_off';
export type Act = { id: string; op: Op } & Record<string, unknown>;
/** Today's portion: not begun · begun · done. */
export type WardSt = 0 | 1 | 2;
export type SocialAsk = { day: number; st: WardSt; wd: number[]; acts: Act[] };

export type NotifyKind = 'req' | 'enc' | 'rem' | 'goal';
export type SocialPrefs = { ward: boolean; reg: boolean; nt: Partial<Record<NotifyKind, false>> };
export type Invite = { c: string; id: string; name: string; at: number };
export type Mate = {
  /** The companionship, and the person. */
  c: string; id: string; name: string;
  /** null: they do not show it. `days`: bit 0 is Saturday. */
  ward: WardSt | null; days: number | null;
  /** Sent today: reminders and messages. */
  rem: number; msg: number;
};
export type SharedGoal = {
  id: string; mine: boolean;
  /** Each does the whole of it, or the two share it. */
  m: 'each' | 'co'; v: 'new' | 'review' | 'days' | 'memo' | 'revs';
  /** A passage, or so many. */
  a?: number; b?: number; k?: number;
  days: number; st: 'ask' | 'on'; from?: number; /** In hundredths; `all`: the two together, of what is shared. */ me?: number; him?: number; all?: number;
};
export type FeedItem = { id: string; k: 'start' | 'done' | 'rem' | 'msg' | 'goal'; by: 'me' | 'him' | 'sys'; t?: string; ref?: string; rx?: number; at: number };
export type Cat = 'nw' | 'rv' | 'reg';
/** nw, rv: millionths of a page. L: the others in order, in half pages (reg: hundredths); null: too few to show. */
export type CompareWeek = { w: number; nw: number; rv: number; met: number; due: number; L: Record<Cat, number[] | null> };
export type Compare = { since: number; wd: [number, number[]][]; weeks: CompareWeek[] };
export type Social = {
  day: number; girl: boolean; prefs: SocialPrefs; mate: Mate | null; in: Invite[]; out: Invite[]; blocks: { id: string; name: string }[];
  goals: SharedGoal[]; feed: FeedItem[]; cmp: Compare | null;
};
export type SocialReply = Social & { done: [string, Why | null][] };
