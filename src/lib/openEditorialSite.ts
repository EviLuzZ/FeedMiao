import {isEditorialReferenceUrl} from './editorialRegistry.ts';
export function openEditorialSite(url:string):boolean{
 if(typeof window==='undefined'||!isEditorialReferenceUrl(url))return false;
 const native=(window as unknown as {SfogliaNative?:{openEditorialBrowser?:(url:string)=>boolean}}).SfogliaNative;
 try {if(native?.openEditorialBrowser?.(url))return true;}catch{/* browser fallback */}
 window.open(url,'_blank','noopener,noreferrer');
 return true;
}
