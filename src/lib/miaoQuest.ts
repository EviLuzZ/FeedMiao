/** Pure MiaoQuest rules. No network, UI or payment logic. Calendar periods use UTC. */
export type Period='daily'|'weekly'|'monthly';
export type Rarity='Comune'|'Non comune'|'Rara'|'Epica'|'Leggendaria';
export type QuestCard={id:string;name:string;rarity:Rarity;armor:number};
export type QuestProfile={nickname:string;avatar:number;updatedAt:number};
type Read={source:string;seconds:number};
export type QuestState={schema:1;profile:QuestProfile|null;days:Record<string,Record<string,Read>>;claims:string[];eggs:Record<string,string>;lastDay:string};
export type Mission={id:string;period:Period;metric:'articles'|'minutes'|'sources';target:number;xp:number;label:string};
export const MISSIONS:readonly Mission[]=[
 {id:'d-articles',period:'daily',metric:'articles',target:3,xp:20,label:'Leggi 3 articoli'},
 {id:'d-minutes',period:'daily',metric:'minutes',target:8,xp:25,label:'Leggi per 8 minuti'},
 {id:'d-sources',period:'daily',metric:'sources',target:2,xp:15,label:'Esplora 2 fonti'},
 {id:'w-articles',period:'weekly',metric:'articles',target:25,xp:100,label:'Leggi 25 articoli'},
 {id:'w-minutes',period:'weekly',metric:'minutes',target:60,xp:125,label:'Leggi per 60 minuti'},
 {id:'w-sources',period:'weekly',metric:'sources',target:8,xp:75,label:'Esplora 8 fonti'},
 {id:'m-articles',period:'monthly',metric:'articles',target:90,xp:250,label:'Leggi 90 articoli'},
 {id:'m-minutes',period:'monthly',metric:'minutes',target:180,xp:300,label:'Leggi per 180 minuti'},
 {id:'m-sources',period:'monthly',metric:'sources',target:15,xp:200,label:'Esplora 15 fonti'}
];
const nowDay=(now:Date)=>now.toISOString().slice(0,10);
const validDay=(v:unknown):v is string=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&nowDay(new Date(v))===v;
const dayOffset=(date:string,n:number)=>nowDay(new Date(Date.parse(date)+n*86400000));
function periodKey(period:Period,day:string){
 if(period==='daily')return day;
 if(period==='monthly')return day.slice(0,7);
 return dayOffset(day,-((new Date(day).getUTCDay()+6)%7));
}
export function threshold(level:number){let xp=0;for(let i=1;i<Math.max(1,Math.min(50,Math.floor(level)));i++)xp+=125+20*(i-1)+Math.floor(.55*(i-1)**2);return xp;}
export function levelOf(xp:number){let l=1;while(l<50&&xp>=threshold(l+1))l++;return l;}
export function normalizeNickname(value:unknown){return typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' ').slice(0,24):'';}
export function validNickname(value:string){return /^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,23}$/u.test(value)&&!value.includes('@');}
export function blankQuest():QuestState{return {schema:1,profile:null,days:{},claims:[],eggs:{},lastDay:''};}
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const hash=(v:string)=>{let a=2166136261,b=0x9e3779b9;for(const c of v){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b^c.charCodeAt(0),2246822519);}return (a>>>0).toString(36)+'_'+(b>>>0).toString(36)};
const validHash=(v:string)=>/^[a-z0-9]{1,7}_[a-z0-9]{1,7}$/.test(v);
function claimMission(key:string){const [id,p]=key.split(':');const m=MISSIONS.find(x=>x.id===id);if(!m||!p||key!==id+':'+p)return undefined;return (m.period==='monthly'?/^20\d\d-(0[1-9]|1[0-2])$/.test(p):validDay(p)&&periodKey(m.period,p)===p)?m:undefined;}
export function totalXP(s:QuestState){return [...new Set(s.claims)].reduce((sum,key)=>sum+(claimMission(key)?.xp??0),0);}
export function normalizeQuest(value:unknown,now=new Date()):QuestState{
 const r=obj(value),s=blankQuest(),today=nowDay(now),cutoff=dayOffset(today,-45);
 if(r.schema!==1)return s;
 const p=obj(r.profile),nickname=normalizeNickname(p.nickname);
 if(validNickname(nickname))s.profile={nickname,avatar:Number.isInteger(p.avatar)&&Number(p.avatar)>=0&&Number(p.avatar)<=50?Number(p.avatar):0,updatedAt:Math.max(0,Math.min(now.getTime(),Number(p.updatedAt)||0))};
 s.lastDay=validDay(r.lastDay)?r.lastDay:'';
 for(const [day,entries] of Object.entries(obj(r.days)).filter(([d])=>validDay(d)&&d>=cutoff&&d<=today).sort()){
   const clean:Record<string,Read>={};
   for(const [id,entry] of Object.entries(obj(entries)).sort().slice(0,40)){
     const e=obj(entry),sec=Number(e.seconds);
     if(validHash(id)&&typeof e.source==='string'&&validHash(e.source)&&Number.isFinite(sec)&&sec>=30)clean[id]={source:e.source,seconds:Math.min(180,Math.floor(sec))};
   }
   if(Object.keys(clean).length)s.days[day]=clean;
 }
 s.claims=Array.from(new Set(Array.isArray(r.claims)?r.claims.filter((x):x is string=>typeof x==='string'&&!!claimMission(x)&&x.split(':')[1]<=today):[])).sort().slice(0,8000);
 for(const [d,card] of Object.entries(obj(r.eggs)).sort())if(validDay(d)&&d<=today&&typeof card==='string'&&catalogFor(seasonFor(d).id).some(c=>c.id===card))s.eggs[d]=card;
 return s;
}
export function setQuestProfile(s:QuestState,nickname:string,avatar=0,now=new Date()):QuestState{
 nickname=normalizeNickname(nickname);if(!validNickname(nickname))return s;
 return {...s,profile:{nickname,avatar:Math.min(levelOf(totalXP(s)),Math.max(0,Math.floor(avatar)||0)),updatedAt:now.getTime()}};
}
export function addQuestRead(s:QuestState,articleKey:string,sourceKey:string,duration:number,now=new Date()):QuestState{
 if(!s.profile||!articleKey||!sourceKey||!Number.isFinite(duration)||duration<30)return s;
 const day=nowDay(now);if(s.lastDay>day)return s;
 const key=hash(articleKey),source=hash(sourceKey),seconds=Math.min(180,Math.floor(duration)),entries=s.days[day]??{},previous=entries[key];
 if(previous&&previous.seconds>=seconds||!previous&&Object.keys(entries).length>=40)return s;
 return normalizeQuest({...s,lastDay:day,days:{...s.days,[day]:{...entries,[key]:{source,seconds}}}},now);
}
export function missionStatus(s:QuestState,m:Mission,now=new Date()){
 const day=nowDay(now),period=periodKey(m.period,day),key=m.id+':'+period;
 const articles=new Set<string>(),sources=new Set<string>();let seconds=0;
 for(const [d,reads] of Object.entries(s.days)){if(d>day||periodKey(m.period,d)!==period)continue;let daily=0;for(const [id,r] of Object.entries(reads)){articles.add(id);sources.add(r.source);daily+=r.seconds;}seconds+=Math.min(1200,daily);}
 const progress=m.metric==='articles'?articles.size:m.metric==='sources'?sources.size:Math.floor(seconds/60);
 return {key,progress,claimed:s.claims.includes(key),ready:progress>=m.target};
}
export function claimQuest(s:QuestState,id:string,now=new Date()):QuestState{
 const m=MISSIONS.find(x=>x.id===id);if(!m||!s.profile||s.lastDay>nowDay(now))return s;
 const p=missionStatus(s,m,now);if(!p.ready||p.claimed||s.claims.length>=8000)return s;
 return {...s,lastDay:nowDay(now),claims:[...s.claims,p.key].sort()};
}
/** Merge by immutable claim/day IDs, never add two devices' XP totals. */
export function mergeQuest(local:QuestState,remote:QuestState,now=new Date()):QuestState{
 const a=normalizeQuest(local,now),b=normalizeQuest(remote,now);const days={...a.days};
 for(const [day,reads] of Object.entries(b.days)){
   const entries={...days[day]};for(const [id,read] of Object.entries(reads)){const old=entries[id];if(!old||read.seconds>old.seconds||read.seconds===old.seconds&&read.source>old.source)entries[id]=read;}days[day]=entries;
 }
 const eggs={...a.eggs};for(const [day,card] of Object.entries(b.eggs))if(!eggs[day]||card<eggs[day])eggs[day]=card;
 const profile=!a.profile?b.profile:!b.profile?a.profile:a.profile.updatedAt>b.profile.updatedAt?a.profile:a.profile.updatedAt<b.profile.updatedAt?b.profile:JSON.stringify(a.profile)>JSON.stringify(b.profile)?a.profile:b.profile;
 return normalizeQuest({schema:1,profile,days,claims:[...a.claims,...b.claims],eggs,lastDay:[a.lastDay,b.lastDay].sort().at(-1)},now);
}
export const RARITIES:readonly {name:Rarity;weight:number;fragments:number}[]=[{name:'Comune',weight:58,fragments:1},{name:'Non comune',weight:24,fragments:2},{name:'Rara',weight:12,fragments:4},{name:'Epica',weight:5,fragments:8},{name:'Leggendaria',weight:1,fragments:20}];
const LEGENDS=['Esploratore','Scudiero','Cartografo','Guaritore','Custode','Inventore','Scout','Messaggero','Guardiano','Alchimista','Arciere','Cavaliere','Spadaccino','Sentinella','Domatore','Stregone','Duellante','Fabbro delle stelle','Guardia lunare','Maestro delle rune','Drago d’argento','Custode del sole','Cavaliere astrale','Imperatore delle stelle'];
const CRAFTS=['Fornaio','Bibliotecario','Pittore','Fioraio','Falegname','Corriere','Musicista','Cuoco','Fotografo','Giardiniere','Meccanico','Sarto','Pilota','Archeologo','Astronomo','Veterinario','Architetto','Regista','Scienziato','Inventore','Capitano','Compositore','Esploratore polare','Maestro artigiano'];
export function seasonFor(day:string){
 // The launch window extends to March 31, including Dec 31 for beta testing.
 const year=Number(day.slice(0,4)),month=Number(day.slice(5,7)),q=Math.floor((month-1)/3)+1;
 const id=day<'2027-01-01'?'2027-Q1':year+'-Q'+q;
 const index=(Number(id.slice(0,4))-2027)*4+Number(id.at(-1))-1;
 return {id,index,name:index%2===0?'Miao Legends':'Miao Mestieri'};
}
export function catalogFor(season:string):QuestCard[]{
 const idx=(Number(season.slice(0,4))-2027)*4+Number(season.at(-1))-1;const names=idx%2===0?LEGENDS:CRAFTS;
 return names.map((name,i)=>({id:season+'-'+(i+1),name:'Miao '+name,rarity:RARITIES[i<9?0:i<15?1:i<20?2:i<23?3:4].name,armor:Math.max(1,Math.min(50,2+i*2))}));
}
export function drawCard(season:string,roll:number,choose:number){
 const pool=catalogFor(season);let cumulative=0;const r=RARITIES.find(x=>{cumulative+=x.weight;return Math.max(0,Math.min(.999999999,roll))*100<cumulative;})??RARITIES[4];const options=pool.filter(x=>x.rarity===r.name);return options[Math.min(options.length-1,Math.max(0,Math.floor(choose*options.length)))];
}
export function openQuestEgg(s:QuestState,random:()=>number,now=new Date()):QuestState{
 const day=nowDay(now);if(!s.profile||s.eggs[day]||s.lastDay>day)return s;
 const card=drawCard(seasonFor(day).id,random(),random());return {...s,lastDay:day,eggs:{...s.eggs,[day]:card.id}};
}
export function collectionFor(s:QuestState,season:string){
 const collection:Record<string,number>={};for(const card of Object.values(s.eggs))if(card.startsWith(season+'-'))collection[card]=(collection[card]??0)+1;
 const fragments=catalogFor(season).reduce((sum,c)=>sum+Math.max(0,(collection[c.id]??0)-1)*(RARITIES.find(x=>x.name===c.rarity)?.fragments??0),0);
 return {collection,fragments,count:Object.keys(collection).length};
}
export const questDay=nowDay;
/** Monotonic foreground reading clock with an inactivity cutoff. */
export function createQuestReadingClock(startMs:number,visible:boolean,idleMs=45_000){
 let since=visible?startMs:null,lastActivity=startMs,sum=0;
 const flush=(now:number)=>{if(since!==null){sum+=Math.max(0,Math.min(now,lastActivity+idleMs)-since);since=null;}};
 return {
   activity(now:number){if(since===null)return;flush(now);since=now;lastActivity=now;},
   visibility(now:number,shown:boolean){if(!shown)flush(now);else if(since===null){since=now;lastActivity=now;}},
   finish(now:number){flush(now);return Math.round(sum/1000);}
 };
}
