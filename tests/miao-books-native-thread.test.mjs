import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('MiaoBooks entry uses a UI-thread origin gate, not a raw worker-thread WebView call',()=>{
 const source=readFileSync('android/app/src/main/java/app/sfoglia/rss/FeedMiaoServicesPlugin.java','utf8');
 assert.match(source,/private boolean trustedLocalPage\(\)\s*\{[\s\S]*?WebViewThreadGate\.check\(Looper\.myLooper\(\) == Looper\.getMainLooper\(\),[\s\S]*?this::trustedLocalPageOnUi/);
 assert.match(source,/private boolean trustedLocalPageOnUi\(\)\s*\{\s*if \(Looper\.myLooper\(\) != Looper\.getMainLooper\(\)\) return false;[\s\S]*?getWebView\(\)\.getUrl\(\)/);
 assert.match(source,/return "https"\.equals\(uri\.getScheme\(\)\) && "localhost"\.equals\(uri\.getHost\(\)\) && uri\.getPort\(\) == -1/);
 assert.match(source,/public void listBooksFolder\(PluginCall call\)\s*\{\s*if\(!trustedLocalPage\(\)/);
 const preview=readFileSync('src/components/MiaoBooksPreview.tsx','utf8');
 assert.match(preview,/setTimeout\(\(\)=>\{if\(alive\.current\)void scanFolder\(\)\.catch/);
});
