/** What the student is told when listening could not start: the words of the errors are those of production reports 2–22 (2026-12-26). */
import { OFF_DOWNLOAD, OFF_ENGINE, OFF_PHONE, offFor } from '../useListen';

it('a phone Quran Lab refuses is told so, and is not asked to try again', () => {
  expect(offFor("Quran Lab serves the model to this app's production installs only once the install is verified, and this one is not (lease_attestation_required). [lease/refused] — Register the SHA-256 fingerprints")).toBe(OFF_PHONE);
});
it('no connection is told as a connection', () => {
  expect(offFor('The model download stopped: layers.zfw.qle (network: Unable to resolve host "cdn3.quranlab.ai"). [download/network]')).toBe(OFF_DOWNLOAD);
  expect(offFor('The model is not on this device yet. [attest/network needs=model] — Connect once so the model can be downloaded')).toBe(OFF_DOWNLOAD);
});
it('anything else', () => expect(offFor('unsupported')).toBe(OFF_ENGINE));
