/**
 * The colours of the smart تسميع, approved by the owner 2026-12-23: red = a memorization
 * mistake, orange = a likely vowel or letter mistake, blue = a likely madd mistake; gold marks
 * the word expected next. `soft`: the same colours as a light ground under a word.
 */
export const TASMEE_COLOR = { red: '#b23a2e', orange: '#c77d16', blue: '#2f6fa3', next: '#c9a227' } as const;
export const TASMEE_SOFT = { red: '#f6dbd5', orange: '#f8e6c6', blue: '#d9e6f1' } as const;
export type TasmeeKind = keyof typeof TASMEE_SOFT;
