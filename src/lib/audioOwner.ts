/**
 * One audio owner at a time (Hifz TRD 8.1).
 *
 * Each feature that plays or records registers how to tell it is active and how
 * to stop it; a feature about to start calls takeAudio(), which stops the
 * others. Nothing resumes by itself afterwards.
 *
 * Recorded lectures, the live majlis and voice notes/answers already have their
 * own arrangement with each other (onBeforeLecturePlay, startJoin's
 * stopLecture). It is left exactly as it was: between those three takeAudio()
 * does nothing. It acts only where a Hifz owner is on one side.
 */
export type AudioOwnerKind = 'lecture' | 'live' | 'voice' | 'recitation' | 'recording' | 'pair';

export type AudioOwner = {
  isActive: () => boolean;
  /** Stop and keep what must be kept (position, the take recorded so far). */
  stop: () => void | Promise<void>;
  /** Asked before it is stopped for `kind`; left out: it gives way at once. */
  ask?: (kind: AudioOwnerKind) => Promise<boolean>;
};

const EXISTING: ReadonlySet<AudioOwnerKind> = new Set(['lecture', 'live', 'voice']);
const owners = new Set<{ kind: AudioOwnerKind; owner: AudioOwner }>();

/** A stop that hangs must not keep the next owner silent for ever. */
export const STOP_TIMEOUT_MS = 3_000;

export function registerAudioOwner(kind: AudioOwnerKind, owner: AudioOwner): () => void {
  const entry = { kind, owner };
  owners.add(entry);
  return () => {
    owners.delete(entry);
  };
}

function inTheWayOf(kind: AudioOwnerKind) {
  return [...owners].filter((e) => {
    // Same kind: the feature itself switches between its own players.
    if (e.kind === kind) return false;
    if (EXISTING.has(e.kind) && EXISTING.has(kind)) return false;
    try {
      return e.owner.isActive();
    } catch {
      return false;
    }
  });
}

/** What starting `kind` would stop — for a screen that must ask first (a shared session, a live). */
export function audioInTheWayOf(kind: AudioOwnerKind): AudioOwnerKind[] {
  return [...new Set(inTheWayOf(kind).map((e) => e.kind))];
}

/**
 * May `kind` begin? null: nobody has to be asked, so the caller goes on in the
 * same moment, as it always did.
 */
export function askFor(kind: AudioOwnerKind): Promise<boolean> | null {
  const L = inTheWayOf(kind).flatMap(({ owner }) => (owner.ask ? [owner.ask] : []));
  return L.length === 0 ? null : L.reduce<Promise<boolean>>(async (p, ask) => (await p) && ask(kind), Promise.resolve(true));
}

/**
 * Stop everything in the way of `kind`. Every stop starts synchronously, so a
 * caller that does not wait is still quiet at once. null = nothing to wait for.
 */
export function takeAudio(kind: AudioOwnerKind): Promise<void> | null {
  const pending: Promise<void>[] = [];
  for (const { owner } of inTheWayOf(kind)) {
    try {
      const r = owner.stop();
      if (r) pending.push(r.catch(() => undefined));
    } catch {
      /* one owner's failure never blocks the next */
    }
  }
  if (pending.length === 0) return null;
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, STOP_TIMEOUT_MS);
  });
  return Promise.race([Promise.all(pending).then(() => undefined), limit]).finally(() => clearTimeout(timer));
}
