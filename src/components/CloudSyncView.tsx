import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncStatus } from '../hooks/useCloudSync';
import { formatRelativeTimeIt } from '../types/feed';

interface CloudSyncViewProps {
  onBack: () => void;
  authReady: boolean;
  user: User | null;
  status: CloudSyncStatus;
  errorMessage: string | null;
  lastSyncedAt: string | null;
  autoSyncEnabled: boolean;
  onToggleAutoSync: (enabled: boolean) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
  counts: {
    feeds: number;
    saved: number;
    telegram: number;
    amazon: number;
    tags: number;
  };
}

export function CloudSyncView({
  onBack,
  authReady,
  user,
  status,
  errorMessage,
  lastSyncedAt,
  autoSyncEnabled,
  onToggleAutoSync,
  onSignIn,
  onSignOut,
  onSyncNow,
  counts,
}: CloudSyncViewProps) {
  const isBusy = status === 'connecting' || status === 'syncing';

  const statusLabel = (() => {
    if (!authReady) return 'Verifica accesso in corso…';
    if (!user) return 'Non collegato';
    if (!autoSyncEnabled) return 'Sincronizzazione in pausa';
    if (status === 'connecting') return 'Collegamento al cloud…';
    if (status === 'syncing') return 'Sincronizzazione in corso…';
    if (status === 'error') return 'Errore di sincronizzazione';
    return lastSyncedAt
      ? `Sincronizzato · ${formatRelativeTimeIt(lastSyncedAt)}`
      : 'Collegato e pronto';
  })();

  return (
    <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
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
            Sincronizzazione cloud
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            Mantieni automaticamente allineati smartphone e tablet con il tuo account Google.
          </p>
        </div>
      </div>

      {/* Account Card */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4">
        {!user ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                <CloudOff className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                  Collega il tuo account Google
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  I tuoi dati restano sempre disponibili offline su questo dispositivo. Accedendo con lo stesso account su tablet e smartphone si sincronizzano automaticamente in tempo reale.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignIn}
              disabled={!authReady || isBusy}
              className="w-full inline-flex items-center justify-center gap-2.5 min-h-[46px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Cloud className="w-4 h-4 shrink-0" />
              )}
              <span>{isBusy ? 'Accesso in corso…' : 'Accedi con Google'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account Google'}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-full object-cover border border-pal-lilac/80 dark:border-pal-amethyst/35 shrink-0"
                  />
                ) : (
                  <div className="h-11 w-11 rounded-full bg-pal-royal/15 dark:bg-pal-amethyst/25 text-pal-royal dark:text-pal-lilac flex items-center justify-center text-sm font-bold shrink-0">
                    {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist truncate">
                    {user.displayName || 'Account Google'}
                  </p>
                  {user.email && (
                    <p className="text-xs text-pal-muted dark:text-pal-lilac truncate">
                      {user.email}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-deep transition-colors shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Esci</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
              <div className="flex items-center gap-2 min-w-0">
                {status === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
                ) : isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-pal-royal dark:text-pal-lilac shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
                )}
                <span className="text-xs font-medium text-pal-deep dark:text-pal-mist truncate">
                  {statusLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={onSyncNow}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pal-royal/12 hover:bg-pal-royal/20 dark:bg-pal-amethyst/20 dark:hover:bg-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac transition-colors disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                <span>Sincronizza ora</span>
              </button>
            </div>

            <div className="flex items-start justify-between gap-4 pt-3 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Sincronizzazione automatica
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  Aggiorna in automatico quando aggiungi o modifichi siti, tag, preferiti o preferenze.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoSyncEnabled}
                aria-label="Attiva sincronizzazione automatica cloud"
                onClick={() => onToggleAutoSync(!autoSyncEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                  autoSyncEnabled
                    ? 'bg-pal-royal dark:bg-pal-amethyst'
                    : 'bg-pal-lilac/70 dark:bg-pal-deep'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                    autoSyncEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/30 dark:border-pal-lilac/35 px-3.5 py-2.5 text-xs leading-relaxed text-pal-deep dark:text-pal-mist"
          >
            {errorMessage}
          </div>
        )}
      </div>

      {/* What gets synced summary */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3.5">
        <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
          Cosa viene sincronizzato
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 p-3">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Siti RSS</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
              {counts.feeds}
            </p>
          </div>
          <div className="rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 p-3">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Salvati</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
              {counts.saved}
            </p>
          </div>
          <div className="rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 p-3">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Telegram</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
              {counts.telegram}
            </p>
          </div>
          <div className="rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 p-3">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Amazon</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
              {counts.amazon}
            </p>
          </div>
          <div className="rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 p-3 col-span-2 sm:col-span-1">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Tag</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
              {counts.tags}
            </p>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
          Si sincronizzano anche tema, palette colori, stile grafica, font, dimensione del testo, voce di lettura e impostazioni delle notifiche. L’archivio articoli offline resta locale su ogni dispositivo per risparmiare dati e spazio.
        </p>
      </div>
    </section>
  );
}
