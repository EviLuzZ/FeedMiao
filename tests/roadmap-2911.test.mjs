import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {alertCategory} from '../src/lib/notifications.ts';
import {weatherMascot} from '../src/lib/miaoWeather.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('MiaoMeteo uses the same nine WMO variants with lightweight WebP assets',()=>{
 for(const [code,day,wind,id] of [[0,true,0,'sun'],[2,true,0,'partly'],[3,true,0,'cloudy'],[61,true,0,'rain'],[95,false,40,'thunder'],[73,true,0,'snow'],[0,false,0,'night'],[45,true,0,'fog'],[0,true,40,'wind']]){
  assert.equal(weatherMascot(code,day,wind).id,id);
  const bytes=readFileSync(new URL('../public/miaometeo/'+id+'.webp',import.meta.url));assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<12000);assert.equal(bytes.toString('ascii',12,16),'VP8X');assert.ok(bytes[20]&0x10,'transparent alpha channel');assert.equal(bytes.readUIntLE(24,3)+1,192,'consistent icon width');assert.equal(bytes.readUIntLE(27,3)+1,192,'consistent icon height');
 }
});
test('notification categories cover native legacy links and explicit origins without confusing Amazon article links with tracked prices',()=>{
 const base={link:'https://example.test/article',category:'News'};
 assert.equal(alertCategory(base),'feed');
 assert.equal(alertCategory({...base,link:'https://amazon.it/dp/123'}),'feed');
 assert.equal(alertCategory({...base,kind:'amazon_price'}),'amazon');
 assert.equal(alertCategory({...base,link:'https://t.me/channel/12'}),'telegram');
 assert.equal(alertCategory({...base,link:'https://t.me.example.test/channel/12'}),'feed');
 assert.equal(alertCategory({...base,platform:'telegram'}),'telegram');
 assert.equal(alertCategory({...base,category:'Telegram'}),'telegram');
});
test('main shell uses combined history, expandable source selector and safe floating nav',()=>{
 assert.match(read('src/App.tsx'),/history=\{notificationHistory\}/);
 assert.match(read('src/components/UnifiedFeedView.tsx'),/onChange=\{selectPicker\} compact/);
 assert.match(read('src/components/SectionControls.tsx'),/aria-label="Cerca categoria o fonte"/);
 assert.match(read('src/components/BottomNavV2.tsx'),/fm-floating-nav/);
 assert.match(read('src/index.css'),/\.fm-floating-nav \{ padding-bottom:calc\(10px \+ env\(safe-area-inset-bottom,0px\)/);
});
