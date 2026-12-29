import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBugReportDraft, openFeedbackDraft, FEEDBACK_EMAIL } from '../src/lib/testerFeedback.ts';
import { saveUpdateChannel } from '../src/lib/updateChannel.ts';

test('bug email works without auth, has fixed recipient and minimal metadata, no attachment or cloud write', () => {
  const calls = [], storage = new Map();
  globalThis.window = {
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) },
    SfogliaNative: {
      getInstalledAppVersion: () => JSON.stringify({versionName:'2.8.1'}),
      getTesterDeviceInfo: () => JSON.stringify({manufacturer:'Samsung',model:'SM-S928B',androidVersion:'16',serial:'secret',account:'private@example.com',token:'secret-token'}),
      composeDiagnosticEmail: (...args) => { calls.push(args); return true; }
    }
  };
  try {
    for (const channel of ['stable','beta']) {
      assert.equal(saveUpdateChannel(channel), true);
      const draft = buildBugReportDraft('Grafica e tema','  Test & schermata  ');
      assert.equal(draft.recipient,FEEDBACK_EMAIL);
      assert.match(draft.subject,/Segnalazione bug · v2\.8\.1/);
      assert.match(draft.body,/Categoria: Grafica e tema/);
      assert.match(draft.body,/Dispositivo: Samsung SM-S928B/);
      assert.match(draft.body,/Android: 16/);
      assert.match(draft.body,new RegExp('Canale: '+(channel==='beta'?'Beta':'Stabile')));
      assert.match(draft.body,/Test & schermata$/);
      assert.doesNotMatch(draft.body,/secret|private@example|report tecnico|log/);
      assert.equal(openFeedbackDraft(draft,'',''),'native');
      assert.deepEqual(calls.at(-1),['','',FEEDBACK_EMAIL,draft.subject,draft.body]);
    }
    const draft = buildBugReportDraft('Altro','A'.repeat(2000));
    assert.equal(draft.body.split('Descrizione:\n')[1].length,1500);
    window.SfogliaNative.composeDiagnosticEmail = () => false;
    assert.equal(openFeedbackDraft(draft,'',''),'unavailable');
  } finally { delete globalThis.window; }
});

test('web fallback opens an encoded editable draft and never attaches logs', () => {
  globalThis.window = {location:{href:''},localStorage:{getItem:()=>null}};
  try {
    const draft=buildBugReportDraft('Altro','Riga uno & due? #');
    assert.doesNotMatch(draft.body,/Dispositivo:|Android:/);
    assert.equal(openFeedbackDraft(draft,'',''),'manual');
    const uri=new URL(window.location.href);
    assert.equal(uri.protocol,'mailto:');
    assert.equal(uri.pathname,FEEDBACK_EMAIL);
    assert.equal(uri.searchParams.get('body'),draft.body);
    assert.equal(uri.searchParams.get('subject'),draft.subject);
  } finally {delete globalThis.window;}
});

test('native text draft is restricted to email handlers; technical attachment retains safe validation',()=>{
  const native=readFileSync(new URL('../android/app/src/main/java/app/sfoglia/rss/MainActivity.java',import.meta.url),'utf8');
  const method=native.slice(native.indexOf('public boolean composeDiagnosticEmail'),native.indexOf('public boolean shareArticle'));
  assert.match(method,/Intent\.ACTION_SENDTO, Uri\.parse\("mailto:"/);
  assert.match(method,/draft\.resolveActivity\(getPackageManager\(\)\) == null/);
  assert.match(method,/feedmiao@gmail\.com/);
  assert.match(method,/report\.optInt\("schema", 0\) != 3/);
  const manifest=readFileSync(new URL('../android/app/src/main/AndroidManifest.xml',import.meta.url),'utf8');
  assert.match(manifest,/android\.intent\.action\.SENDTO[\s\S]*?android:scheme="mailto"/);
});
