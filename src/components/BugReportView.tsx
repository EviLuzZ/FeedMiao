import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Inbox,
  Loader2,
  LogIn,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  deleteCloudBugReport,
  getPlatformLabel,
  isBugReportAdmin,
  listCloudBugReports,
  submitBugReportToCloud,
  updateCloudBugReportStatus,
  type CloudBugReport,
} from '../lib/bugReportsCloud';
import { getEffectiveInstalledVersion } from '../lib/appUpdater';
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
  onOpenAccount?: () => void;
  user?: User | null;
  emailVerified?: boolean;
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

export function BugReportView({
  onBack,
  onOpenAccount,
  user = null,
  emailVerified = false,
  context,
}: BugReportViewProps) {
  const isAdmin = isBugReportAdmin(user, emailVerified);
  const canSubmitOnline = Boolean(user && emailVerified);

  const [errorLogs, setErrorLogs] = useState<AppErrorLog[]>(() => readErrorLogs());
  const [reports, setReports] = useState<BugReportEntry[]>(() => readBugReports());

  const [category, setCategory] = useState<BugCategory>('Feed RSS');
  const [description, setDescription] = useState('');
  const [replyEmail, setReplyEmail] = useState(() => (user?.email ? user.email : ''));
  const [includeErrors, setIncludeErrors] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState<{
    tone: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [lastSavedReport, setLastSavedReport] = useState<BugReportEntry | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  // Admin-only cloud inbox state
  const [inboxItems, setInboxItems] = useState<CloudBugReport[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [inboxFilter, setInboxFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    return subscribeErrorStore(() => {
      setErrorLogs(readErrorLogs());
      setReports(readBugReports());
    });
  }, []);

  useEffect(() => {
    if (user?.email && !replyEmail) {
      setReplyEmail(user.email);
    }
  }, [user?.email, replyEmail]);

  const loadInbox = useCallback(async () => {
    if (!isAdmin) return;
    setInboxLoading(true);
    setInboxError(null);
    try {
      const items = await listCloudBugReports(50);
      setInboxItems(items);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      setInboxError(
        raw.includes('PERMISSION_DENIED') || raw.includes('permissions')
          ? 'Permessi insufficienti per leggere le segnalazioni ricevute.'
          : 'Impossibile caricare le segnalazioni in questo momento.'
      );
    } finally {
      setInboxLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      void loadInbox();
    }
  }, [isAdmin, loadInbox]);

  const flashCopied = (key: string) => {
    setCopiedId(key);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = description.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setSubmitNotice(null);

    const saved = saveBugReport({
      category,
      description: trimmed,
      includeErrors,
      context,
    });
    setLastSavedReport(saved);

    if (!canSubmitOnline) {
      setDescription('');
      setSubmitNotice({
        tone: 'warn',
        text: user
          ? 'Per inviare la segnalazione online verifica prima la tua email nella sezione Account. Il report è stato salvato in locale: puoi copiarlo o scaricarlo.'
          : 'Per inviare la segnalazione online è richiesto l’accesso al tuo account. Il report è stato salvato in locale: puoi copiarlo o scaricarlo.',
      });
      setSubmitting(false);
      return;
    }

    const deviceContext = `Tema: ${context.theme} · Palette: ${context.palette} · Font: ${context.font} (${context.textSize}) · Siti: ${context.feedCount} · Viewport: ${
      typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'n/d'
    }`;

    try {
      await submitBugReportToCloud({
        category,
        description: trimmed,
        reporterEmail: replyEmail,
        reporterUid: user?.uid ?? '',
        deviceContext,
        errorLogs,
        includeErrors,
        appVersion: getEffectiveInstalledVersion(),
      });
      setDescription('');
      setSubmitNotice({
        tone: 'ok',
        text: 'Segnalazione inviata allo sviluppatore e salvata anche sul dispositivo.',
      });
      if (isAdmin) {
        void loadInbox();
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const isCooldown = raw.includes('Attendi') || raw.includes('limite di 5');
      const isAuthError = raw.includes('account verificato') || raw.includes('PERMISSION_DENIED');
      setSubmitNotice({
        tone: 'warn',
        text: isCooldown
          ? `${raw} Il report è stato comunque salvato in locale.`
          : isAuthError
            ? 'Sessione non autorizzata: verifica di aver effettuato l’accesso con un’email confermata. Il report è salvato in locale.'
            : 'Non è stato possibile inviare subito online (connessione assente o servizio non raggiungibile). Il report è salvato qui sotto: puoi copiarlo o scaricarlo.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) flashCopied(key);
  };

  const handleToggleStatus = async (item: CloudBugReport) => {
    const nextStatus = item.status === 'open' ? 'resolved' : 'open';
    setBusyReportId(item.reportId);
    try {
      await updateCloudBugReportStatus(item.reportId, nextStatus);
      setInboxItems((prev) =>
        prev.map((r) => (r.reportId === item.reportId ? { ...r, status: nextStatus } : r))
      );
    } catch {
      setInboxError('Impossibile aggiornare lo stato della segnalazione.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleDeleteCloud = async (reportId: string) => {
    setBusyReportId(reportId);
    try {
      await deleteCloudBugReport(reportId);
      setInboxItems((prev) => prev.filter((r) => r.reportId !== reportId));
      setConfirmDeleteId(null);
      if (expandedReportId === reportId) setExpandedReportId(null);
    } catch {
      setInboxError('Impossibile eliminare la segnalazione.');
    } finally {
      setBusyReportId(null);
    }
  };

  const openCount = inboxItems.filter((i) => i.status === 'open').length;
  const resolvedCount = inboxItems.filter((i) => i.status === 'resolved').length;
  const filteredInbox = inboxItems.filter((item) => {
    if (inboxFilter === 'all') return true;
    return item.status === inboxFilter;
  });

  return (
    <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
      {/* Header */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Torna alle opzioni</span>
        </button>

        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
            Segnala un bug
          </h1>
          <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
            Invia una segnalazione direttamente allo sviluppatore o consulta gli errori registrati sul dispositivo.
          </p>
        </div>
      </div>

      {/* Admin-only Received Bug Reports Inbox */}
      {isAdmin && (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-royal/30 dark:border-pal-amethyst/40 p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0">
                <Inbox className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist leading-snug">
                  Segnalazioni ricevute
                </h2>
                <p className="text-xs text-pal-muted dark:text-pal-lilac">
                  Solo amministratore ·{' '}
                  <span className="font-mono tabular-nums">{openCount}</span> aperte
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadInbox()}
              disabled={inboxLoading}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-pal-amethyst/25 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? 'animate-spin' : ''}`} />
              <span>Aggiorna</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25">
            {(
              [
                { id: 'open', label: `Aperte (${openCount})` },
                { id: 'resolved', label: `Risolte (${resolvedCount})` },
                { id: 'all', label: `Tutte (${inboxItems.length})` },
              ] as const
            ).map((tab) => {
              const active = inboxFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInboxFilter(tab.id)}
                  className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors truncate ${
                    active
                      ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                      : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {inboxError && (
            <p className="text-xs text-rose-700 dark:text-rose-300">{inboxError}</p>
          )}

          {inboxLoading && inboxItems.length === 0 ? (
            <div className="flex items-center gap-2 py-4 text-xs text-pal-muted dark:text-pal-lilac">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Caricamento segnalazioni…</span>
            </div>
          ) : filteredInbox.length === 0 ? (
            <p className="text-xs text-pal-muted dark:text-pal-lilac py-2">
              {inboxFilter === 'open'
                ? 'Nessuna segnalazione aperta al momento.'
                : 'Nessuna segnalazione in questa vista.'}
            </p>
          ) : (
            <div className="divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/20 max-h-96 overflow-y-auto pr-1">
              {filteredInbox.map((item) => {
                const expanded = expandedReportId === item.reportId;
                const busy = busyReportId === item.reportId;
                return (
                  <div key={item.reportId} className="py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReportId((curr) =>
                            curr === item.reportId ? null : item.reportId
                          )
                        }
                        className="min-w-0 flex-1 text-left space-y-1"
                      >
                        <p className="text-[11px] font-semibold text-pal-royal dark:text-pal-amethyst flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{getPlatformLabel(item.platform)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">v{item.appVersion}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-normal text-pal-muted dark:text-pal-lilac/80">
                            {formatRelativeTimeIt(item.createdAtIso)}
                          </span>
                        </p>
                        <p
                          className={`text-sm text-pal-deep dark:text-pal-mist leading-snug break-words ${
                            expanded ? '' : 'line-clamp-2'
                          }`}
                        >
                          {item.description}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReportId((curr) =>
                            curr === item.reportId ? null : item.reportId
                          )
                        }
                        aria-label={expanded ? 'Comprimi dettagli' : 'Espandi dettagli'}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40 shrink-0"
                      >
                        {expanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    {expanded && (
                      <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-pal-amethyst/25 p-3 space-y-2 text-xs">
                        {item.reporterEmail && (
                          <p className="text-pal-deep dark:text-pal-mist break-all">
                            <span className="font-semibold">Email utente:</span>{' '}
                            {item.reporterEmail}
                          </p>
                        )}
                        {item.deviceContext && (
                          <p className="text-pal-muted dark:text-pal-lilac leading-relaxed">
                            {item.deviceContext}
                          </p>
                        )}
                        {item.errorLogs.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
                            <p className="font-semibold text-pal-deep dark:text-pal-mist">
                              Errori allegati ({item.errorLogs.length})
                            </p>
                            <ul className="space-y-1 font-mono text-[11px] text-pal-muted dark:text-pal-lilac/85">
                              {item.errorLogs.map((line, idx) => (
                                <li key={`${item.reportId}_log_${idx}`} className="break-words">
                                  {line}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleStatus(item)}
                        className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
                      >
                        {item.status === 'open' ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Segna risolta</span>
                          </>
                        ) : (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Riapri</span>
                          </>
                        )}
                      </button>

                      {confirmDeleteId === item.reportId ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteCloud(item.reportId)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          Conferma elimina
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(item.reportId)}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg text-xs font-semibold text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Elimina</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Bug Report Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-4"
      >
        <div>
          <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
            Nuova segnalazione
          </h2>
          <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
            {canSubmitOnline
              ? 'Viene inviata in modo privato allo sviluppatore e resta anche salvata in locale come ricevuta.'
              : 'L’invio diretto online richiede un account con email verificata. Puoi comunque salvare il report in locale.'}
          </p>
        </div>

        {!canSubmitOnline && (
          <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist flex-1 min-w-[200px]">
              {user
                ? 'Account collegato ma email non ancora verificata: confermala per inviare segnalazioni online.'
                : 'Accedi per inviare la segnalazione direttamente allo sviluppatore (protezione antispam).'}
            </p>
            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{user ? 'Verifica email' : 'Accedi'}</span>
              </button>
            )}
          </div>
        )}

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

        {/* Optional reply email */}
        <div className="space-y-1.5">
          <label
            htmlFor="bug-reply-email"
            className="block text-xs font-semibold text-pal-deep dark:text-pal-mist"
          >
            Email per una risposta <span className="font-normal text-pal-muted dark:text-pal-lilac">(facoltativa)</span>
          </label>
          <input
            id="bug-reply-email"
            type="email"
            maxLength={160}
            value={replyEmail}
            onChange={(e) => setReplyEmail(e.target.value)}
            placeholder="nome@esempio.it"
            className="w-full min-h-[42px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/30 px-3.5 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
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
          disabled={!description.trim() || submitting}
          className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-45 text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Invio in corso…</span>
            </>
          ) : canSubmitOnline ? (
            <>
              <Send className="w-4 h-4" />
              <span>Invia segnalazione</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Salva report in locale</span>
            </>
          )}
        </button>

        {lastSavedReport && submitNotice && (
          <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-amethyst/45 dark:border-pal-lilac/30 p-3.5 space-y-2.5">
            <p
              className={`text-xs font-semibold ${
                submitNotice.tone === 'ok'
                  ? 'text-pal-deep dark:text-pal-mist'
                  : 'text-amber-800 dark:text-amber-200'
              }`}
            >
              {submitNotice.text}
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

      {/* Local Diagnostics: Saved Reports + Error Log unified */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
        {reports.length > 0 && (
          <div className="p-4 sm:p-5 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Segnalazioni salvate sul dispositivo
              </h2>
              <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
                {reports.length}
              </span>
            </div>

            <div className="divide-y divide-pal-lilac/40 dark:divide-pal-amethyst/18">
              {reports.slice(0, 5).map((rep) => (
                <div key={rep.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-[11px] font-semibold text-pal-royal dark:text-pal-lilac">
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
                      className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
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
                      className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-pal-amethyst/25 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 transition-colors"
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
            <div className="divide-y divide-pal-lilac/40 dark:divide-pal-amethyst/18 max-h-80 overflow-y-auto pr-1">
              {errorLogs.map((log) => (
                <div key={log.id} className="py-2.5 space-y-1">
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
      </div>
    </section>
  );
}
