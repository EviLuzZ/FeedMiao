export const MAX_SESSIONS=500;
export const MAX_SESSION_DURATION_SEC=30*60;
export interface ReadingSession {
  id: string;
  articleKey: string;
  title: string;
  feedId: string;
  sourceName: string;
  category: string;
  durationSec: number;
  startedAt: string;
  via: 'drawer' | 'external';
}

function legacySessionId(rec:Partial<ReadingSession>):string{
  let h=2166136261;for(const c of JSON.stringify(rec))h=Math.imul(h^c.charCodeAt(0),16777619);
  return 'rs_legacy_'+(h>>>0).toString(36);
}
export function sanitizeReadingSessions(parsed: unknown): ReadingSession[] {
  if (!Array.isArray(parsed)) return [];
  const clean: ReadingSession[] = [];
  for (const item of parsed.slice(0, MAX_SESSIONS)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ReadingSession>;
    if (
      typeof rec.articleKey !== 'string' ||
      typeof rec.title !== 'string' ||
      typeof rec.sourceName !== 'string' ||
      typeof rec.durationSec !== 'number' ||
      !Number.isFinite(rec.durationSec) ||
      rec.durationSec <= 0
    ) {
      continue;
    }
    clean.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim().slice(0, 80)
          : legacySessionId(rec),
      articleKey: rec.articleKey.slice(0, 200),
      title: rec.title.slice(0, 240),
      feedId: typeof rec.feedId === 'string' ? rec.feedId.slice(0, 120) : '',
      sourceName: rec.sourceName.slice(0, 120),
      category:
        typeof rec.category === 'string' && rec.category
          ? rec.category.slice(0, 40)
          : 'Generale',
      durationSec: Math.min(
        MAX_SESSION_DURATION_SEC,
        Math.max(1, Math.round(rec.durationSec))
      ),
      startedAt:
        typeof rec.startedAt === 'string' &&
        !Number.isNaN(new Date(rec.startedAt).getTime())
          ? new Date(rec.startedAt).toISOString()
          : new Date(0).toISOString(),
      via: rec.via === 'external' ? 'external' : 'drawer',
    });
  }
  return clean;
}

export interface ReadingSyncState {schema:1;clearedAt:number;sessions:ReadingSession[]}
export function normalizeReadingSync(raw:unknown):ReadingSyncState|undefined{
  if(!raw||typeof raw!=='object')return undefined;
  const r=raw as Partial<ReadingSyncState>;
  if(r.schema!==1||!Array.isArray(r.sessions)||typeof r.clearedAt!=='number'||!Number.isFinite(r.clearedAt)||r.clearedAt<0)return undefined;
  return {schema:1,clearedAt:r.clearedAt,sessions:sanitizeReadingSessions(r.sessions)};
}
export function mergeReadingSync(a:ReadingSyncState|undefined,b:ReadingSyncState|undefined):ReadingSyncState|undefined{
  if(!a&&!b)return undefined;
  const clearedAt=Math.max(a?.clearedAt??0,b?.clearedAt??0);
  const items=new Map<string,ReadingSession>();
  for(const s of [...(a?.sessions??[]),...(b?.sessions??[])]){
    if(clearedAt&&Date.parse(s.startedAt)<=clearedAt)continue;
    const old=items.get(s.id);
    // Remote wins identical IDs except a locally refined duration on conflicts;
    // pick deterministically so repeated snapshots cannot oscillate.
    if(!old||s.durationSec>old.durationSec||(s.durationSec===old.durationSec&&JSON.stringify(s)>JSON.stringify(old))) items.set(s.id,s);
  }
  return {schema:1,clearedAt,sessions:[...items.values()].sort((x,y)=>Date.parse(y.startedAt)-Date.parse(x.startedAt)||x.id.localeCompare(y.id)).slice(0,MAX_SESSIONS)};
}
// Compact tuples avoid repeated field names; the envelope is bounded by the deployed rules.
export function packReadingSync(state:ReadingSyncState){
 return {schema:1,clearedAt:state.clearedAt,rows:state.sessions.map(s=>[s.id,s.articleKey,s.title,s.feedId,s.sourceName,s.category,s.durationSec,s.startedAt,s.via==='drawer'?0:1])};
}
export function unpackReadingSync(raw:unknown):ReadingSyncState|undefined{
 if(!raw||typeof raw!=='object')return undefined;
 const r=raw as {schema?:unknown;clearedAt?:unknown;rows?:unknown};
 if(r.schema!==1||!Array.isArray(r.rows))return undefined;
 return normalizeReadingSync({schema:1,clearedAt:r.clearedAt,sessions:r.rows.slice(0,MAX_SESSIONS).filter(row=>Array.isArray(row)&&row.length===9).map(([id,articleKey,title,feedId,sourceName,category,durationSec,startedAt,via])=>({id,articleKey,title,feedId,sourceName,category,durationSec,startedAt,via:via===1?'external':'drawer'}))});
}
