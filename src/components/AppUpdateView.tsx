import { type FormEvent, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ChevronRight,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {getUpdateChannel,saveUpdateChannel,isBetaVersion,type UpdateChannel} from '../lib/updateChannel';
import { APP_NAME } from '../lib/appInfo';
import { AppIcon } from './FeedMiaoLogo';
import {
  buildGitHubReleasesPageUrl,
  canInstallNativeUpdate,
  checkGitHubUpdate,
  downloadAndInstallNativeApk,
  formatBytesIt,
  getCachedUpdateCheck,
  getEffectiveInstalledVersion,
  getSavedGitHubRepo,
  hasDefaultBuildGitHubRepo,
  installCachedNativeApk,
  normalizeGitHubRepo,
  openNativeInstallPermissionSettings,
  saveGitHubRepo,
  type UpdateCheckResult,
  type UpdateDownloadProgress,
} from '../lib/appUpdater';
import { formatRelativeTimeIt } from '../types/feed';

interface AppUpdateViewProps {
  onBack: () => void;
  onOpenDiagnostics: () => void;
  onChannelChange?: (channel:UpdateChannel)=>void;
  onUpdateStatusChange?: (result: UpdateCheckResult | null) => void;
}

export function AppUpdateView({
  onBack,
  onUpdateStatusChange,
  onChannelChange,
  onOpenDiagnostics,
}: AppUpdateViewProps) {
  const currentVersion = getEffectiveInstalledVersion();
  const isNativeAndroid = canInstallNativeUpdate();
  const isAutoConfigured = hasDefaultBuildGitHubRepo();

  const [channel,setChannel]=useState(getUpdateChannel);
  const [savedRepo, setSavedRepo] = useState<string>(() => getSavedGitHubRepo());
  const [repoInput, setRepoInput] = useState<string>(() => getSavedGitHubRepo());
  const [repoMessage, setRepoMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(() =>
    getCachedUpdateCheck(getSavedGitHubRepo() || undefined)
  );
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] =
    useState<UpdateDownloadProgress | null>(null);
  const [pendingCachedApk, setPendingCachedApk] = useState<string | null>(null);
  const [installNotice, setInstallNotice] = useState<{
    tone: 'ok' | 'info' | 'error';
    text: string;
  } | null>(null);

  const runCheck = async (targetRepo: string, selectedChannel=channel) => {
    if (!targetRepo) {
      setCheckError(
        'Inserisci prima il tuo repository GitHub qui sotto (es. utente/FeedMiao).'
      );
      return;
    }
    setChecking(true);
    setCheckError(null);
    setInstallNotice(null);
    try {
      const res = await checkGitHubUpdate(targetRepo,undefined,selectedChannel);
      if(getUpdateChannel()!==selectedChannel)return;
      setCheckResult(res);
      onUpdateStatusChange?.(res);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Impossibile contattare GitHub in questo momento.';
      setCheckError(msg);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (savedRepo && !checkResult) {
      void runCheck(savedRepo);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeChannel=(next:UpdateChannel)=>{
    if(next===channel||checking||downloading)return;
    if(!saveUpdateChannel(next)){setCheckError('Impossibile salvare il canale. Riprova.');return;}
    setChannel(next);
    setPendingCachedApk(null);
    setInstallNotice(null);
    setCheckError(null);
    const cached=getCachedUpdateCheck(savedRepo,next);
    setCheckResult(cached);
    onChannelChange?.(next);
    onUpdateStatusChange?.(cached);
    if(savedRepo)void runCheck(savedRepo,next);
  };

  const handleSaveRepo = (event: FormEvent) => {
    event.preventDefault();
    setRepoMessage(null);
    setCheckError(null);

    const trimmed = repoInput.trim();
    if (!trimmed) {
      saveGitHubRepo('');
      setSavedRepo('');
      setCheckResult(null);
      onUpdateStatusChange?.(null);
      setRepoMessage({
        tone: 'ok',
        text: 'Collegamento GitHub rimosso.',
      });
      return;
    }

    const normalized = normalizeGitHubRepo(trimmed);
    if (!normalized) {
      setRepoMessage({
        tone: 'error',
        text: 'Formato non valido. Scrivi utente/repository oppure incolla il link GitHub del progetto.',
      });
      return;
    }

    saveGitHubRepo(normalized);
    setSavedRepo(normalized);
    setRepoInput(normalized);
    setRepoMessage({
      tone: 'ok',
      text: `Collegato a ${normalized}. Controllo gli aggiornamenti…`,
    });
    void runCheck(normalized);
  };

  const handleStartNativeInstall = async (apkUrl: string, apkName: string | null) => {
    setDownloading(true);
    setDownloadProgress({ percent: 0, downloadedBytes: 0, totalBytes: 0 });
    setInstallNotice(null);
    setPendingCachedApk(null);

    const res = await downloadAndInstallNativeApk(apkUrl, apkName, (prog) => {
      setDownloadProgress(prog);
    });

    setDownloading(false);

    if (res.signatureMismatch) {
      const fpDetail =
        res.installedSig && res.archiveSig
          ? ` (installata: ${res.installedSig}, nuovo APK: ${res.archiveSig})`
          : '';
      setInstallNotice({
        tone: 'error',
        text: `Firma diversa dalla versione installata${fpDetail}. Aggiornamento bloccato: non disinstallare FeedMiao. Attendi una versione verificata e compatibile.`,
      });
      return;
    }

    if (!res.ok) {
      setInstallNotice({
        tone: 'error',
        text:
          res.error ||
          'Impossibile completare il download dell’aggiornamento.',
      });
      return;
    }

    if (res.needsPermission) {
      if (!res.fileName) {
        setInstallNotice({tone: 'error', text: 'Pacchetto scaricato non identificabile. Riprova il download.'});
        return;
      }
      setPendingCachedApk(res.fileName);
      setInstallNotice({
        tone: 'info',
        text: 'Aggiornamento scaricato! Attiva «Consenti da questa origine» per FeedMiao nelle impostazioni Android aperte, poi torna qui e tocca «Installa aggiornamento scaricato».',
      });
      return;
    }

    setInstallNotice({
      tone: 'ok',
      text: 'Pacchetto pronto: conferma l’installazione nella finestra di sistema Android.',
    });
  };

  const handleInstallCached = () => {
    if (!pendingCachedApk) return;
    const res = installCachedNativeApk(pendingCachedApk);
    if (res.signatureMismatch) {
      setPendingCachedApk(null);
      const fpDetail =
        res.installedSig && res.archiveSig
          ? ` (installata: ${res.installedSig}, nuovo APK: ${res.archiveSig})`
          : '';
      setInstallNotice({
        tone: 'error',
        text: `Firma diversa dalla versione installata${fpDetail}. Aggiornamento bloccato: non disinstallare FeedMiao. Attendi una versione verificata e compatibile.`,
      });
      return;
    }
    if (!res.ok) {
      if (res.signatureCheckFailed) {
        setPendingCachedApk(null);
      }
      setInstallNotice({
        tone: 'error',
        text: res.error || 'Impossibile avviare l’installazione.',
      });
      return;
    }
    if (res.needsPermission) {
      setInstallNotice({
        tone: 'info',
        text: 'Abilita prima il permesso «Consenti da questa origine» per FeedMiao nelle impostazioni Android.',
      });
      return;
    }
    setPendingCachedApk(null);
    setInstallNotice({
      tone: 'ok',
      text: 'Installazione avviata: conferma nella finestra di Android.',
    });
  };

  const releasesPageUrl = savedRepo ? buildGitHubReleasesPageUrl(savedRepo) : null;
  const release = checkResult?.release;
  const hasUpdate = checkResult?.status === 'update-available' && Boolean(release);
  const isUpToDate = checkResult?.status === 'up-to-date';
  const awaitingStable=checkResult?.status==='awaiting-stable'||(channel==='stable'&&isBetaVersion(currentVersion)&&!hasUpdate);
  const noReleasesYet = checkResult?.status === 'no-releases';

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
          Aggiornamenti app
        </h1>
      </header>

      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wide text-pal-muted dark:text-pal-lilac/75">Canale di aggiornamento</h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          {(['stable','beta'] as const).map(item=>{
            const Icon=item==='stable'?ShieldCheck:FlaskConical;
            return <button type="button" key={item} aria-pressed={channel===item} disabled={checking||downloading} onClick={()=>changeChannel(item)}
              className={'w-full flex items-center gap-3 text-left min-h-[56px] px-4 py-3 disabled:opacity-60 '+(channel===item?'bg-pal-lilac/25 dark:bg-pal-amethyst/10':'hover:bg-pal-mist/80')}>
              <span className="flex items-center justify-center w-10 h-10 shrink-0 rounded-xl bg-pal-lilac/40 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-lilac"><Icon className="w-5 h-5" aria-hidden="true"/></span>
              <span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{item==='stable'?'Stabile':'Beta'}</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/85">{item==='stable'?'Solo aggiornamenti ufficiali':'Anche versioni di prova, con possibili bug'}</span></span>
              {channel===item&&<CheckCircle2 className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-amethyst" aria-label="Selezionato"/>}
            </button>;
          })}
        </div>
        <p className="px-1 text-xs text-pal-muted dark:text-pal-lilac/80">Il canale si può cambiare senza disinstallare l’app. Nessun aggiornamento viene installato automaticamente.</p>
      </div>
      {channel==='beta'&&<div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wide text-pal-muted dark:text-pal-lilac/75">Strumenti Beta</h2>
        <button type="button" onClick={onOpenDiagnostics} disabled={downloading} className="w-full flex items-center gap-3 text-left min-h-[56px] px-4 py-3 rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] disabled:opacity-50">
          <Activity className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-amethyst"/>
          <span className="flex-1 min-w-0"><span className="block text-sm font-semibold">Diagnostica e feedback</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/85">Analizza l’app e invia un report tecnico</span></span>
          <ChevronRight className="w-4 h-4 shrink-0 text-pal-subtle dark:text-pal-lilac/65"/>
        </button>
      </div>}
      {awaitingStable&&<p role="status" className="rounded-xl bg-pal-lilac/25 dark:bg-pal-amethyst/10 p-3 text-xs leading-relaxed">Hai una Beta più recente della Stabile disponibile. Attendi una versione ufficiale compatibile: fonti e dati restano sul dispositivo.</p>}

      {/* VERSIONE */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Versione installata
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
          <div className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <AppIcon
                width={40}
                height={40}
                className="h-10 w-10 shrink-0 select-none"
              />
              <div className="min-w-0">
                <p className="font-editorial text-[15px] font-semibold text-pal-deep dark:text-pal-mist truncate">
                  {APP_NAME}
                </p>
                <p className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  v{currentVersion}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setRepoMessage(null);
                void runCheck(savedRepo);
              }}
              disabled={checking || downloading || !savedRepo}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-royal dark:text-pal-amethyst hover:bg-pal-lilac/30 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Controllo…' : 'Controlla'}</span>
            </button>
          </div>

          {(hasUpdate || isUpToDate || noReleasesYet || installNotice || checkError) && (
            <div className="p-4 space-y-3">
              {/* Update Available */}
              {hasUpdate && release && (
                <div className="rounded-xl bg-pal-royal/8 dark:bg-pal-amethyst/15 border border-pal-royal/25 dark:border-pal-amethyst/30 p-3.5 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                        Nuova versione v{release.version}
                      </p>
                      <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac/80">
                        {release.apkName ? release.apkName : release.title}
                        {release.apkSizeBytes ? ` · ${formatBytesIt(release.apkSizeBytes)}` : ''}
                        {release.publishedAt
                          ? ` · ${formatRelativeTimeIt(release.publishedAt)}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  {release.notes && (
                    <p className="text-xs leading-relaxed text-pal-deep/90 dark:text-pal-mist/90 whitespace-pre-line">
                      {release.notes}
                    </p>
                  )}

                  {downloading && downloadProgress && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-pal-deep dark:text-pal-mist">
                        <span>Scaricamento da GitHub…</span>
                        <span>
                          {downloadProgress.totalBytes > 0
                            ? `${downloadProgress.percent}% · ${formatBytesIt(
                                downloadProgress.downloadedBytes
                              )} / ${formatBytesIt(downloadProgress.totalBytes)}`
                            : formatBytesIt(downloadProgress.downloadedBytes) || 'Avvio…'}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-pal-lilac/40 dark:bg-pal-dark-bg overflow-hidden">
                        <div
                          className="h-full rounded-full bg-pal-royal dark:bg-pal-amethyst transition-all duration-150"
                          style={{
                            width: `${Math.max(8, downloadProgress.percent)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {release.apkUrl ? (
                    isNativeAndroid ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        {pendingCachedApk ? (
                          <>
                            <button
                              type="button"
                              onClick={handleInstallCached}
                              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold transition-colors"
                            >
                              <Download className="w-4 h-4" />
                              <span>Installa aggiornamento scaricato</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openNativeInstallPermissionSettings()}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-deep dark:text-pal-mist"
                            >
                              <ShieldCheck className="w-4 h-4" />
                              <span>Permessi Android</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={downloading}
                            onClick={() =>
                              void handleStartNativeInstall(
                                release.apkUrl!,
                                release.apkName
                              )
                            }
                            className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold disabled:opacity-60 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            <span>
                              {downloading
                                ? 'Scaricamento in corso…'
                                : `Scarica e installa v${release.version}`}
                            </span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <a
                        href={release.apkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        <span>Scarica APK v{release.version} da GitHub</span>
                      </a>
                    )
                  ) : (
                    <a
                      href={release.releaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Apri la release v{release.version} su GitHub</span>
                    </a>
                  )}
                </div>
              )}

              {/* Up To Date */}
              {isUpToDate && (
                <div className="space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium text-pal-deep dark:text-pal-mist">
                        {APP_NAME} è aggiornata all’ultima versione (v{currentVersion}).
                      </p>
                      {checkResult?.checkedAt && (
                        <p className="mt-0.5 text-[12px] text-pal-muted dark:text-pal-lilac/80">
                          Ultimo controllo: {formatRelativeTimeIt(checkResult.checkedAt)}
                        </p>
                      )}
                    </div>
                  </div>

                  {release?.apkUrl && release.version===currentVersion && !isNativeAndroid && (
                    <div className="pl-6">
                      <a href={release.apkUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-semibold text-pal-royal dark:text-pal-amethyst hover:underline">
                        <Download className="w-3.5 h-3.5"/> Scarica APK v{release.version}
                      </a>
                    </div>
                  )}

                  {downloading && downloadProgress && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-pal-deep dark:text-pal-mist">
                        <span>Scaricamento da GitHub…</span>
                        <span>
                          {downloadProgress.totalBytes > 0
                            ? `${downloadProgress.percent}%`
                            : formatBytesIt(downloadProgress.downloadedBytes) || 'Avvio…'}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-pal-lilac/40 dark:bg-pal-dark-bg overflow-hidden">
                        <div
                          className="h-full rounded-full bg-pal-royal dark:bg-pal-amethyst transition-all duration-150"
                          style={{
                            width: `${Math.max(8, downloadProgress.percent)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* No Releases Yet */}
              {noReleasesYet && (
                <div className="flex items-start gap-2.5">
                  <GitBranch className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0 mt-0.5" />
                  <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
                    Repository collegato, ma non risultano ancora release pubblicate su GitHub.
                  </p>
                </div>
              )}

              {/* Install Status / Permission Feedback */}
              {installNotice && (
                <div
                  role="status"
                  className="rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg border border-pal-lilac/65 dark:border-white/[0.1] px-3.5 py-3 text-xs leading-relaxed text-pal-deep dark:text-pal-mist space-y-2.5"
                >
                  <p>{installNotice.text}</p>
                  {pendingCachedApk && isNativeAndroid && !hasUpdate && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={handleInstallCached}
                        className="flex-1 inline-flex items-center justify-center gap-2 min-h-[42px] px-3.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Installa aggiornamento scaricato</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openNativeInstallPermissionSettings()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-deep dark:text-pal-mist"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Permessi Android</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Check Error */}
              {checkError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/8 border border-rose-500/25 p-3 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
                    {checkError}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* REPOSITORY GITHUB */}
      <div className="space-y-1.5">
        <div className="px-1 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Repository GitHub
          </h2>
          {isAutoConfigured && (
            <span className="text-[11px] font-medium text-pal-royal dark:text-pal-amethyst">
              Automatico
            </span>
          )}
        </div>
        <form
          onSubmit={handleSaveRepo}
          className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="utente/FeedMiao"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Repository GitHub nel formato utente/repository"
              className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl bg-pal-mist/70 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] text-sm font-mono text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:border-pal-royal dark:focus:border-pal-amethyst"
            />
            <button
              type="submit"
              disabled={checking || downloading}
              className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold disabled:opacity-50 transition-colors shrink-0"
            >
              <span>Salva</span>
            </button>
          </div>

          {repoMessage && (
            <p
              role="status"
              className={`text-xs font-medium ${
                repoMessage.tone === 'error'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-pal-royal dark:text-pal-amethyst'
              }`}
            >
              {repoMessage.text}
            </p>
          )}

          {releasesPageUrl && (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-pal-lilac/40 dark:border-white/[0.07]">
              <span className="text-xs font-mono text-pal-muted dark:text-pal-lilac/80 truncate">
                {savedRepo}
              </span>
              <a
                href={releasesPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 min-h-[36px] text-xs font-semibold text-pal-royal dark:text-pal-amethyst hover:underline shrink-0"
              >
                <span>Apri release</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </form>
        <p className="px-1 pt-0.5 text-[12px] text-pal-muted dark:text-pal-lilac/75">
          Formato <span className="font-mono">utente/repository</span> o link completo del progetto.
        </p>
      </div>
    </section>
  );
}
