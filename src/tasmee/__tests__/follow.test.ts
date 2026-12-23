import { follow } from '../follow';

// Three words: [1,2,3] [4,5] [6,7,8,9]
const words = [{ units: [1, 2, 3] }, { units: [4, 5] }, { units: [6, 7, 8, 9] }];

describe('follow', () => {
  it('nothing heard: the first word is current, the rest hidden', () => {
    const r = follow(words, []);
    expect(r.pos).toBe(0);
    expect(r.marks).toEqual(['current', 'pending', 'pending']);
  });

  it('follows a correct recitation into the middle of the passage', () => {
    const r = follow(words, [1, 2, 3, 4, 5, 6]);
    expect(r.pos).toBe(6);
    expect(r.current).toBe(2);
    expect(r.marks).toEqual(['ok', 'ok', 'current']);
  });

  it('a whole passage recited correctly: every word ok', () => {
    const r = follow(words, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(r.current).toBe(3);
    expect(r.marks).toEqual(['ok', 'ok', 'ok']);
  });

  it('one changed unit is a slip, not a wrong word', () => {
    const r = follow(words, [1, 2, 30, 4, 5, 6, 7, 8, 9]);
    expect(r.marks).toEqual(['slip', 'ok', 'ok']);
  });

  it('a word said differently is wrong', () => {
    const r = follow(words, [1, 2, 3, 40, 50, 6, 7, 8, 9]);
    expect(r.marks).toEqual(['ok', 'wrong', 'ok']);
  });

  it('a word left out is skipped', () => {
    const r = follow(words, [1, 2, 3, 6, 7, 8, 9]);
    expect(r.marks).toEqual(['ok', 'skipped', 'ok']);
  });

  it('what is said before the passage (استعاذة) costs nothing', () => {
    const r = follow(words, [20, 21, 22, 23, 24, 1, 2, 3, 4, 5]);
    expect(r.marks).toEqual(['ok', 'ok', 'current']);
  });

  it('the band limits how far ahead the passage is aligned', () => {
    const r = follow(words, [1, 2, 3, 4, 5, 6, 7, 8, 9], { lastPos: 0, band: 3 });
    expect(r.pos).toBeLessThanOrEqual(3);
  });
});
