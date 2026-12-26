const { withInfoPlist, withXcodeProject } = require('@expo/config-plugins');

/**
 * The smart تسميع on iPhone (modules/quranlab-tasmee/ios).
 *
 * 1. The Quran Lab key goes into Info.plist (`QuranLabKey`) at build time and is never committed.
 *    The iPhone has its own key, bound to the bundle id: QURANLAB_KEY_IOS, from the build service's
 *    variables. A production build stops without it rather than going out with the listening
 *    missing. Other builds take QURANLAB_KEY_IOS_DEV, or go without the feature.
 * 2. The SDK is a Swift package with a dynamic framework and resources in it: only the app target
 *    can link, embed and copy them, so it is added there. The module's own pod compiles against
 *    the same package (QuranLabTasmee.podspec): keep the two versions the same.
 * 3. Because both take the package, Xcode collects the SDK's signature twice, and the archive stops
 *    copying the second over the first («an item with the same name already exists»; a simulator
 *    build does not archive, so it never shows). The pod's copy goes; the app's own copy stays.
 */
const URL = 'https://github.com/Quran-Lab/tajweedformer-apple';
const VERSION = '4.1.1';
const PRODUCT = 'TajweedFormer';

function keyOf(env) {
  if (env.EAS_BUILD_PROFILE === 'production') {
    const key = (env.QURANLAB_KEY_IOS || '').trim();
    // Only on the build machine: the same settings are read on this computer before a build is sent.
    if (!key && env.EAS_BUILD === 'true') throw new Error('QURANLAB_KEY_IOS is not set for the production build');
    return key;
  }
  return (env.QURANLAB_KEY_IOS_DEV || '').trim();
}

function addPackage(project) {
  const objects = project.hash.project.objects;
  const refs = (objects.XCRemoteSwiftPackageReference ??= {});
  if (Object.values(refs).some((r) => r && typeof r === 'object' && String(r.repositoryURL).includes(URL))) return project;
  const products = (objects.XCSwiftPackageProductDependency ??= {});

  const ref = project.generateUuid();
  const refName = 'XCRemoteSwiftPackageReference "tajweedformer-apple"';
  refs[ref] = { isa: 'XCRemoteSwiftPackageReference', repositoryURL: `"${URL}"`, requirement: { kind: 'exactVersion', version: VERSION } };
  refs[`${ref}_comment`] = refName;

  const product = project.generateUuid();
  products[product] = { isa: 'XCSwiftPackageProductDependency', package: ref, package_comment: refName, productName: PRODUCT };
  products[`${product}_comment`] = PRODUCT;

  const file = project.generateUuid();
  objects.PBXBuildFile[file] = { isa: 'PBXBuildFile', productRef: product, productRef_comment: PRODUCT };
  objects.PBXBuildFile[`${file}_comment`] = `${PRODUCT} in Frameworks`;

  const target = project.getFirstTarget();
  const phase = project.pbxFrameworksBuildPhaseObj(target.uuid);
  if (!phase) throw new Error('withQuranLabTasmee: the app target has no Frameworks phase');
  (phase.files ??= []).push({ value: file, comment: `${PRODUCT} in Frameworks` });
  (target.firstTarget.packageProductDependencies ??= []).push({ value: product, comment: PRODUCT });
  (project.getFirstProject().firstProject.packageReferences ??= []).push({ value: ref, comment: refName });
  return project;
}

const SIGNATURE_PHASE = 'Drop the second Quran Lab signature';
const SIGNATURE_SCRIPT =
  'D="$BUILD_DIR/$CONFIGURATION$EFFECTIVE_PLATFORM_NAME"; S=QuranLabCore.xcframework-ios.signature; ' +
  'if [ -e "$D/$S" ]; then rm -f "$D/QuranLabTasmee/$S"; fi';

function dropSecondSignature(project) {
  const phases = project.hash.project.objects.PBXShellScriptBuildPhase ?? {};
  if (Object.values(phases).some((p) => p && typeof p === 'object' && String(p.name).includes(SIGNATURE_PHASE))) return project;
  const { buildPhase } = project.addBuildPhase([], 'PBXShellScriptBuildPhase', SIGNATURE_PHASE, project.getFirstTarget().uuid, {
    shellPath: '/bin/sh',
    shellScript: SIGNATURE_SCRIPT,
  });
  buildPhase.alwaysOutOfDate = 1;
  return project;
}

function withQuranLabTasmee(config) {
  config = withInfoPlist(config, (c) => {
    const key = keyOf(process.env);
    if (key) c.modResults.QuranLabKey = key;
    else delete c.modResults.QuranLabKey;
    return c;
  });
  return withXcodeProject(config, (c) => {
    c.modResults = dropSecondSignature(addPackage(c.modResults));
    return c;
  });
}

module.exports = withQuranLabTasmee;
module.exports.addPackage = addPackage;
module.exports.dropSecondSignature = dropSecondSignature;
module.exports.keyOf = keyOf;
