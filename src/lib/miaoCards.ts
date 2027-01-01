/** Alpha-only collectible prototype. No purchase, cash value, cloud writes or network requests. */
export type Rarity='common'|'rare'|'legendary';
export type CardDefinition={id:string;name:string;rarity:Rarity};
export const MIAO_CARDS:readonly CardDefinition[]=[
 {id:'classic',name:'Miao Classico',rarity:'common'},
 {id:'happy',name:'Miao Felice',rarity:'common'},
 {id:'sleepy',name:'Miao Sonnolento',rarity:'common'},
 {id:'curious',name:'Miao Curioso',rarity:'common'},
 {id:'grumpy',name:'Miao Brontolo',rarity:'common'},
 {id:'tabby',name:'Miao Tigrato',rarity:'common'},
 {id:'calico',name:'Miao Tricolore',rarity:'common'},
 {id:'wink',name:'Miao Occhiolino',rarity:'common'},
 {id:'surprise',name:'Miao Sorpresa',rarity:'common'},
 {id:'bow',name:'Miao Elegante',rarity:'common'},
 {id:'cool',name:'Miao Cool',rarity:'rare'},
 {id:'headphones',name:'Miao DJ',rarity:'rare'},
 {id:'love',name:'Miao Cuore',rarity:'rare'},
 {id:'nerd',name:'Miao Nerd',rarity:'rare'},
 {id:'tuxedo',name:'Miao Gentiluomo',rarity:'rare'},
 {id:'pirate',name:'Capitan Miao',rarity:'legendary'},
 {id:'dark',name:'Miao Ombra',rarity:'legendary'},
 {id:'star',name:'Miao Stella',rarity:'legendary'},
];
export const RARITY_LABEL:Record<Rarity,string>={common:'Comune',rare:'Rara',legendary:'Leggendaria'};
const KEY='feedmiao-alpha-cards-v1';
export type CardCounts=Record<string,number>;
export type CardsState={lastClaim:string;albums:Record<string,CardCounts>};
const empty=():CardsState=>({lastClaim:'',albums:{}});
const dayKey=(now:Date)=>now.toISOString().slice(0,10);
export const seasonKey=(now:Date)=>now.getUTCFullYear()+'-Q'+(Math.floor(now.getUTCMonth()/3)+1);
export function seasonLabel(key:string){const [year,q]=key.split('-Q');return 'Stagione '+q+' · '+year;}
export function normalizeCards(raw:unknown):CardsState{
 if(!raw||typeof raw!=='object')return empty();
 const v=raw as Record<string,unknown>,albums:CardsState['albums']={};
 if(v.albums&&typeof v.albums==='object')for(const [season,counts] of Object.entries(v.albums).filter(([k])=>/^\d{4}-Q[1-4]$/.test(k)).slice(0,400)){
  if(!counts||typeof counts!=='object')continue;
  const valid:CardCounts={};
  for(const card of MIAO_CARDS){
   const n=(counts as Record<string,unknown>)[card.id];
   if(typeof n==='number'&&Number.isInteger(n)&&n>0&&n<=92)valid[card.id]=n;
  }
  if(Object.keys(valid).length)albums[season]=valid;
 }
 return {lastClaim:typeof v.lastClaim==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v.lastClaim)?v.lastClaim:'',albums};
}
export function readCards(storage:Pick<Storage,'getItem'>):CardsState{
 const raw=storage.getItem(KEY);return raw?normalizeCards(JSON.parse(raw)):empty();
}
export function canOpenEgg(state:CardsState,now:Date){return state.lastClaim<dayKey(now);}
function randomUnit(){return crypto.getRandomValues(new Uint32Array(1))[0]/0x100000000;}
export function drawCard(random:()=>number=randomUnit):CardDefinition{
 const r=random(),rarity:Rarity=r<0.82?'common':r<0.98?'rare':'legendary';
 const pool=MIAO_CARDS.filter(c=>c.rarity===rarity);
 return pool[Math.max(0,Math.min(pool.length-1,Math.floor(random()*pool.length)))];
}
/** Synchronous read/write prevents repeated UI taps awarding multiple eggs. Never reveal an unsaved result. */
export function openDailyEgg(storage:Pick<Storage,'getItem'|'setItem'>,now=new Date(),random:()=>number=randomUnit){
 const state=readCards(storage);
 if(!canOpenEgg(state,now))return {state,card:null};
 const card=drawCard(random),season=seasonKey(now),counts=state.albums[season]??{};
 const next:CardsState={lastClaim:dayKey(now),albums:{...state.albums,[season]:{...counts,[card.id]:(counts[card.id]??0)+1}}};
 storage.setItem(KEY,JSON.stringify(next));return {state:next,card};
}
