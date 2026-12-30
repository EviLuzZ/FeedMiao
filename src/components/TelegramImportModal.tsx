import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileUp,
  FolderKanban,
  ListPlus,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation';
import {
  fetchTelegramChannel,
  fetchTelegramFolderChannels,
  MAX_TELEGRAM_CHANNELS,
  parseTelegramImportText,
  type TelegramChannel,
  type TelegramImportCandidate,
} from '../lib/telegram';
import {normalizeTagLabel} from '../lib/notifications';
import type { Article } from '../types/feed';

type ImportSourceTab = 'file' | 'folder' | 'text';

interface TelegramImportModalProps {
  open: boolean;
  existingChannels: TelegramChannel[];
  onClose: () => void;
  onAddChannel: (channel: TelegramChannel, initialPosts: Article[]) => void;
  onImported?: (count: number) => void;
}

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

interface ImportResultSummary {
  imported: number;
  failed: Array<{ username: string; reason: string }>;
  cancelled: boolean;
}

export function TelegramImportModal({
  open,
  existingChannels,
  onClose,
  onAddChannel,
  onImported,
}: TelegramImportModalProps) {
  const [sourceTab, setSourceTab] = useState<ImportSourceTab>('file');
  const [folderUrl, setFolderUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [categoryInput, setCategoryInput] = useState('Telegram');
  const [tagsInput,setTagsInput]=useState('');
  const [fileName, setFileName] = useState('');

  const [candidates, setCandidates] = useState<TelegramImportCandidate[]>([]);
  const [privateSkippedCount, setPrivateSkippedCount] = useState(0);
  const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
  const [filterQuery, setFilterQuery] = useState('');

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseNotice, setParseNotice] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
    current: string;
  } | null>(null);
  const [summary, setSummary] = useState<ImportResultSummary | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const existingUsernames = useMemo(
    () => new Set(existingChannels.map((c) => c.username.toLowerCase())),
    [existingChannels]
  );

  const remainingSlots = Math.max(0, MAX_TELEGRAM_CHANNELS - existingChannels.length);

  // Reset transient errors/summary when re-opening cleanly
  useEffect(() => {
    if (!open) return;
    setParseError(null);
    setParseNotice(null);
    setSummary(null);
    setProgress(null);
    setFilterQuery('');
  }, [open]);

  // Cancel any in-flight request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleClose = () => {
    if (importing) {
      abortRef.current?.abort();
      return;
    }
    abortRef.current?.abort();
    onClose();
  };

  useBackHandler(open, 70, () => {
    handleClose();
    return true;
  });

  const applyParsedResults = (
    nextCandidates: TelegramImportCandidate[],
    skipped: number,
    emptyMessage: string
  ) => {
    setSummary(null);
    setParseError(null);
    setParseNotice(null);
    setFilterQuery('');

    if (nextCandidates.length === 0) {
      setCandidates([]);
      setPrivateSkippedCount(skipped);
      setSelectedSet(new Set());
      setParseError(
        skipped > 0
          ? `Trovati solo ${skipped} canali privati senza @username pubblico. FeedMiao può importare solo canali pubblici.`
          : emptyMessage
      );
      return;
    }

    setCandidates(nextCandidates);
    setPrivateSkippedCount(skipped);

    const newOnes = nextCandidates.filter(
      (c) => !existingUsernames.has(c.username.toLowerCase())
    );
    const initialSelection = new Set<string>();
    for (const c of newOnes.slice(0, remainingSlots)) {
      initialSelection.add(c.username);
    }
    setSelectedSet(initialSelection);

    if (newOnes.length === 0) {
      setParseNotice('Tutti i canali trovati sono già presenti in FeedMiao.');
    } else if (newOnes.length > remainingSlots && remainingSlots > 0) {
      setParseNotice(
        `Hai ${remainingSlots} posti disponibili su ${MAX_TELEGRAM_CHANNELS}: preselezionati i primi ${remainingSlots}.`
      );
    } else if (remainingSlots === 0) {
      setParseNotice(
        `Hai già raggiunto il limite di ${MAX_TELEGRAM_CHANNELS} canali. Rimuovine qualcuno prima di importarne altri.`
      );
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParseError(null);
    setParseNotice(null);
    setSummary(null);

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setParseError(
        'Il file supera il limite di 5 MB. Esporta solo l’elenco chat (senza media) o incolla i link nella scheda Elenco.'
      );
      return;
    }

    setParsing(true);
    setFileName(file.name);
    try {
      const content = await file.text();
      const result = parseTelegramImportText(content);
      applyParsedResults(
        result.candidates,
        result.privateSkippedCount,
        'Nessun canale pubblico trovato in questo file. Assicurati di esportare da Telegram Desktop in formato JSON o HTML.'
      );
    } catch {
      setParseError('Impossibile leggere il file selezionato.');
    } finally {
      setParsing(false);
    }
  };

  const handleReadFolder = async (e: FormEvent) => {
    e.preventDefault();
    const raw = folderUrl.trim();
    if (!raw) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setParsing(true);
    setParseError(null);
    setParseNotice(null);
    setSummary(null);
    try {
      const result = await fetchTelegramFolderChannels(raw, {
        signal: controller.signal,
      });
      applyParsedResults(
        result.candidates,
        result.privateSkippedCount,
        'Nessun canale pubblico trovato in questa cartella Telegram.'
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      setCandidates([]);
      setSelectedSet(new Set());
      setParseError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossibile leggere questa cartella Telegram.'
      );
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setParsing(false);
    }
  };

  const handleParseText = (e: FormEvent) => {
    e.preventDefault();
    const raw = pastedText.trim();
    if (!raw) return;

    setParsing(true);
    try {
      const result = parseTelegramImportText(raw);
      applyParsedResults(
        result.candidates,
        result.privateSkippedCount,
        'Nessun canale valido trovato. Incolla nomi come @canale o link https://t.me/canale.'
      );
    } finally {
      setParsing(false);
    }
  };

  const filteredCandidates = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q)
    );
  }, [candidates, filterQuery]);

  const selectableCount = useMemo(
    () =>
      candidates.filter((c) => !existingUsernames.has(c.username.toLowerCase()))
        .length,
    [candidates, existingUsernames]
  );

  const selectedList = useMemo(
    () =>
      candidates.filter(
        (c) =>
          selectedSet.has(c.username) &&
          !existingUsernames.has(c.username.toLowerCase())
      ),
    [candidates, selectedSet, existingUsernames]
  );

  const handleToggleCandidate = (username: string) => {
    if (importing) return;
    if (existingUsernames.has(username.toLowerCase())) return;
    setParseNotice(null);

    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(username)) {
        next.delete(username);
        return next;
      }
      if (next.size >= remainingSlots) {
        setParseNotice(
          `Puoi selezionare al massimo ${remainingSlots} ${
            remainingSlots === 1 ? 'canale' : 'canali'
          } (limite totale ${MAX_TELEGRAM_CHANNELS}).`
        );
        return prev;
      }
      next.add(username);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (importing) return;
    const pool = filteredCandidates.filter(
      (c) => !existingUsernames.has(c.username.toLowerCase())
    );
    const next = new Set<string>(selectedSet);
    let truncated = false;
    for (const c of pool) {
      if (next.has(c.username)) continue;
      if (next.size >= remainingSlots) {
        truncated = true;
        break;
      }
      next.add(c.username);
    }
    setSelectedSet(next);
    if (truncated) {
      setParseNotice(
        `Selezione fermata ai ${remainingSlots} posti disponibili (limite totale ${MAX_TELEGRAM_CHANNELS}).`
      );
    } else {
      setParseNotice(null);
    }
  };

  const handleDeselectAll = () => {
    if (importing) return;
    const visibleIds = new Set(filteredCandidates.map((c) => c.username));
    setSelectedSet((prev) => {
      const next = new Set<string>();
      prev.forEach((u) => {
        if (!visibleIds.has(u)) next.add(u);
      });
      return next;
    });
    setParseNotice(null);
  };

  const handleStartImport = async () => {
    if (importing || selectedList.length === 0) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const category = categoryInput.trim().slice(0, 40) || 'Telegram';
    const tags=Array.from(new Map(tagsInput.split(',').map(normalizeTagLabel).filter(Boolean).map(tag=>[tag.toLowerCase(),tag])).values()).slice(0,20);
    setImporting(true);
    setSummary(null);
    setParseError(null);
    setParseNotice(null);

    let imported = 0;
    const failed: Array<{ username: string; reason: string }> = [];
    let cancelled = false;

    for (let i = 0; i < selectedList.length; i += 1) {
      if (controller.signal.aborted) {
        cancelled = true;
        break;
      }
      const cand = selectedList[i];
      setProgress({
        done: i,
        total: selectedList.length,
        current: cand.username,
      });

      try {
        const result = await fetchTelegramChannel(cand.username, {
          forceRefresh: true,
          category,
          signal: controller.signal,
        });

        const newChannel: TelegramChannel = {
          id: `tg_${result.username}`,
          username: result.username,
          name:
            result.title && result.title !== `@${result.username}`
              ? result.title
              : cand.name || `@${result.username}`,
          description: result.description || '',
          avatarUrl: result.avatarUrl || '',
          channelUrl: result.channelUrl || `https://t.me/${result.username}`,
          category,
          tags,
          enabled: true,
          showInFeed: false,
          addedAt: new Date().toISOString(),
        };

        onAddChannel(newChannel, result.articles);
        imported += 1;
      } catch (err) {
        if (controller.signal.aborted) {
          cancelled = true;
          break;
        }
        failed.push({
          username: cand.username,
          reason:
            err instanceof Error && err.message
              ? err.message
              : 'Canale non disponibile o privato.',
        });
      }
    }

    setProgress(null);
    setImporting(false);
    abortRef.current = null;
    setSummary({ imported, failed, cancelled });

    if (imported > 0) {
      setSelectedSet(new Set());
      onImported?.(imported);
    }
  };

  if (!open) return null;

  const progressPct =
    progress && progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-pal-dark-bg/65 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tg-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !importing) {
          handleClose();
        }
      }}
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] sm:max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/35 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3.5 border-b border-pal-lilac/60 dark:border-pal-amethyst/25 shrink-0">
          <div className="min-w-0">
            <h2
              id="tg-import-title"
              className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist"
            >
              Importa da Telegram
            </h2>
            <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
              Scegli quali canali pubblici importare dall’app ufficiale. Posti disponibili:{' '}
              <span className="font-mono font-semibold tabular-nums text-pal-deep dark:text-pal-mist">
                {remainingSlots}/{MAX_TELEGRAM_CHANNELS}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={importing ? 'Interrompi importazione' : 'Chiudi'}
            className="inline-flex items-center justify-center h-9 w-9 rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/45 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Source Selector Tabs */}
          <div
            role="tablist"
            aria-label="Origine importazione Telegram"
            className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/70 dark:border-pal-amethyst/25"
          >
            {(
              [
                { id: 'file', label: 'File', icon: FileUp },
                { id: 'folder', label: 'Cartella', icon: FolderKanban },
                { id: 'text', label: 'Elenco', icon: ListPlus },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = sourceTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={importing}
                  onClick={() => {
                    setSourceTab(id);
                    setParseError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
                    active
                      ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                      : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Source 1: Official Export File */}
          {sourceTab === 'file' && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Su <strong className="font-semibold text-pal-deep dark:text-pal-mist">Telegram Desktop</strong>: apri{' '}
                <em>Impostazioni → Avanzate → Esporta i dati di Telegram</em>, attiva solo{' '}
                <em>Elenco chat</em> e scegli il formato JSON (oppure HTML). Il file viene letto solo sul tuo dispositivo.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.html,.htm,.txt,.csv,application/json,text/html,text/plain"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
                disabled={importing || parsing}
              />

              <button
                type="button"
                disabled={importing || parsing}
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[72px] px-4 py-3 rounded-xl border border-dashed border-pal-royal/50 dark:border-pal-lilac/45 bg-pal-mist/60 dark:bg-pal-dark-bg/55 hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/25 disabled:opacity-60 transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
              >
                {parsing ? (
                  <Loader2 className="w-5 h-5 animate-spin text-pal-royal dark:text-pal-lilac" />
                ) : (
                  <FileUp className="w-5 h-5 text-pal-royal dark:text-pal-lilac" />
                )}
                <span className="text-xs font-semibold text-pal-deep dark:text-pal-mist">
                  {parsing
                    ? 'Lettura del file in corso…'
                    : fileName
                      ? `File selezionato: ${fileName} (tocca per cambiare)`
                      : 'Scegli file JSON, HTML, TXT o CSV'}
                </span>
                <span className="text-[11px] text-pal-muted dark:text-pal-lilac">
                  Massimo 5 MB · Nessun caricamento sul server
                </span>
              </button>
            </div>
          )}

          {/* Source 2: Shared Folder Link */}
          {sourceTab === 'folder' && (
            <form onSubmit={(e) => void handleReadFolder(e)} className="space-y-3">
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Su Telegram: <strong className="font-semibold text-pal-deep dark:text-pal-mist">Impostazioni → Cartelle chat → Condividi cartella</strong>. Copia il link{' '}
                <span className="font-mono">t.me/addlist/…</span> e incollalo qui sotto.
              </p>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={folderUrl}
                  onChange={(e) => {
                    setFolderUrl(e.target.value);
                    setParseError(null);
                  }}
                  disabled={importing || parsing}
                  placeholder="https://t.me/addlist/..."
                  aria-label="Link di condivisione della cartella Telegram"
                  className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                />
                <button
                  type="submit"
                  disabled={importing || parsing || !folderUrl.trim()}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors whitespace-nowrap shrink-0"
                >
                  {parsing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderKanban className="w-4 h-4" />
                  )}
                  <span>{parsing ? 'Lettura…' : 'Leggi cartella'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Source 3: Pasted Links or Handles */}
          {sourceTab === 'text' && (
            <form onSubmit={handleParseText} className="space-y-3">
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Incolla i nomi <span className="font-mono">@canale</span> o i link <span className="font-mono">https://t.me/canale</span> copiati dall’app Telegram (ad esempio dai Messaggi salvati).
              </p>

              <textarea
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  setParseError(null);
                }}
                disabled={importing || parsing}
                rows={4}
                placeholder={'@esempio_tech\nhttps://t.me/offerte_italia\n@notizie_quotidiane'}
                aria-label="Elenco di link o nomi canale Telegram"
                className="w-full p-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst resize-y"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={importing || parsing || !pastedText.trim()}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
                >
                  <ListPlus className="w-4 h-4" />
                  <span>Trova canali</span>
                </button>
              </div>
            </form>
          )}

          {/* Parse Error */}
          {parseError && (
            <div
              role="alert"
              className="rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 px-3.5 py-2.5 text-xs leading-relaxed text-pal-deep dark:text-pal-mist flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Notice (private channels skipped or limit warning) */}
          {(privateSkippedCount > 0 || parseNotice) && (
            <div
              role="status"
              className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/80 dark:border-pal-amethyst/30 px-3.5 py-2.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac space-y-1"
            >
              {privateSkippedCount > 0 && (
                <p>
                  {privateSkippedCount}{' '}
                  {privateSkippedCount === 1
                    ? 'canale privato ignorato'
                    : 'canali privati ignorati'}{' '}
                  perché non {privateSkippedCount === 1 ? 'ha' : 'hanno'} un @username pubblico leggibile.
                </p>
              )}
              {parseNotice && <p className="font-medium text-pal-deep dark:text-pal-mist">{parseNotice}</p>}
            </div>
          )}

          {/* Import Progress */}
          {importing && progress && (
            <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/80 dark:border-pal-amethyst/30 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-pal-deep dark:text-pal-mist truncate">
                  Importazione {progress.done + 1}/{progress.total}: @{progress.current}
                </span>
                <span className="font-mono tabular-nums text-pal-muted dark:text-pal-lilac shrink-0">
                  {progressPct}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-pal-lilac/45 dark:bg-pal-deep overflow-hidden">
                <div
                  className={`h-full rounded-full bg-pal-royal dark:bg-pal-amethyst transition-all duration-200 ${
                    progressPct >= 95
                      ? 'w-full'
                      : progressPct >= 80
                        ? 'w-4/5'
                        : progressPct >= 66
                          ? 'w-2/3'
                          : progressPct >= 50
                            ? 'w-1/2'
                            : progressPct >= 33
                              ? 'w-1/3'
                              : progressPct >= 20
                                ? 'w-1/5'
                                : progressPct > 0
                                  ? 'w-1/12'
                                  : 'w-0'
                  }`}
                />
              </div>
            </div>
          )}

          {/* Import Summary */}
          {summary && (
            <div
              role="status"
              className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/85 dark:border-pal-amethyst/35 p-3.5 space-y-2"
            >
              <div className="flex items-start gap-2 text-xs font-semibold text-pal-deep dark:text-pal-mist">
                <CheckCircle2 className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0 mt-0.5" />
                <span>
                  {summary.imported > 0
                    ? `${summary.imported} ${
                        summary.imported === 1 ? 'canale importato' : 'canali importati'
                      }${summary.cancelled ? ' (importazione interrotta)' : '.'}`
                    : summary.cancelled
                      ? 'Importazione interrotta.'
                      : 'Nessun canale importato.'}
                </span>
              </div>
              {summary.failed.length > 0 && (
                <div className="text-[11px] leading-relaxed text-pal-muted dark:text-pal-lilac space-y-0.5 pl-6">
                  <p className="font-medium text-pal-deep dark:text-pal-mist">
                    Non importabili ({summary.failed.length}):
                  </p>
                  {summary.failed.slice(0, 8).map((f) => (
                    <p key={f.username} className="truncate">
                      @{f.username} — {f.reason}
                    </p>
                  ))}
                  {summary.failed.length > 8 && (
                    <p>…e altri {summary.failed.length - 8}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Selectable Candidate Checklist */}
          {candidates.length > 0 && (
            <div className="space-y-3 pt-1 border-t border-pal-lilac/55 dark:border-pal-amethyst/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-pal-deep dark:text-pal-mist">
                  Trovati{' '}
                  <span className="font-mono tabular-nums">{candidates.length}</span>{' '}
                  {candidates.length === 1 ? 'canale' : 'canali'}
                  {' · '}
                  <span className="font-mono tabular-nums">{selectedList.length}</span>{' '}
                  {selectedList.length === 1 ? 'selezionato' : 'selezionati'}
                </span>

                {selectableCount > 0 && (
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <button
                      type="button"
                      disabled={importing || remainingSlots === 0}
                      onClick={handleSelectAll}
                      className="text-pal-royal dark:text-pal-lilac hover:underline disabled:opacity-50"
                    >
                      Seleziona tutti
                    </button>
                    <button
                      type="button"
                      disabled={importing || selectedSet.size === 0}
                      onClick={handleDeselectAll}
                      className="text-pal-muted dark:text-pal-lilac hover:underline disabled:opacity-50"
                    >
                      Deseleziona
                    </button>
                  </div>
                )}
              </div>

              {candidates.length > 6 && (
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    disabled={importing}
                    placeholder="Filtra canali trovati…"
                    aria-label="Filtra canali da importare"
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                  />
                </div>
              )}

              <div className="max-h-60 overflow-y-auto rounded-xl border border-pal-lilac/80 dark:border-pal-amethyst/30 divide-y divide-pal-lilac/50 dark:divide-pal-amethyst/20 bg-white dark:bg-pal-dark-bg/40">
                {filteredCandidates.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-pal-muted dark:text-pal-lilac">
                    Nessun canale corrisponde al filtro.
                  </p>
                ) : (
                  filteredCandidates.map((cand) => {
                    const alreadyAdded = existingUsernames.has(
                      cand.username.toLowerCase()
                    );
                    const checked = !alreadyAdded && selectedSet.has(cand.username);
                    return (
                      <button
                        key={cand.username}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        disabled={alreadyAdded || importing}
                        onClick={() => handleToggleCandidate(cand.username)}
                        className={`w-full min-h-[48px] px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors ${
                          alreadyAdded
                            ? 'opacity-55 cursor-default'
                            : 'hover:bg-pal-mist/70 dark:hover:bg-pal-royal/20'
                        }`}
                      >
                        <span
                          className={`inline-flex items-center justify-center h-5 w-5 rounded-md border shrink-0 transition-colors ${
                            checked
                              ? 'bg-pal-royal border-pal-royal dark:bg-pal-amethyst dark:border-pal-amethyst text-pal-mist dark:text-pal-dark-bg'
                              : 'border-pal-lilac dark:border-pal-amethyst/50 bg-white dark:bg-pal-dark-card'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-pal-deep dark:text-pal-mist truncate">
                            {cand.name}
                          </p>
                          {cand.name.toLowerCase() !== `@${cand.username}` && (
                            <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                              @{cand.username}
                            </p>
                          )}
                        </div>
                        {alreadyAdded && (
                          <span className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac shrink-0">
                            Già presente
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="tg-import-category"
                  className="text-xs font-medium text-pal-muted dark:text-pal-lilac whitespace-nowrap"
                >
                  Categoria
                </label>
                <input
                  id="tg-import-category"
                  type="text"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  disabled={importing}
                  maxLength={40}
                  placeholder="Telegram"
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                />
              </div>
              <label className="flex items-center gap-2.5 text-xs font-medium text-pal-muted dark:text-pal-lilac">Tag (facoltativi)<input type="text" value={tagsInput} onChange={e=>setTagsInput(e.target.value)} disabled={importing} maxLength={400} placeholder="Tecnologia, offerte" className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30"/></label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-pal-lilac/60 dark:border-pal-amethyst/25 bg-pal-mist/50 dark:bg-pal-dark-bg/40 shrink-0">
          {importing ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/35 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 transition-colors"
            >
              Interrompi
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/35 text-xs font-semibold text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
              >
                Chiudi
              </button>

              {candidates.length > 0 && (
                <button
                  type="button"
                  disabled={selectedList.length === 0 || remainingSlots === 0}
                  onClick={() => void handleStartImport()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors whitespace-nowrap"
                >
                  <span>
                    Importa selezionati ({selectedList.length})
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
