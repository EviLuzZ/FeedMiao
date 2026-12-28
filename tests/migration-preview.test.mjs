import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';

test('migration preview cannot check, download or install production updates', async()=>{
  const previous = process.env.VITE_MIGRATION_PREVIEW;
  process.env.VITE_MIGRATION_PREVIEW = 'true';
  let calls = 0;
  globalThis.window = { SfogliaNative: {
    downloadAndInstallApk:()=>{calls++;},
    installCachedApk:()=>{calls++;return '{"ok":true}';},
    openInstallPermissionSettings:()=>{calls++;return true;}
  }};
  const server = await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom'});
  try {
    const updater=await server.ssrLoadModule('/src/lib/appUpdater.ts');
    assert.equal(updater.shouldAutoCheckUpdates('EviLuzZ/FeedMiao'),false);
    assert.equal(updater.canInstallNativeUpdate(),false);
    assert.equal(updater.getCachedUpdateCheck(),null);
    assert.equal(updater.openNativeInstallPermissionSettings(),false);
    await assert.rejects(updater.checkGitHubUpdate('EviLuzZ/FeedMiao'),/disattivati/);
    assert.equal((await updater.downloadAndInstallNativeApk('https://github.com/EviLuzZ/FeedMiao/releases/download/v2.1.7/FeedMiao-v2.1.7.apk','FeedMiao-v2.1.7.apk')).ok,false);
    assert.equal(updater.installCachedNativeApk('FeedMiao-v2.1.7.apk').ok,false);
    assert.equal(calls,0);
  } finally {
    await server.close();
    if(previous===undefined)delete process.env.VITE_MIGRATION_PREVIEW;else process.env.VITE_MIGRATION_PREVIEW=previous;
    delete globalThis.window;
  }
});

test('migration rehearsal is isolated, release-signed and never auto-published',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const gradle=read('android/app/build.gradle');
  assert.match(gradle,/applicationId "app.sfoglia.rss"/);
  assert.match(gradle,/release \{\s*debuggable false[\s\S]*?project.hasProperty\("feedmiaoMigrationPreview"\)[\s\S]*?applicationIdSuffix "\.migration"/);
  const workflow=read('.github/workflows/migration-preview.yml');
  assert.match(workflow,/assembleRelease -PfeedmiaoMigrationPreview/);
  assert.match(workflow,/app\.sfoglia\.rss\.migration/);
  assert.match(workflow,/APKSIGNER.*verify/);
  assert.doesNotMatch(workflow,/gh release|contents: write|secrets\.ANDROID/);
});
