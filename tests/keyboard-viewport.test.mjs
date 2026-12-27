import test from 'node:test';
import assert from 'node:assert/strict';
import { updateKeyboardViewport } from '../src/lib/keyboardViewport.ts';

const sample = { layoutHeight: 800, visualHeight: 800, scale: 1, editing: false, mobile: true, orientation: 'portrait' };
const initial = () => updateKeyboardViewport(null, sample);
test('native layout resize hides nav and restores it when the keyboard closes even with focus retained', () => {
  const opened = updateKeyboardViewport(initial(), {...sample, editing: true, layoutHeight: 470, visualHeight: 470});
  assert.equal(opened.visible,true);
  assert.equal(opened.baseline,800);
  const closed = updateKeyboardViewport(opened,{...sample,editing:true});
  assert.equal(closed.visible,false);
});
test('visual viewport-only resize is detected without shrinking layout twice', () => {
  const opened = updateKeyboardViewport(initial(), {...sample, editing:true, visualHeight:480});
  assert.equal(opened.visible,true);
  assert.equal(updateKeyboardViewport(opened,{...sample,visualHeight:480}).visible,true);
  assert.equal(updateKeyboardViewport(opened,sample).visible,false);
});
test('normal focus, minor browser chrome changes, pinch zoom and desktop window resize do not hide nav',()=>{
  assert.equal(updateKeyboardViewport(initial(),{...sample,editing:true}).visible,false);
  assert.equal(updateKeyboardViewport(initial(),{...sample,editing:true,visualHeight:750}).visible,false);
  assert.equal(updateKeyboardViewport(initial(),{...sample,editing:true,visualHeight:400,scale:2}).visible,false);
  assert.equal(updateKeyboardViewport(initial(),{...sample,editing:true,mobile:false,layoutHeight:450,visualHeight:450}).visible,false);
});
test('orientation change resets baseline rather than mistaking landscape for keyboard',()=>{
  const changed=updateKeyboardViewport(initial(),{...sample,orientation:'landscape',layoutHeight:390,visualHeight:390,editing:true});
  assert.equal(changed.visible,false);
  assert.equal(changed.baseline,390);
});

test('Android delegates keyboard and system-bar insets to Capacitor SystemBars', async () => {
  const { readFile } = await import('node:fs/promises');
  const config = JSON.parse(await readFile(new URL('../capacitor.config.json', import.meta.url), 'utf8'));
  const manifest = await readFile(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  const activity = await readFile(new URL('../android/app/src/main/java/app/sfoglia/rss/MainActivity.java', import.meta.url), 'utf8');
  assert.equal(config.plugins.SystemBars.insetsHandling, 'native');
  assert.match(manifest, /android:windowSoftInputMode="adjustResize"/);
  assert.doesNotMatch(activity, /applySystemBarInsets\s*\(/);
});
