/**
 * Frees a player made by `createAudioPlayer` or `createAudioPlaylist`.
 *
 * Their `remove()` and `destroy()` only drop the module's own reference. The
 * native player, and the Android audio track it holds, goes only on `release()`
 * (or whenever the garbage collector gets to it). Left to the collector, a few
 * dozen pile up and Android refuses the next one: «Cannot create AudioTrack»,
 * and nothing plays until the app is closed. The hooks (`useAudioPlayer`) call
 * `release()` themselves.
 */
type Freeable = { remove?: (...a: never[]) => void; destroy?: () => void; release?: () => void };

export function freeAudio(x: Freeable | null | undefined): void {
  if (!x) return;
  // A playlist's remove(index) takes out one of its tracks: a playlist is let go by destroy().
  for (const f of [x.destroy ?? x.remove, x.release]) {
    try {
      f?.call(x);
    } catch {
      /* Gone already. */
    }
  }
}
