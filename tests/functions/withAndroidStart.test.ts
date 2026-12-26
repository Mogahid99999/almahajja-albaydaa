import { readFileSync } from 'fs';
import { join } from 'path';

const { withProps, drawAtOnce, rtlFirst } = require('../../plugins/withAndroidStart');

const template = (f: string) => readFileSync(join(__dirname, 'fixtures', f), 'utf8');

it('the store build is shrunk, whatever the template says, and only once', () => {
  const was = [{ type: 'comment', value: 'x' }, { type: 'property', key: 'org.gradle.jvmargs', value: '-Xmx2048m' }, { type: 'property', key: 'hermesEnabled', value: 'true' }];
  const now = withProps(withProps(was));
  const get = (k: string) => now.filter((i: { key?: string }) => i.key === k).map((i: { value: string }) => i.value);
  expect(get('android.enableMinifyInReleaseBuilds')).toEqual(['true']);
  expect(get('android.enableShrinkResourcesInReleaseBuilds')).toEqual(['true']);
  expect(get('org.gradle.jvmargs')).toEqual(['-Xmx4096m -XX:MaxMetaspaceSize=1024m']);
  expect(get('hermesEnabled')).toEqual(['true']);
});

it('the window draws after the splash is registered, and RTL is set before React Native loads', () => {
  const a = drawAtOnce(template('MainActivity.kt.txt'));
  expect(a.indexOf('registerOnActivity(this)')).toBeLessThan(a.indexOf('SplashScreenManager.hide()'));
  expect(drawAtOnce(a)).toBe(a);
  const m = rtlFirst(template('MainApplication.kt.txt'));
  expect(m.indexOf('forceRTL(applicationContext, true)')).toBeLessThan(m.indexOf('loadReactNative(this)'));
  expect(m.indexOf('super.onCreate()')).toBeLessThan(m.indexOf('forceRTL'));
  expect(rtlFirst(m)).toBe(m);
});

it('stops the build when the template has changed, and is in app.json', () => {
  expect(() => drawAtOnce('class MainActivity {}')).toThrow('withAndroidStart');
  expect(() => rtlFirst('class MainApplication {}')).toThrow('withAndroidStart');
  expect(JSON.parse(readFileSync(join(__dirname, '../../app.json'), 'utf8')).expo.plugins).toContain('./plugins/withAndroidStart.js');
});
