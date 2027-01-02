import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CARDS,CARD_CATEGORIES,ODDS,RARITIES,blankChest,availableChests,openChest,recycle,levelReward,normalizeChest,chestStorageKey,grantCosmeticFrame,rollCard} from '../src/lib/miaoChest.ts';
import {CARD_ATLAS_SIZE,CARD_CROPS,cardArtwork} from '../src/lib/miaoCardArt.ts';

test('36 card windows match their three rarity-ordered atlases, without neighbouring artwork',()=>{
 assert.equal(CARD_CROPS.length,36);
 for(const [i,c] of CARD_CROPS.entries()){
   assert.ok(c.x>=0&&c.y>=0&&c.x+c.width<=CARD_ATLAS_SIZE.width&&c.y+c.height<=CARD_ATLAS_SIZE.height);
   const css=cardArtwork(i+1),[sx,sy]=css.backgroundSize.split(' ').map(parseFloat),[px,py]=css.backgroundPosition.split(' ').map(parseFloat);
   assert.equal(css.backgroundImage,'url('+c.atlas+')');
   assert.equal(c.atlas,`/miaocards/${CARDS[i].category==='cyberpunk'?'cyberpunk-preview':CARDS[i].category}.webp`);
   assert.ok(Math.abs((sx/100-1)*px/100*c.width-c.x)<.001);
   assert.ok(Math.abs((sy/100-1)*py/100*c.height-c.y)<.001);
   assert.ok(Math.abs(c.width/c.height-.5)<.012);
 }
 for(const category of CARD_CATEGORIES){
  const crops=CARDS.filter(c=>c.category===category.id).sort((a,b)=>a.number-b.number).map(c=>CARD_CROPS[c.id-1]);
  assert.equal(crops.length,12);
  for(let i=0;i<12;i++){
   if(i%4!==3)assert.ok(crops[i].x+crops[i].width<crops[i+1].x);
   if(i<8)assert.ok(crops[i].y+crops[i].height<crops[i+4].y);
  }
 }
});
test('new album preserves all 30 stored IDs and orders 36 printed numbers by rarity',()=>{
 assert.deepEqual(CARD_CATEGORIES.map(c=>c.id),['cyberpunk','aldila','magia']);
 assert.deepEqual(CARDS.slice(0,30).map(c=>c.name),['Neon','Pixel','Moka','Byte','Kira','Vanta','Nova','Onyx','Luna','Solaris','Vesper','Osso','Nebbia','Corvo','Lume','Cripta','Ombra','Mortis','Eclisse','Eterno','Sigil','Fiora','Rune','Misu','Flux','Prisma','Brace','Kaori','Tempo','Arcanum']);
 assert.deepEqual(CARDS.map(c=>c.number).sort((a,b)=>a-b),Array.from({length:36},(_,i)=>i+1));
 assert.equal(CARDS.find(c=>c.id===31).number,5);
 assert.deepEqual(CARDS.map(c=>c.id),Array.from({length:36},(_,i)=>i+1));
 for(const category of CARD_CATEGORIES){
  const cards=CARDS.filter(c=>c.category===category.id);
  assert.equal(cards.length,12);
  assert.deepEqual(cards.sort((a,b)=>a.number-b.number).map(c=>c.rarity),['common','common','common','common','common','rare','rare','rare','rare','epic','epic','legendary']);
  assert.deepEqual(RARITIES.map(r=>cards.filter(c=>c.rarity===r).length),[5,4,2,1]);
 }
 assert.equal(new Set(CARDS.map(c=>c.name)).size,36);
 const choose=(categoryRoll)=>{let n=0;return rollCard('common',()=>n++?categoryRoll:0);};
 assert.equal(choose(0),1);assert.equal(choose(.4),13);assert.equal(choose(.85),31);
 const old={...blankChest(),counts:{1:3,10:1},opened:{'daily:2027-01-01':[1]},crafts:[10],coins:7};
 assert.deepEqual(normalizeChest(old),old);
 const updated={...old,counts:{...old.counts,11:2,30:1},opened:{...old.opened,'shop:1':[11,30]},crafts:[10,30]};
 assert.deepEqual(normalizeChest(updated),updated);
 assert.equal(recycle(updated,11).counts[11],1);
});
test('dark launcher and UI logo use the same centered optical correction without changing light artwork',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const light=read('android/app/src/main/res/drawable/feedmiao_launcher_mark.xml');
 const dark=read('android/app/src/main/res/drawable-night/feedmiao_launcher_mark.xml');
 const insets=xml=>Array.from(xml.matchAll(/android:inset(?:Left|Right|Top|Bottom)="(-?\d+)%"/g),m=>Number(m[1]));
 assert.deepEqual(insets(light),[-5,-5,-5,-5]);
 assert.deepEqual(insets(dark),[-8,-8,-8,-8]);
 assert.ok(Math.abs((1.16/1.10)-1.055)<.001);
 assert.match(read('src/components/FeedMiaoLogo.tsx'),/logo-dark\.webp[^>]+dark:scale-\[1\.055\]/);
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
test('recycling protects last card and grants the agreed MiaoCoin values',()=>{
 let s=openChest(blankChest(),'daily:2027-01-01','common',()=>0);
 assert.equal(recycle(s,1),s);
 s=openChest(s,'daily:2027-01-02','common',()=>0);
 s=recycle(s,1);assert.equal(s.counts[1],1);assert.equal(s.coins,1);
 const values=[['common',1],['rare',2],['epic',5],['legendary',10]];
 for(const [rarity,value] of values){
  const id=CARDS.find(c=>c.rarity===rarity).id;
  const before={...blankChest(),counts:{[id]:2}};
  const after=recycle(before,id);
  assert.equal(after.coins,value);assert.equal(after.counts[id],1);
  assert.equal(recycle(after,id),after);
 }
 assert.deepEqual(normalizeChest(s),s);
});
test('local albums are scoped, malformed payloads sanitized and simulation ignored',()=>{
 assert.notEqual(chestStorageKey('guest'),chestStorageKey('account_A'));
 assert.notEqual(chestStorageKey('account_A'),chestStorageKey('account_B'));
 const s=normalizeChest({counts:{1:2,2:-5,3:.5,999:4},opened:{bad:[1],'daily:2027-01-01':[4],'daily:2027-01-02':[999]},coins:-1,crafts:[1,999],supporter:true,supporterMonths:['2027-01']});
 assert.deepEqual(s,{counts:{1:2},opened:{'daily:2027-01-01':[4]},coins:0,crafts:[1]});
 assert.equal(availableChests(s,1,[],'2027-01-01').length,0);
 assert.equal(CARDS.length,36);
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

test('shop exchanges only earned MiaoCoins, delivers correct rarity quantities and persists purchased chests',async()=>{
 const {purchaseChest,CHEST_COST,QUANTITY}=await import('../src/lib/miaoChest.ts');
 const initial={...blankChest(),coins:1000};
 let s=initial;
 for(const rarity of RARITIES){
  const before=s, bought=purchaseChest(before,rarity,()=>0);
  assert.notEqual(bought,before);
  assert.equal(bought.coins,before.coins-CHEST_COST[rarity]);
  const ids=Object.keys(bought.opened).filter(k=>!Object.hasOwn(before.opened,k));
  assert.equal(ids.length,1);assert.match(ids[0],/^shop:[1-9]\d*$/);
  assert.equal(bought.opened[ids[0]].length,QUANTITY[rarity]);
  assert.deepEqual(normalizeChest(bought),bought);
  s=bought;
 }
 assert.equal(initial.coins,1000);assert.deepEqual(initial.opened,{});
 const empty=blankChest();assert.equal(purchaseChest(empty,'common'),empty);assert.equal(purchaseChest(s,'invalid'),s);
});

test('legacy fragments migrate 1:1 without duplication or card loss; new chest prices are exact',async()=>{
 const {CHEST_COST,purchaseChest}=await import('../src/lib/miaoChest.ts');
 const legacy={fragments:175,counts:{1:2,30:1,36:1},opened:{'daily:2027-01-01':[1]},crafts:[30],cosmeticFrame:true};
 const migrated=normalizeChest(legacy);
 assert.equal(migrated.coins,175);assert.deepEqual(migrated.counts,legacy.counts);
 assert.deepEqual(migrated.opened,legacy.opened);assert.deepEqual(migrated.crafts,[30]);assert.equal(migrated.cosmeticFrame,true);
 assert.deepEqual(normalizeChest(migrated),migrated);
 assert.equal(normalizeChest({...legacy,coins:0}).coins,0);
 assert.deepEqual(CHEST_COST,{common:20,rare:50,epic:100,legendary:200});
 assert.equal(purchaseChest(migrated,'legendary'),migrated);
 assert.equal(purchaseChest(migrated,'rare',()=>0).coins,125);
});
