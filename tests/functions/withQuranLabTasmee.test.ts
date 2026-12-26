import { readFileSync } from 'fs';
import { join } from 'path';

const { addPackage, dropSecondSignature, keyOf } = require('../../plugins/withQuranLabTasmee');

it('stops a production build on the build machine that has no iPhone key', () => {
  expect(() => keyOf({ EAS_BUILD: 'true', EAS_BUILD_PROFILE: 'production' })).toThrow('QURANLAB_KEY_IOS');
  // Read on this computer before a build is sent: no key here, and no stop.
  expect(keyOf({ EAS_BUILD_PROFILE: 'production' })).toBe('');
  expect(keyOf({ EAS_BUILD: 'true', EAS_BUILD_PROFILE: 'production', QURANLAB_KEY_IOS: ' k ' })).toBe('k');
});

it('never puts the store key in another build, nor the development key in the store build', () => {
  expect(keyOf({ QURANLAB_KEY_IOS: 'store', QURANLAB_KEY_IOS_DEV: 'dev' })).toBe('dev');
  expect(() => keyOf({ EAS_BUILD: 'true', EAS_BUILD_PROFILE: 'production', QURANLAB_KEY_IOS_DEV: 'dev' })).toThrow();
});

it('links the SDK to the app target once, however often it runs', () => {
  const app = { firstTarget: {} as Record<string, { value: string }[]>, uuid: 'APP' };
  const first = {} as Record<string, unknown[]>;
  const frameworks = { files: [] as { value: string }[] };
  let n = 0;
  const project = {
    hash: { project: { objects: { PBXBuildFile: {} } as Record<string, Record<string, unknown>> } },
    generateUuid: () => `U${n++}`,
    getFirstTarget: () => app,
    getFirstProject: () => ({ firstProject: first }),
    pbxFrameworksBuildPhaseObj: () => frameworks,
  };
  addPackage(project);
  addPackage(project);
  expect(frameworks.files).toHaveLength(1);
  expect(app.firstTarget.packageProductDependencies).toHaveLength(1);
  expect(first.packageReferences).toHaveLength(1);
});

it('the pod leaves the SDK objects out of its own archive: the app links them', () => {
  const pod = readFileSync(join(__dirname, '../../modules/quranlab-tasmee/ios/QuranLabTasmee.podspec'), 'utf8');
  expect(pod).toMatch(/pod_target_xcconfig .*'EXCLUDED_SOURCE_FILE_NAMES' => 'TajweedFormer\.o COpus\.o CTajweedReference\.o'/);
});

it('the pod compiles against the version the app links', () => {
  const root = join(__dirname, '../..');
  const pod = readFileSync(join(root, 'modules/quranlab-tasmee/ios/QuranLabTasmee.podspec'), 'utf8');
  const plugin = readFileSync(join(root, 'plugins/withQuranLabTasmee.js'), 'utf8');
  expect(pod.match(/version: '([\d.]+)' \}/)![1]).toBe(plugin.match(/const VERSION = '([\d.]+)'/)![1]);
});

it('drops the pod\'s copy of the SDK signature at the end of the app target, once: two stop the archive', () => {
  // A real project file, so the script goes through the same quoting as on the build machine.
  const project = require('xcode').project(join(__dirname, 'fixtures/project.pbxproj.txt')).parseSync();
  dropSecondSignature(project);
  dropSecondSignature(project);
  const written: string = project.writeSync();
  expect(written.match(/shellScript = .*rm -f .*QuranLabTasmee\/\$S/g)).toHaveLength(1);
  const target = project.getFirstTarget().firstTarget;
  expect(target.buildPhases.at(-1).comment).toBe('Drop the second Quran Lab signature');
});
