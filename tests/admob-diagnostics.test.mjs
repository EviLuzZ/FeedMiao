import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('AdMob test preserves consent gate and exposes coded diagnostics',()=>{
 const java=readFileSync('android/app/src/main/java/app/sfoglia/rss/FeedMiaoAdsPlugin.java','utf8');
 const js=readFileSync('src/components/AdMobSlot.tsx','utf8');
 assert.match(java,/completeConsent\(call,info,error.getErrorCode\(\)\)/);
 assert.match(java,/!info.canRequestAds\(\)/);
 assert.match(java,/result\(call,"loaded",false,"admob",error.getCode\(\)\)/);
 assert.match(java,/ca-app-pub-3940256099942544\/2247696110/);
 assert.match(js,/Verifica annuncio di test/);
 assert.match(js,/placement="test"/);
 assert.match(js,/attempt>=3/);
 assert.match(js,/retryable=r.stage==='busy'/);
 assert.match(js,/window.clearTimeout\(retryTimer\)/);
});
