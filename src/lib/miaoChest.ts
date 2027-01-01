export type Rarity='common'|'rare'|'epic'|'legendary';
export const RARITIES:readonly Rarity[]=['common','rare','epic','legendary'];
export const LABELS={common:'Comune',rare:'Rara',epic:'Epica',legendary:'Leggendaria'};
export const QUANTITY={common:1,rare:2,epic:3,legendary:5};
export const FRAGMENTS={common:1,rare:3,epic:8,legendary:20};
export const COST={common:5,rare:15,epic:40,legendary:100};
export const ODDS={common:[75,20,4.5,.5],rare:[50,35,13,2],epic:[30,40,25,5],legendary:[15,30,40,15]};
export const CARDS=['Neon','Pixel','Moka','Byte','Kira','Vanta','Nova','Onyx','Luna','Solaris'].map((name,i)=>({id:i+1,name,rarity:RARITIES[i<4?0:i<7?1:i<9?2:3]}));
export type ChestState={opened:Record<string,number[]>;crafts:number[];fragments:number;counts:Record<number,number>;supporter:boolean;supporterMonths:string[];cosmeticFrame?:boolean};
export const blankChest=():ChestState=>({opened:{},crafts:[],fragments:0,counts:{},supporter:false,supporterMonths:[]});
export function levelReward(level:number):Rarity{return level%25===0?'legendary':level%10===0?'epic':level%5===0?'rare':'common';}
export function rollCard(rarity:Rarity,random=Math.random){
 const roll=random()*100;let acc=0;let index=3;
 for(let i=0;i<4;i++){acc+=ODDS[rarity][i];if(roll<acc){index=i;break;}}
 const list=CARDS.filter(c=>c.rarity===RARITIES[index]);
 return list[Math.min(list.length-1,Math.floor(random()*list.length))].id;
}
export function openChest(s:ChestState,id:string,rarity:Rarity,random=Math.random):ChestState{
 if(Object.hasOwn(s.opened,id))return s;
 const cards=Array.from({length:QUANTITY[rarity]},()=>rollCard(rarity,random));
 const counts={...s.counts};for(const c of cards)counts[c]=(counts[c]||0)+1;
 return {...s,opened:{...s.opened,[id]:cards},counts};
}
export function recycle(s:ChestState,id:number):ChestState{
 const c=CARDS.find(c=>c.id===id);if(!c||(s.counts[id]||0)<2)return s;
 return {...s,counts:{...s.counts,[id]:s.counts[id]-1},fragments:s.fragments+FRAGMENTS[c.rarity]};
}
export function craft(s:ChestState,rarity:Rarity,random=Math.random):ChestState{
 const missing=CARDS.filter(c=>c.rarity===rarity&&!s.counts[c.id]);
 if(!missing.length||s.fragments<COST[rarity])return s;
 const c=missing[Math.min(missing.length-1,Math.floor(random()*missing.length))];
 return {...s,counts:{...s.counts,[c.id]:1},fragments:s.fragments-COST[rarity],crafts:[...s.crafts,c.id]};
}
export function availableChests(s:ChestState,level:number,claims:readonly string[],day:string){
 const rewards:{id:string;rarity:Rarity;label:string}[]=[{id:'daily:'+day,rarity:'common',label:'Forziere quotidiano'}];
 for(let n=2;n<=Math.min(100,level);n++)rewards.push({id:'level:'+n,rarity:levelReward(n),label:'Livello '+n});
 const groups=new Map<string,number>();
 for(const claim of new Set(claims)){const [name,period]=claim.split(':');if(!period||!/^([dwm])-/.test(name))continue;const key=name[0]+':'+period;groups.set(key,(groups.get(key)||0)+1);}
 for(const [key,count] of groups)if(count>=3)rewards.push({id:'quest:'+key,rarity:key[0]==='d'?'common':key[0]==='w'?'rare':'epic',label:'Premio sfide '+key.slice(2)});
 for(const month of s.supporterMonths)for(const [i,rarity] of (['rare','rare','epic','epic','legendary'] as const).entries())rewards.push({id:'support:'+month+':'+i,rarity,label:'MiaoSupporter · '+month});
 return rewards.filter(r=>!Object.hasOwn(s.opened,r.id));
}
export function toggleSupporter(s:ChestState,enabled:boolean,month:string):ChestState{
 return {...s,supporter:enabled,supporterMonths:enabled&&!s.supporterMonths.includes(month)?[...s.supporterMonths,month]:s.supporterMonths};
}

// The rewarded cosmetic is fixed, non-transferable and independent of all free chest grants.
export function grantCosmeticFrame(s:ChestState,earned:boolean):ChestState {return !earned||s.supporter||s.cosmeticFrame?s:{...s,cosmeticFrame:true};}
