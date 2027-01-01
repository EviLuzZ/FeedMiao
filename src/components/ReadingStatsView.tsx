import {AdMobSlot} from './AdMobSlot';
import { useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Clock, ChevronDown, ShieldCheck } from 'lucide-react';
import { computeReadingStats, type ReadingSession, type StatsRange } from '../hooks/useReadingStats';
import { buildReadingTrend } from '../lib/readingStatsPresentation';
import { formatDurationIt, formatRelativeTimeIt } from '../types/feed';

const ranges: {id: StatsRange; label: string}[] = [{id:'7d',label:'7 giorni'},{id:'30d',label:'30 giorni'},{id:'all',label:'Tutto'}];
const card = 'rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08]';
export function ReadingStatsView({ sessions, trackingEnabled, onBack }: {sessions: ReadingSession[]; trackingEnabled: boolean; onBack: () => void}) {
  const [range, setRange] = useState<StatsRange>('7d');
  const stats = useMemo(() => computeReadingStats(sessions, range), [sessions, range]);
  const trend = useMemo(() => buildReadingTrend(sessions, range), [sessions, range]);
  const topCategories = [...stats.byCategory].sort((a,b) => b.articles-a.articles || b.seconds-a.seconds).slice(0,5);
  const maxMinutes = Math.max(1, Math.ceil(Math.max(0,...trend.map(d => d.seconds / 60)) / 5) * 5);
  return (
    <section className="max-w-2xl mx-auto pb-6 space-y-3 text-pal-deep dark:text-pal-mist">
      <header className="flex items-center gap-1.5">
        <button type="button" onClick={onBack} aria-label="Torna a Oggi" className="min-w-[48px] min-h-[48px] -ml-2.5 rounded-xl flex items-center justify-center hover:bg-pal-lilac/25"><ArrowLeft className="w-5 h-5" /></button>
        <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold tracking-tight">Statistiche di lettura</h1>
      </header>
      <div role="group" aria-label="Periodo delle statistiche" className="grid grid-cols-3 p-1 gap-1 rounded-xl bg-pal-lilac/30 dark:bg-pal-dark-card">
        {ranges.map(r => <button key={r.id} type="button" aria-pressed={r.id===range} onClick={()=>setRange(r.id)} className={'min-h-[40px] rounded-lg text-sm font-semibold '+(r.id===range?'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg':'text-pal-muted dark:text-pal-lilac')}>{r.label}</button>)}
      </div>
      {!trackingEnabled && <p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">Registrazione disattivata. Puoi riattivarla in Opzioni → Dati e privacy.</p>}
      <div className="grid grid-cols-2 gap-3">
        <div className={card+' p-4 space-y-2'}><Clock className="w-5 h-5 text-pal-royal dark:text-pal-amethyst" /><p className="text-xl sm:text-2xl font-bold font-editorial tabular-nums">{formatDurationIt(stats.totalSeconds)}</p><p className="text-xs text-pal-muted dark:text-pal-lilac/80">Tempo di lettura</p></div>
        <div className={card+' p-4 space-y-2'}><BookOpen className="w-5 h-5 text-pal-royal dark:text-pal-amethyst" /><p className="text-xl sm:text-2xl font-bold font-editorial tabular-nums">{stats.uniqueArticles}</p><p className="text-xs text-pal-muted dark:text-pal-lilac/80">Articoli letti</p></div>
      </div>
      <div className={card+' p-4 space-y-3'}>
        <h2 className="font-semibold text-sm">Andamento lettura</h2>
        <p className="text-xs text-pal-muted dark:text-pal-lilac/80">Minuti di lettura{range !== '7d' ? ' per intervallo' : ' al giorno'}</p>
        <div className="flex gap-2 text-[10px] text-pal-muted dark:text-pal-lilac/75">
          <div className="h-32 flex flex-col justify-between text-right shrink-0"><span>{maxMinutes}</span><span>{maxMinutes/2}</span><span>0</span></div>
          <div className="min-w-0 flex-1 relative">
            <div className="absolute inset-x-0 top-0 h-32 pointer-events-none flex flex-col justify-between">{[0,1,2].map(n=><div key={n} className="border-t border-pal-lilac/50 dark:border-white/10" />)}</div>
            <div className="relative flex justify-around gap-1.5">
              {trend.map(d=><div className="flex-1 min-w-0 flex flex-col items-center gap-2" key={d.key} title={d.period + ': ' + formatDurationIt(d.seconds)} aria-label={d.period + ': ' + formatDurationIt(d.seconds)}><div className="h-32 w-full flex items-end justify-center"><div className="w-[66%] max-w-[36px] rounded-t-md bg-pal-royal dark:bg-pal-amethyst" style={{height: (d.seconds / (maxMinutes * 60) * 100)+'%'}} /></div><span className="truncate max-w-full">{d.label}</span></div>)}
            </div>
          </div>
        </div>
        {!stats.totalSessions && <p className="text-xs text-pal-muted dark:text-pal-lilac/80">Nessuna lettura registrata in questo periodo.</p>}
      </div>
      <div className={card+' p-4 space-y-4'}>
        <h2 className="font-semibold text-sm">Argomenti più letti</h2>
        {topCategories.length ? topCategories.map(c=><div key={c.category} className="space-y-1.5"><div className="flex items-center justify-between gap-2 text-xs"><span className="break-words min-w-0">{c.category}</span><span className="shrink-0 tabular-nums text-pal-muted dark:text-pal-lilac/80">{c.articles} {c.articles===1?'articolo':'articoli'}</span></div><div className="h-2 rounded-full bg-pal-lilac/35 dark:bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-pal-royal dark:bg-pal-amethyst" style={{width: c.articles/topCategories[0].articles*100+'%'}} /></div></div>) : <p className="text-xs text-pal-muted dark:text-pal-lilac/80">Gli argomenti appariranno dopo le prime letture.</p>}
      </div>
      {stats.totalSessions>0&&<AdMobSlot placement="statistics"/>}
      <details className={card+' group'}>
        <summary className="cursor-pointer list-none p-4 flex justify-between items-center text-sm font-medium">Dettagli <ChevronDown className="w-4 h-4 group-open:rotate-180" /></summary>
        <div className="border-t border-pal-lilac/40 dark:border-white/10 p-4 space-y-4 text-xs">
          <dl className="space-y-2">{[['Media per articolo',formatDurationIt(stats.avgSecondsPerArticle)],['Giorni attivi',stats.activeDays],['Sessioni',stats.totalSessions],['Categoria con più tempo di lettura',stats.topCategory ?? '—']].map(([label,value])=><div key={label} className="flex justify-between gap-2"><dt className="text-pal-muted dark:text-pal-lilac/80">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>
          <div><h3 className="font-semibold mb-2">Fonti più lette</h3>{stats.bySource.length?stats.bySource.slice(0,10).map(s=><div key={s.feedId||s.sourceName} className="flex justify-between gap-2 py-1"><span className="min-w-0 break-words">{s.sourceName}</span><span className="shrink-0">{formatDurationIt(s.seconds)} · {s.articles}</span></div>):<p className="text-pal-muted">Nessuna fonte.</p>}</div>
          <div><h3 className="font-semibold mb-2">Letture recenti</h3>{stats.recentSessions.length?stats.recentSessions.map(s=><div key={s.id} className="py-2 border-b border-pal-lilac/35 dark:border-white/10 last:border-b-0"><p className="font-medium break-words">{s.title}</p><p className="text-pal-muted dark:text-pal-lilac/80 mt-1">{s.sourceName} · {formatDurationIt(s.durationSec)} · {formatRelativeTimeIt(s.startedAt)}</p></div>):<p className="text-pal-muted">Nessuna lettura.</p>}</div>
        </div>
      </details>
      <p className="flex items-center justify-center gap-2 text-xs text-pal-muted dark:text-pal-lilac/75"><ShieldCheck className="w-4 h-4 shrink-0" /> Le statistiche sono salvate sul dispositivo e sincronizzate con il tuo account, se attivo.</p>
    </section>
  );
}
