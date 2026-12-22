import { useEffect, useRef } from 'react';

import { registerAudioOwner, type AudioOwnerKind } from '@/lib/audioOwner';

/** Registers a mounted player / recorder with the one-owner rule (src/lib/audioOwner.ts). */
export function useAudioOwner(kind: AudioOwnerKind, active: boolean, stop: () => void | Promise<void>): void {
  const latest = useRef({ active, stop });
  useEffect(() => {
    latest.current = { active, stop };
  });
  useEffect(
    () =>
      registerAudioOwner(kind, {
        isActive: () => latest.current.active,
        stop: () => latest.current.stop(),
      }),
    [kind],
  );
}
