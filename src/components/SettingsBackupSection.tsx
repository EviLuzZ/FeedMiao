import { type ChangeEvent, useRef, useState } from 'react';
import { ChevronRight, Database, Download, Upload } from 'lucide-react';
import { downloadOpmlFile } from '../lib/readerTools';
import type { FeedSource } from '../types/feed';

interface SettingsBackupSectionProps {
  feeds: FeedSource[];
  onExportBackup: () => Promise<{ ok: boolean; message: string; cancelled?:boolean }>;
  onImportBackupText: (rawText: string) => { ok: boolean; message: string };
}

/** Local backups never require signing into a cloud account. */
export function SettingsBackupSection({ feeds, onExportBackup, onImportBackupText }: SettingsBackupSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const handleExportJson = async () => {
    const res = await onExportBackup();
    setBackupNotice({ tone: res.ok || ('cancelled' in res && res.cancelled) ? 'ok' : 'error', text: res.message });
  };

  const handleExportOpml = async () => {
    if (feeds.length === 0) {
      setBackupNotice({
        tone: 'error',
        text: 'Nessun sito RSS presente da esportare in OPML.',
      });
      return;
    }
    const res = await downloadOpmlFile(feeds);
    setBackupNotice({ tone: res.ok || ('cancelled' in res && res.cancelled) ? 'ok' : 'error', text: res.message });
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 24 * 1024 * 1024) {
      setBackupNotice({ tone: 'error', text: 'Il file selezionato è troppo grande.' });
      return;
    }
    try {
      const text = await file.text();
      const res = onImportBackupText(text);
      setBackupNotice({ tone: res.ok || ('cancelled' in res && res.cancelled) ? 'ok' : 'error', text: res.message });
    } catch {
      setBackupNotice({
        tone: 'error',
        text: 'Impossibile leggere il file selezionato.',
      });
    }
  };

  const rowClass =
    'w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst';
  return <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.opml,.xml,application/json,text/xml,application/xml"
        onChange={handleFileSelected}
        className="hidden"
        aria-label="Seleziona file di backup FeedMiao o OPML"
      />

      {/* BACKUP E RIPRISTINO */}
      <div id="account-backup" className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Backup e ripristino
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <button type="button" onClick={handleExportJson} className={rowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Database
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Backup JSON
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>

          <button type="button" onClick={handleExportOpml} className={rowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Upload
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Esporta OPML
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={rowClass}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Download
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Importa JSON / OPML
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>
        </div>

        {backupNotice && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed border ${
              backupNotice.tone === 'error'
                ? 'bg-rose-50 dark:bg-rose-500/12 border-rose-300/70 dark:border-rose-500/35 text-rose-800 dark:text-rose-200'
                : 'bg-white dark:bg-pal-dark-card border-pal-lilac/60 dark:border-white/[0.08] text-pal-deep dark:text-pal-mist'
            }`}
          >
            {backupNotice.text}
          </div>
        )}
      </div>

  </>;
}
