import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CARDS,ODDS,RARITIES,blankChest,availableChests,openChest,craft,recycle,levelReward,normalizeChest,chestStorageKey,grantCosmeticFrame} from '../src/lib/miaoChest.ts';
import {CARD_ATLAS_SIZE,CARD_CROPS,cardArtwork} from '../src/lib/miaoCardArt.ts';

test('ten card windows exactly match original atlas, without neighbouring cards or gutters',()=>{
 assert.equal(CARD_CROPS.length,10);
 for(const [i,c] of CARD_CROPS.entries()){
   assert.ok(c.x>=0&&c.y>=0&&c.x+c.width<=CARD_ATLAS_SIZE.width&&c.y+c.height<=CARD_ATLAS_SIZE.height);
   const css=cardArtwork(i+1),[sx,sy]=css.backgroundSize.split(' ').map(parseFloat),[px,py]=css.backgroundPosition.split(' ').map(parseFloat);
   assert.ok(Math.abs((sx/100-1)*px/100*c.width-c.x)<.001);
   assert.ok(Math.abs((sy/100-1)*py/100*c.height-c.y)<.001);
   assert.ok(Math.abs(c.width/c.height-.6)<.005);
   if(i%5!==4)assert.ok(c.x+c.width<CARD_CROPS[i+1].x);
 }
 assert.ok(CARD_CROPS[0].y+CARD_CROPS[0].height<CARD_CROPS[5].y);
});
test('free chests are idempotent and available once per UTC day, level and completed quest group',()=>{
 const day='2027-01-01',claims=['d-articles:'+day,'d-extra:'+day,'d-diverse:'+day,'d-extra:'+day];
 let s=blankChest();
 assert.equal(availableChests(s,2,claims,day).length,3);
 s=openChest(s,'daily:'+day,'common',()=>0);
 assert.equal(s.counts[1],1);
 assert.equal(openChest(s,'daily:'+day,'common',()=>0),s);
 assert.ok(!availableChests(s,2,claims,day).some(r=>r.id==='daily:'+day));
 assert.ok(availableChests(s,2,claims,'2027-01-02').some(r=>r.id==='daily:2027-01-02'));
 assert.equal(availableChests(blankChest(),100,[],day).length,100);
 assert.deepEqual([levelReward(5),levelReward(10),levelReward(25)],['rare','epic','legendary']);
 for(const r of RARITIES)assert.equal(ODDS[r].reduce((a,b)=>a+b,0),100);
});
test('recycling protects last card; craft consumes fragments and creates only missing cards',()=>{
 let s=openChest(blankChest(),'daily:2027-01-01','common',()=>0);
 assert.equal(recycle(s,1),s);
 s=openChest(s,'daily:2027-01-02','common',()=>0);
 s=recycle(s,1);assert.equal(s.counts[1],1);assert.equal(s.fragments,1);
 s=craft({...s,fragments:5},'common',()=>0);assert.equal(s.counts[2],1);assert.equal(s.fragments,0);
 assert.equal(craft(s,'common'),s);
 assert.deepEqual(normalizeChest(s),s);
});
test('local albums are scoped, malformed payloads sanitized and simulation ignored',()=>{
 assert.notEqual(chestStorageKey('guest'),chestStorageKey('account_A'));
 assert.notEqual(chestStorageKey('account_A'),chestStorageKey('account_B'));
 const s=normalizeChest({counts:{1:2,2:-5,3:.5,999:4},opened:{bad:[1],'daily:2027-01-01':[4],'daily:2027-01-02':[999]},fragments:-1,crafts:[1,999],supporter:true,supporterMonths:['2027-01']});
 assert.deepEqual(s,{counts:{1:2},opened:{'daily:2027-01-01':[4]},fragments:0,crafts:[1]});
 assert.equal(availableChests(s,1,[],'2027-01-01').length,0);
 assert.equal(CARDS.length,10);
 assert.equal(grantCosmeticFrame(s,false),s);
 assert.equal(grantCosmeticFrame(s,true).cosmeticFrame,true);
});
test('stable integration keeps RSS, package, no Amazon or reader ads and only demo reward',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/components/MiaoQuestView.tsx'),/MiaoChest key=\{quest.scope\}/);
 assert.doesNotMatch(read('src/components/MiaoChest.tsx'),/MiaoSupporter|Simula Supporter|0,99/);
 assert.doesNotMatch(read('src/components/ReaderDrawer.tsx'),/AdMobSlot/);
 assert.doesNotMatch(read('src/App.tsx'),/fetchAmazonProduct|checkAmazonAll|refreshAllAmazonProducts/);
 assert.match(read('android/app/build.gradle'),/applicationId "app\.sfoglia\.rss"/);
 assert.match(read('android/app/src/main/java/app/sfoglia/rss/FeedMiaoAdsPlugin.java'),/ca-app-pub-3940256099942544\/5224354917/);
 assert.match(read('src/components/AdMobSlot.tsx'),/result.earned===true&&enabled\(\)/);
});

test('shop exchanges only earned fragments, delivers correct rarity quantities and persists purchased chests',async()=>{
 const {purchaseChest,CHEST_COST,QUANTITY}=await import('../src/lib/miaoChest.ts');
 const initial={...blankChest(),fragments:1000};
 let s=initial;
 for(const rarity of RARITIES){
  const before=s, bought=purchaseChest(before,rarity,()=>0);
  assert.notEqual(bought,before);
  assert.equal(bought.fragments,before.fragments-CHEST_COST[rarity]);
  const ids=Object.keys(bought.opened).filter(k=>!Object.hasOwn(before.opened,k));
  assert.equal(ids.length,1);assert.match(ids[0],/^shop:[1-9]\d*$/);
  assert.equal(bought.opened[ids[0]].length,QUANTITY[rarity]);
  assert.deepEqual(normalizeChest(bought),bought);
  s=bought;
 }
 assert.equal(initial.fragments,1000);assert.deepEqual(initial.opened,{});
 const empty=blankChest();assert.equal(purchaseChest(empty,'common'),empty);assert.equal(purchaseChest(s,'invalid'),s);
});
