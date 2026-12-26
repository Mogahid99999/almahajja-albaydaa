/**
 * Quran Lab's kit allows one client in the life of the running app. Our updates restart only the
 * JavaScript, and on Android the module then forgot the client it had made: listening was refused
 * («already has a TajweedClient») until the app was closed (reports 96, 128–142 of 2026-12-26; one
 * student pressed eleven times). Builds whose module keeps it across a restart also have `hush`.
 */
import { Platform } from 'react-native';

import { quranLabTasmee as ql } from '../../modules/quranlab-tasmee';

let opened = false;
export const engineOpened = (): void => { opened = true; };
/** A restart inside the running app would leave the engine unusable: the update waits for the next opening. */
export const restartLosesEngine = (): boolean => Platform.OS === 'android' && opened && !ql?.hush;
/** For tests. */
export const resetHeld = (): void => { opened = false; };
