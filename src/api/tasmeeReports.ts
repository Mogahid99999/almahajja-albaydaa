/**
 * Reports from the testers' build of the listening feature (scripts/tasmee/test-reports).
 * The table lives on staging only, takes inserts and gives nothing back.
 */
import { supabase } from '@/lib/supabase';

/** 1 a take · 2 listening refused or failed · 3 an error in the app · 4 the system ended the app. */
export type TasmeeReportKind = 1 | 2 | 3 | 4;
export type TasmeeReport = { kind: TasmeeReportKind; happened: string; device: Record<string, unknown>; body: Record<string, unknown> };

export async function sendTasmeeReport(r: TasmeeReport): Promise<void> {
  const { error } = await supabase.from('tasmee_test_reports' as never).insert(r as never);
  if (error) throw error;
}
