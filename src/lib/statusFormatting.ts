export interface NavVisibility {
  telegram: boolean;
  youtube: boolean;
  amazon: boolean;
}

export const DEFAULT_NAV_VISIBILITY: NavVisibility = {
  telegram: true,
  youtube: true,
  amazon: true,
};

const NAV_VISIBILITY_KEY = 'feedmiao_nav_visibility';
const FEED_LAST_OK_KEY = 'feedmiao_feed_last_ok';
const AMAZON_LAST_OK_KEY = 'feedmiao_amazon_last_ok';

export function loadNavVisibility(): NavVisibility {
  try {
    const raw = window.localStorage.getItem(NAV_VISIBILITY_KEY);
    if (!raw) return { ...DEFAULT_NAV_VISIBILITY };
    const parsed = JSON.parse(raw) as Partial<Record<keyof NavVisibility, unknown>>;
    return {
      telegram: typeof parsed.telegram === 'boolean' ? parsed.telegram : true,
      youtube: typeof parsed.youtube === 'boolean' ? parsed.youtube : true,
      amazon: typeof parsed.amazon === 'boolean' ? parsed.amazon : true,
    };
  } catch {
    return { ...DEFAULT_NAV_VISIBILITY };
  }
}

export function saveNavVisibility(value: NavVisibility): void {
  try {
    window.localStorage.setItem(NAV_VISIBILITY_KEY, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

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
