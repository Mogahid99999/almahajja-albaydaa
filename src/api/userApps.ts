/** Which version of the app an account runs (0201): told by the app, read by an admin. */
import { supabase } from '@/lib/supabase';

export type AppHere = { pf: 1 | 2; app: string; build: number | null; os: number | null; /** When our update that runs was made (ISO); null = as the store gave it. */ upd: string | null };
export type UserApp = AppHere & { at: string };

export async function sendAppHere(x: AppHere): Promise<void> {
  const { error } = await supabase.rpc('app_here' as never, { p_pf: x.pf, p_app: x.app, p_build: x.build, p_upd: x.upd, p_os: x.os } as never);
  if (error) throw error;
}

export async function getUserApps(userId: string): Promise<UserApp[]> {
  const { data, error } = await supabase.rpc('admin_user_apps' as never, { p_user: userId } as never);
  if (error) throw error;
  return ((data ?? []) as unknown as UserApp[]).filter((x) => typeof x?.app === 'string');
}
