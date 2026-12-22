import { NO_ADMIN, useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { asAdminSet, offered, reciterOf, type Catalog } from '../catalog';

const r = (id: string, enabled = true, version = 'v1') => ({ id, name: id.toUpperCase(), riwaya: '', source: '', version, enabled, bytes: 1, index: { bytes: 1, md5: '0'.repeat(32) } });
const C: Catalog = { v: 1, default: 'maher', reciters: [r('maher'), r('yasser'), r('hudhaifi', false, 'v2')] };
const setAdmin = (admin: Partial<typeof NO_ADMIN>) => useHifzFlagsStore.setState({ admin: { ...NO_ADMIN, ...admin } });

afterEach(() => setAdmin({}));

describe('reciters as the admin set them (0193)', () => {
  it('nothing set: the catalog as it is', () => {
    expect(asAdminSet(C)).toBe(C);
    expect(offered(C).map((x) => x.id)).toEqual(['maher', 'yasser']);
  });

  it('withdrawn, renamed, reordered, and a new default', () => {
    setAdmin({ rc: [{ id: 'maher', on: false }, { id: 'yasser', name: 'الدوسري', sort: 0 }], rd: 'yasser' });
    expect(offered(C).map((x) => [x.id, x.name])).toEqual([['yasser', 'الدوسري']]);
    expect(reciterOf(C, 'maher')?.id).toBe('yasser');
  });

  it('one the catalog holds back is offered only for the version checked complete', () => {
    setAdmin({ rc: [{ id: 'hudhaifi', on: true, v: 'v1' }] });
    expect(offered(C).map((x) => x.id)).not.toContain('hudhaifi');
    setAdmin({ rc: [{ id: 'hudhaifi', on: true, v: 'v2' }] });
    expect(offered(C).map((x) => x.id)).toContain('hudhaifi');
  });

  it("the student's own choice stays while it is offered", () => {
    setAdmin({ rd: 'yasser' });
    expect(reciterOf(C, 'maher')?.id).toBe('maher');
    expect(reciterOf(C, null)?.id).toBe('yasser');
  });
});

describe('withdrawn similar pairs and ready-made exams (0193)', () => {
  it('a withdrawn pair is never asked, and leaves the exam data', () => {
    const { PAIRS, asks } = require('../../data/similar') as typeof import('../../data/similar');
    const { DATA } = require('../../data/exams') as typeof import('../../data/exams');
    const p = PAIRS.find(asks)!;
    const key = `${p[0]}-${p[1]}`;
    expect(DATA.pairs).toContain(p);
    setAdmin({ off: { exam: [], similar: [key] } });
    expect(asks(p)).toBe(false);
    expect(DATA.pairs).not.toContain(p);
    expect(DATA.pairs.length).toBe(PAIRS.length - 1);
  });
});
