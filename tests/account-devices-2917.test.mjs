import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('device registry is owner-only and bounded; no global auth token revocation claim',()=>{
 const rules=read('firestore.rules').split('match /sync/devices {')[1].split('match /sync/quest {')[0];
 assert.match(rules,/isVerifiedUser\(\).*isOwner\(userId\)/s);
 assert.match(rules,/isStringBounded\(incoming\(\).stateJson, 1, 60000\)/);
 assert.match(read('src/lib/cloudSync.ts'),/'quest', 'devices'/);
 assert.match(read('src/hooks/useAccountDevices.ts'),/onSnapshot/);
 assert.match(read('src/hooks/useAccountDevices.ts'),/runTransaction/);
 assert.match(read('src/hooks/useAccountDevices.ts'),/signOut\(auth\)/);
 assert.match(read('src/components/CloudSyncView.tsx'),/Non revoca il token di accesso Firebase/);
});
test('account and Today controls are visible and destructive account deletion is separated',()=>{
 const view=read('src/components/CloudSyncView.tsx');
 assert.match(view,/Cambia account/);assert.match(view,/Esci dall’account/);assert.match(view,/Operazioni irreversibili/);
 assert.match(read('src/components/TodayView.tsx'),/Aggiorna in evidenza/);
});
