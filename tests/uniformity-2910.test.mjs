import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('every approved section mascot has a local compressed asset and a common frame',()=>{
 const header=read('src/components/MainSectionHeader.tsx');
 for(const name of ['feed','seguiti','salvati','avvisi','opzioni','miaoquest']){
  const url=new URL('../public/miaoicons/'+name+'.webp',import.meta.url);
  assert.ok(existsSync(url));const b=readFileSync(url);assert.equal(b.toString('ascii',8,12),'WEBP');assert.ok(b.length<20000);
 }
 assert.match(header,/fm-miaoicon w-11 h-11/);
});
test('tabs, native-free source selectors and collections share the same design',()=>{
 for(const page of ['UnifiedFeedView','SourcesHubView']){
  const s=read('src/components/'+page+'.tsx');
  assert.match(s,/className=\{sectionTabsClass(?:\.replace\([^}]+\))?\}/);assert.match(s,/sectionTabClass\(/);
 }
 for(const page of ['UnifiedFeedView','SavedView','FollowedFilter']){
  const s=read('src/components/'+page+'.tsx');assert.match(s,/<SectionPicker/);assert.doesNotMatch(s,/<select\b/);
 }
 assert.match(read('src/components/SectionControls.tsx'),/aria-modal="true"/);
 assert.match(read('src/components/SavedView.tsx'),/useFeedDensity\(\)/);
});
test('onboarding has a single swipe practice before optional consent',()=>{
 const s=read('src/components/LaunchExperience.tsx');
 assert.match(s,/step===4&&<GestureOverview/);
 assert.match(s,/step===5&&<ContributionConsent/);
 const gesture=read('src/components/GestureTutorial.tsx');assert.match(gesture,/gestureActionForDirection\(direction,preferences.inverted\)/);
 const order=read('src/components/DashboardModuleOrder.tsx');assert.match(order,/onPointerDown/);assert.match(order,/moveDashboardSectionTo/);
});
