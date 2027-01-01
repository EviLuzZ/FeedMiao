import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canShowBetaAd,ORIGINAL_AD_PLACEMENTS} from '../src/lib/adPolicy.ts';
import {blankChest,grantCosmeticFrame,availableChests,toggleSupporter} from '../src/lib/miaoChest.ts';
test('only four reviewed original placements, none for supporter or empty screens',()=>{
 for(const p of ORIGINAL_AD_PLACEMENTS){assert.equal(canShowBetaAd(p,false,true),true);assert.equal(canShowBetaAd(p,true,true),false);assert.equal(canShowBetaAd(p,false,false),false);}
 for(const p of ['feed','reader','telegram','youtube','weather'])assert.equal(canShowBetaAd(p,false,true),false);
});
test('reward requires completion and does not change daily chests or cards',()=>{
 const s=blankChest();assert.equal(grantCosmeticFrame(s,false),s);
 const next=grantCosmeticFrame(s,true);assert.equal(next.cosmeticFrame,true);assert.deepEqual(next.counts,s.counts);
 assert.deepEqual(availableChests(next,1,[],'2027-01-01'),availableChests(s,1,[],'2027-01-01'));
 assert.equal(grantCosmeticFrame(next,true),next);const supporter=toggleSupporter(s,true,'2027-01');assert.equal(grantCosmeticFrame(supporter,true),supporter);
});
test('one slot per original page, no editorial slots or real ad IDs',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const [name,placement] of [['TodayView','today'],['MiaoQuestView','quest'],['MiaoChestBeta','cards'],['ReadingStatsView','statistics']])assert.equal(read('src/components/'+name+'.tsx').split('<AdMobSlot placement="'+placement+'"').length-1,1);
 for(const name of ['UnifiedFeedView','ReaderDrawer','TelegramView'])assert.doesNotMatch(read('src/components/'+name+'.tsx'),/<AdMobSlot/);
 const native=read('android/app/src/main/java/app/sfoglia/rss/FeedMiaoAdsPlugin.java');
 assert.match(native,/placement.matches\("today\|quest\|cards\|statistics"\)/);
 assert.match(native,/ca-app-pub-3940256099942544\/5224354917/);
 assert.match(native,/reward -> earned\[0\] = true/);
});
