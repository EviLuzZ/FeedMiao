import { useEffect, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import { clearErrorLogs, formatErrorLogsAsText, getErrorSourceLabel, readErrorLogs, subscribeErrorStore } from '../lib/errorLogger';
import { formatRelativeTimeIt } from '../types/feed';
import { copyToClipboard } from '../lib/testerFeedback';

export function LocalErrorLogView() {
  const [errorLogs, setErrorLogs] = useState(readErrorLogs);
  const [copiedId, setCopiedId] = useState<string|null>(null);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  useEffect(() => subscribeErrorStore(() => setErrorLogs(readErrorLogs())), []);
  const handleCopyText = async (id: string, text: string) => {
    if (await copyToClipboard(text)) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(current => current === id ? null : current), 2000);
    }
  };
  return <details className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
    <summary className="px-4 py-3 cursor-pointer text-sm font-semibold">Registro errori locale ({errorLogs.length})</summary>
    <p className="px-4 text-xs text-pal-muted dark:text-pal-lilac/85">I log restano sul dispositivo. Controlla il contenuto prima di condividerlo.</p>
    <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Errori registrati
                </h3>
                <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac/80">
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
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-deep dark:text-pal-mist transition-colors"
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
                      className="min-h-[38px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold transition-colors"
                    >
                      Conferma
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearLogs(true)}
                      className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Pulisci</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {errorLogs.length === 0 ? (
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/80">
                Nessun errore registrato sul dispositivo.
              </p>
            ) : (
              <div className="divide-y divide-pal-lilac/35 dark:divide-white/[0.06] max-h-80 overflow-y-auto pr-1">
                {errorLogs.map((log) => (
                  <div key={log.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-pal-muted dark:text-pal-lilac/80">
                      <span className="font-semibold text-pal-royal dark:text-pal-amethyst">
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
                      <p className="text-[11px] font-mono text-pal-muted dark:text-pal-lilac/75 truncate">
                        {log.details}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
  </details>;
}
