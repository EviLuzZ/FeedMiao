import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('migration preview sheds installer permission and native entry points reject non-production builds',()=>{
  const gradle=read('android/app/build.gradle');
  assert.match(gradle,/sourceSets\.release\.manifest\.srcFile 'src\/migrationPreview\/AndroidManifest.xml'/);
  const overlay=read('android/app/src/migrationPreview/AndroidManifest.xml');
  assert.match(overlay,/android:name="android.permission.REQUEST_INSTALL_PACKAGES" tools:node="remove"/);
  // Stable release must keep the requested in-app update functionality.
  assert.match(read('android/app/src/main/AndroidManifest.xml'),/android.permission.REQUEST_INSTALL_PACKAGES/);
  const java=read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java');
  assert.match(java,/private boolean isInAppInstallerEnabled\(\)[\s\S]*?"app.sfoglia.rss".equals\(getPackageName\(\)\)[\s\S]*?FLAG_DEBUGGABLE/);
  assert.match(java,/public void downloadAndInstallApk\([\s\S]*?if \(!isInAppInstallerEnabled\(\)\)/);
  assert.match(java,/public String installCachedApk\([^)]*\) \{\s*if \(!isInAppInstallerEnabled\(\)\)/);
  assert.match(java,/private boolean launchApkInstaller\([^)]*\) \{\s*if \(!isInAppInstallerEnabled\(\)\)/);
  assert.match(read('.github/workflows/migration-preview.yml'),/dump permissions[\s\S]*?REQUEST_INSTALL_PACKAGES/);
});

test('Amazon verification returns compact product fields only, not the full page or cookies over HTTP',()=>{
  const java=read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java');
  assert.doesNotMatch(java,/document\.documentElement\.outerHTML|compactHtml\+h\.slice/);
  assert.match(java,/JSON\.stringify\(\{state:'solved',html:compactHtml\}\)/);
  for(const field of ['productTitle','landingImage','priceToPay','basisPrice','availability'])assert.ok(java.includes(field),field);
  assert.match(java,/String amzCookies = "https".equalsIgnoreCase\(currentUrl.getProtocol\(\)\)/);
  assert.match(java,/loaded\.getUserInfo\(\) != null/);
  assert.match(java,/!loadedUrl.equals\(view.getUrl\(\)\)/);
});
