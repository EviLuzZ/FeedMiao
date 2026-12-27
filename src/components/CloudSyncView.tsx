import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncStatus } from '../hooks/useCloudSync';
import { formatRelativeTimeIt } from '../types/feed';

interface CloudSyncViewProps {
  onBack: () => void;
  authReady: boolean;
  user: User | null;
  emailVerified: boolean;
  status: CloudSyncStatus;
  errorMessage: string | null;
  infoMessage: string | null;
  lastSyncedAt: string | null;
  autoSyncEnabled: boolean;
  onToggleAutoSync: (enabled: boolean) => void;
  onSignInGoogle: () => void;
  onSignInEmail: (email: string, password: string) => Promise<boolean>;
  onRegisterEmail: (email: string, password: string) => Promise<boolean>;
  onResendVerification: () => void;
  onCheckEmailVerified: () => void;
  onSendPasswordReset: (email: string) => Promise<boolean>;
  onSignOut: () => void;
  onSyncNow: () => void;
  onDeleteAccount: (options?: { password?: string }) => Promise<boolean>;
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
  emailVerified,
  status,
  errorMessage,
  infoMessage,
  lastSyncedAt,
  autoSyncEnabled,
  onToggleAutoSync,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onResendVerification,
  onCheckEmailVerified,
  onSendPasswordReset,
  onSignOut,
  onSyncNow,
  onDeleteAccount,
  counts,
}: CloudSyncViewProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const hasPasswordProvider = Boolean(
    user?.providerData.some((p) => p.providerId === 'password')
  );
  const hasGoogleProvider = Boolean(
    user?.providerData.some((p) => p.providerId === 'google.com')
  );
  const canConfirmDelete =
    deleteConfirmText.trim().toUpperCase() === 'ELIMINA' &&
    (!hasPasswordProvider || hasGoogleProvider || deletePassword.length > 0);

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!canConfirmDelete || deleting) return;
    setDeleting(true);
    try {
      const ok = await onDeleteAccount({
        password: deletePassword || undefined,
      });
      if (ok) {
        setShowDeleteConfirm(false);
        setDeletePassword('');
        setDeleteConfirmText('');
      }
    } finally {
      setDeleting(false);
    }
  };

  const isBusy = status === 'connecting' || status === 'syncing';
  const isAndroidWebView =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      'SfogliaNative' in window);

  const statusLabel = (() => {
    if (!authReady) return 'Verifica accesso in corso…';
    if (!user) return 'Non collegato';
    if (!emailVerified) return 'Email da confermare';
    if (!autoSyncEnabled) return 'Sincronizzazione in pausa';
    if (status === 'connecting') return 'Collegamento al cloud…';
    if (status === 'syncing') return 'Sincronizzazione in corso…';
    if (status === 'error') return 'Errore di sincronizzazione';
    return lastSyncedAt
      ? `Sincronizzato · ${formatRelativeTimeIt(lastSyncedAt)}`
      : 'Collegato e pronto';
  })();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return;
    if (authMode === 'login') {
      const ok = await onSignInEmail(trimmedEmail, password);
      if (ok) setPassword('');
    } else {
      const ok = await onRegisterEmail(trimmedEmail, password);
      if (ok) setPassword('');
    }
  };

  const handleForgotPassword = async () => {
    await onSendPasswordReset(email.trim());
  };

  return (
    <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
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
            Sincronizzazione cloud
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            Mantieni automaticamente allineati smartphone, tablet e browser con un unico account.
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
                  Accedi o crea il tuo account cloud
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  I dati restano sempre disponibili offline. Usando email e password la sincronizzazione funziona sia nell’app Android sia dal browser.
                </p>
              </div>
            </div>

            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Modalità di accesso"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-pal-mist/90 dark:bg-pal-dark-bg/80 border border-pal-lilac/70 dark:border-pal-amethyst/25"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'login'}
                onClick={() => setAuthMode('login')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  authMode === 'login'
                    ? 'bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist shadow-sm'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`}
              >
                Accedi
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'register'}
                onClick={() => setAuthMode('register')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  authMode === 'register'
                    ? 'bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist shadow-sm'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`}
              >
                Crea account
              </button>
            </div>

            {/* Email + Password Form */}
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="cloud-sync-email"
                  className="block text-xs font-medium text-pal-deep dark:text-pal-mist"
                >
                  Email
                </label>
                <input
                  id="cloud-sync-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@esempio.it"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-muted/70 dark:placeholder:text-pal-lilac/50 focus:outline-none focus:ring-2 focus:ring-pal-royal/40 dark:focus:ring-pal-lilac/40"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="cloud-sync-password"
                    className="block text-xs font-medium text-pal-deep dark:text-pal-mist"
                  >
                    Password
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => void handleForgotPassword()}
                      disabled={!authReady || isBusy}
                      className="text-[11px] font-semibold text-pal-royal dark:text-pal-lilac hover:underline disabled:opacity-50"
                    >
                      Password dimenticata?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="cloud-sync-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={authMode === 'register' ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'register' ? 'Almeno 6 caratteri' : 'La tua password'}
                    className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-muted/70 dark:placeholder:text-pal-lilac/50 focus:outline-none focus:ring-2 focus:ring-pal-royal/40 dark:focus:ring-pal-lilac/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Nascondi password' : 'Mostra password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded-lg text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={!authReady || isBusy || !email.trim() || !password}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Mail className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isBusy
                    ? 'Attendere…'
                    : authMode === 'login'
                      ? 'Accedi e sincronizza'
                      : 'Crea account e sincronizza'}
                </span>
              </button>
            </form>

            {/* Google option (secondary; WebView notice if on Android APK) */}
            {!isAndroidWebView && (
              <>
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-pal-lilac/60 dark:bg-pal-amethyst/25" />
                  <span className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
                    oppure
                  </span>
                  <div className="h-px flex-1 bg-pal-lilac/60 dark:bg-pal-amethyst/25" />
                </div>

                <button
                  type="button"
                  onClick={onSignInGoogle}
                  disabled={!authReady || isBusy}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-deep transition-colors disabled:opacity-60"
                >
                  <Cloud className="w-4 h-4 shrink-0 text-pal-royal dark:text-pal-lilac" />
                  <span>Accedi con Google</span>
                </button>
              </>
            )}

            {isAndroidWebView && (
              <p className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-3.5 py-2.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Nell’app Android usa{' '}
                <span className="font-semibold text-pal-deep dark:text-pal-mist">
                  email e password
                </span>
                : funziona direttamente su smartphone, tablet e browser senza blocchi popup di Google.
              </p>
            )}
          </div>
        ) : !emailVerified ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                  Conferma la tua email
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  Abbiamo inviato un link di verifica a{' '}
                  <span className="font-semibold text-pal-deep dark:text-pal-mist">
                    {user.email}
                  </span>
                  . Aprilo (controlla anche Spam/Promozioni), poi premi il pulsante qui sotto per attivare la sincronizzazione.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onCheckEmailVerified}
                disabled={isBusy}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>Ho verificato, attiva</span>
              </button>

              <button
                type="button"
                onClick={onResendVerification}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-deep transition-colors disabled:opacity-60"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>Reinvia email</span>
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-deep transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Esci</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account cloud'}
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
                    {user.displayName || 'Account cloud'}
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

        {infoMessage && (
          <div
            role="status"
            className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-royal/25 dark:border-pal-amethyst/35 px-3.5 py-2.5 text-xs leading-relaxed text-pal-deep dark:text-pal-mist"
          >
            {infoMessage}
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

      {/* Account deletion danger zone (visible when signed in, verified or unverified) */}
      {user && (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-rose-300/70 dark:border-rose-500/30 p-5 space-y-3.5">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-xl bg-rose-500/12 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Elimina account
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Cancella definitivamente il tuo account Firebase, tutti i dati sincronizzati nel cloud (feed, salvati, canali Telegram, prodotti Amazon, preferenze e segnalazioni bug inviate) e tutti i dati locali di questo dispositivo. Operazione irreversibile.
              </p>
            </div>
          </div>

          {!showDeleteConfirm ? (
            <button
              type="button"
              disabled={isBusy || deleting}
              onClick={() => {
                setShowDeleteConfirm(true);
                setDeletePassword('');
                setDeleteConfirmText('');
              }}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl border border-rose-400/70 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Elimina il mio account</span>
            </button>
          ) : (
            <form onSubmit={(e) => void handleDeleteAccount(e)} className="space-y-3 pt-2 border-t border-rose-200/70 dark:border-rose-500/20">
              {hasPasswordProvider && (
                <div className="space-y-1">
                  <label
                    htmlFor="delete-account-password"
                    className="block text-xs font-medium text-pal-deep dark:text-pal-mist"
                  >
                    Conferma la tua password attuale
                  </label>
                  <input
                    id="delete-account-password"
                    type="password"
                    autoComplete="current-password"
                    required={!hasGoogleProvider}
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Password del tuo account"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-rose-300/80 dark:border-rose-500/35 text-sm text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-rose-400/40"
                  />
                </div>
              )}

              {hasGoogleProvider && !hasPasswordProvider && (
                <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  Premendo il pulsante ti verrà chiesto di confermare di nuovo l’accesso con Google.
                  {isAndroidWebView
                    ? ' Se Google blocca la finestra nell’app Android, apri la pagina web di eliminazione nel browser qui sotto.'
                    : ''}
                </p>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="delete-account-confirm"
                  className="block text-xs font-medium text-pal-deep dark:text-pal-mist"
                >
                  Scrivi <span className="font-mono font-semibold">ELIMINA</span> per confermare
                </label>
                <input
                  id="delete-account-confirm"
                  type="text"
                  autoComplete="off"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="ELIMINA"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-rose-300/80 dark:border-rose-500/35 text-sm font-mono text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-rose-400/40"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={!canConfirmDelete || deleting || isBusy}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {deleting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{deleting ? 'Eliminazione in corso…' : 'Elimina definitivamente'}</span>
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setDeletePassword('');
                    setDeleteConfirmText('');
                  }}
                  className="inline-flex items-center justify-center min-h-[42px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 transition-colors disabled:opacity-50"
                >
                  Annulla
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Privacy & Web Account Deletion Links */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-1 pb-2 text-xs">
        <a
          href="/privacy.html"
          className="inline-flex items-center gap-1.5 font-medium text-pal-royal dark:text-pal-lilac hover:underline"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Privacy Policy</span>
        </a>
        <a
          href="/delete-account.html"
          className="inline-flex items-center gap-1.5 font-medium text-pal-muted dark:text-pal-lilac/80 hover:underline"
        >
          <span>Richiedi eliminazione via web</span>
        </a>
      </div>
    </section>
  );
}
