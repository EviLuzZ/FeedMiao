import {MiaoAvatar,MiaoAvatarPicker} from './MiaoAvatar';
import { canUseGoogleSignIn } from '../lib/googleSignIn';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Pencil,
  Cloud,
  CloudOff,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Mail,
  Monitor,
  RefreshCw,
  Smartphone,
  Trash2,
  UserCircle2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncStatus } from '../hooks/useCloudSync';
import type {AccountDevices} from '../hooks/useAccountDevices';
import { useBackHandler } from '../lib/backNavigation';
import type { AccountSubSection } from '../lib/settingsPrefs';
import { formatRelativeTimeIt } from '../types/feed';

interface CloudSyncViewProps {
  onBack: () => void;
  initialSection?: AccountSubSection;
  backupSection?: ReactNode;
  authReady: boolean;
  user: User | null;
  emailVerified: boolean;
  status: CloudSyncStatus;
  errorMessage: string | null;
  infoMessage: string | null;
  lastSyncedAt: string | null;
  accountDevices?:AccountDevices;
  questStatus?: string;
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

function AccountHeader({
  title,
  backLabel,
  onBack,
}: {
  title: string;
  backLabel: string;
  onBack: () => void;
}) {
  return (
    <header className="flex items-center gap-1.5 min-w-0">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
      >
        <ArrowLeft className="w-5 h-5" strokeWidth={2} />
      </button>
      <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist min-w-0 break-words">
        {title}
      </h1>
    </header>
  );
}

function AccountMenuRow({
  icon,
  title,
  danger = false,
  rightText,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  danger?: boolean;
  rightText?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <span
          className={`flex items-center justify-center shrink-0 ${
            danger
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-pal-royal dark:text-pal-amethyst'
          }`}
        >
          {icon}
        </span>
        <span
          className={`text-[14.5px] font-medium leading-snug truncate ${
            danger
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-pal-deep dark:text-pal-mist'
          }`}
        >
          {title}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {rightText && (
          <span className="text-xs text-pal-muted dark:text-pal-lilac/80 truncate max-w-[140px]">
            {rightText}
          </span>
        )}
        <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
      </div>
    </button>
  );
}

function detectCurrentDevice(): {
  label: string;
  runtime: string;
  isMobile: boolean;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { label: 'Questo dispositivo', runtime: 'Web', isMobile: false };
  }
  const ua = navigator.userAgent || '';
  const isNativeAndroid =
    'SfogliaNative' in window ||
    (/Android/i.test(ua) &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'));

  if (isNativeAndroid) {
    return {
      label: 'Dispositivo Android',
      runtime: 'App Android FeedMiao',
      isMobile: true,
    };
  }
  if (/Android/i.test(ua)) {
    return { label: 'Android', runtime: 'Browser mobile', isMobile: true };
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return { label: 'iOS / iPadOS', runtime: 'Browser mobile', isMobile: true };
  }
  if (/Windows/i.test(ua)) {
    return { label: 'PC Windows', runtime: 'Browser desktop', isMobile: false };
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    return { label: 'Mac', runtime: 'Browser desktop', isMobile: false };
  }
  if (/Linux/i.test(ua)) {
    return { label: 'Linux', runtime: 'Browser desktop', isMobile: false };
  }
  return { label: 'Questo dispositivo', runtime: 'Browser web', isMobile: false };
}

function formatCreationDateIt(raw?: string): string | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return parsed.toLocaleDateString('it-IT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return null;
  }
}

export function CloudSyncView({
  onBack,
  initialSection = 'menu',
  backupSection,
  authReady,
  user,
  emailVerified,
  status,
  errorMessage,
  infoMessage,
  lastSyncedAt,
  accountDevices,
  questStatus,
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
}: CloudSyncViewProps) {
  const [section, setSection] = useState<AccountSubSection>(initialSection);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [editAvatar,setEditAvatar]=useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmDevice,setConfirmDevice]=useState<string|null>(null);
  const [deviceBusy,setDeviceBusy]=useState(false);
  const [deviceMessage,setDeviceMessage]=useState('');

  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(()=>setEditAvatar(false),[user?.uid]);
  useEffect(() => {
    setSection(initialSection);
    setConfirmSignOut(false);
    setDeleteStep(1);
    setDeletePassword('');
    setDeleteConfirmText('');
  }, [initialSection]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  useBackHandler(section === 'devices' || section === 'delete', 70, () => {
    setSection('profile');
    return true;
  });

  const hasPasswordProvider = Boolean(
    user?.providerData.some((p) => p.providerId === 'password')
  );
  const hasGoogleProvider = Boolean(
    user?.providerData.some((p) => p.providerId === 'google.com')
  );
  const canConfirmDelete =
    deleteConfirmText.trim().toUpperCase() === 'ELIMINA' &&
    (!hasPasswordProvider || hasGoogleProvider || deletePassword.length > 0);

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
    if (status === 'connecting') return 'Collegamento al cloud…';
    if (status === 'syncing') return 'Sincronizzazione in corso…';
    if (status === 'error') return 'Errore di sincronizzazione';
    return lastSyncedAt
      ? `Sincronizzato · ${formatRelativeTimeIt(lastSyncedAt)}`
      : autoSyncEnabled?'Collegato e pronto':'Non ancora sincronizzato';
  })();

  const providerLabel = (() => {
    if (hasGoogleProvider && hasPasswordProvider) return 'Google e Email/Password';
    if (hasGoogleProvider) return 'Account Google';
    if (hasPasswordProvider) return 'Email e password';
    return 'Account cloud';
  })();

  const handleSubmitAuth = async (e: FormEvent) => {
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

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!canConfirmDelete || deleting) return;
    setDeleting(true);
    try {
      const ok = await onDeleteAccount({
        password: deletePassword || undefined,
      });
      if (ok) {
        setDeleteStep(1);
        setDeletePassword('');
        setDeleteConfirmText('');
        setSection('menu');
      }
    } finally {
      setDeleting(false);
    }
  };

  const renderFeedbackBanners = () => (
    <>
      {infoMessage && (
        <div
          role="status"
          className="rounded-xl bg-white dark:bg-pal-dark-card border border-pal-royal/30 dark:border-pal-amethyst/35 px-3.5 py-2.5 text-xs leading-relaxed text-pal-deep dark:text-pal-mist"
        >
          {infoMessage}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 dark:bg-rose-500/12 border border-rose-300/70 dark:border-rose-500/35 px-3.5 py-2.5 text-xs leading-relaxed text-rose-800 dark:text-rose-200"
        >
          {errorMessage}
        </div>
      )}
    </>
  );

  const renderAuthFormCard = () => (
    <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
          Accedi o crea il tuo account
        </h2>
        <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
          I tuoi dati restano sempre disponibili offline. Con email e password la sincronizzazione funziona su Android, tablet e browser.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Modalità di accesso"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/60 dark:border-white/[0.08]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={authMode === 'login'}
          onClick={() => setAuthMode('login')}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
            authMode === 'login'
              ? 'bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist'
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
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
            authMode === 'register'
              ? 'bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist'
              : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
          }`}
        >
          Crea account
        </button>
      </div>

      <p className="text-xs text-pal-muted dark:text-pal-lilac">FeedMiao usa un nuovo servizio cloud. Se avevi un account precedente, potrebbe essere necessario registrarti di nuovo. Accedi con il tuo account per sincronizzare i dati attualmente presenti sul dispositivo.</p>
      <form onSubmit={(e) => void handleSubmitAuth(e)} className="space-y-3">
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
            className="w-full min-h-[48px] px-3.5 rounded-xl bg-pal-mist/60 dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-muted/70 dark:placeholder:text-pal-lilac/50 focus:outline-none focus:border-pal-royal dark:focus:border-pal-amethyst"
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
                className="text-xs font-medium text-pal-royal dark:text-pal-amethyst hover:underline disabled:opacity-50"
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
              className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl bg-pal-mist/60 dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-muted/70 dark:placeholder:text-pal-lilac/50 focus:outline-none focus:border-pal-royal dark:focus:border-pal-amethyst"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Nascondi password' : 'Mostra password'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={!authReady || isBusy || !email.trim() || !password}
          className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold transition-colors disabled:opacity-55"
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

      {canUseGoogleSignIn() ? (
        <>
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-pal-lilac/50 dark:bg-white/[0.08]" />
            <span className="text-xs text-pal-muted dark:text-pal-lilac/75">oppure</span>
            <div className="h-px flex-1 bg-pal-lilac/50 dark:bg-white/[0.08]" />
          </div>

          <button
            type="button"
            onClick={onSignInGoogle}
            disabled={!authReady || isBusy}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-sm font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-55"
          >
            <Cloud className="w-4 h-4 shrink-0 text-pal-royal dark:text-pal-amethyst" />
            <span>Accedi con Google</span>
          </button>
        </>
      ) : (
        <p className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] px-3.5 py-2.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
          Nell’app Android usa <strong className="text-pal-deep dark:text-pal-mist">email e password</strong> per sincronizzare su smartphone, tablet e browser senza blocchi popup.
        </p>
      )}
    </div>
  );

  const renderVerifyEmailCard = () => (
    <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
          Conferma la tua email
        </h2>
        <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
          Abbiamo inviato un link di verifica a{' '}
          <strong className="text-pal-deep dark:text-pal-mist">{user?.email}</strong>. Apri il link, poi premi il pulsante qui sotto per attivare la sincronizzazione.
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={onCheckEmailVerified}
          disabled={isBusy}
          className="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold transition-colors disabled:opacity-55"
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
          className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 transition-colors disabled:opacity-55"
        >
          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          <span>Reinvia email</span>
        </button>
      </div>
    </div>
  );

  /* -------------------------------------------------------------------------- */
  /* SUB-VIEW: PROFILO E SINCRONIZZAZIONE                                       */
  /* -------------------------------------------------------------------------- */
  if (section === 'profile'||section==='menu') {
    const createdLabel = formatCreationDateIt(user?.metadata?.creationTime);

    return (
      <section className="max-w-2xl mx-auto space-y-5 pb-6">
        <AccountHeader
          title="Account e sincronizzazione"
          backLabel="Torna alle opzioni"
          onBack={onBack}
        />

        {renderFeedbackBanners()}

        {!user ? (
          <><p className="text-xs text-pal-muted dark:text-pal-lilac/80">{statusLabel}</p><MiaoAvatarPicker user={null}/>{renderAuthFormCard()}</>
        ) : (
          <div className="space-y-5">
            {!emailVerified && renderVerifyEmailCard()}

            {/* INFORMAZIONI PERSONALI */}
            <div className="space-y-1.5">
              <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
                Informazioni personali
              </h2>
              <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
                <div className="px-4 py-4 flex items-center gap-3.5">
                  <MiaoAvatar user={user} className="h-12 w-12"/>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-pal-deep dark:text-pal-mist truncate">
                      {user.displayName || 'Account FeedMiao'}
                    </p>
                    {user.email && (
                      <p className="text-xs text-pal-muted dark:text-pal-lilac/85 truncate">
                        {user.email}
                      </p>
                    )}
                  </div>
                  <button type="button" aria-label="Modifica avatar" aria-expanded={editAvatar} onClick={()=>setEditAvatar(v=>!v)} className="min-w-11 min-h-11 flex items-center justify-center text-pal-royal dark:text-pal-amethyst"><Pencil size={18}/></button>
                </div>
                {editAvatar&&<MiaoAvatarPicker user={user} inline/>}

                <div className="px-4 py-3 min-h-[48px] flex items-center justify-between gap-3">
                  <span className="text-sm text-pal-muted dark:text-pal-lilac/85">Email</span>
                  <span className="text-sm font-medium text-pal-deep dark:text-pal-mist truncate">
                    {user.email || 'Non disponibile'}
                  </span>
                </div>

                <div className="px-4 py-3 min-h-[48px] flex items-center justify-between gap-3">
                  <span className="text-sm text-pal-muted dark:text-pal-lilac/85">Stato email</span>
                  <span className="text-sm font-medium text-pal-deep dark:text-pal-mist">
                    {emailVerified ? 'Verificata' : 'In attesa di verifica'}
                  </span>
                </div>

                <div className="px-4 py-3 min-h-[48px] flex items-center justify-between gap-3">
                  <span className="text-sm text-pal-muted dark:text-pal-lilac/85">Accesso</span>
                  <span className="text-sm font-medium text-pal-deep dark:text-pal-mist">
                    {providerLabel}
                  </span>
                </div>

                {createdLabel && (
                  <div className="px-4 py-3 min-h-[48px] flex items-center justify-between gap-3">
                    <span className="text-sm text-pal-muted dark:text-pal-lilac/85">
                      Account creato
                    </span>
                    <span className="text-sm font-medium text-pal-deep dark:text-pal-mist">
                      {createdLabel}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* SINCRONIZZAZIONE CLOUD */}
            {emailVerified && (
              <>
                <div className="space-y-1.5">
                  <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
                    Sincronizzazione cloud
                  </h2>
                  <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
                    <div className="px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {status === 'error' ? (
                          <AlertCircle className="w-[18px] h-[18px] text-rose-600 dark:text-rose-400 shrink-0" />
                        ) : isBusy ? (
                          <Loader2 className="w-[18px] h-[18px] animate-spin text-pal-royal dark:text-pal-amethyst shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-[18px] h-[18px] text-pal-royal dark:text-pal-amethyst shrink-0" />
                        )}
                        <span className="text-sm font-medium text-pal-deep dark:text-pal-mist truncate">
                          {statusLabel}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onSyncNow}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-pal-royal/10 hover:bg-pal-royal/18 dark:bg-pal-amethyst/18 dark:hover:bg-pal-amethyst/26 text-xs font-semibold text-pal-royal dark:text-pal-amethyst transition-colors disabled:opacity-50 shrink-0"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        <span>Sincronizza ora</span>
                      </button>
                    </div>

                    <div className="px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-pal-deep dark:text-pal-mist">
                          Sincronizzazione automatica
                        </p>
                        <p className="text-xs text-pal-muted dark:text-pal-lilac/80">
                          {autoSyncEnabled?'Attiva':'Disattivata'} · Fonti, salvati, preferenze e MiaoQuest.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoSyncEnabled}
                        aria-label="Attiva sincronizzazione automatica cloud"
                        onClick={() => onToggleAutoSync(!autoSyncEnabled)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                          autoSyncEnabled
                            ? 'bg-pal-royal dark:bg-pal-amethyst'
                            : 'bg-pal-lilac/80 dark:bg-white/[0.18]'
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
                  <details className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden"><summary className="flex items-center justify-between px-4 py-3 min-h-12 cursor-pointer text-sm font-semibold">Elementi sincronizzati <ChevronDown size={18}/></summary><div className="divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
                    {(() => {
                      type SyncIconState = 'synced' | 'syncing' | 'paused' | 'error';
                      const baseState: SyncIconState =
                        status === 'error'
                          ? 'error'
                          : isBusy
                            ? 'syncing'
                            : lastSyncedAt || status === 'synced'
                              ? 'synced'
                              : 'paused';
                      const baseTitle =
                        baseState === 'error'
                          ? 'Errore di sincronizzazione'
                          : baseState === 'syncing'
                            ? 'Sincronizzazione in corso'
                            : baseState === 'synced'
                              ? 'Sincronizzato'
                              : autoSyncEnabled
                                ? 'In attesa di sincronizzazione'
                                : 'Sincronizzazione in pausa';
                      const questState: SyncIconState =
                        questStatus === 'Sincronizzato'
                          ? 'synced'
                          : questStatus === 'In corso…'
                            ? 'syncing'
                            : questStatus === 'Non disponibile'
                              ? 'error'
                              : 'paused';
                      const rows: Array<{ label: string; state: SyncIconState; title: string }> = [
                        { label: 'Siti RSS', state: baseState, title: baseTitle },
                        { label: 'Articoli salvati', state: baseState, title: baseTitle },
                        { label: 'Canali Telegram', state: baseState, title: baseTitle },
                        { label: 'Prodotti Amazon', state: baseState, title: baseTitle },
                        { label: 'Tag seguiti', state: baseState, title: baseTitle },
                        ...(questStatus ? [{ label: 'MiaoQuest', state: questState, title: questStatus }] : []),
                      ];
                      return rows.map((row) => (
                        <div
                          key={row.label}
                          className="px-4 py-3 min-h-[48px] flex items-center justify-between gap-3"
                        >
                          <span className="text-sm text-pal-deep dark:text-pal-mist">
                            {row.label}
                          </span>
                          <span
                            role="img"
                            aria-label={`${row.label}: ${row.title}`}
                            title={row.title}
                            className="inline-flex items-center justify-center shrink-0"
                          >
                            {row.state === 'synced' ? (
                              <CheckCircle2 className="w-[18px] h-[18px] text-emerald-600 dark:text-emerald-400" />
                            ) : row.state === 'syncing' ? (
                              <RefreshCw className="w-[18px] h-[18px] animate-spin text-sky-600 dark:text-sky-400" />
                            ) : row.state === 'error' ? (
                              <AlertCircle className="w-[18px] h-[18px] text-rose-600 dark:text-rose-400" />
                            ) : (
                              <CloudOff className="w-[18px] h-[18px] text-pal-muted dark:text-pal-lilac/70" />
                            )}
                          </span>
                        </div>
                      ));
                    })()}
                  </div>
                  <p className="px-4 py-3 border-t border-pal-lilac/40 dark:border-white/[0.07] text-[12px] leading-relaxed text-pal-muted dark:text-pal-lilac/75">
                    Tema, palette, font, voce di lettura e tag si sincronizzano con l’account. L’attivazione principale delle notifiche e l’archivio offline restano locali.
                  </p></details>
                </div>
              </>
            )}
          </div>
        )}
        {user&&<div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
          <AccountMenuRow icon={<Smartphone className="w-[19px] h-[19px]"/>} title="Dispositivi associati" rightText={accountDevices?.status==='ready'?String(accountDevices.devices.length):undefined} onClick={()=>{setConfirmDevice(null);setDeviceMessage('');setSection('devices');}}/>
        </div>}
        {backupSection}
        {user&&<div className="space-y-2">
          <h2 className="px-1 text-[11px] font-semibold uppercase text-pal-muted dark:text-pal-lilac/75">Gestione account</h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
            <AccountMenuRow icon={<UserCircle2 className="w-[19px] h-[19px]"/>} title="Cambia account" onClick={()=>setConfirmSignOut(true)}/>
            <AccountMenuRow icon={<LogOut className="w-[19px] h-[19px]"/>} title="Esci dall’account" onClick={()=>setConfirmSignOut(true)}/>
          </div>
          {confirmSignOut&&<div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 p-4 space-y-3">
            <p className="text-sm">Disconnetti {user.email||'questo account'}? I dati cloud restano salvati. Potrai accedere con un altro account.</p>
            <div className="flex gap-2"><button type="button" className="flex-1 rounded-xl min-h-[44px] bg-pal-royal text-white font-semibold" onClick={()=>{setConfirmSignOut(false);onSignOut();}}>Conferma</button><button type="button" className="px-4 min-h-[44px]" onClick={()=>setConfirmSignOut(false)}>Annulla</button></div>
          </div>}
          <div className="pt-6 space-y-1">
            <h2 className="px-1 text-[11px] font-semibold uppercase text-rose-600 dark:text-rose-400">Operazioni irreversibili</h2>
            <div className="rounded-2xl border border-rose-300/70 dark:border-rose-500/35 overflow-hidden">
              <AccountMenuRow icon={<Trash2 className="w-[19px] h-[19px]"/>} title="Elimina account" danger onClick={()=>{setConfirmSignOut(false);setDeleteStep(1);setDeletePassword('');setDeleteConfirmText('');setSection('delete');}}/>
              <p className="px-4 pb-3 text-xs text-pal-muted dark:text-pal-lilac/80">Elimina definitivamente l’account e i dati associati.</p>
            </div>
          </div>
        </div>}
      </section>
    );
  }

  /* -------------------------------------------------------------------------- */
  /* SUB-VIEW: DISPOSITIVI ASSOCIATI                                            */
  /* -------------------------------------------------------------------------- */
  if (section === 'devices') {
    const currentDevice=detectCurrentDevice();
    const rows=accountDevices?.devices??[];
    return <section className="max-w-2xl mx-auto space-y-4 pb-6">
      <AccountHeader title="Dispositivi associati" backLabel="Torna al profilo" onBack={()=>setSection('profile')}/>
      {accountDevices?.status!=='ready'&&<div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 p-4 space-y-2">
        <p className="text-sm">{accountDevices?.status==='loading'?'Registro in aggiornamento…':'Registro cloud non disponibile. Il dispositivo attuale è indicato qui sotto.'}</p>
        <button type="button" className="text-sm font-semibold text-pal-royal dark:text-pal-amethyst min-h-[40px]" onClick={()=>accountDevices?.retry()}>Riprova</button>
      </div>}
      {!rows.some(d=>d.id===accountDevices?.id)&&<div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 p-4 flex gap-3 items-center"><Smartphone className="w-5 h-5"/><div><p className="font-semibold">{currentDevice.label}</p><p className="text-xs text-pal-muted">Questo dispositivo · non ancora registrato</p></div></div>}
      {rows.map(d=><div key={d.id} className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3">
        <div className="flex gap-3 items-start">{d.platform==='Android'||d.platform==='iOS'?<Smartphone className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-amethyst"/>:<Monitor className="w-5 h-5 shrink-0"/>}<div className="min-w-0 flex-1"><p className="font-semibold break-words">{d.label}</p><p className="text-xs text-pal-muted dark:text-pal-lilac/80">{d.id===accountDevices?.id?'Questo dispositivo · ':''}FeedMiao {d.appVersion}</p><p className="text-xs text-pal-muted dark:text-pal-lilac/80">Ultima attività: {formatRelativeTimeIt(new Date(d.lastSeen).toISOString())}</p><p className="text-xs text-pal-muted dark:text-pal-lilac/80">Ultima sincronizzazione: {d.lastSync?formatRelativeTimeIt(new Date(d.lastSync).toISOString()):'non registrata'}</p></div></div>
        {d.id!==accountDevices?.id&&(confirmDevice===d.id?<><p className="text-xs">Disconnettere FeedMiao su questo dispositivo al prossimo collegamento?</p><div className="flex gap-2"><button type="button" disabled={deviceBusy} className="min-h-[44px] flex-1 rounded-xl bg-rose-600 text-white font-semibold disabled:opacity-50" onClick={async()=>{setDeviceBusy(true);try{const ok=await accountDevices?.dissociate(d.id);setDeviceMessage(ok?'Richiesta di disconnessione inviata.':'Impossibile dissociare. Riprova.');setConfirmDevice(null);}finally{setDeviceBusy(false);}}}>Conferma</button><button type="button" className="px-3" onClick={()=>setConfirmDevice(null)}>Annulla</button></div></>:<button type="button" className="w-full min-h-[44px] border-t border-pal-lilac/40 text-rose-600 dark:text-rose-400 font-semibold text-sm" onClick={()=>setConfirmDevice(d.id)}>Dissocia dispositivo</button>)}
      </div>)}
      {deviceMessage&&<p role="status" className="text-sm">{deviceMessage}</p>}
      <p className="text-xs text-pal-muted dark:text-pal-lilac/80">La dissociazione disconnette le versioni compatibili di FeedMiao quando tornano online. Non revoca il token di accesso Firebase e non elimina i dati offline già scaricati.</p>
    </section>;
  }

  /* -------------------------------------------------------------------------- */
  /* SUB-VIEW: ELIMINA ACCOUNT (DOPPIA CONFERMA)                                */
  /* -------------------------------------------------------------------------- */
  if (section === 'delete') {
    return (
      <section className="max-w-2xl mx-auto space-y-5 pb-6">
        <AccountHeader
          title="Elimina account"
          backLabel="Torna ad Account"
          onBack={() => {
            setDeleteStep(1);
            setDeletePassword('');
            setDeleteConfirmText('');
            setSection('menu');
          }}
        />

        {renderFeedbackBanners()}

        {!user ? (
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5">
            <p className="text-sm font-medium text-pal-deep dark:text-pal-mist">
              Nessun account collegato su questo dispositivo
            </p>
            <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
              Per eliminare un account FeedMiao dall’app devi prima accedere con le tue credenziali, oppure puoi inviare una richiesta tramite la pagina web dedicata.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSection('profile')}
                className="inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-xs font-semibold transition-colors"
              >
                Accedi all’account
              </button>
              <a
                href="/delete-account.html"
                className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 transition-colors"
              >
                <span>Eliminazione via web</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : deleteStep === 1 ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-rose-300/70 dark:border-rose-500/35 p-4 sm:p-5 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <h2 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                    Operazione irreversibile (passaggio 1 di 2)
                  </h2>
                  <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
                    Stai per eliminare definitivamente l’account{' '}
                    <strong className="text-pal-deep dark:text-pal-mist">
                      {user.email || user.displayName || 'FeedMiao'}
                    </strong>
                    . Verifica prima cosa viene eliminato e cosa resta conservato.
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-pal-lilac/40 dark:border-white/[0.07]">
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  Dati che verranno eliminati definitivamente
                </p>
                <ul className="space-y-1 text-xs leading-relaxed text-pal-deep dark:text-pal-mist list-disc list-inside">
                  <li>Account di autenticazione Firebase e accesso cloud.</li>
                  <li>
                    Tutti i dati sincronizzati nel cloud (siti RSS, articoli salvati, canali Telegram, prodotti Amazon, tag, preferenze e segnalazioni bug inviate).
                  </li>
                  <li>
                    Tutti i dati locali e le preferenze memorizzate su questo dispositivo.
                  </li>
                </ul>
              </div>

              <div className="space-y-2 pt-2 border-t border-pal-lilac/40 dark:border-white/[0.07]">
                <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist">
                  Dati che verranno conservati
                </p>
                <ul className="space-y-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85 list-disc list-inside">
                  <li>
                    Eventuali file di backup <span className="font-mono">.json</span> o{' '}
                    <span className="font-mono">.opml</span> che hai esportato manualmente sul dispositivo o in archivi esterni.
                  </li>
                </ul>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  disabled={isBusy || deleting}
                  onClick={() => {
                    setDeleteStep(2);
                    setDeletePassword('');
                    setDeleteConfirmText('');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Continua con l’eliminazione</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSection('menu')}
                  className="inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-sm font-medium text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 transition-colors"
                >
                  Annulla
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleDeleteAccount(e)}
            className="rounded-2xl bg-white dark:bg-pal-dark-card border border-rose-300/70 dark:border-rose-500/35 p-4 sm:p-5 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                Conferma finale (passaggio 2 di 2)
              </h2>
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
                Una volta confermata, l’eliminazione non può essere annullata.
              </p>
            </div>

            {hasPasswordProvider && (
              <div className="space-y-1">
                <label
                  htmlFor="delete-account-password"
                  className="block text-xs font-medium text-pal-deep dark:text-pal-mist"
                >
                  Password attuale
                </label>
                <input
                  id="delete-account-password"
                  type="password"
                  autoComplete="current-password"
                  required={!hasGoogleProvider}
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Inserisci la password dell’account"
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-pal-mist/60 dark:bg-pal-dark-bg/70 border border-rose-300/80 dark:border-rose-500/35 text-sm text-pal-deep dark:text-pal-mist focus:outline-none focus:border-rose-500"
                />
              </div>
            )}

            {hasGoogleProvider && !hasPasswordProvider && (
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
                Premendo conferma ti verrà richiesto di riautenticarti con Google.
                {isAndroidWebView
                  ? ' Se l’accesso Google nativo non è disponibile, usa il link di eliminazione via web qui sotto.'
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
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-pal-mist/60 dark:bg-pal-dark-bg/70 border border-rose-300/80 dark:border-rose-500/35 text-sm font-mono text-pal-deep dark:text-pal-mist focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="submit"
                disabled={!canConfirmDelete || deleting || isBusy}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors disabled:opacity-45"
              >
                {deleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>
                  {deleting ? 'Eliminazione in corso…' : 'Elimina definitivamente'}
                </span>
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setDeleteStep(1);
                  setDeletePassword('');
                  setDeleteConfirmText('');
                }}
                className="inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-sm font-medium text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 transition-colors disabled:opacity-50"
              >
                Indietro
              </button>
            </div>

            {isAndroidWebView && hasGoogleProvider && !hasPasswordProvider && (
              <div className="pt-1 text-center">
                <a
                  href="/delete-account.html"
                  className="inline-flex items-center gap-1 text-xs font-medium text-pal-royal dark:text-pal-amethyst hover:underline"
                >
                  <span>Apri pagina web di eliminazione</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </form>
        )}
      </section>
    );
  }

  return null;
}
