import { useState, type FormEvent } from 'react';
import { ArrowLeft, RefreshCw, X, Plus } from 'lucide-react';
import { AUTO_REFRESH_OPTIONS, type NotificationSettings } from '../lib/notifications';
import { normalizeFilterKeyword } from '../lib/readerTools';
import { formatRelativeTimeIt } from '../types/feed';

interface Props {
  settings: NotificationSettings;
  onUpdateSettings: (next: NotificationSettings) => void;
  loading: boolean;
  lastUpdated: string | null;
  onRefresh: () => void;
  groupDuplicates: boolean;
  onToggleGroupDuplicates?: (enabled: boolean) => void;
  mutedKeywords: string[];
  onUpdateMutedKeywords?: (next: string[]) => void;
  onBack: () => void;
}

export function FeedPreferencesView({ settings, onUpdateSettings, loading, lastUpdated, onRefresh, groupDuplicates, onToggleGroupDuplicates, mutedKeywords, onUpdateMutedKeywords, onBack }: Props) {
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState('');
  function addFilter(event: FormEvent) {
    event.preventDefault();
    const clean = normalizeFilterKeyword(input);
    if (!clean || !onUpdateMutedKeywords) return;
    if (mutedKeywords.some(k => k.toLowerCase() === clean.toLowerCase())) {
      setFeedback('Questa parola è già presente.');
      return;
    }
    if (mutedKeywords.length >= 60) {
      setFeedback('Puoi aggiungere fino a 60 parole.');
      return;
    }
    onUpdateMutedKeywords([...mutedKeywords, clean]);
    setInput('');
    setFeedback('');
  }
  const card = 'rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden';
  const heading = 'px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75';
  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      <header className="flex items-center gap-1.5">
        <button type="button" onClick={onBack} aria-label="Torna alle opzioni" className="min-w-[48px] min-h-[48px] -ml-2.5 rounded-xl flex items-center justify-center hover:bg-pal-lilac/25"><ArrowLeft className="w-5 h-5" /></button>
        <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold text-pal-deep dark:text-pal-mist tracking-tight">Preferenze feed</h1>
      </header>
      <div id="feed-refresh" className="space-y-1.5">
        <h2 className={heading}>Aggiornamento delle notizie</h2>
        <div className={card}>
          <div className="p-4 space-y-2.5">
            <p className="text-sm font-medium">Frequenza ad app aperta</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl p-1 bg-pal-mist dark:bg-pal-dark-bg" role="group" aria-label="Frequenza di aggiornamento">
              {AUTO_REFRESH_OPTIONS.map(opt => <button key={opt.id} type="button" aria-pressed={settings.autoRefreshMinutes === opt.id} onClick={() => onUpdateSettings({...settings, autoRefreshMinutes: opt.id})} className={'min-h-[40px] px-1 rounded-lg text-xs font-semibold ' + (settings.autoRefreshMinutes === opt.id ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg' : 'text-pal-muted dark:text-pal-lilac')}>{opt.label}</button>)}
            </div>
          </div>
          <button type="button" disabled={loading} onClick={onRefresh} className="w-full border-t border-pal-lilac/40 dark:border-white/[0.07] p-4 flex gap-3 items-center text-left disabled:opacity-50">
            <RefreshCw className={'w-5 h-5 text-pal-royal dark:text-pal-amethyst ' + (loading ? 'animate-spin' : '')} />
            <span><span className="block text-sm font-semibold text-pal-royal dark:text-pal-amethyst">{loading ? 'Aggiornamento in corso…' : 'Aggiorna ora'}</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/80">{lastUpdated ? 'Ultimo: ' + formatRelativeTimeIt(lastUpdated) : 'Nessun aggiornamento completato'}</span></span>
          </button>
        </div>
      </div>
      <div className="space-y-1.5">
        <h2 className={heading}>Organizzazione</h2>
        <div className={card}>
          <label className="flex items-center justify-between p-4 gap-3 cursor-pointer min-h-[56px]">
            <span><span className="block text-sm font-medium">Raggruppa notizie duplicate</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/80">Unisce le notizie pubblicate da più fonti.</span></span>
            <input type="checkbox" role="switch" aria-label="Raggruppa notizie duplicate" checked={groupDuplicates} disabled={!onToggleGroupDuplicates} onChange={e => onToggleGroupDuplicates?.(e.target.checked)} className="appearance-none w-11 h-6 rounded-full bg-pal-lilac dark:bg-white/20 checked:bg-pal-royal dark:checked:bg-pal-amethyst relative shrink-0 after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:bg-white after:rounded-full checked:after:translate-x-5 transition-colors" />
          </label>
          <div id="feed-filters" className="p-4 border-t border-pal-lilac/40 dark:border-white/[0.07] space-y-3">
            <div><h3 className="text-sm font-medium">Parole da escludere</h3><p className="text-xs text-pal-muted dark:text-pal-lilac/80">Nascondi gli articoli che le contengono nel titolo o nell’anteprima.</p></div>
            <form onSubmit={addFilter} className="flex gap-2">
              <input aria-label="Parola da escludere" value={input} onChange={e => {setInput(e.target.value); setFeedback('');}} maxLength={48} placeholder="Es. spoiler, promo…" className="min-w-0 flex-1 min-h-[44px] px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg text-sm border border-pal-lilac/60 dark:border-white/10" />
              <button type="submit" disabled={!input.trim() || !onUpdateMutedKeywords} aria-label="Aggiungi filtro" className="min-h-[44px] min-w-[44px] rounded-xl bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg flex items-center justify-center disabled:opacity-45"><Plus className="w-5 h-5" /></button>
            </form>
            {feedback && <p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">{feedback}</p>}
            {mutedKeywords.length ? <div className="flex flex-wrap gap-2">{mutedKeywords.map(k => <button key={k} type="button" aria-label={'Rimuovi filtro ' + k} disabled={!onUpdateMutedKeywords} onClick={() => onUpdateMutedKeywords?.(mutedKeywords.filter(x => x !== k))} className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-full bg-pal-mist dark:bg-pal-dark-bg text-xs"><span className="break-all">{k}</span><X className="w-3.5 h-3.5 shrink-0" /></button>)}</div> : <p className="text-xs text-pal-muted dark:text-pal-lilac/80">Nessun filtro attivo.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
