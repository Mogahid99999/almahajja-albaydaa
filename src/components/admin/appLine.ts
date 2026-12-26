import type { UserApp } from '@/api/userApps';
import { arDateTime, toArabicDigits } from '@/lib/format';

/** «أندرويد ١٫٣٫٠ (٢٧)». */
export function appLine(x: UserApp): string {
  const build = x.build === null ? '' : ` (${x.build})`;
  return toArabicDigits(`${x.pf === 1 ? 'أندرويد' : 'آيفون'} ${x.app.replace(/\./g, '٫')}${build}`);
}

/** When our update that runs there was made: two of one day are told apart. */
export const updateLine = (x: UserApp): string => (x.upd ? arDateTime(x.upd) : 'كما في المتجر، دون تحديث بعده');
