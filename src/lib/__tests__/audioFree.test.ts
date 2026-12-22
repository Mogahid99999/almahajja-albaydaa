import { freeAudio } from '@/lib/audioFree';

// The «Cannot create AudioTrack» regression (2026-12-20): listening to the recitations
// stopped after a few dozen ayat because each player was only remove()d / destroy()ed,
// which never frees the native player. Every one must also be release()d.
describe('freeAudio', () => {
  it('releases a player after removing it', () => {
    const calls: string[] = [];
    freeAudio({ remove: () => calls.push('remove'), release: () => calls.push('release') });
    expect(calls).toEqual(['remove', 'release']);
  });

  it('lets a playlist go by destroy(), never by remove(index), then releases it', () => {
    const calls: string[] = [];
    freeAudio({ remove: () => calls.push('remove'), destroy: () => calls.push('destroy'), release: () => calls.push('release') });
    expect(calls).toEqual(['destroy', 'release']);
  });

  it('still releases when the first call throws, and ignores nothing to free', () => {
    const release = jest.fn();
    freeAudio({
      remove: () => {
        throw new Error('gone');
      },
      release,
    });
    expect(release).toHaveBeenCalledTimes(1);
    expect(() => freeAudio(null)).not.toThrow();
  });
});
