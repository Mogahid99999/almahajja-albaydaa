/** Opens the student's own file while a screen needs it. Nothing is opened, read or planned while the module is off. */
import { useEffect } from 'react';

import { useCurrentUserId, useIsGuestNow } from '@/hooks/useCurrentUserId';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { clearReminders, watchReminders } from './reminders';
import { goOnDownloading } from './recite/files';
import { tidyRecordings } from './recording';
import { startPair, stopPair } from './pair/client';
import { startSocial, stopSocial } from './social';
import { startBadges, stopBadges } from './journey';
import { noteAccount, stopSync } from './sync';
import { closeHifz, NO_ACCOUNT, openHifz, useHifz } from './store';

let users = 0;
let stopWatching: (() => void) | null = null;

export function useHifzOpen(): boolean {
  const uid = useCurrentUserId();
  const guest = useIsGuestNow();
  const enabled = useHifzFlagsStore((s) => s.enabled);
  const social = useHifzFlagsStore((s) => s.social);
  const pair = useHifzFlagsStore((s) => s.pair);
  const ready = useHifz((s) => s.status === 'ready');
  useEffect(() => {
    if (!enabled) return;
    if (uid) return void openHifz(uid);
    // No account yet: usually a moment away, or no connection on the first launch.
    const t = setTimeout(() => void openHifz(NO_ACCOUNT), 1500);
    return () => clearTimeout(t);
  }, [uid, enabled]);
  useEffect(() => {
    if (enabled && ready) goOnDownloading();
  }, [enabled, ready]);
  useEffect(() => {
    if (enabled && ready) void tidyRecordings().catch((e) => console.warn('hifz: recordings', e instanceof Error ? e.message : ''));
    if (enabled && ready && uid) void noteAccount(uid, guest);
  }, [enabled, ready, uid, guest]);
  useEffect(() => {
    // «معًا» is between registered students.
    if (enabled && ready && social && uid && !guest) void startSocial(uid);
    else stopSocial();
  }, [enabled, ready, social, uid, guest]);
  useEffect(() => {
    if (enabled && ready && social && pair && uid && !guest) void startPair(uid);
    else stopPair();
  }, [enabled, ready, social, pair, uid, guest]);
  useEffect(() => {
    // A guest keeps the record, and the badges come with the account.
    if (enabled && ready && uid && !guest) startBadges(uid);
    else stopBadges();
  }, [enabled, ready, uid, guest]);
  useEffect(() => {
    if (!enabled) return;
    if (users++ === 0) stopWatching = watchReminders();
    return () => {
      if (--users > 0) return;
      stopWatching?.();
      stopWatching = null;
    };
  }, [enabled]);
  useEffect(() => {
    if (enabled || useHifz.getState().status === 'off') return;
    stopSync();
    closeHifz();
    void clearReminders();
  }, [enabled]);
  return enabled && ready;
}
