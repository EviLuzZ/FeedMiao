import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {duplicatedReaderImageIndexes,nearlyIdenticalImages} from '../src/lib/readerImages.ts';
import {DEFAULT_NOTIFICATION_SETTINGS,effectiveSectionTags,sanitizeNotificationSettingsInput} from '../src/lib/notifications.ts';
test('reader matches size-encoded filenames, preserves unrelated photos',()=>{
 const blocks=[{type:'image',src:'https://example.test/a-640x360.jpg'},{type:'image',src:'https://example.test/b.jpg'}];
 assert.deepEqual([...duplicatedReaderImageIndexes(blocks,'https://example.test/a-1280x720.jpg')],[0]);
 assert.equal(nearlyIdenticalImages(new Uint8ClampedArray([40,90,120,255]),new Uint8ClampedArray([42,91,119,255])),true);
 assert.equal(nearlyIdenticalImages(new Uint8ClampedArray([40,90,120,255]),new Uint8ClampedArray([180,91,119,255])),false);
});
test('section tags isolate feed and Telegram and survive backup sanitization',()=>{
 const s={...DEFAULT_NOTIFICATION_SETTINGS,tags:['Apple'],feedTags:['APPLE','Samsung'],telegramGlobalTags:['Offerta']};
 assert.deepEqual(effectiveSectionTags(s,false),['APPLE','Samsung']);
 assert.deepEqual(effectiveSectionTags(s,true),['Apple','Offerta']);
 assert.deepEqual(effectiveSectionTags({...s,telegramPushEnabled:false},true),[]);
 assert.deepEqual(sanitizeNotificationSettingsInput(s).feedTags,['APPLE','Samsung']);
});
test('only one reader action bar and safe original links',()=>{
 const s=readFileSync(new URL('../src/components/ReaderDrawer.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(s,/data-reader-footer-actions|<span>Apri articolo<\/span>/);
 assert.match(s,/data-reader-toolbar/);
 assert.match(s,/validatedArticleLinks\(text,links\)/);
 assert.match(s,/rel="noopener noreferrer"/);
});
