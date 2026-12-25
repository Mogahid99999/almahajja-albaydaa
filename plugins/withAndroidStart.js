const { AndroidConfig, withAndroidStyles, withGradleProperties, withMainActivity, withMainApplication } = require('@expo/config-plugins');

/**
 * What the Play Console's vitals asked of the store build (2026-12-26, build 26 of 1.2.0). android/ is
 * generated on the build service, so a setting kept only in the local folder never reached the store.
 *
 *  1. R8. «DEX optimisation below the minimum» (1 % of names shortened, 25 % required by February 2027):
 *     the store build was never shrunk, though the builds made on this computer were. 58 MB of code → 21 MB,
 *     which the phone also reads at every start.
 *  2. The first frame. expo-splash-screen holds back the window's first drawing until the JavaScript is up.
 *     On a slow phone that is seconds in which the window has no focus, and a touch or a press of «back» in
 *     them is an ANR («no focused window»); it is also the whole of the «slow start» figure. Our picture
 *     there is an empty sand screen, so the window now draws the same sand at once and waits like that.
 *  3. RTL set before the first frame. Without it the first opening after an install was drawn LTR and the
 *     app restarted itself to turn it round.
 */
const PROPS = {
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  // R8 on this much code does not fit in the template's 2 GB.
  'org.gradle.jvmargs': '-Xmx4096m -XX:MaxMetaspaceSize=1024m',
};

function withProps(items) {
  const rest = items.filter((i) => i.type !== 'property' || !(i.key in PROPS));
  return [...rest, ...Object.entries(PROPS).map(([key, value]) => ({ type: 'property', key, value }))];
}

/** Puts `code` after the only line that has `anchor`; a template that changed stops the build instead of passing in silence. */
function after(src, anchor, code) {
  const lines = src.split('\n');
  const at = lines.flatMap((l, i) => (l.trim() === anchor ? [i] : []));
  if (at.length !== 1) throw new Error(`withAndroidStart: «${anchor}» found ${at.length} times`);
  lines.splice(at[0] + 1, 0, code);
  return lines.join('\n');
}

const drawAtOnce = (src) =>
  src.includes('SplashScreenManager.hide()')
    ? src
    : after(src, 'super.onCreate(null)', '    // withAndroidStart: the window draws its sand at once and does not wait for the JavaScript.\n    SplashScreenManager.hide()');

const rtlFirst = (src) =>
  src.includes('I18nUtil')
    ? src
    : after(
        src,
        'super.onCreate()',
        [
          '    // withAndroidStart: RTL before the first frame.',
          '    com.facebook.react.modules.i18nmanager.I18nUtil.instance.apply {',
          '      allowRTL(applicationContext, true)',
          '      forceRTL(applicationContext, true)',
          '      swapLeftAndRightInRTL(applicationContext, false)',
          '    }',
        ].join('\n'),
      );

function withAndroidStart(config) {
  config = withGradleProperties(config, (c) => {
    c.modResults = withProps(c.modResults);
    return c;
  });
  config = withMainActivity(config, (c) => {
    c.modResults.contents = drawAtOnce(c.modResults.contents);
    return c;
  });
  config = withMainApplication(config, (c) => {
    c.modResults.contents = rtlFirst(c.modResults.contents);
    return c;
  });
  // What is seen between the system's opening picture and ours: the same sand, in dark mode too.
  return withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' },
      name: 'android:windowBackground',
      value: '@color/splashscreen_background',
    });
    return c;
  });
}

module.exports = withAndroidStart;
Object.assign(module.exports, { withProps, drawAtOnce, rtlFirst });
