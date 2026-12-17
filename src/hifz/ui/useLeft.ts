/** Seconds left in an exam with a limit, each second; null without one. */
import { useEffect, useState } from 'react';

import { leftOf, type LiveExam } from '../model/exam';

export function useLeft(x: LiveExam): number | null {
  const [, tick] = useState(0);
  const runs = !!x.lim && x.done.length < x.L.length;
  useEffect(() => {
    if (!runs) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [runs]);
  const left = leftOf(x, Date.now());
  return left === null ? null : Math.ceil(left);
}
