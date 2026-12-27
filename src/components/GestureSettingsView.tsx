import { ArrowLeft, ArrowLeftRight, Hand, PlayCircle, Smartphone, ChevronRight } from 'lucide-react';
import { gestureActionForDirection, type GesturePreferences } from '../lib/articleGestures';
import type { ReactNode } from 'react';

interface Props {
  preferences: GesturePreferences;
  onChange: (prefs: GesturePreferences) => void;
  onOpenTutorial: () => void;
  onBack: () => void;
}

function ToggleRow({ icon, title, description, checked, onChange, disabled = false }: {
  icon: ReactNode; title: string; description: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={title} disabled={disabled}
      onClick={() => onChange(!checked)} className="w-full px-4 py-3.5 min-h-[64px] flex items-center gap-3 text-left disabled:opacity-45">
      <span className="w-10 h-10 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0">{icon}</span>
      <span className="flex-1 min-w-0"><span className="block font-medium text-sm text-pal-deep dark:text-pal-mist">{title}</span><span className="block text-xs mt-1 text-pal-muted dark:text-pal-lilac/85">{description}</span></span>
      <span aria-hidden="true" className={`relative h-6 w-11 rounded-full shrink-0 transition-colors ${checked ? 'bg-pal-royal dark:bg-pal-amethyst' : 'bg-pal-lilac/80 dark:bg-white/[0.18]'}`}>
        <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white dark:bg-pal-dark-bg shadow-xs transition-transform ${checked ? 'translate-x-5' : ''}`}/>
      </span>
    </button>
  );
}

export function GestureSettingsView({ preferences, onChange, onOpenTutorial, onBack }: Props) {
  const label = (direction: 'right' | 'left') => gestureActionForDirection(direction, preferences.inverted) === 'read' ? 'letto/non letto' : 'salva/rimuovi';
  return (
    <section className="max-w-2xl mx-auto space-y-4 pb-6">
      <header className="flex items-center gap-2">
        <button type="button" onClick={onBack} aria-label="Torna a Lettura" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06]"><ArrowLeft className="w-5 h-5"/></button>
        <div><h1 className="font-editorial text-[25px] font-semibold tracking-tight text-pal-deep dark:text-pal-mist">Gesture e azioni rapide</h1><p className="text-xs text-pal-muted dark:text-pal-lilac/85">Oggi e Feed</p></div>
      </header>
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
        <ToggleRow icon={<Hand className="w-5 h-5"/>} title="Gesture sugli articoli" description="Scorrimento laterale e pressione prolungata." checked={preferences.enabled} onChange={enabled => onChange({...preferences, enabled})}/>
        <ToggleRow icon={<ArrowLeftRight className="w-5 h-5"/>} title="Inverti destra e sinistra" description={`Destra: ${label('right')} · Sinistra: ${label('left')}`} checked={preferences.inverted} disabled={!preferences.enabled} onChange={inverted => onChange({...preferences, inverted})}/>
        <ToggleRow icon={<Smartphone className="w-5 h-5"/>} title="Vibrazione di conferma" description="Feedback leggero, se supportato dal dispositivo." checked={preferences.haptic} disabled={!preferences.enabled} onChange={haptic => onChange({...preferences, haptic})}/>
      </div>
      <button type="button" onClick={onOpenTutorial} className="w-full flex items-center gap-3 min-h-[66px] px-4 py-3 rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] text-left hover:border-pal-amethyst/50">
        <span className="w-10 h-10 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0"><PlayCircle className="w-5 h-5"/></span>
        <span className="flex-1 min-w-0"><span className="block text-sm font-medium">Rivedi tutorial</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/85 mt-1">Prova i tre gesti su un articolo di esempio.</span></span>
        <ChevronRight className="w-4 h-4 text-pal-muted dark:text-pal-lilac shrink-0"/>
      </button>
      {!preferences.enabled && <p className="text-xs text-pal-muted dark:text-pal-lilac/85 px-1">Il menu con i tre puntini rimane sempre disponibile.</p>}
    </section>
  );
}
