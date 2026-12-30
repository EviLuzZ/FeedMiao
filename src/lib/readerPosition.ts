const KEY='feedmiao-reader-position-v1';
type Position={key:string;top:number};
function read():Position[]{try{const raw=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(raw)?raw.filter(p=>typeof p?.key==='string'&&Number.isFinite(p.top)&&p.top>=0).slice(-100):[];}catch{return [];}}
export function readReaderPosition(key:string):number{return read().find(p=>p.key===key)?.top??0;}
export function saveReaderPosition(key:string,top:number){if(!key||!Number.isFinite(top)||top<0)return;try{localStorage.setItem(KEY,JSON.stringify([...read().filter(p=>p.key!==key),{key,top:Math.round(top)}].slice(-100)));}catch{/* optional local preference */}}
