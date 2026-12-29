const FEED_LAST_OK_KEY = 'feedmiao_feed_last_ok';
const AMAZON_LAST_OK_KEY = 'feedmiao_amazon_last_ok';

function loadTimestampMap(storageKey: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'string' && val.trim()) {
        out[key] = val;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveTimestampMap(storageKey: string, map: Record<string, string>): void {
  try {
    const entries = Object.entries(map).slice(-500);
    window.localStorage.setItem(
      storageKey,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadFeedLastSuccessMap(): Record<string, string> {
  return loadTimestampMap(FEED_LAST_OK_KEY);
}

export function saveFeedLastSuccessMap(map: Record<string, string>): void {
  saveTimestampMap(FEED_LAST_OK_KEY, map);
}

export function loadAmazonLastSuccessMap(): Record<string, string> {
  return loadTimestampMap(AMAZON_LAST_OK_KEY);
}

export function saveAmazonLastSuccessMap(map: Record<string, string>): void {
  saveTimestampMap(AMAZON_LAST_OK_KEY, map);
}

export function formatFriendlyError(
  rawError?: string | null,
  fallback = 'Operazione non riuscita al momento. Riprova tra poco.'
): string {
  if (!rawError || typeof rawError !== 'string') return fallback;
  const cleaned = rawError.trim();
  if (!cleaned) return fallback;
  const lower = cleaned.toLowerCase();

  if (lower.startsWith('aggiornamento sospeso temporaneamente')) return cleaned;
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('err_network') ||
    lower.includes('offline')
  ) {
    return 'Connessione assente o instabile. Controlla la rete e riprova.';
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('tempo scaduto') || lower.includes('abort')) {
    return 'Il sito ha impiegato troppo tempo a rispondere. Riprova tra poco.';
  }
  if (lower.includes('cors')) {
    return 'Il sito ha bloccato la lettura diretta. Riprova più tardi.';
  }
  if (lower.includes('http 429') || lower.includes('troppe richieste') || lower.includes('rate limit')) {
    return 'Troppe richieste ravvicinate. Attendi qualche istante e riprova.';
  }
  if (lower.includes('http 410')) return 'Feed non più disponibile (HTTP 410). Verifica o modifica l’indirizzo.';
  if (lower.includes('xml valido') || lower.includes('rss/atom valido')) return 'Il sito non ha restituito un feed RSS/Atom valido. Verifica l’indirizzo della fonte.';
  if (lower.includes('http 404')) {
    return 'Pagina o feed non trovato (errore 404). Verifica l’indirizzo.';
  }
  if (lower.includes('http 401') || lower.includes('http 403')) {
    return 'Accesso negato dal sito (errore di autorizzazione).';
  }
  if (/http 5\d\d/.test(lower)) {
    return 'Il sito sta avendo problemi temporanei. Riprova tra poco.';
  }
  if (lower.includes('risposta troppo grande')) {
    return 'La pagina è troppo pesante da leggere direttamente.';
  }
  if (lower.includes('json') || lower.includes('unexpected token')) {
    return 'Risposta non valida dal server. Riprova tra poco.';
  }
  return cleaned;
}

/** Avoid showing expired retry deadlines, including dates on the following day. */
export function formatRetryAt(value?: string, now = Date.now()): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time <= now) return null;
  const date = new Date(time);
  return date.toLocaleString('it-IT', { ...(date.toDateString() === new Date(now).toDateString() ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' });
}

/** Cached responses cannot advance the last actual verification. */
export function latestVerifiedTimestamp(statuses: readonly {ok:boolean;validatedAt?:string;fromCache?:boolean}[], fetchedAt?:string):string|null {
  let latest:string|null=null;
  for(const status of statuses) {
    if(!status.ok)continue;
    const actual=status.validatedAt||(!status.fromCache?fetchedAt:undefined);
    if(actual&&Number.isFinite(Date.parse(actual))&&(!latest||Date.parse(actual)>Date.parse(latest)))latest=actual;
  }
  return latest;
}
export function advanceVerifiedTimestamp(previous:string|null,latest:string|null):string|null {
  return latest&&(!previous||!Number.isFinite(Date.parse(previous))||Date.parse(latest)>Date.parse(previous))?latest:previous;
}
