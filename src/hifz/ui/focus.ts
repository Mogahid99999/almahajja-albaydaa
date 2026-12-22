/** Screens with their own buttons at the foot: the app's bottom bar and mini player leave them alone. */
const FOCUS = ['session', 'pick', 'own', 'ward', 'cycle-edit', 'goal', 'quiz', 'pair', 'exam', 'exam-new', 'exam-result', 'shared-goal', 'challenge-edit', 'pair-ask', 'wait', 'live', 'pair-summary'];
export const isFocus = (path: string): boolean => {
  const m = /^\/hifz\/([^/]+)/.exec(path);
  return !!m && FOCUS.includes(m[1]);
};
