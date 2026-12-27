import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_VERSION } from '../src/lib/appInfo.ts';
import { checkGitHubUpdate, getCachedUpdateCheck } from '../src/lib/appUpdater.ts';
import { isWithinQuietHours } from '../src/lib/dashboardPrefs.ts';

const repo = 'EviLuzZ/FeedMiao';
const asset = (version, extension = 'apk') => ({
  name: `FeedMiao-v${version}.${extension}`,
  browser_download_url: `https://github.com/${repo}/releases/download/v${version}/FeedMiao-v${version}.${extension}`,
});
const release = (version, extra = {}) => ({ tag_name: 'v' + version, assets: [asset(version)], ...extra });
const response = (data, status = 200) => new Response(JSON.stringify(data), {status});
async function withMockFetch(responses, run) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    assert.ok(responses.length, 'Unexpected request');
    return responses.shift();
  };
  try { await run(); assert.equal(responses.length, 0); } finally { globalThis.fetch = original; }
}
test('updater accepts a stable APK', async () => {
  const [major, minor, patch] = APP_VERSION.split('.').map(Number);
  const nextVersion = [major, minor, patch + 1].join('.');
  await withMockFetch([response(release(nextVersion))], async () => {
    const result = await checkGitHubUpdate(repo);
    assert.equal(result.status, 'update-available');
    assert.equal(result.release.version, nextVersion);
  });
});
test('updater ignores Windows-only, drafts and beta releases; selects latest stable APK', async () => {
  const windowsOnly = release('2.1.0', { assets: [asset('2.1.0','exe')] });
  const releases = [windowsOnly, release('3.0.0-beta.1', {prerelease:true}), release('3.0.0', {draft:true}), release('2.0.0'), release('2.0.1')];
  await withMockFetch([response(windowsOnly),response(releases)], async () => {
    const result = await checkGitHubUpdate(repo);
    assert.equal(result.status,'up-to-date');
    assert.equal(result.release.version,'2.0.1');
  });
});
test('updater does not expose a beta APK when there is no stable release', async () => {
  await withMockFetch([response({},404),response([release('3.0.0-beta.1',{prerelease:true})])], async () => {
    assert.equal((await checkGitHubUpdate(repo)).status,'no-releases');
  });
});
test('updater discards cached Windows-only release from older app', () => {
  const data = {repo,checkedAt:new Date().toISOString(),release:{tagName:'v2.1.0',version:'2.1.0',apkUrl:null}};
  globalThis.window={localStorage:{getItem:()=>JSON.stringify(data)}};
  try { assert.equal(getCachedUpdateCheck(repo),null); } finally { delete globalThis.window; }
});
test('quiet hours support midnight, exact end, daytime and invalid input', () => {
  const at = (hours, minutes) => new Date(2026,11,27,hours,minutes);
  assert.equal(isWithinQuietHours('22:30','07:30',at(22,30)),true);
  assert.equal(isWithinQuietHours('22:30','07:30',at(3,0)),true);
  assert.equal(isWithinQuietHours('22:30','07:30',at(7,30)),false);
  assert.equal(isWithinQuietHours('10:00','12:00',at(11,0)),true);
  assert.equal(isWithinQuietHours('25:00','12:00',at(11,0)),false);
});
