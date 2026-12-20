import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Send,
  Trash2,
} from 'lucide-react';
import {
  BUG_CATEGORIES,
  clearErrorLogs,
  deleteBugReport,
  formatErrorLogsAsText,
  getErrorSourceLabel,
  readBugReports,
  readErrorLogs,
  saveBugReport,
  subscribeErrorStore,
  type AppErrorLog,
  type BugCategory,
  type BugReportEntry,
} from '../lib/errorLogger';
import { formatRelativeTimeIt } from '../types/feed';

interface BugReportViewProps {
  onBack: () => void;
  context: {
    theme: string;
    palette: string;
    font: string;
    textSize: string;
    feedCount: number;
  };
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function BugReportView({ onBack, context }: BugReportViewProps) {
  const [errorLogs, setErrorLogs] = useState<AppErrorLog[]>(() => readErrorLogs());
  const [reports, setReports] = useState<BugReportEntry[]>(() => readBugReports());

  const [category, setCategory] = useState<BugCategory>('Feed RSS');
  const [description, setDescription] = useState('');
  const [includeErrors, setIncludeErrors] = useState(true);
  const [lastSavedReport, setLastSavedReport] = useState<BugReportEntry | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  useEffect(() => {
    return subscribeErrorStore(() => {
      setErrorLogs(readErrorLogs());
      setReports(readBugReports());
    });
  }, []);

  const flashCopied = (key: string) => {
    setCopiedId(key);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = description.trim();
    if (!trimmed) return;

    const saved = saveBugReport({
      category,
      description: trimmed,
      includeErrors,
      context,
    });
    setLastSavedReport(saved);
    setDescription('');
  };

  const handleCopyText = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) flashCopied(key);
  };

  return (
    <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Torna alle impostazioni</span>
        </button>

        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
            Segnala un bug
          </h1>
          <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
            Descrivi un problema e consulta gli errori registrati automaticamente sul dispositivo.
          </p>
        </div>
      </div>

      {/* Bug Report Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4"
      >
        <div>
          <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
            Nuova segnalazione
          </h2>
          <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
            Puoi salvare il report, copiarlo o scaricarlo completo di dettagli tecnici.
          </p>
        </div>

        {/* Category selector */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-pal-deep dark:text-pal-mist">
            Area del problema
          </span>
          <div
            role="radiogroup"
            aria-label="Area del problema"
            className="flex flex-wrap gap-2"
          >
            {BUG_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                      : 'bg-pal-mist dark:bg-pal-dark-bg/60 border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Description input */}
        <div className="space-y-1.5">
          <label
            htmlFor="bug-description"
            className="block text-xs font-semibold text-pal-deep dark:text-pal-mist"
          >
            Cosa è successo?
          </label>
          <textarea
            id="bug-description"
            rows={4}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Es. Ho aggiunto un sito nella sezione Siti ma gli articoli non si caricano…"
            className="w-full rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/30 p-3.5 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst resize-y"
          />
        </div>

        {/* Attach recorded errors option */}
        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeErrors}
            onChange={(e) => setIncludeErrors(e.target.checked)}
            className="h-4 w-4 rounded accent-pal-royal dark:accent-pal-amethyst"
          />
          <span className="text-xs text-pal-muted dark:text-pal-lilac">
            Allega gli errori registrati ({errorLogs.length}) e le impostazioni attive
          </span>
        </label>

        <button
          type="submit"
          disabled={!description.trim()}
          className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-45 text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors"
        >
          <Send className="w-4 h-4" />
          <span>Salva segnalazione</span>
        </button>

        {lastSavedReport && (
          <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-amethyst/45 dark:border-pal-lilac/30 p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist">
              Segnalazione salvata con successo.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    `saved_${lastSavedReport.id}`,
                    lastSavedReport.diagnosticText
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg text-xs font-semibold transition-colors"
              >
                {copiedId === `saved_${lastSavedReport.id}` ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copiato</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copia report</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `feedmiao-bug-${lastSavedReport.createdAt.slice(0, 10)}.txt`,
                    lastSavedReport.diagnosticText
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Scarica .txt</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Saved Reports List */}
      {reports.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Segnalazioni salvate
            </h2>
            <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
              {reports.length}
            </span>
          </div>

          <div className="divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/20">
            {reports.slice(0, 5).map((rep) => (
              <div key={rep.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-pal-royal dark:text-pal-lilac">
                    {rep.category}
                    <span aria-hidden="true" className="mx-1.5">
                      ·
                    </span>
                    <span className="font-normal text-pal-muted dark:text-pal-lilac/80">
                      {formatRelativeTimeIt(rep.createdAt)}
                    </span>
                  </p>
                  <p className="text-sm text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                    {rep.description}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyText(rep.id, rep.diagnosticText)}
                    aria-label="Copia segnalazione"
                    title="Copia segnalazione"
                    className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
                  >
                    {copiedId === rep.id ? (
                      <Check className="w-4 h-4 text-pal-royal dark:text-pal-lilac" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteBugReport(rep.id);
                      if (lastSavedReport?.id === rep.id) setLastSavedReport(null);
                    }}
                    aria-label="Elimina segnalazione"
                    title="Elimina segnalazione"
                    className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recorded Errors Log */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Registro errori
            </h2>
            <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
              <span className="font-mono tabular-nums">{errorLogs.length}</span>{' '}
              {errorLogs.length === 1 ? 'errore registrato' : 'errori registrati'} in locale
            </p>
          </div>

          {errorLogs.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopyText('all_logs', formatErrorLogsAsText(errorLogs))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 transition-colors"
              >
                {copiedId === 'all_logs' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copiati</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copia log</span>
                  </>
                )}
              </button>

              {confirmClearLogs ? (
                <button
                  type="button"
                  onClick={() => {
                    clearErrorLogs();
                    setConfirmClearLogs(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                >
                  Conferma
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearLogs(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Pulisci</span>
                </button>
              )}
            </div>
          )}
        </div>

        {errorLogs.length === 0 ? (
          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            Nessun errore registrato. Eventuali errori di caricamento o di sistema verranno salvati qui automaticamente.
          </p>
        ) : (
          <div className="divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/20 max-h-80 overflow-y-auto pr-1">
            {errorLogs.map((log) => (
              <div key={log.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-pal-muted dark:text-pal-lilac">
                  <span className="font-semibold text-pal-royal dark:text-pal-lilac">
                    {getErrorSourceLabel(log.source)}
                  </span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatRelativeTimeIt(log.timestamp)}
                  </span>
                </div>
                <p className="text-xs font-medium text-pal-deep dark:text-pal-mist leading-relaxed break-words">
                  {log.message}
                </p>
                {log.details && (
                  <p className="text-[11px] font-mono text-pal-muted dark:text-pal-lilac/80 truncate">
                    {log.details}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
