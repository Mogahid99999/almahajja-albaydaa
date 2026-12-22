/**
 * The reciters, as the server lists them. Nothing about a reciter is written in
 * the app: one is added, renamed, put in another order or withdrawn by changing
 * catalog.json on the server, with no update of the app. An entry this version
 * of the app cannot read is passed over, and never spoils the others.
 */
import { useHifzFlagsStore, type HifzAdmin } from '@/stores/hifzFlagsStore';

export type Reciter = {
  /** Never changes and never reused. */
  id: string;
  name: string;
  riwaya: string;
  /** Credited beside the choice (the source's licence asks for it). */
  source: string;
  version: string;
  enabled: boolean;
  bytes: number;
  index: { bytes: number; md5: string };
};
export type Catalog = { v: 1; default: string; reciters: Reciter[] };

/** Of one reciter: the bytes and milliseconds of each ayah, of the basmala before a sura, and the page files. */
export type Index = {
  v: 1;
  id: string;
  version: string;
  len: number[];
  ms: number[];
  bas: Record<string, [bytes: number, ms: number]>;
  pages: [bytes: number, md5: string][];
  /** Ayat the reciter joined to the one after them with no pause, so never cut apart in listening. Older indexes have none. */
  join?: number[];
};

const MD5 = /^[0-9a-f]{32}$/;
const whole = (x: unknown): x is number => Number.isInteger(x) && (x as number) > 0;
const word = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0 && x.length < 80;

export function readCatalog(raw: unknown): Catalog | null {
  const c = raw as Catalog | null;
  if (c?.v !== 1 || !Array.isArray(c.reciters)) return null;
  const seen = new Set<string>();
  const reciters = c.reciters.flatMap((r): Reciter[] => {
    // These make up the address and the folder's name.
    const ok = r && typeof r.id === 'string' && /^[a-z0-9-]{2,32}$/.test(r.id) && typeof r.version === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(r.version) &&
      word(r.name) && whole(r.bytes) && whole(r.index?.bytes) && MD5.test(r.index?.md5) && !seen.has(r.id);
    if (!ok) return [];
    seen.add(r.id);
    return [{ id: r.id, name: r.name, riwaya: word(r.riwaya) ? r.riwaya : '', source: word(r.source) ? r.source : '', version: r.version, enabled: r.enabled !== false, bytes: r.bytes, index: { bytes: r.index.bytes, md5: r.index.md5 } }];
  });
  return { v: 1, default: typeof c.default === 'string' ? c.default : '', reciters };
}
/**
 * As an admin set it from the dashboard (0193): offered, withdrawn, renamed or put in
 * another order. Offering one the catalog holds back counts only for the version
 * whose files were checked complete.
 */
export function asAdminSet(c: Catalog | null, a: Pick<HifzAdmin, 'rc' | 'rd'> = useHifzFlagsStore.getState().admin): Catalog | null {
  if (!c || (!a.rc.length && !a.rd)) return c;
  const by = new Map(a.rc.map((x) => [x.id, x]));
  const reciters = c.reciters
    .map((r, i) => {
      const o = by.get(r.id);
      const enabled = o?.on === true ? o.v === r.version : o?.on === false ? false : r.enabled;
      return { r: { ...r, enabled, name: o?.name ?? r.name }, at: o?.sort ?? i };
    })
    .sort((x, y) => x.at - y.at)
    .map((x) => x.r);
  return { ...c, default: a.rd ?? c.default, reciters };
}
export const offered = (c: Catalog | null): Reciter[] => asAdminSet(c)?.reciters.filter((r) => r.enabled) ?? [];
/** The student's choice if it is still offered; otherwise the default the admin or the server set. */
export function reciterOf(c: Catalog | null, want: string | null): Reciter | null {
  const L = offered(c);
  const d = asAdminSet(c)?.default;
  return L.find((r) => r.id === want) ?? L.find((r) => r.id === d) ?? L[0] ?? null;
}

export function readIndex(raw: unknown, r: Reciter): Index | null {
  const x = raw as Index | null;
  const ok = x?.v === 1 && x.id === r.id && x.len?.length === 6236 && x.ms?.length === 6236 && x.pages?.length === 604 && typeof x.bas === 'object' &&
    x.len.every(whole) && x.ms.every(whole) && x.pages.every((p) => whole(p?.[0]) && MD5.test(p[1]));
  if (!ok) return null;
  // Optional: what is not understood of it is left out, and never spoils the rest.
  const join = Array.isArray(x.join) ? x.join.filter((g) => Number.isInteger(g) && g >= 0 && g < 6235) : undefined;
  return { ...x, join };
}
