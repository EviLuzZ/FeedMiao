import { useEffect, useState, type FormEvent } from 'react';
import {
  EmailAuthProvider,
  browserPopupRedirectResolver,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { AlertCircle, CheckCircle2, Loader2, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { APP_NAME } from '../lib/appInfo';
import { AppIcon } from './FeedMiaoLogo';
import { clearAllLocalAppData, deleteAllUserCloudData } from '../lib/cloudSync';
import { auth, googleProvider } from '../lib/firebase';

type Lang = 'it' | 'en';

const COPY = {
  it: {
    title: 'Eliminazione account',
    subtitle:
      'Usa questa pagina per eliminare definitivamente il tuo account FeedMiao e tutti i dati associati su Firebase, anche se hai già disinstallato l’app.',
    whatDeletedTitle: 'Cosa viene eliminato definitivamente',
    whatDeletedItems: [
      'Profilo utente e credenziali in Firebase Authentication.',
      'Feed RSS/YouTube, preferiti, canali Telegram pubblici e prodotti Amazon monitorati.',
      'Preferenze sincronizzate e registro delle eliminazioni recenti (tombstone).',
      'Segnalazioni bug inviate con questo account.',
      'Dati locali di FeedMiao salvati in questo browser o dispositivo.',
    ],
    signInPrompt: 'Accedi all’account che desideri eliminare',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    signInEmailBtn: 'Accedi con email',
    signInGoogleBtn: 'Accedi con Google',
    signedInAs: 'Account collegato',
    unverifiedNote:
      'Questo account non ha ancora verificato l’email: non sono presenti dati sincronizzati su Firestore, ma puoi comunque eliminare l’utente da Firebase Authentication.',
    reauthPasswordLabel: 'Reinserisci la tua password attuale per confermare',
    reauthGoogleNote:
      'Premendo «Elimina definitivamente» ti verrà chiesto di confermare di nuovo l’accesso con Google.',
    confirmWord: 'ELIMINA',
    confirmPromptPrefix: 'Scrivi',
    confirmPromptSuffix: 'per confermare l’operazione irreversibile',
    deleteBtn: 'Elimina definitivamente',
    deleting: 'Eliminazione in corso…',
    signOutBtn: 'Esci',
    doneTitle: 'Account eliminato definitivamente',
    doneBody:
      'Il tuo account Firebase, i dati sincronizzati nel cloud, le segnalazioni bug collegate e i dati locali su questo browser sono stati rimossi.',
    manualNoteTitle: 'Non riesci ad accedere al tuo account?',
    manualNoteBody:
      'Se hai perso l’accesso o riscontri problemi tecnici, puoi inviare una richiesta manuale indicando l’email registrata a:',
    privacyLink: 'Privacy Policy',
    backHome: 'Torna a FeedMiao',
    errWrongPass: 'Email o password non corretti.',
    errPopup: 'Finestra Google chiusa o bloccata dal browser. Consenti i popup e riprova.',
    errRecent: 'Per sicurezza effettua di nuovo l’accesso prima di eliminare l’account.',
    errGeneric: 'Si è verificato un errore durante l’operazione. Riprova tra poco.',
    emailPlaceholder: '[INSERIRE_EMAIL_CONTATTO_PRIVACY]',
    or: 'oppure',
  },
  en: {
    title: 'Account deletion',
    subtitle:
      'Use this page to permanently delete your FeedMiao account and all associated Firebase data, even if you have already uninstalled the app.',
    whatDeletedTitle: 'What will be permanently deleted',
    whatDeletedItems: [
      'User profile and credentials in Firebase Authentication.',
      'RSS/YouTube feeds, saved articles, public Telegram channels, and tracked Amazon products.',
      'Synced preferences and recent deletion tombstones.',
      'Bug reports submitted with this account.',
      'Local FeedMiao data stored in this browser or device.',
    ],
    signInPrompt: 'Sign in to the account you want to delete',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    signInEmailBtn: 'Sign in with email',
    signInGoogleBtn: 'Sign in with Google',
    signedInAs: 'Signed in as',
    unverifiedNote:
      'This account has not verified its email address yet: no synced Firestore data exists, but you can still delete the user from Firebase Authentication.',
    reauthPasswordLabel: 'Re-enter your current password to confirm',
    reauthGoogleNote:
      'Clicking "Delete permanently" will ask you to re-confirm your identity with Google.',
    confirmWord: 'DELETE',
    confirmPromptPrefix: 'Type',
    confirmPromptSuffix: 'to confirm this irreversible action',
    deleteBtn: 'Delete permanently',
    deleting: 'Deleting…',
    signOutBtn: 'Sign out',
    doneTitle: 'Account permanently deleted',
    doneBody:
      'Your Firebase account, cloud-synced data, associated bug reports, and local data in this browser have been removed.',
    manualNoteTitle: 'Cannot sign in to your account?',
    manualNoteBody:
      'If you lost access or encounter an issue, you can submit a manual deletion request from your registered email to:',
    privacyLink: 'Privacy Policy',
    backHome: 'Back to FeedMiao',
    errWrongPass: 'Incorrect email or password.',
    errPopup: 'Google popup was closed or blocked by the browser. Allow popups and try again.',
    errRecent: 'For security, please sign in again before deleting your account.',
    errGeneric: 'An error occurred while processing your request. Please try again.',
    emailPlaceholder: '[INSERT_PRIVACY_CONTACT_EMAIL]',
    or: 'or',
  },
} as const;

export function DeleteAccountPage() {
  const [lang, setLang] = useState<Lang>(() => {
    if (typeof window === 'undefined') return 'it';
    const param = new URLSearchParams(window.location.search).get('lang');
    if (param === 'en' || param === 'it') return param;
    return (navigator.language || '').toLowerCase().startsWith('it') ? 'it' : 'en';
  });
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const hasPasswordProvider = Boolean(
    user?.providerData.some((p) => p.providerId === 'password')
  );
  const hasGoogleProvider = Boolean(
    user?.providerData.some((p) => p.providerId === 'google.com')
  );
  const canDelete =
    confirmText.trim().toUpperCase() === t.confirmWord &&
    (!hasPasswordProvider || hasGoogleProvider || deletePassword.length > 0);

  const mapError = (err: unknown): string => {
    const code =
      err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
        ? err.code
        : '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      return t.errWrongPass;
    }
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/popup-blocked'
    ) {
      return t.errPopup;
    }
    if (code === 'auth/requires-recent-login') {
      return t.errRecent;
    }
    return t.errGeneric;
  };

  const handleEmailSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || busy) return;
    setError(null);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword('');
    } catch (err) {
      setError(mapError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    const current = auth.currentUser;
    if (!current || !canDelete || busy) return;
    setError(null);
    setBusy(true);
    try {
      if (hasPasswordProvider && deletePassword && current.email) {
        const cred = EmailAuthProvider.credential(current.email, deletePassword);
        await reauthenticateWithCredential(current, cred);
      } else if (hasGoogleProvider) {
        await reauthenticateWithPopup(current, googleProvider, browserPopupRedirectResolver);
      } else {
        setError(t.errWrongPass);
        return;
      }

      if (current.emailVerified) {
        await deleteAllUserCloudData(current.uid);
      }
      await deleteUser(current);
      clearAllLocalAppData();
      setDeleted(true);
      setDeletePassword('');
      setConfirmText('');
    } catch (err) {
      setError(mapError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen px-4 py-8 sm:py-12">
      <div className="max-w-xl mx-auto space-y-6">
        <header className="flex items-center justify-between gap-3">
          <a href="/" className="inline-flex items-center gap-2.5 text-pal-deep dark:text-pal-mist font-semibold">
            <AppIcon width={32} height={32} className="w-8 h-8 rounded-lg" />
            <span>{APP_NAME}</span>
          </a>
          <div className="inline-flex gap-1 p-1 rounded-xl border border-pal-lilac/80 dark:border-pal-amethyst/30 bg-white dark:bg-pal-dark-card">
            <button
              type="button"
              onClick={() => setLang('it')}
              aria-pressed={lang === 'it'}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                lang === 'it'
                  ? 'bg-pal-royal/15 text-pal-royal dark:bg-pal-amethyst/25 dark:text-pal-lilac'
                  : 'text-pal-muted dark:text-pal-lilac/70'
              }`}
            >
              Italiano
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              aria-pressed={lang === 'en'}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                lang === 'en'
                  ? 'bg-pal-royal/15 text-pal-royal dark:bg-pal-amethyst/25 dark:text-pal-lilac'
                  : 'text-pal-muted dark:text-pal-lilac/70'
              }`}
            >
              English
            </button>
          </div>
        </header>

        <section className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 p-6 space-y-5">
          <div>
            <h1 className="font-editorial text-2xl font-semibold text-pal-deep dark:text-pal-mist">
              {t.title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-pal-muted dark:text-pal-lilac">
              {t.subtitle}
            </p>
          </div>

          <div className="rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 p-4 space-y-2">
            <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist">
              {t.whatDeletedTitle}
            </p>
            <ul className="list-disc pl-5 space-y-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
              {t.whatDeletedItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          {deleted ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300/80 dark:border-emerald-600/40 p-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{t.doneTitle}</span>
              </div>
              <p className="text-xs leading-relaxed text-emerald-900/90 dark:text-emerald-200/90">
                {t.doneBody}
              </p>
            </div>
          ) : !authReady ? (
            <div className="flex items-center justify-center py-6 text-pal-muted dark:text-pal-lilac gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>…</span>
            </div>
          ) : !user ? (
            <div className="space-y-4">
              <p className="text-sm font-medium text-pal-deep dark:text-pal-mist">
                {t.signInPrompt}
              </p>
              <form onSubmit={(e) => void handleEmailSignIn(e)} className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="del-email" className="block text-xs font-medium">
                    {t.emailLabel}
                  </label>
                  <input
                    id="del-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm focus:outline-none focus:ring-2 focus:ring-pal-royal/40"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="del-pass" className="block text-xs font-medium">
                    {t.passwordLabel}
                  </label>
                  <input
                    id="del-pass"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm focus:outline-none focus:ring-2 focus:ring-pal-royal/40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-pal-royal hover:bg-pal-deep text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{t.signInEmailBtn}</span>
                </button>
              </form>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-pal-lilac/60 dark:bg-pal-amethyst/25" />
                <span className="text-xs text-pal-muted dark:text-pal-lilac">{t.or}</span>
                <div className="h-px flex-1 bg-pal-lilac/60 dark:bg-pal-amethyst/25" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
                className="w-full min-h-[44px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm font-semibold hover:bg-pal-lilac/30 transition-colors disabled:opacity-60"
              >
                {t.signInGoogleBtn}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleDelete(e)} className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-pal-mist/70 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[11px] text-pal-muted dark:text-pal-lilac">{t.signedInAs}</p>
                  <p className="text-sm font-semibold truncate">{user.email || user.uid}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void signOut(auth)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold hover:bg-pal-lilac/30 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.signOutBtn}</span>
                </button>
              </div>

              {!user.emailVerified && (
                <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  {t.unverifiedNote}
                </p>
              )}

              {hasPasswordProvider && (
                <div className="space-y-1">
                  <label htmlFor="del-reauth-pass" className="block text-xs font-medium">
                    {t.reauthPasswordLabel}
                  </label>
                  <input
                    id="del-reauth-pass"
                    type="password"
                    autoComplete="current-password"
                    required={!hasGoogleProvider}
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-rose-300/80 dark:border-rose-500/35 text-sm focus:outline-none focus:ring-2 focus:ring-rose-400/40"
                  />
                </div>
              )}

              {hasGoogleProvider && !hasPasswordProvider && (
                <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  {t.reauthGoogleNote}
                </p>
              )}

              <div className="space-y-1">
                <label htmlFor="del-confirm-word" className="block text-xs font-medium">
                  {t.confirmPromptPrefix}{' '}
                  <span className="font-mono font-semibold">{t.confirmWord}</span>{' '}
                  {t.confirmPromptSuffix}
                </label>
                <input
                  id="del-confirm-word"
                  type="text"
                  autoComplete="off"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder={t.confirmWord}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/70 border border-rose-300/80 dark:border-rose-500/35 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-rose-400/40"
                />
              </div>

              <button
                type="submit"
                disabled={!canDelete || busy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>{busy ? t.deleting : t.deleteBtn}</span>
              </button>
            </form>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300/80 dark:border-rose-600/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-4 border-t border-pal-lilac/50 dark:border-pal-amethyst/20 space-y-1.5 text-xs text-pal-muted dark:text-pal-lilac">
            <p className="font-semibold text-pal-deep dark:text-pal-mist">{t.manualNoteTitle}</p>
            <p>
              {t.manualNoteBody}{' '}
              <code className="font-mono text-[11px] bg-pal-mist dark:bg-pal-dark-bg px-1.5 py-0.5 rounded">
                {t.emailPlaceholder}
              </code>
            </p>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium">
          <a
            href="/privacy.html"
            className="inline-flex items-center gap-1.5 text-pal-royal dark:text-pal-lilac hover:underline"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t.privacyLink}</span>
          </a>
          <a href="/" className="text-pal-muted dark:text-pal-lilac/80 hover:underline">
            {t.backHome}
          </a>
        </footer>
      </div>
    </main>
  );
}
