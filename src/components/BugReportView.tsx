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
  RefreshCw,
  RotateCcw,
  Mail,
  Trash2,
} from 'lucide-react';
import {
  deleteCloudBugReport,
  getPlatformLabel,
  isBugReportAdmin,
  listCloudBugReports,
  updateCloudBugReportStatus,
  type CloudBugReport,
} from '../lib/bugReportsCloud';
import { buildBugReportDraft, copyToClipboard, FEEDBACK_EMAIL, openFeedbackDraft } from '../lib/testerFeedback';
import {
  BUG_CATEGORIES,
  deleteBugReport,
  readBugReports,
  saveBugReport,
  subscribeErrorStore,
  type BugCategory,
  type BugReportEntry,
} from '../lib/errorLogger';
import { formatRelativeTimeIt } from '../types/feed';

interface BugReportViewProps {
  onBack: () => void;
  user?: User | null;
  emailVerified?: boolean;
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

export function BugReportView({
  onBack,
  user = null,
  emailVerified = false,
}: BugReportViewProps) {
  const isAdmin = isBugReportAdmin(user, emailVerified);

  const [reports, setReports] = useState<BugReportEntry[]>(() => readBugReports());

  const [category, setCategory] = useState<BugCategory>('Feed RSS');
  const [description, setDescription] = useState('');
  const [submitNotice, setSubmitNotice] = useState<{
    tone: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [lastSavedReport, setLastSavedReport] = useState<BugReportEntry | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
      setReports(readBugReports());
    });
  }, []);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = description.trim();
    if (!trimmed) return;
    const draft = buildBugReportDraft(category, trimmed);
    const saved = saveBugReport({ category, description: trimmed, draftText: draft.body });
    setLastSavedReport(saved);
    const result = openFeedbackDraft(draft, '', '');
    setSubmitNotice(result === 'unavailable'
      ? { tone: 'warn', text: 'Impossibile aprire la bozza email. Copia il report e invialo a ' + FEEDBACK_EMAIL + '.' }
      : { tone: 'ok', text: 'Conferma l’invio nella tua app email. Nessun messaggio è stato inviato automaticamente.' });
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
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      <header className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Torna indietro"
          className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={2} />
        </button>
        <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
          Segnala un bug
        </h1>
      </header>

      {/* Admin-only Received Bug Reports Inbox */}
      {isAdmin && (
        <div className="space-y-1.5">
          <div className="px-1 flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Storico segnalazioni cloud ({openCount} aperte)
            </h2>
            <button
              type="button"
              onClick={() => void loadInbox()}
              disabled={inboxLoading}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-pal-royal dark:text-pal-amethyst hover:underline disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${inboxLoading ? 'animate-spin' : ''}`} />
              <span>Aggiorna</span>
            </button>
          </div>

          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs text-pal-muted dark:text-pal-lilac/80">
              <Inbox className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0" />
              <span>Area amministratore · report ricevuti tramite le versioni precedenti</span>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/75 border border-pal-lilac/65 dark:border-white/[0.08]">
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
                    className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors truncate ${
                      active
                        ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                        : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {inboxError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{inboxError}</p>
            )}

            {inboxLoading && inboxItems.length === 0 ? (
              <div className="flex items-center gap-2 py-3 text-xs text-pal-muted dark:text-pal-lilac">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Caricamento segnalazioni…</span>
              </div>
            ) : filteredInbox.length === 0 ? (
              <p className="text-xs text-pal-muted dark:text-pal-lilac py-1">
                {inboxFilter === 'open'
                  ? 'Nessuna segnalazione aperta al momento.'
                  : 'Nessuna segnalazione in questa vista.'}
              </p>
            ) : (
              <div className="divide-y divide-pal-lilac/40 dark:divide-white/[0.07] max-h-96 overflow-y-auto pr-1">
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
                          className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.06] shrink-0"
                        >
                          {expanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {expanded && (
                        <div className="rounded-xl bg-pal-mist/70 dark:bg-pal-dark-bg border border-pal-lilac/60 dark:border-white/[0.08] p-3 space-y-2 text-xs">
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
                            <div className="space-y-1 pt-1 border-t border-pal-lilac/40 dark:border-white/[0.07]">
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
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-deep dark:text-pal-mist disabled:opacity-50 transition-colors"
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
                            className="min-h-[36px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold disabled:opacity-50"
                          >
                            Conferma elimina
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(item.reportId)}
                            className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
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
        </div>
      )}

      {/* NUOVA SEGNALAZIONE */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Nuova segnalazione
        </h2>
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-4"
        >
          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">Destinatario: <strong>{FEEDBACK_EMAIL}</strong>. Non serve un account FeedMiao.</p>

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
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-pal-royal border-pal-royal text-white dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                        : 'bg-pal-mist/60 dark:bg-pal-dark-bg/60 border-pal-lilac/65 dark:border-white/[0.09] text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Description */}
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
              placeholder="Es. Ho aggiunto un sito ma gli articoli non si caricano…"
              className="w-full rounded-xl bg-pal-mist/70 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] p-3.5 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:border-pal-royal dark:focus:border-pal-amethyst resize-y"
            />
          </div>

          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">La bozza include versione, canale e, su Android, modello del dispositivo e versione del sistema. Puoi controllarli o modificarli prima dell’invio e aggiungere uno screenshot dalla tua app email. Non inserire password o altri dati sensibili.</p>
          <button type="submit" disabled={!description.trim()} className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-45 text-white dark:text-pal-dark-bg text-sm font-semibold transition-colors">
            <Mail className="w-4 h-4"/> Apri bozza email
          </button>

          {lastSavedReport && submitNotice && (
            <div className="rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg border border-pal-lilac/65 dark:border-white/[0.1] p-3.5 space-y-2.5">
              <p role="status"
                className={`text-xs font-medium leading-relaxed ${
                  submitNotice.tone === 'ok'
                    ? 'text-pal-deep dark:text-pal-mist'
                    : 'text-amber-700 dark:text-amber-300'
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
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg text-xs font-semibold transition-colors"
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
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-deep dark:text-pal-mist transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Scarica .txt</span>
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* STORICO LOCALE */}
      {reports.length > 0 && <details className="space-y-1.5">
        <summary className="px-1 py-2 text-sm font-semibold cursor-pointer">Segnalazioni salvate ({reports.length})</summary>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
          {reports.length > 0 && (
            <div className="p-4 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Copie locali (non indicano l’avvenuto invio)
                </h3>
                <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {reports.length}
                </span>
              </div>

              <div className="divide-y divide-pal-lilac/35 dark:divide-white/[0.06]">
                {reports.map((rep) => (
                  <div key={rep.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[11px] font-semibold text-pal-royal dark:text-pal-amethyst">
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
                        className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.06] transition-colors"
                      >
                        {copiedId === rep.id ? (
                          <Check className="w-4 h-4 text-pal-royal dark:text-pal-amethyst" />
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
                        className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted dark:text-pal-lilac hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </details>}
    </section>
  );
}
