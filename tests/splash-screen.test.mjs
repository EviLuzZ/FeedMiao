import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const res = 'android/app/src/main/res/';
const html = read('index.html');
const css = read('src/index.css');

test('one Android system splash, no launcher tile or second bitmap', () => {
  const styles = read(res + 'values/styles.xml');
  assert.match(styles, /parent="Theme\.SplashScreen"/);
  assert.match(styles, /name="windowSplashScreenAnimatedIcon">@drawable\/feedmiao_splash_mark</);
  assert.match(styles, /name="windowSplashScreenBackground">@color\/splash_background</);
  assert.match(styles, /name="android:windowBackground">@color\/splash_background</);
  assert.match(styles, /name="postSplashScreenTheme">@style\/AppTheme\.NoActionBar</);
  assert.doesNotMatch(styles, /@drawable\/splash|@mipmap\/ic_launcher/);
  const main = read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java');
  assert.match(main, /SplashScreen\.installSplashScreen\(this\);\s*super\.onCreate\(savedInstanceState\);/);
  assert.match(main, /webView\.setBackgroundColor\(Color\.TRANSPARENT\)/);
  assert.doesNotMatch(main, /setKeepOnScreenCondition/);
  for (const path of ['capacitor.config.json', 'android/app/src/main/assets/capacitor.config.json']) {
    assert.equal(JSON.parse(read(path)).android.backgroundColor, '#00000000');
  }
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:icon="@mipmap\/ic_launcher"/);
  assert.match(manifest, /android:roundIcon="@mipmap\/ic_launcher_round"/);
});

test('both native marks retain the original transparent favicon geometry', () => {
  for (const [dir, theme, color, background] of [
    ['drawable', 'light', '#271E36', '#F6F5F9'],
    ['drawable-night', 'dark', '#F6F5F9', '#120D18'],
  ]) {
    const vector = read(res + dir + '/feedmiao_splash_mark.xml');
    const favicon = read('public/favicon-' + theme + '.svg');
    assert.match(vector, /android:width="288dp".*android:height="288dp"/);
    assert.match(vector, /android:viewportWidth="96".*android:viewportHeight="96"/);
    assert.match(vector, /android:translateX="16".*android:translateY="16"/);
    for (const [, path] of favicon.matchAll(/\sd="([^"]+)"/g)) assert.ok(vector.includes(path));
    assert.equal([...vector.matchAll(/fillColor="#00000000"/g)].length, 4);
    assert.equal([...vector.matchAll(new RegExp('fillColor="' + color + '"', 'g'))].length, 2);
    assert.match(read(res + (theme === 'dark' ? 'values-night' : 'values') + '/splash.xml'),
      new RegExp('name="splash_background">' + background));
  }
});

function boot(prefs = {}, systemDark = false) {
  const properties = {};
  const classes = new Set();
  const root = {
    dataset: {},
    classList: { add: (value) => classes.add(value) },
    style: { setProperty: (key, value) => properties[key] = value },
  };
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    document: { documentElement: root, querySelector: () => ({ setAttribute() {} }) },
    localStorage: { getItem: (key) => prefs[key] ?? null },
    window: { matchMedia: () => ({ matches: systemDark }) },
  });
  return { color: properties['--feedmiao-startup-bg'], dark: classes.has('dark') };
}

test('early web canvas matches every saved palette in light and dark modes, and AMOLED', () => {
  const palettes = ['violet', 'sage', 'ocean', 'terracotta', 'graphite', 'magenta', 'coral', 'crimson', 'amber', 'lime', 'cyan', 'cobalt'];
  for (const palette of palettes) {
    const rule = css.split(':root[data-design="drawer"][data-palette="' + palette + '"] {')[1].split('}')[0];
    const colors = [rule.match(/--pal-mist:\s*(#[\dA-F]{6})/i)[1], rule.match(/--pal-dark-bg:\s*(#[\dA-F]{6})/i)[1]];
    for (const [i, theme] of ['light', 'dark'].entries()) {
      const prefs = { sfoglia_theme_v2: theme, sfoglia_palette_v1: palette };
      assert.deepEqual(boot(prefs, i === 0), { color: colors[i], dark: i === 1 });
      assert.deepEqual(boot({ ...prefs, sfoglia_theme_v2: 'auto' }, i === 1), { color: colors[i], dark: i === 1 });
      assert.deepEqual(boot({ ...prefs, feedmiao_amoled_v1: '1' }), { color: i === 1 ? '#000000' : colors[i], dark: i === 1 });
    }
  }
  assert.deepEqual(boot(), { color: '#F6F5F9', dark: false });
  assert.deepEqual(boot({ sfoglia_palette_v1: 'invalid' }), { color: '#F6F5F9', dark: false });
  assert.ok(html.indexOf('--feedmiao-startup-bg') < html.indexOf('fonts.googleapis.com'));
});
