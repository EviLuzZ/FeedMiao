import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isStableGitHubApkUrl, checkGitHubUpdate, getCachedUpdateCheck } from '../src/lib/appUpdater.ts';
import { HTML_BUDGET, exceedsHtmlBudget, loadHtmlSafe } from '../src/lib/serverHtmlBudget.ts';
const repo = 'EviLuzZ/FeedMiao';
const apk = 'https://github.com/EviLuzZ/FeedMiao/releases/download/v2.1.7/FeedMiao-v2.1.7.apk';
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
test('updater allows a stable repository release asset only, not arbitrary GitHub content',()=>{
  assert.equal(isStableGitHubApkUrl(apk, repo, 'v2.1.7', 'FeedMiao-v2.1.7.apk'),true);
  for(const url of [apk.replace('https:', 'http:'), apk.replace('github.com','raw.githubusercontent.com'), apk.replace('github.com','github.com.evil.test'), apk.replace('releases/download','blob'), apk.replace('v2.1.7/','v2.1.7-beta/'), apk+'?x=1', apk+'#fragment', apk.replace('github.com','user@github.com')]) assert.equal(isStableGitHubApkUrl(url), false, url);
  assert.equal(isStableGitHubApkUrl(apk,'other/repo'), false);
  assert.equal(isStableGitHubApkUrl(apk,repo,'v2.1.8'),false);
  assert.equal(isStableGitHubApkUrl(apk,repo,'v2.1.7','other.apk'),false);
});
test('release selection drops APK assets from another repo, tag, or inconsistent filename', async()=>{
  const original=globalThis.fetch;
  const bad={tag_name:'v2.1.7',assets:[{name:'FeedMiao-v2.1.7.apk',browser_download_url:apk.replace('EviLuzZ/FeedMiao','other/repo')}]};
  const results=[bad,[bad]];
  globalThis.fetch=async()=>new Response(JSON.stringify(results.shift()));
  try { assert.equal((await checkGitHubUpdate(repo)).status,'no-releases'); } finally { globalThis.fetch=original; }
});
test('cached update cannot point outside the expected repository',()=>{
  globalThis.window={localStorage:{getItem:()=>JSON.stringify({repo,checkedAt:new Date().toISOString(),release:{tagName:'v2.1.7',version:'2.1.7',apkUrl:apk.replace('EviLuzZ/FeedMiao','other/repo'),apkName:'FeedMiao-v2.1.7.apk'}})}};
  try { assert.equal(getCachedUpdateCheck(repo),null); } finally { delete globalThis.window; }
});
test('normal RSS article / Telegram / Amazon HTML retains selector behavior',()=>{
  const html='<article><h1>Titolo</h1><p>Articolo</p></article><div class="tgme_widget_message"><a href="/test">Telegram</a></div><div id="price"><span class="a-price-whole">12</span></div>';
  const $=loadHtmlSafe(html);
  assert.equal($('article h1').text(),'Titolo');
  assert.equal($('.tgme_widget_message').find('a').attr('href'),'/test');
  assert.equal($('#price').find('.a-price-whole').text(),'12');
});
test('HTML budget rejects too-large, too-deep and too-wide trees before complex selectors',()=>{
  assert.equal(exceedsHtmlBudget('x'.repeat(HTML_BUDGET.chars+1)),true);
  assert.equal(exceedsHtmlBudget('<div>'.repeat(HTML_BUDGET.depth+1)),true);
  assert.equal(exceedsHtmlBudget('<br>'.repeat(HTML_BUDGET.tags+1)),true);
  assert.equal(loadHtmlSafe('<div>'+ '<i>x</i>'.repeat(HTML_BUDGET.siblings+1)+'</div>')('i').length,0);
  assert.equal(loadHtmlSafe('<div>'.repeat(HTML_BUDGET.depth+1)+'x')('div').length,0);
});
test('publishing is gated, no debug signing fallback, release build and provider are restricted',()=>{
  const workflow=read('.github/workflows/build-apk.yml');
  assert.doesNotMatch(workflow,/debug\.keystore|assembleDebug|build_mode=debug/);
  assert.match(workflow,/\(github\.event_name == 'push' \|\| \(github\.event_name == 'workflow_dispatch' && inputs\.publish\)\) && steps\.signing\.outputs\.has_signing == 'true' && steps\.upgrade_compatibility\.outcome == 'success'/);
  assert.match(workflow,/application-debuggable/);
  assert.match(read('android/app/build.gradle'),/release \{\s*debuggable false/);
  const paths=read('android/app/src/main/res/xml/file_paths.xml');
  assert.doesNotMatch(paths,/external-path|path="\."/);
  assert.match(paths,/path="updates\/"/);
  assert.match(paths,/path="exports\/"/);
  const main=read("android/app/src/main/java/app/sfoglia/rss/MainActivity.java");
  assert.match(main,/File\[\] exportDirs = \{ appCtx.getCacheDir\(\), new File\(appCtx.getCacheDir\(\), "exports"\) \}/);
});

test('owner-approved signing baseline is exact, explicit and limited to v2.1.6',()=>{
  const workflow=read('.github/workflows/build-apk.yml');
  const verifier=read('scripts/VerifyApkUpgrade.java');
  assert.match(workflow,/signing_transition:[\s\S]*?default: false/);
  assert.match(workflow,/\[\[ "\$TAG" == "v2\.1\.6" && "\$PREVIOUS_TAG" == "v2\.1\.5" \]\]/);
  assert.match(workflow,/\[\[ "\$PUBLISH_REQUESTED" == "true" && "\$BASELINE_APPROVED" != "true" \]\]/);
  assert.match(verifier,/previous\.equals\(Set\.of\("5d8e3fa572c775d9fa333c241156442a23ddef8d10ac0263872eb06bcfca55ee"\)\)/);
  assert.match(verifier,/candidate\.equals\(Set\.of\("cf339970fc4eb673e4450706e730deee18c5dcc9cf4f3a30b59fc132be1927e5"\)\)/);
  assert.match(verifier,/else if \(!previous\.equals\(candidate\)\)/);
  assert.match(workflow,/NON è un aggiornamento diretto/);
});
