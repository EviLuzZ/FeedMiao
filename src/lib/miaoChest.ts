/** Free local collection. Shop exchanges only earned, non-transferable MiaoCoins; no real-money purchases. */
export type Rarity='common'|'rare'|'epic'|'legendary';
export const RARITIES:readonly Rarity[]=['common','rare','epic','legendary'];
export const LABELS={common:'Comune',rare:'Rara',epic:'Epica',legendary:'Leggendaria'};
export const CHEST_COST={common:20,rare:50,epic:100,legendary:200};
export const QUANTITY={common:1,rare:2,epic:3,legendary:5};
export const COIN_VALUE={common:1,rare:2,epic:5,legendary:10};
export const ODDS={common:[75,20,4.5,.5],rare:[50,35,13,2],epic:[30,40,25,5],legendary:[15,30,40,15]};
// Permanent IDs: adding categories must never change previously owned cards.
export const CARD_CATEGORIES=[
 {id:'cyberpunk',label:'Cyberpunk',names:['Neon','Pixel','Moka','Byte','Circuit','Kira','Vanta','Nova','Hikari','Onyx','Luna','Solaris'],ids:[1,2,3,4,31,5,6,7,32,8,9,10]},
 {id:'aldila',label:"L'Aldilà",names:['Vesper','Osso','Nebbia','Corvo','Yurei','Lume','Cripta','Ombra','Kitsune','Mortis','Eclisse','Eterno'],ids:[11,12,13,14,33,15,16,17,34,18,19,20]},
 {id:'magia',label:'Magia',names:['Sigil','Fiora','Rune','Misu','Kumo','Flux','Prisma','Brace','Tsuki','Kaori','Tempo','Arcanum'],ids:[21,22,23,24,35,25,26,27,36,28,29,30]},
] as const;
export type CardCategory=(typeof CARD_CATEGORIES)[number]['id'];
// Stored ID is permanent. The printed collection number follows the rarity-ordered album.
export const CARDS=CARD_CATEGORIES.flatMap((category,group)=>category.names.map((name,i)=>({id:category.ids[i],number:group*12+i+1,name,category:category.id,rarity:RARITIES[i<5?0:i<9?1:i<11?2:3]}))).sort((a,b)=>a.id-b.id);
export type ChestState={opened:Record<string,number[]>;crafts:number[];coins:number;counts:Record<number,number>;cosmeticFrame?:boolean};
export const blankChest=():ChestState=>({opened:{},crafts:[],coins:0,counts:{}});
type Reward={id:string;rarity:Rarity;label:string};
const MAX_COUNT=100000,MAX_OPENED=20000;
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const cardId=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=CARDS.length;
export function normalizeChest(value:unknown):ChestState{
  const raw=object(value),s=blankChest();
  for(const [key,cards] of Object.entries(object(raw.opened)).slice(0,MAX_OPENED)){
    if(/^(?:daily:20\d\d-\d\d-\d\d|level:(?:[2-9]|[1-9]\d|100)|quest:[dwm]:20\d\d-\d\d(?:-\d\d)?|shop:[1-9]\d{0,8})$/.test(key)&&Array.isArray(cards)&&cards.length>0&&cards.length<=5&&cards.every(cardId))s.opened[key]=[...cards];
  }
  for(const c of CARDS){
    const n=object(raw.counts)[String(c.id)];
    if(typeof n==='number'&&Number.isSafeInteger(n)&&n>0)s.counts[c.id]=Math.min(n,MAX_COUNT);
  }
  s.crafts=Array.isArray(raw.crafts)?raw.crafts.filter(cardId).slice(0,MAX_COUNT):[];
  // Legacy balances are migrated once, 1:1. Prefer the canonical value even when zero.
  const balance=raw.coins??raw.fragments;
  if(typeof balance==='number'&&Number.isSafeInteger(balance)&&balance>=0)s.coins=Math.min(balance,MAX_COUNT);
  if(raw.cosmeticFrame===true)s.cosmeticFrame=true;
  return s;
}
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
 const counts={...s.counts};for(const c of cards)counts[c]=Math.min(MAX_COUNT,(counts[c]||0)+1);
 return {...s,opened:{...s.opened,[id]:cards},counts};
}
/** Atomically exchange coins and open exactly one chest. */
export function purchaseChest(s:ChestState,rarity:Rarity,random=Math.random):ChestState{
 if(!RARITIES.includes(rarity)||s.coins<CHEST_COST[rarity]||Object.keys(s.opened).length>=MAX_OPENED)return s;
 let index=1;
 for(const id of Object.keys(s.opened))if(id.startsWith('shop:'))index=Math.max(index,Number(id.slice(5))+1);
 if(!Number.isSafeInteger(index)||index>999999999)return s;
 const opened=openChest(s,'shop:'+index,rarity,random);
 return opened===s?s:{...opened,coins:s.coins-CHEST_COST[rarity]};
}
export function recycle(s:ChestState,id:number):ChestState{
 const c=CARDS.find(c=>c.id===id);if(!c||(s.counts[id]||0)<2||s.coins+COIN_VALUE[c.rarity]>MAX_COUNT)return s;
 return {...s,counts:{...s.counts,[id]:s.counts[id]-1},coins:s.coins+COIN_VALUE[c.rarity]};
}
export function availableChests(s:ChestState,level:number,claims:readonly string[],day:string){
 const rewards:Reward[]=[{id:'daily:'+day,rarity:'common',label:'Forziere quotidiano'}];
 for(let n=2;n<=Math.min(100,level);n++)rewards.push({id:'level:'+n,rarity:levelReward(n),label:'Livello '+n});
 const groups=new Map<string,number>();
 for(const claim of new Set(claims)){const [name,period]=claim.split(':');if(!period||!/^([dwm])-/.test(name))continue;const key=name[0]+':'+period;groups.set(key,(groups.get(key)||0)+1);}
 for(const [key,count] of groups)if(count>=3)rewards.push({id:'quest:'+key,rarity:key[0]==='d'?'common':key[0]==='w'?'rare':'epic',label:'Premio sfide '+key.slice(2)});
 return rewards.filter(r=>!Object.hasOwn(s.opened,r.id));
}
export function grantCosmeticFrame(s:ChestState,earned:boolean):ChestState {return !earned||s.cosmeticFrame?s:{...s,cosmeticFrame:true};}
export const chestStorageKey=(scope:string)=>'feedmiao_miao_cards_v1_'+scope;
