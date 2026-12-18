import { APP_NAME, APP_VERSION } from './appInfo';

export type ErrorSource = 'runtime' | 'promise' | 'ui' | 'rss' | 'drive' | 'network';

export interface AppErrorLog {
  id: string;
  timestamp: string;
  source: ErrorSource;
  message: string;
  details?: string;
}

export type BugCategory =
  | 'Feed RSS'
  | 'Grafica e tema'
  | 'Sincronizzazione'
  | 'Statistiche'
  | 'Altro';

export interface BugReportEntry {
  id: string;
  createdAt: string;
  category: BugCategory;
  description: string;
  attachedErrorsCount: number;
  diagnosticText: string;
}

export const BUG_CATEGORIES: readonly BugCategory[] = [
  'Feed RSS',
  'Grafica e tema',
  'Sincronizzazione',
  'Statistiche',
  'Altro',
];

const LS_ERROR_LOGS_KEY = 'sfoglia_error_logs_v1';
const LS_BUG_REPORTS_KEY = 'sfoglia_bug_reports_v1';
const MAX_ERROR_LOGS = 50;
const MAX_BUG_REPORTS = 30;

type Listener = () => void;
const listeners = new Set<Listener>();
let globalListenersInstalled = false;

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

function scrubSensitiveText(raw: string, maxLen: number): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redatto]')
    .replace(/(access_token|token|apikey|api_key|key)=([^&\s]+)/gi, '$1=[redatto]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function readErrorLogs(): AppErrorLog[] {
  try {
    const raw = localStorage.getItem(LS_ERROR_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: AppErrorLog[] = [];
    for (const item of parsed.slice(0, MAX_ERROR_LOGS)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<AppErrorLog>;
      if (typeof rec.message !== 'string' || !rec.message.trim()) continue;
      clean.push({
        id:
          typeof rec.id === 'string' && rec.id
            ? rec.id
            : `err_${Math.random().toString(36).slice(2, 9)}`,
        timestamp:
          typeof rec.timestamp === 'string' && !Number.isNaN(new Date(rec.timestamp).getTime())
            ? rec.timestamp
            : new Date().toISOString(),
        source:
          rec.source === 'runtime' ||
          rec.source === 'promise' ||
          rec.source === 'ui' ||
          rec.source === 'rss' ||
          rec.source === 'drive' ||
          rec.source === 'network'
            ? rec.source
            : 'runtime',
        message: scrubSensitiveText(rec.message, 320),
        details:
          typeof rec.details === 'string' && rec.details.trim()
            ? scrubSensitiveText(rec.details, 600)
            : undefined,
      });
    }
    return clean;
  } catch {
    return [];
  }
}

function writeErrorLogs(logs: AppErrorLog[]) {
  try {
    localStorage.setItem(LS_ERROR_LOGS_KEY, JSON.stringify(logs.slice(0, MAX_ERROR_LOGS)));
  } catch {
    // Ignore storage quota / private mode error
  }
}

export function logAppError(input: {
  source: ErrorSource;
  message: string;
  details?: string;
}): void {
  const cleanMessage = scrubSensitiveText(input.message || 'Errore sconosciuto', 320);
  if (!cleanMessage) return;

  // Ignore harmless ResizeObserver or HMR WebSocket browser noise
  const lower = cleanMessage.toLowerCase();
  if (
    lower.includes('resizeobserver loop') ||
    lower.includes('websocket') ||
    lower.includes('hmr')
  ) {
    return;
  }

  const existing = readErrorLogs();
  const latest = existing[0];
  // Deduplicate identical consecutive error within 5 seconds
  if (
    latest &&
    latest.source === input.source &&
    latest.message === cleanMessage &&
    Date.now() - new Date(latest.timestamp).getTime() < 5000
  ) {
    return;
  }

  const entry: AppErrorLog = {
    id: `err_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    source: input.source,
    message: cleanMessage,
    details: input.details ? scrubSensitiveText(input.details, 600) : undefined,
  };

  writeErrorLogs([entry, ...existing].slice(0, MAX_ERROR_LOGS));
  notifyListeners();
}

export function clearErrorLogs(): void {
  try {
    localStorage.removeItem(LS_ERROR_LOGS_KEY);
  } catch {
    // Ignore storage error
  }
  notifyListeners();
}

export function readBugReports(): BugReportEntry[] {
  try {
    const raw = localStorage.getItem(LS_BUG_REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: BugReportEntry[] = [];
    for (const item of parsed.slice(0, MAX_BUG_REPORTS)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<BugReportEntry>;
      if (typeof rec.description !== 'string' || !rec.description.trim()) continue;
      clean.push({
        id:
          typeof rec.id === 'string' && rec.id
            ? rec.id
            : `bug_${Math.random().toString(36).slice(2, 9)}`,
        createdAt:
          typeof rec.createdAt === 'string' && !Number.isNaN(new Date(rec.createdAt).getTime())
            ? rec.createdAt
            : new Date().toISOString(),
        category: BUG_CATEGORIES.includes(rec.category as BugCategory)
          ? (rec.category as BugCategory)
          : 'Altro',
        description: rec.description.trim().slice(0, 1500),
        attachedErrorsCount:
          typeof rec.attachedErrorsCount === 'number' && Number.isFinite(rec.attachedErrorsCount)
            ? Math.max(0, Math.round(rec.attachedErrorsCount))
            : 0,
        diagnosticText:
          typeof rec.diagnosticText === 'string' ? rec.diagnosticText.slice(0, 8000) : '',
      });
    }
    return clean;
  } catch {
    return [];
  }
}

export function saveBugReport(input: {
  category: BugCategory;
  description: string;
  includeErrors: boolean;
  context: {
    theme: string;
    palette: string;
    font: string;
    textSize: string;
    feedCount: number;
  };
}): BugReportEntry {
  const cleanDescription = input.description.trim().slice(0, 1500);
  const logs = input.includeErrors ? readErrorLogs().slice(0, 15) : [];
  const createdAt = new Date().toISOString();

  const lines: string[] = [
    `=== Segnalazione bug · ${APP_NAME} v${APP_VERSION} ===`,
    `Data: ${new Date(createdAt).toLocaleString('it-IT')}`,
    `Categoria: ${input.category}`,
    `Tema: ${input.context.theme} · Palette: ${input.context.palette} · Font: ${input.context.font} (${input.context.textSize})`,
    `Siti salvati: ${input.context.feedCount}`,
    `Viewport: ${typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'n/d'}`,
    '',
    'Descrizione:',
    cleanDescription,
  ];

  if (logs.length > 0) {
    lines.push('', `Errori registrati (${logs.length}):`);
    for (const log of logs) {
      const time = new Date(log.timestamp).toLocaleString('it-IT');
      lines.push(
        `- [${time}] (${getErrorSourceLabel(log.source)}) ${log.message}${
          log.details ? ` — ${log.details}` : ''
        }`
      );
    }
  } else if (input.includeErrors) {
    lines.push('', 'Errori registrati: nessuno');
  }

  const entry: BugReportEntry = {
    id: `bug_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt,
    category: input.category,
    description: cleanDescription,
    attachedErrorsCount: logs.length,
    diagnosticText: lines.join('\n').slice(0, 8000),
  };

  const existing = readBugReports();
  try {
    localStorage.setItem(
      LS_BUG_REPORTS_KEY,
      JSON.stringify([entry, ...existing].slice(0, MAX_BUG_REPORTS))
    );
  } catch {
    // Ignore storage error
  }
  notifyListeners();
  return entry;
}

export function deleteBugReport(id: string): void {
  const next = readBugReports().filter((r) => r.id !== id);
  try {
    localStorage.setItem(LS_BUG_REPORTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  notifyListeners();
}

export function formatErrorLogsAsText(logs: AppErrorLog[]): string {
  if (logs.length === 0) return `Nessun errore registrato su ${APP_NAME}.`;
  return logs
    .map((log) => {
      const time = new Date(log.timestamp).toLocaleString('it-IT');
      return `[${time}] (${getErrorSourceLabel(log.source)}) ${log.message}${
        log.details ? ` — ${log.details}` : ''
      }`;
    })
    .join('\n');
}

export function getErrorSourceLabel(source: ErrorSource): string {
  switch (source) {
    case 'rss':
      return 'Feed RSS';
    case 'drive':
      return 'Google Drive';
    case 'ui':
      return 'Interfaccia';
    case 'network':
      return 'Rete';
    case 'promise':
      return 'Operazione asincrona';
    default:
      return 'Sistema';
  }
}

export function subscribeErrorStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function installGlobalErrorListeners(): void {
  if (globalListenersInstalled || typeof window === 'undefined') return;
  globalListenersInstalled = true;

  window.addEventListener('error', (event) => {
    const message =
      event.error instanceof Error
        ? event.error.message
        : event.message || 'Errore imprevisto di esecuzione';
    const location = event.filename
      ? `${event.filename.split('/').pop()}:${event.lineno || 0}`
      : undefined;
    logAppError({
      source: 'runtime',
      message,
      details: location,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Promessa non gestita';
    logAppError({
      source: 'promise',
      message,
    });
  });
}
