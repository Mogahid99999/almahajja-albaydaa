import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/** Whether the phone has a connection now (kept by src/lib/connectivity). */
export const useOnline = (): boolean => useSyncExternalStore((f) => onlineManager.subscribe(f), () => onlineManager.isOnline(), () => true);
