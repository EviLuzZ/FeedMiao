import type {Article} from '../types/feed.ts';
import {canReadPublisherText} from './publisherReaderPolicy.ts';
import {nativeServices} from './nativeServices.ts';

type NativePublisherOpener=(options:{url:string;inAppOnly:true})=>Promise<void>;
/** A single tap opens the original publisher page in a browser-owned Android
 * Custom Tab, not in FeedMiao's privileged WebView. Licensed supplied text
 * still opens in the clean, local reader. No fetching or extracting pages. */
export function publisherDirectUrl(article:Article,isRss:boolean,authorized=canReadPublisherText(article)):string|null {
 if(!isRss)return null;
 const supplied=(article.paragraphs?.some(p=>p.trim())??false)||(article.blocks?.some(b=>b.type!=='image')??false)||!!article.excerpt?.trim();
 if(authorized&&supplied)return null;
 try{
  if(typeof article.link!=='string'||article.link.length>4096)return null;
  const url=new URL(article.link);
  if(!['https:','http:'].includes(url.protocol)||!url.hostname||url.username||url.password)return null;
  return url.href;
 }catch{return null;}
}
export function openPublisherFromFeed(article:Article,isRss:boolean,opener?:NativePublisherOpener):Promise<boolean>|null{
 const url=publisherDirectUrl(article,isRss);
 if(!url)return null;
 try{
  const service=nativeServices();
  const open=opener??(service?.openPublisherPage?((options:{url:string;inAppOnly:true})=>service.openPublisherPage(options)):undefined);
  if(!open)return null;
  // No new browser window or retry on failure; caller displays the existing drawer.
  return Promise.resolve(open({url,inAppOnly:true})).then(()=>true,()=>false);
 }catch{return Promise.resolve(false);}
}
