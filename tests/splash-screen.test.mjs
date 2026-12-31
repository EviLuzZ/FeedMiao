import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { inflateSync } from 'node:zlib';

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

test('light and dark splash and launcher use same approved cat with transparent adaptive padding', () => {
  for (const [dir, background] of [['drawable','#F6F5F9'],['drawable-night','#120D18']]) {
    for(const [name,size] of [['launcher',432],['splash',1152]]) {
      const xml = read(res + dir + '/feedmiao_' + name + '_mark.xml');
      assert.match(xml,new RegExp('@drawable/feedmiao_'+name+'_art'));
      const {size:width,pixels}=pngPixels(readFileSync(new URL('../'+res+dir+'-xxxhdpi/feedmiao_'+name+'_art.png',import.meta.url)));
      assert.equal(width,size); assert.equal(pixels[3],0);
      let minX=size,maxX=0,minY=size,maxY=0;
      for(let i=3;i<pixels.length;i+=4) if(pixels[i]>127){const x=(i-3)/4%size,y=Math.floor((i-3)/4/size); minX=Math.min(minX,x); maxX=Math.max(maxX,x); minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
      assert.ok(maxX-minX>size*.40 && maxX-minX<size*.55);
      assert.ok(Math.abs((minX+maxX)/2-size/2)<size*.02);
      assert.ok(Math.abs((minY+maxY)/2-size/2)<size*.02);
    }
    assert.match(read(res+(dir==='drawable-night'?'values-night':'values')+'/splash.xml'),new RegExp('name="splash_background">'+background));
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

// Decode the checked-in RGBA8 launcher PNGs, measuring the logo against its
// nominal background. This guards optical centering independently of density.
function pngPixels(png) {
  const size = png.readUInt32BE(16);
  assert.equal(png.readUInt32BE(20), size);
  assert.equal(png[24], 8);
  assert.equal(png[25], 6);
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      chunks.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  const bytes = inflateSync(Buffer.concat(chunks));
  const stride = size * 4;
  const pixels = Buffer.alloc(size * stride);
  function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p-a), pb = Math.abs(p-b), pc = Math.abs(p-c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }
  for (let y = 0; y < size; y++) {
    const filter = bytes[y * (stride+1)];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= 4 ? pixels[i-4] : 0;
      const b = y ? pixels[i-stride] : 0;
      const c = y && x >= 4 ? pixels[i-stride-4] : 0;
      const prediction = [0, a, b, Math.floor((a+b)/2), paeth(a,b,c)][filter];
      assert.notEqual(prediction, undefined);
      pixels[i] = (bytes[y*(stride+1)+x+1] + prediction) & 255;
    }
  }
  return { size, pixels };
}

test('launcher artwork remains optically centered, clear of adaptive masks, at all densities', () => {
  for (const [qualifier, bg] of [['', [248,246,250]], ['-night', [21,13,25]]]) {
    for (const [density, size] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
      for (const name of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground']) {
        const png = readFileSync(new URL('../' + res + 'mipmap' + qualifier + '-' + density + '/' + name + '.png', import.meta.url));
        assert.equal(png.subarray(1, 4).toString(), 'PNG');
        const {size: width, pixels} = pngPixels(png);
        const adaptive = name === 'ic_launcher_foreground';
        assert.equal(width, adaptive ? size * 9/4 : size);
        let sum = 0, cx = 0, cy = 0, radius = 0;
        for (let i=0; i<pixels.length; i+=4) {
          if (pixels[i+3] < 250) continue; // ignore transparent circular corners
          const w = Math.hypot(pixels[i]-bg[0], pixels[i+1]-bg[1], pixels[i+2]-bg[2]);
          if (w < 30) continue; // ignore background texture
          const x = (i/4%width + .5)/width, y = (Math.floor(i/4/width)+.5)/width;
          sum += w; cx += w*x; cy += w*y;
          radius = Math.max(radius, Math.hypot(x-.5,y-.5));
        }
        assert.ok(sum > 0);
        const label = qualifier + ' ' + density + ' ' + name;
        assert.ok(Math.abs(cx/sum-.5) < .035, 'horizontal center: ' + label);
        assert.ok(Math.abs(cy/sum-.5) < .035, 'vertical center: ' + label);
        // 66dp safe circle on the 108dp adaptive canvas, with half a pixel of
        // rounding allowance for antialiasing at small densities.
        if (adaptive) assert.ok(radius <= 33/108 + 1/width, 'safe zone: ' + label);
      }
    }
  }
});
