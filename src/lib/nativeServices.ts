interface NativeServices {
  getAppCheckToken():Promise<{token:string;expireTimeMillis:number}>;
  openPublisherPage(options:{url:string;inAppOnly?:boolean}):Promise<void>;
  pickBooksFolder():Promise<{selected:boolean;changed?:boolean}>;
  listBooksFolder():Promise<{configured:boolean;files:Array<{id:string;name:string;collection:string;size:number;modified:number}>;truncated:boolean}>;
  readBooksFolderFile(options:{id:string}):Promise<{base64:string}>;
  forgetBooksFolder():Promise<void>;
  openYouTube(options:{url:string}):Promise<void>;
  saveExport(options:{filename:string;content:string;mime:string}):Promise<{saved:boolean}>;
  weatherSearch(options:{query:string}): Promise<{places:Array<{name:string;latitude:number;longitude:number}>}>;
  weatherLocation(): Promise<{latitude:number;longitude:number;city:string}>;
  googleCredential(): Promise<{idToken:string}>;
  getLocalCrashLog():Promise<{entries:unknown[]}>;
  clearLocalCrashLog():Promise<void>;
  setCrashConsent(options:{enabled:boolean}): Promise<void>;
  recordTechnicalError(options:{category:string}): Promise<void>;
}
type NativeWindow = Window & {SfogliaNative?:unknown;Capacitor?:{getPlatform?:()=>string;isPluginAvailable?:(name:string)=>boolean;Plugins?:{FeedMiaoServices?:NativeServices}}};
export function isNativeAndroid():boolean {
  if(typeof window==='undefined')return false;
  const w=window as NativeWindow;
  return w.Capacitor?.getPlatform?.()==='android'||!!w.SfogliaNative;
}
export function nativeServices():NativeServices|undefined {
  if(!isNativeAndroid()||typeof window==='undefined')return undefined;
  const c=(window as NativeWindow).Capacitor;
  if (!c?.isPluginAvailable?.('FeedMiaoServices')) return undefined;
  return c.Plugins?.FeedMiaoServices;
}
