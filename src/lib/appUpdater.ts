import {IS_TEST_CHANNEL} from './questFlags.ts';
import { APP_VERSION, DEFAULT_GITHUB_REPO, IS_MIGRATION_PREVIEW } from './appInfo.ts';

import { getUpdateChannel, isBetaVersion, isStableVersion, isChannelVersion, compareReleaseVersions, type UpdateChannel } from './updateChannel.ts';

const STORAGE_REPO_KEY = 'feedmiao-github-repo-v1';
const STORAGE_LAST_CHECK_KEY = 'feedmiao-update-check-v1';
const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const NATIVE_DOWNLOAD_TIMEOUT_MS = 180_000; // 3 minutes

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const SAFE_APK_NAME_REGEX = /^[A-Za-z0-9._-]{1,80}\.apk$/;

export interface GitHubReleaseInfo {
  repo: string;
  tagName: string;
  version: string;
  title: string;
  notes: string;
  publishedAt: string;
  prerelease: boolean;
  releaseUrl: string;
  apkUrl: string | null;
  apkName: string | null;
  apkSizeBytes: number | null;
}

export interface UpdateCheckResult {
  status: 'up-to-date' | 'update-available' | 'no-releases' | 'awaiting-stable';
  channel: UpdateChannel;
  currentVersion: string;
  repo: string;
  release?: GitHubReleaseInfo;
  checkedAt: string;
}

export interface UpdateDownloadProgress {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

export interface NativeInstallResult {
  ok: boolean;
  launched?: boolean;
  needsPermission?: boolean;
  signatureMismatch?: boolean;
  signatureCheckFailed?: boolean;
  installedSig?: string;
  archiveSig?: string;
  fileName?: string;
  bytes?: number;
  error?: string;
}

function checkedInstallResult(value: unknown): NativeInstallResult {
  const invalid = (): NativeInstallResult => ({ok:false,error:'Risposta non valida dal dispositivo durante l’aggiornamento.'});
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const result=value as NativeInstallResult;
  if (typeof result.ok !== 'boolean') return invalid();
  for (const key of ['launched','needsPermission','signatureMismatch','signatureCheckFailed'] as const) {
    if (result[key] !== undefined && typeof result[key] !== 'boolean') return invalid();
  }
  // Downloaded but awaiting Android permission is legitimate, not an installation.
  if (result.ok && (result.signatureMismatch || result.signatureCheckFailed ||
      (result.launched!==true && result.needsPermission!==true) ||
      (result.launched===true && result.needsPermission===true))) return invalid();
  for (const key of ['installedSig','archiveSig','fileName','error'] as const) {
    if (result[key] !== undefined && typeof result[key] !== 'string') return invalid();
  }
  if (result.bytes !== undefined && (!Number.isFinite(result.bytes) || result.bytes < 0)) return invalid();
  return result;
}

interface SfogliaUpdateBridgeGlobal {
  SfogliaNative?: {
    getInstalledAppVersion?: () => string;
    canInstallApks?: () => boolean;
    openInstallPermissionSettings?: () => boolean;
    downloadAndInstallApk?: (reqId: string, apkUrl: string, fileName: string) => void;
    installCachedApk?: (fileName: string) => string;
  };
  __sfogliaUpdateProgress?: (
    reqId: string,
    percent: number,
    downloadedBytes: number,
    totalBytes: number
  ) => void;
  __sfogliaUpdateCallback?: (reqId: string, payloadJson: string) => void;
}

interface RawGitHubAsset {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
}

interface RawGitHubRelease {
  tag_name?: unknown;
  name?: unknown;
  body?: unknown;
  published_at?: unknown;
  html_url?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
}

const pendingUpdateDownloads = new Map<
  string,
  {
    resolve: (res: NativeInstallResult) => void;
    onProgress?: (progress: UpdateDownloadProgress) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

let updateReqCounter = 0;

function ensureNativeUpdateCallbacksInstalled() {
  if (typeof window === 'undefined') return;
  const win = window as unknown as SfogliaUpdateBridgeGlobal;

  if (!win.__sfogliaUpdateProgress) {
    win.__sfogliaUpdateProgress = (
      reqId: string,
      percent: number,
      downloadedBytes: number,
      totalBytes: number
    ) => {
      const entry = pendingUpdateDownloads.get(reqId);
      if (!entry?.onProgress || ![percent, downloadedBytes, totalBytes].every(Number.isFinite)) return;
      entry.onProgress({
        percent: Math.max(0, Math.min(100, Math.round(percent))),
        downloadedBytes: Math.max(0, downloadedBytes),
        totalBytes: Math.max(0, totalBytes),
      });
    };
  }

  if (!win.__sfogliaUpdateCallback) {
    win.__sfogliaUpdateCallback = (reqId: string, payloadJson: string) => {
      const entry = pendingUpdateDownloads.get(reqId);
      if (!entry) return;
      pendingUpdateDownloads.delete(reqId);
      clearTimeout(entry.timer);
      try {
        const parsed = checkedInstallResult(JSON.parse(payloadJson));
        entry.resolve(parsed);
      } catch {
        entry.resolve({
          ok: false,
          error: 'Risposta non valida dal dispositivo durante l’aggiornamento.',
        });
      }
    };
  }
}

export function normalizeGitHubRepo(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;

  let candidate = trimmed;

  // Support pasting full GitHub URLs like https://github.com/owner/repo(/releases)
  if (/^(https?:\/\/)?(www\.)?github\.com\//i.test(candidate)) {
    const withProto = /^https?:\/\//i.test(candidate)
      ? candidate
      : `https://${candidate}`;
    try {
      const parsed = new URL(withProto);
      const segments = parsed.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length < 2) return null;
      candidate = `${segments[0]}/${segments[1]}`;
    } catch {
      return null;
    }
  }

  candidate = candidate.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
  if (!REPO_SLUG_REGEX.test(candidate)) return null;

  const [owner, repo] = candidate.split('/');
  if (!owner || !repo || owner.includes('..') || repo.includes('..')) {
    return null;
  }
  return `${owner}/${repo}`;
}

export function isTrustedGitHubUrl(raw: string): boolean {
  if (!raw || raw.length > 2048) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host === 'api.github.com' ||
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com'
    );
  } catch {
    return false;
  }
}

export function isChannelGitHubApkUrl(raw: string, channel: UpdateChannel, repo?: string, tag?: string, name?: string): boolean {
  if (!isTrustedGitHubUrl(raw)) return false;
  const url = new URL(raw);
  if (url.hostname !== 'github.com' || url.search || url.hash) return false;
  const match = url.pathname.match(/^\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/releases\/download\/(v?[0-9]+\.[0-9]+\.[0-9]+(?:-beta\.[1-9][0-9]{0,5})?)\/([A-Za-z0-9._-]{1,80}\.apk)$/);
  if (!match || !normalizeGitHubRepo(match[1]) || !isChannelVersion(match[2],channel)) return false;
  return (!repo || match[1].toLowerCase() === repo.toLowerCase()) &&
    (!tag || match[2] === tag) && (!name || match[3] === name);
}
export function isStableGitHubApkUrl(raw: string, repo?: string, tag?: string, name?: string): boolean {
  return isChannelGitHubApkUrl(raw,'stable',repo,tag,name);
}

export function buildGitHubReleasesPageUrl(repo: string): string | null {
  const normalized = normalizeGitHubRepo(repo);
  if (!normalized) return null;
  const [owner, name] = normalized.split('/');
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/releases`;
}

export function getSavedGitHubRepo(): string {
  const fallback = normalizeGitHubRepo(DEFAULT_GITHUB_REPO) ?? '';
  if (typeof window === 'undefined') return fallback;
  try {
    const stored = window.localStorage.getItem(STORAGE_REPO_KEY);
    if (stored) {
      const normalized = normalizeGitHubRepo(stored);
      if (normalized) return normalized;
    }
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

export function hasDefaultBuildGitHubRepo(): boolean {
  return normalizeGitHubRepo(DEFAULT_GITHUB_REPO) !== null;
}

export function saveGitHubRepo(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    try {
      window.localStorage.removeItem(STORAGE_REPO_KEY);
      window.localStorage.removeItem(STORAGE_LAST_CHECK_KEY);
      window.localStorage.removeItem(STORAGE_LAST_CHECK_KEY+'-beta');
    } catch {
      // Ignore
    }
    return '';
  }

  const normalized = normalizeGitHubRepo(trimmed);
  if (!normalized) return null;

  try {
    window.localStorage.setItem(STORAGE_REPO_KEY, normalized);
  } catch {
    // Ignore storage write errors
  }
  return normalized;
}

export function getCachedUpdateCheck(expectedRepo?: string, channel=getUpdateChannel()): UpdateCheckResult | null {
  if (IS_MIGRATION_PREVIEW || IS_TEST_CHANNEL) return null;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(channel==='beta'?STORAGE_LAST_CHECK_KEY+'-beta':STORAGE_LAST_CHECK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UpdateCheckResult;
    if (!parsed || typeof parsed.repo !== 'string' || typeof parsed.checkedAt !== 'string') {
      return null;
    }
    if ((parsed.channel??'stable')!==channel) return null;
    if (expectedRepo && parsed.repo.toLowerCase() !== expectedRepo.toLowerCase()) {
      return null;
    }
    // Re-evaluate status against the currently installed version (in case user already updated!)
    const currentVersion = getEffectiveInstalledVersion();
    if (parsed.release) {
      if (!isChannelVersion(parsed.release.tagName,channel) || parsed.release.version!==cleanVersionString(parsed.release.tagName) || (isBetaVersion(parsed.release.tagName)?parsed.release.prerelease!==true:parsed.release.prerelease===true) || !parsed.release.apkUrl ||
          !isChannelGitHubApkUrl(parsed.release.apkUrl,channel,parsed.repo,parsed.release.tagName,parsed.release.apkName ?? undefined) || !parsed.release.apkName ||
          !SAFE_APK_NAME_REGEX.test(parsed.release.apkName)) return null;
      const status=releaseStatus(parsed.release,currentVersion,channel);
      return {
        ...parsed, channel,
        currentVersion, status,
      };
    }
    return { ...parsed, channel, currentVersion,status:releaseStatus(undefined,currentVersion,channel) };
  } catch {
    return null;
  }
}

export function saveCachedUpdateCheck(result: UpdateCheckResult): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(result.channel==='beta'?STORAGE_LAST_CHECK_KEY+'-beta':STORAGE_LAST_CHECK_KEY, JSON.stringify(result));
  } catch {
    // Ignore storage quota errors
  }
}

export function shouldAutoCheckUpdates(repo: string,channel=getUpdateChannel()): boolean {
  if (IS_MIGRATION_PREVIEW || IS_TEST_CHANNEL) return false;
  if (!normalizeGitHubRepo(repo)) return false;
  const cached = getCachedUpdateCheck(repo,channel);
  if (!cached) return true;
  const lastMs = Date.parse(cached.checkedAt);
  if (Number.isNaN(lastMs)) return true;
  return Date.now() - lastMs >= AUTO_CHECK_INTERVAL_MS;
}

export function getEffectiveInstalledVersion(): string {
  if (typeof window !== 'undefined') {
    try {
      const win = window as unknown as SfogliaUpdateBridgeGlobal;
      const raw = win.SfogliaNative?.getInstalledAppVersion?.();
      if (raw) {
        const parsed = JSON.parse(raw) as { versionName?: string };
        const nativeVer = parsed.versionName?.trim();
        if (nativeVer && /^\d+(\.\d+){0,3}/.test(nativeVer)) {
          return nativeVer;
        }
      }
    } catch {
      // Fall back to bundled APP_VERSION
    }
  }
  return APP_VERSION;
}

export function cleanVersionString(raw: string): string {
  return raw.trim().replace(/^[vV]/, '').split('+')[0].trim();
}

export function compareSemver(aRaw: string,bRaw: string):number {
  return compareReleaseVersions(aRaw,bRaw);
}
function releaseStatus(release:GitHubReleaseInfo|undefined,currentVersion:string,channel:UpdateChannel):UpdateCheckResult['status'] {
  if(release && compareSemver(release.version,currentVersion)>0)return 'update-available';
  if(channel==='stable' && isBetaVersion(currentVersion))return 'awaiting-stable';
  return release?'up-to-date':'no-releases';
}
function parseReleasePayload(repo:string,raw:RawGitHubRelease,channel:UpdateChannel):GitHubReleaseInfo|null {
  if(!raw||raw.draft===true||typeof raw.tag_name!=='string')return null;
  const tagName=raw.tag_name.trim();
  const beta=isBetaVersion(tagName);
  if(!isChannelVersion(tagName,channel) || (beta?raw.prerelease!==true:raw.prerelease===true) ||
      (!beta&&!isStableVersion(tagName)))return null;
  const version=cleanVersionString(tagName);
  const title =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 140)
      : `FeedMiao v${version}`;
  const notes =
    typeof raw.body === 'string' ? raw.body.trim().slice(0, 1200) : '';
  const publishedAt =
    typeof raw.published_at === 'string' ? raw.published_at.trim() : '';

  const fallbackReleasesUrl = buildGitHubReleasesPageUrl(repo) ?? 'https://github.com';
  const rawHtmlUrl = typeof raw.html_url === 'string' ? raw.html_url.trim() : '';
  const releaseUrl = isTrustedGitHubUrl(rawHtmlUrl) ? rawHtmlUrl : fallbackReleasesUrl;

  const assets = Array.isArray(raw.assets) ? (raw.assets as RawGitHubAsset[]) : [];
  const validApkAssets = assets
    .map((asset) => {
      const name = typeof asset.name === 'string' ? asset.name.trim() : '';
      const url =
        typeof asset.browser_download_url === 'string'
          ? asset.browser_download_url.trim()
          : '';
      const size = typeof asset.size === 'number' && asset.size > 0 ? asset.size : null;
      return { name, url, size };
    })
    .filter(
      (a) =>
        SAFE_APK_NAME_REGEX.test(a.name) && isChannelGitHubApkUrl(a.url,channel,repo,tagName,a.name)
    );

  const chosenApk =
    validApkAssets.find((a) => a.name.toLowerCase().startsWith('feedmiao')) ??
    validApkAssets[0] ??
    null;
  if (!chosenApk) return null;

  return {
    repo,
    tagName,
    version,
    title,
    notes,
    publishedAt,
    prerelease:beta,
    releaseUrl,
    apkUrl: chosenApk?.url ?? null,
    apkName: chosenApk?.name ?? null,
    apkSizeBytes: chosenApk?.size ?? null,
  };
}

export async function checkGitHubUpdate(
  rawRepo: string,
  signal?: AbortSignal,
  channel:UpdateChannel=getUpdateChannel()
): Promise<UpdateCheckResult> {
  if (IS_TEST_CHANNEL) throw new Error('Aggiorna questa app dal suo canale Alpha o Beta separato.');
  if (IS_MIGRATION_PREVIEW) throw new Error('Aggiornamenti disattivati nella copia di migrazione.');
  if(channel!=='stable')throw new Error('Il canale Beta non è più disponibile.');
  const repo = normalizeGitHubRepo(rawRepo);
  if (!repo) {
    throw new Error('Inserisci un repository GitHub valido nel formato utente/repository.');
  }

  const [owner, name] = repo.split('/');
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const latestEndpoint = `https://api.github.com/repos/${encodeURIComponent(
    owner
  )}/${encodeURIComponent(name)}/releases/latest`;

  let release: GitHubReleaseInfo | null = null;

  const latestRes = await fetch(latestEndpoint, { headers, signal });
  if (latestRes?.ok) {
    const data = (await latestRes.json()) as RawGitHubRelease;
    release = parseReleasePayload(repo,data,channel);
  }
  if (!release && (!latestRes || latestRes.ok || latestRes.status === 404)) {
    // Find a stable installable Android release if latest is Windows-only or absent.
    const listEndpoint = `https://api.github.com/repos/${encodeURIComponent(
      owner
    )}/${encodeURIComponent(name)}/releases?per_page=30`;
    const listRes = await fetch(listEndpoint, { headers, signal });
    if (listRes.status === 404) {
      throw new Error(
        'Repository non trovato su GitHub oppure privato. Controlla il nome (utente/repository) e verifica che sia pubblico.'
      );
    }
    if (listRes.status === 403) {
      throw new Error(
        'Limite di richieste GitHub raggiunto temporaneamente. Riprova tra qualche minuto.'
      );
    }
    if (!listRes.ok) {
      throw new Error(`GitHub ha risposto con errore HTTP ${listRes.status}.`);
    }
    const items = (await listRes.json()) as RawGitHubRelease[];
    if (Array.isArray(items)) {
      const installable = items
        .map((item) => parseReleasePayload(repo,item,channel))
        .filter((item): item is GitHubReleaseInfo => item !== null)
        .sort((a, b) => compareSemver(b.version, a.version));
      release = installable[0] ?? null;
    }
  } else if (latestRes?.status === 403) {
    throw new Error(
      'Limite di richieste GitHub raggiunto temporaneamente. Riprova tra qualche minuto.'
    );
  } else if (latestRes && !latestRes.ok) {
    throw new Error(`GitHub ha risposto con errore HTTP ${latestRes.status}.`);
  }

  const currentVersion = getEffectiveInstalledVersion();
  const checkedAt = new Date().toISOString();

  if (!release) {
    const result: UpdateCheckResult = {
      status: releaseStatus(undefined,currentVersion,channel),
      channel, currentVersion,
      repo,
      checkedAt,
    };
    saveCachedUpdateCheck(result);
    return result;
  }

  const result: UpdateCheckResult = {
    status: releaseStatus(release,currentVersion,channel),
    channel,currentVersion,
    repo,
    release,
    checkedAt,
  };
  saveCachedUpdateCheck(result);
  return result;
}

export function canInstallNativeUpdate(): boolean {
  if (IS_MIGRATION_PREVIEW || IS_TEST_CHANNEL) return false;
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaUpdateBridgeGlobal;
  return typeof win.SfogliaNative?.downloadAndInstallApk === 'function';
}

export function openNativeInstallPermissionSettings(): boolean {
  if (IS_MIGRATION_PREVIEW || IS_TEST_CHANNEL) return false;
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as SfogliaUpdateBridgeGlobal;
    return Boolean(win.SfogliaNative?.openInstallPermissionSettings?.());
  } catch {
    return false;
  }
}

export function downloadAndInstallNativeApk(
  apkUrl: string,
  apkName: string | null,
  onProgress?: (progress: UpdateDownloadProgress) => void
): Promise<NativeInstallResult> {
  if (IS_TEST_CHANNEL) return Promise.resolve({ok:false,error:'Usa il canale di distribuzione di questa app.'});
  if (IS_MIGRATION_PREVIEW) return Promise.resolve({ ok: false, error: 'Aggiornamenti disattivati nella copia di migrazione.' });
  if (typeof window === 'undefined') return Promise.resolve({ok:false,error:'Funzione non disponibile nel browser.'});
  return new Promise((resolve) => {
    if (!isChannelGitHubApkUrl(apkUrl,getUpdateChannel(),undefined,undefined,apkName??undefined)) {
      resolve({
        ok: false,
        error: 'Indirizzo di download non valido (sono consentiti solo file GitHub ufficiali).',
      });
      return;
    }

    const win = window as unknown as SfogliaUpdateBridgeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.downloadAndInstallApk !== 'function') {
      resolve({
        ok: false,
        error: 'Installazione diretta disponibile solo nell’app Android installata.',
      });
      return;
    }

    const safeFileName =
      apkName && SAFE_APK_NAME_REGEX.test(apkName)
        ? apkName
        : 'FeedMiao-update.apk';

    ensureNativeUpdateCallbacksInstalled();
    const reqId = `upd_${Date.now().toString(36)}_${++updateReqCounter}`;
    const timer = setTimeout(() => {
      pendingUpdateDownloads.delete(reqId);
      resolve({
        ok: false,
        error: 'Tempo scaduto durante il download dell’aggiornamento.',
      });
    }, NATIVE_DOWNLOAD_TIMEOUT_MS);

    pendingUpdateDownloads.set(reqId, {
      resolve,
      onProgress,
      timer,
    });

    try {
      bridge.downloadAndInstallApk(reqId, apkUrl, safeFileName);
    } catch {
      pendingUpdateDownloads.delete(reqId);
      clearTimeout(timer);
      resolve({
        ok: false,
        error: 'Impossibile avviare il download dell’aggiornamento.',
      });
    }
  });
}

export function installCachedNativeApk(fileName: string): NativeInstallResult {
  if (getUpdateChannel()==='stable' && /-beta\.[1-9]\d{0,5}\.apk$/i.test(fileName)) return {ok:false,error:'Il pacchetto Beta non è compatibile con il canale Stabile selezionato.'};
  if (IS_TEST_CHANNEL) return {ok:false,error:'Usa il canale di distribuzione di questa app.'};
  if (IS_MIGRATION_PREVIEW) return { ok: false, error: 'Aggiornamenti disattivati nella copia di migrazione.' };
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Funzione non disponibile nel browser.' };
  }
  try {
    const win = window as unknown as SfogliaUpdateBridgeGlobal;
    const raw = win.SfogliaNative?.installCachedApk?.(fileName);
    if (!raw) {
      return { ok: false, error: 'Installazione nativa non disponibile.' };
    }
    return checkedInstallResult(JSON.parse(raw));
  } catch {
    return {
      ok: false,
      error: 'Errore durante l’avvio dell’installazione.',
    };
  }
}

export function formatBytesIt(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}
