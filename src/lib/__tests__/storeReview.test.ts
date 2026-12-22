import { ASK_GAP_DAYS, MIN_DAYS_INSTALLED, MIN_USAGE_SECONDS, mayAskOfficial } from '../storeReview';

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 18);
const base = { now, firstSeen: now - (MIN_DAYS_INSTALLED + 1) * DAY, lastAsked: null, usageSeconds: MIN_USAGE_SECONDS };

describe('official store review window: asked rarely, only after real use (Google/Apple policy)', () => {
  it('asks once there is enough use over at least a week, never asked before', () => {
    expect(mayAskOfficial(base)).toBe(true);
  });
  it('does not ask a new install, however much it was used', () => {
    expect(mayAskOfficial({ ...base, firstSeen: now - 2 * DAY, usageSeconds: 50 * 3600 })).toBe(false);
  });
  it('does not ask before three hours of use', () => {
    expect(mayAskOfficial({ ...base, usageSeconds: MIN_USAGE_SECONDS - 1 })).toBe(false);
  });
  it(`does not ask again within ${ASK_GAP_DAYS} days, then may`, () => {
    expect(mayAskOfficial({ ...base, lastAsked: now - (ASK_GAP_DAYS - 1) * DAY })).toBe(false);
    expect(mayAskOfficial({ ...base, lastAsked: now - ASK_GAP_DAYS * DAY })).toBe(true);
  });
});
