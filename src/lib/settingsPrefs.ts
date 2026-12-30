import { useEffect, useState } from 'react';
import type { UpdateChannel } from './updateChannel';

export type FeedDensity = 'compact' | 'standard' | 'large';

export type SettingsSubViewId =
  | 'main'
  | 'cloud'
  | 'appearance'
  | 'reading'
  | 'gestures'
  | 'newsMenu'
  | 'deviceMenu'
  | 'feedPreferences'
  | 'sources'
  | 'notifications'
  | 'performance'
  | 'widget'
  | 'weather'
  | 'dataPrivacy'
  | 'stats'
  | 'about'
  | 'diagnostics'
  | 'updates'
  | 'bugReport';

const LS_FEED_DENSITY_KEY = 'feedmiao_feed_density_v1';
const LS_AMOLED_KEY = 'feedmiao_amoled_v1';

const densityListeners = new Set<() => void>();
const amoledListeners = new Set<() => void>();

export const FEED_DENSITY_OPTIONS: ReadonlyArray<{
  id: FeedDensity;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'compact',
    label: 'Compatta',
    shortLabel: 'Compatta',
    description: 'Più notizie nella stessa schermata con miniature essenziali.',
  },
  {
    id: 'standard',
    label: 'Standard',
    shortLabel: 'Standard',
    description: 'Equilibrio ideale tra titolo, fonte e miniatura laterale.',
  },
  {
    id: 'large',
    label: 'Immagini grandi',
    shortLabel: 'Immagini grandi',
    description: 'Copertine ampie in stile rivista sopra ogni titolo.',
  },
];

export function loadFeedDensity(): FeedDensity {
  if (typeof window === 'undefined') return 'standard';
  try {
    const raw = window.localStorage.getItem(LS_FEED_DENSITY_KEY);
    if (raw === 'compact' || raw === 'standard' || raw === 'large') return raw;
    return 'standard';
  } catch {
    return 'standard';
  }
}

export function saveFeedDensity(next: FeedDensity): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_FEED_DENSITY_KEY, next);
  } catch {
    // Ignore quota errors
  }
  for (const fn of densityListeners) {
    try {
      fn();
    } catch {
      // Ignore
    }
  }
}

export function useFeedDensity(): FeedDensity {
  const [density, setDensity] = useState<FeedDensity>(() => loadFeedDensity());
  useEffect(() => {
    const sync = () => setDensity(loadFeedDensity());
    densityListeners.add(sync);
    return () => {
      densityListeners.delete(sync);
    };
  }, []);
  return density;
}

export function loadAmoledEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(LS_AMOLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function applyAmoledDomFlag(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (enabled) {
    root.dataset.amoled = 'true';
  } else {
    delete root.dataset.amoled;
  }
}

export function saveAmoledEnabled(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LS_AMOLED_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore quota errors
    }
  }
  applyAmoledDomFlag(enabled);
  for (const fn of amoledListeners) {
    try {
      fn();
    } catch {
      // Ignore
    }
  }
}

export function useAmoledEnabled(): boolean {
  const [enabled, setEnabled] = useState<boolean>(() => loadAmoledEnabled());
  useEffect(() => {
    applyAmoledDomFlag(loadAmoledEnabled());
    const sync = () => setEnabled(loadAmoledEnabled());
    amoledListeners.add(sync);
    return () => {
      amoledListeners.delete(sync);
    };
  }, []);
  return enabled;
}

export type AccountSubSection = 'menu' | 'profile' | 'devices' | 'delete';
export type NotificationSubSection = 'menu' | 'tags' | 'digest' | 'quietHours';
export type PerformanceSubSection = 'menu' | 'updates';

export interface SettingsSearchEntry {
  id: string;
  title: string;
  categoryLabel: string;
  description: string;
  target: SettingsSubViewId;
  accountSection?: AccountSubSection;
  notificationSection?: NotificationSubSection;
  performanceSection?: PerformanceSubSection;
  anchorId?: string;
  sourceTab?: 'rss' | 'telegram' | 'youtube' | 'amazon';
  keywords: readonly string[];
}

export const SETTINGS_SEARCH_CATALOG: readonly SettingsSearchEntry[] = [
  {id:'weather-config',title:'MiaoMeteo',categoryLabel:'Preferenze',description:'Città, posizione approssimativa e meteo in Oggi',target:'weather',keywords:['meteo','città','temperatura','posizione','località']},
  {
    id: 'appearance-theme',
    anchorId: 'appearance-theme',
    title: 'Tema chiaro, scuro, AMOLED e automatico',
    categoryLabel: 'Aspetto e lettura',
    description: 'Modalità chiara, scura, nero assoluto AMOLED o automatica',
    target: 'appearance',
    keywords: ['tema', 'chiaro', 'scuro', 'dark', 'light', 'amoled', 'nero', 'automatico', 'auto'],
  },
  {
    id: 'appearance-palette',
    anchorId: 'appearance-palette',
    title: 'Palette colori e anteprima',
    categoryLabel: 'Aspetto e lettura',
    description: 'Scegli i colori dell’app e visualizza l’anteprima dal vivo',
    target: 'appearance',
    keywords: ['palette', 'colori', 'viola', 'anteprima', 'aspetto'],
  },
  {
    id: 'appearance-personal-palettes',
    anchorId: 'appearance-personal-palettes',
    title: 'Le mie palette',
    categoryLabel: 'Aspetto e lettura',
    description: 'Crea, modifica e importa palette di sei colori',
    target: 'appearance',
    keywords: ['palette', 'personalizzata', 'hex', 'colori', 'genera', 'importa'],
  },
  {
    id: 'reading-font',
    anchorId: 'reading-font',
    title: 'Dimensione e stile del font',
    categoryLabel: 'Aspetto e lettura',
    description: 'Regola grandezza del testo e carattere tipografico',
    target: 'reading',
    keywords: ['font', 'testo', 'scrittura', 'dimensione', 'carattere', 'lettura', 'grande', 'piccolo'],
  },
  {
    id: 'reading-density',
    anchorId: 'reading-density',
    title: 'Densità delle notizie',
    categoryLabel: 'Aspetto e lettura',
    description: 'Compatta, standard o immagini grandi nel feed',
    target: 'reading',
    keywords: ['densita', 'compatta', 'standard', 'immagini grandi', 'layout', 'feed', 'card'],
  },
  {
    id: 'reading-gestures',
    title: 'Gesture e azioni rapide',
    categoryLabel: 'Aspetto e lettura',
    description: 'Tutorial, scorrimento laterale, pressione prolungata, vibrazione e inversione dei gesti',
    target: 'gestures',
    keywords: ['gesti', 'gesture', 'swipe', 'tutorial', 'guida', 'scorri', 'pressione', 'vibrazione', 'inverti', 'azioni rapide'],
  },
  {
    id: 'reading-voice',
    anchorId: 'reading-voice',
    title: 'Voce di lettura ad alta voce (TTS)',
    categoryLabel: 'Aspetto e lettura',
    description: 'Scegli voce italiana, velocità e sintesi vocale del dispositivo',
    target: 'reading',
    keywords: ['voce', 'audio', 'tts', 'ascolta', 'sintesi', 'velocita', 'lettura'],
  },
  {
    id: 'reading-duplicates',
    title: 'Organizzazione feed e notizie duplicate',
    categoryLabel: 'Feed e notifiche',
    description: 'Raggruppa la stessa notizia pubblicata da più fonti',
    target: 'feedPreferences',
    keywords: ['organizzazione feed', 'duplicati', 'raggruppa', 'simili', 'confronto', 'fonti', 'feed'],
  },
  {
    id: 'reading-muted',
    anchorId: 'feed-filters',
    title: 'Parole da escludere',
    categoryLabel: 'Feed e notifiche',
    description: 'Filtra articoli contenenti parole indesiderate in titoli e anteprime',
    target: 'feedPreferences',
    keywords: ['escludi', 'escludere', 'nascondi', 'parole', 'filtri di esclusione', 'filtro', 'silenziate', 'spoiler', 'muted'],
  },
  {
    id: 'widget-config',
    title: 'Widget schermata Home',
    categoryLabel: 'Widget',
    description: 'Layout 2×2/4×2/4×4, temi, trasparenza, filtri e azioni rapide',
    target: 'widget',
    keywords: [
      'widget',
      'home',
      'schermata',
      'testo',
      'anteprima',
      'azioni rapide',
      'scorciatoie',
      'trasparenza',
      'layout',
      '2x2',
      '4x2',
      '4x4',
      'non lette',
      'amoled',
      'windows',
    ],
  },
  {
    id: 'sources-rss',
    title: 'Siti RSS e categorie',
    categoryLabel: 'Fonti',
    description: 'Gestisci siti seguiti, aggiungi nuovi feed e categorie personalizzate',
    target: 'sources',
    sourceTab: 'rss',
    keywords: ['siti', 'rss', 'feed', 'fonti', 'categorie', 'aggiungi'],
  },
  {
    id: 'sources-telegram',
    title: 'Canali Telegram',
    categoryLabel: 'Fonti',
    description: 'Gestisci canali pubblici, importazione e tag Telegram',
    target: 'sources',
    sourceTab: 'telegram',
    keywords: ['telegram', 'canali', 'messaggi', 'tag'],
  },
  {
    id: 'sources-youtube',
    title: 'Canali YouTube',
    categoryLabel: 'Fonti',
    description: 'Gestisci i canali YouTube',
    target: 'sources',
    sourceTab: 'youtube',
    keywords: ['youtube', 'video', 'fonti'],
  },
  {
    id: 'sources-amazon',
    title: 'Prodotti Amazon',
    categoryLabel: 'Fonti',
    description: 'Gestisci prodotti e prezzi',
    target: 'sources',
    sourceTab: 'amazon',
    keywords: ['amazon', 'prezzi', 'prodotti', 'fonti'],
  },
  {
    id: 'notifications-system',
    title: 'Notifiche di sistema',
    categoryLabel: 'Feed e notifiche',
    description: 'Stato dei permessi di notifica del dispositivo e avvisi in-app',
    target: 'notifications',
    notificationSection: 'menu',
    keywords: ['notifiche', 'sistema', 'permessi', 'avvisi', 'push', 'abilita', 'bloccate'],
  },
  {
    id: 'notifications-tags',
    title: 'Argomenti seguiti e notifiche per tag',
    categoryLabel: 'Feed e notifiche',
    description: 'Gestisci le parole chiave seguite per ricevere avvisi mirati',
    target: 'notifications',
    notificationSection: 'tags',
    keywords: ['argomenti seguiti', 'tag', 'parole chiave', 'avvisi per tag', 'notifiche', 'seguiti'],
  },
  {
    id: 'notifications-digest',
    title: 'Digest giornaliero',
    categoryLabel: 'Feed e notifiche',
    description: 'Configura orario, numero di notizie e anteprima del riepilogo quotidiano',
    target: 'notifications',
    notificationSection: 'digest',
    keywords: ['digest', 'riepilogo', 'giornaliero', 'orario', 'notifiche', 'configura digest'],
  },
  {
    id: 'notifications-quiet-hours',
    title: 'Orari di silenzio',
    categoryLabel: 'Feed e notifiche',
    description: 'Sospendi le notifiche di sistema nelle fasce orarie scelte',
    target: 'notifications',
    notificationSection: 'quietHours',
    keywords: ['silenzio', 'orari di silenzio', 'non disturbare', 'notte', 'notifiche'],
  },
  {
    id: 'account-profile',
    title: 'Profilo e sincronizzazione cloud',
    categoryLabel: 'Account e sincronizzazione',
    description: 'Informazioni personali, accesso, sincronizzazione automatica ed elementi sincronizzati',
    target: 'cloud',
    accountSection: 'profile',
    keywords: [
      'account',
      'profilo',
      'informazioni personali',
      'email',
      'password',
      'google',
      'login',
      'accedi',
      'cloud',
      'sync',
      'sincronizza',
      'sincronizzazione',
      'automatica',
    ],
  },
  {
    id: 'account-devices',
    title: 'Dispositivi associati',
    categoryLabel: 'Account e sincronizzazione',
    description: 'Stato sessione del dispositivo attuale e sincronizzazione multi-dispositivo',
    target: 'cloud',
    accountSection: 'devices',
    keywords: ['dispositivi', 'associati', 'sessione', 'telefono', 'tablet', 'windows', 'account'],
  },
  {
    id: 'account-signout',
    title: 'Disconnetti account',
    categoryLabel: 'Account e sincronizzazione',
    description: 'Esci dall’account su questo dispositivo',
    target: 'cloud',
    accountSection: 'menu',
    keywords: ['disconnetti', 'esci', 'logout', 'signout', 'account'],
  },
  {
    id: 'account-delete',
    title: 'Elimina account',
    categoryLabel: 'Account e sincronizzazione',
    description: 'Cancellazione definitiva dell’account e dei dati sincronizzati',
    target: 'cloud',
    accountSection: 'delete',
    keywords: ['elimina', 'cancella', 'rimuovi', 'account', 'eliminazione', 'chiudi'],
  },
  {
    id: 'feed-refresh',
    anchorId: 'feed-refresh',
    title: 'Aggiornamento automatico delle notizie',
    categoryLabel: 'Feed e notifiche',
    description: 'Frequenza ad app aperta e aggiornamento manuale',
    target: 'feedPreferences',
    keywords: ['aggiornamento automatico', 'frequenza', 'notizie', 'feed', 'manuale'],
  },
  {
    id: 'performance-updates',
    title: 'Attività in background e app chiusa',
    categoryLabel: 'Prestazioni e spazio',
    description: 'Controllo in background, solo sotto Wi-Fi e prezzi Amazon',
    target: 'performance',
    performanceSection: 'updates',
    keywords: ['frequenza', 'app chiusa', 'background', 'wifi', 'wi-fi', 'amazon', 'prezzi', 'smartwatch'],
  },
  {
    id: 'performance-battery',
    title: 'Profili batteria e immagini su rete',
    categoryLabel: 'Prestazioni e spazio',
    description: 'Risparmio, Bilanciato, Reattivo, immagini su rete e diagnostica Android',
    target: 'performance',
    performanceSection: 'menu',
    keywords: ['batteria', 'prestazioni', 'risparmio', 'bilanciato', 'reattivo', 'immagini', 'android', 'diagnostica'],
  },
  {
    id: 'reading-stats',
    title: 'Statistiche di lettura',
    categoryLabel: 'Oggi',
    description: 'Tempo di lettura, categorie preferite, fonti più lette e cronologia',
    target: 'stats',
    keywords: ['statistiche', 'tempo', 'lettura', 'grafici', 'cronologia', 'categorie', 'fonti'],
  },
  {
    id: 'data-reading-tracking',
    anchorId: 'reading-tracking',
    title: 'Registrazione e azzeramento statistiche',
    categoryLabel: 'Informazioni e privacy',
    description: 'Attiva la registrazione locale o azzera statistiche di lettura',
    target: 'about',
    keywords: ['statistiche', 'azzera', 'reset', 'tracking', 'privacy', 'lettura'],
  },
  {
    id: 'data-backup-json',
    title: 'Backup JSON',
    categoryLabel: 'Account e sincronizzazione',
    description: 'Esporta una copia completa dei dati in formato JSON',
    target: 'cloud',
    accountSection: 'menu',
    anchorId: 'account-backup',
    keywords: ['backup', 'json', 'esporta', 'salva', 'copia', 'ripristino'],
  },
  {
    id: 'data-export-opml',
    title: 'Esporta OPML',
    categoryLabel: 'Account e sincronizzazione',
    description: 'Esporta l’elenco dei siti RSS in formato standard OPML',
    target: 'cloud',
    accountSection: 'menu',
    anchorId: 'account-backup',
    keywords: ['opml', 'esporta', 'rss', 'feed', 'backup'],
  },
  {
    id: 'data-import',
    title: 'Importa JSON / OPML',
    categoryLabel: 'Account e sincronizzazione',
    description: 'Ripristina un backup JSON o importa feed da un file OPML',
    target: 'cloud',
    accountSection: 'menu',
    anchorId: 'account-backup',
    keywords: ['importa', 'ripristina', 'json', 'opml', 'file', 'backup'],
  },
  {
    id: 'data-cache',
    title: 'Cache temporanea e pulizia cache',
    categoryLabel: 'Prestazioni e spazio',
    description: 'Spazio occupato dalla cache e pulizia sicura senza toccare preferiti o offline',
    target: 'dataPrivacy',
    keywords: ['cache', 'pulisci', 'pulizia', 'temporanea', 'spazio', 'memoria', 'archiviazione'],
  },
  {
    id: 'data-offline',
    title: 'Articoli offline e svuota archivio',
    categoryLabel: 'Prestazioni e spazio',
    description: 'Numero di articoli memorizzati offline e svuotamento archivio',
    target: 'dataPrivacy',
    keywords: ['offline', 'articoli', 'archivio', 'svuota', 'memoria', 'archiviazione'],
  },
  {
    id: 'data-privacy',
    title: 'Informativa privacy',
    categoryLabel: 'Informazioni e privacy',
    description: 'Consulta l’informativa sulla privacy di FeedMiao',
    target: 'about',
    anchorId: 'privacy-policy',
    keywords: ['privacy', 'informativa', 'dati', 'personali', 'gdpr'],
  },
  {
    id: 'about-updates',
    title: 'Aggiornamento app e versione',
    categoryLabel: 'Aggiornamento app',
    description: 'Verifica nuove versioni e stato dell’installazione',
    target: 'updates',
    keywords: ['aggiornamenti', 'versione', 'apk', 'github', 'release', 'update', 'beta', 'tester', 'canale', 'stabile'],
  },
  {
    id: 'about-diagnostics',
    title: 'Diagnostica',
    categoryLabel: 'Supporto',
    description: 'Consenso per errori e diagnostica periodica',
    target: 'diagnostics',
    keywords: ['diagnostica','report','ram','memoria','prestazioni','rete','cache','sincronizzazione','background','feedback','email','registro','log','tester'],
  },
  {
    id: 'about-bugs',
    title: 'Segnala un bug',
    categoryLabel: 'Supporto',
    description: 'Invia una segnalazione senza account',
    target: 'bugReport',
    keywords: ['bug', 'errore', 'segnala', 'assistenza', 'supporto', 'email'],
  },
  {
    id: 'about-info',
    title: 'Informazioni su FeedMiao',
    categoryLabel: 'Informazioni e privacy',
    description: 'Identità, versione installata e filosofia senza pubblicità',
    target: 'about',
    keywords: ['info', 'informazioni', 'feedmiao', 'versione', 'chi siamo', 'supporto'],
  },
];

function normalizeSearchToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function searchSettingsCatalog(rawQuery: string, _channel: UpdateChannel = 'stable'): SettingsSearchEntry[] {
  const q = normalizeSearchToken(rawQuery);
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  return SETTINGS_SEARCH_CATALOG.filter((item) => {
    const haystack = normalizeSearchToken(
      `${item.title} ${item.categoryLabel} ${item.description} ${item.keywords.join(' ')}`
    );
    return tokens.every((tok) => haystack.includes(tok));
  }).sort((a,b)=>{
    const score=(item:SettingsSearchEntry)=>{
      const title=normalizeSearchToken(item.title);
      return title===q?3:title.startsWith(q)?2:title.includes(q)?1:0;
    };
    return score(b)-score(a);
  });
}
