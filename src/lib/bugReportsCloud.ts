import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { APP_VERSION } from './appInfo';
import { BUG_CATEGORIES, getErrorSourceLabel, type AppErrorLog, type BugCategory } from './errorLogger';
import { OperationType, db, handleFirestoreError } from './firebase';

export const BUG_REPORT_ADMIN_EMAIL = 'feedmiao@gmail.com';
export type BugReportPlatform = 'android' | 'desktop' | 'web';
export type BugReportStatus = 'open' | 'resolved';

export interface CloudBugReport {
  reportId: string;
  category: BugCategory;
  description: string;
  appVersion: string;
  platform: BugReportPlatform;
  deviceContext: string;
  errorLogs: string[];
  reporterUid: string;
  reporterEmail: string;
  status: BugReportStatus;
  createdAtIso: string;
}

const LS_LAST_SENT_AT_KEY = 'feedmiao_bug_last_sent_at_v1';
const LS_SENT_TIMESTAMPS_KEY = 'feedmiao_bug_sent_history_v1';
const SEND_COOLDOWN_MS = 30 * 1000;
const SEND_HOURLY_MAX = 5;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

export function isBugReportAdmin(user: User | null | undefined, emailVerified: boolean): boolean {
  if (!user || !emailVerified) return false;
  return (user.email || '').trim().toLowerCase() === BUG_REPORT_ADMIN_EMAIL;
}

export function detectAppPlatform(): BugReportPlatform {
  if (typeof window === 'undefined') return 'web';
  const win = window as unknown as {
    feedmiaoDesktop?: unknown;
    SfogliaNative?: unknown;
  };
  if (win.feedmiaoDesktop) return 'desktop';
  if (win.SfogliaNative) return 'android';
  return 'web';
}

export function getPlatformLabel(platform: BugReportPlatform): string {
  if (platform === 'android') return 'Android';
  if (platform === 'desktop') return 'Windows';
  return 'Web';
}

function generateReportId(): string {
  const ts = Date.now().toString(36);
  const randBytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < randBytes.length; i++) {
      randBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const rand = Array.from(randBytes)
    .map((b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 10);
  const id = `bug_${ts}_${rand}`;
  return SAFE_ID_RE.test(id) ? id.slice(0, 128) : `bug_${ts}`;
}

function checkSendRateLimit(): string | null {
  if (typeof window === 'undefined') return null;
  const now = Date.now();
  try {
    const lastSent = Number(window.localStorage.getItem(LS_LAST_SENT_AT_KEY) || '0');
    if (Number.isFinite(lastSent) && lastSent > 0 && now - lastSent < SEND_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((SEND_COOLDOWN_MS - (now - lastSent)) / 1000));
      return `Attendi ${waitSec} secondi prima di inviare un'altra segnalazione.`;
    }
    const rawHist = window.localStorage.getItem(LS_SENT_TIMESTAMPS_KEY);
    const parsed = rawHist ? (JSON.parse(rawHist) as unknown) : [];
    const recent = Array.isArray(parsed)
      ? parsed.filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && now - t < 60 * 60 * 1000)
      : [];
    if (recent.length >= SEND_HOURLY_MAX) {
      return 'Hai raggiunto il limite di 5 segnalazioni all’ora. Riprova più tardi.';
    }
  } catch {
    // Ignore storage read error
  }
  return null;
}

function recordSendTimestamp(): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  try {
    window.localStorage.setItem(LS_LAST_SENT_AT_KEY, String(now));
    const rawHist = window.localStorage.getItem(LS_SENT_TIMESTAMPS_KEY);
    const parsed = rawHist ? (JSON.parse(rawHist) as unknown) : [];
    const recent = Array.isArray(parsed)
      ? parsed.filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && now - t < 60 * 60 * 1000)
      : [];
    recent.push(now);
    window.localStorage.setItem(LS_SENT_TIMESTAMPS_KEY, JSON.stringify(recent.slice(-SEND_HOURLY_MAX)));
  } catch {
    // Ignore storage write error
  }
}

function scrubLogLine(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redatto]')
    .replace(/(access_token|token|apikey|api_key|key)=([^&\s]+)/gi, '$1=[redatto]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

export function formatLogsForCloud(logs: AppErrorLog[]): string[] {
  return logs.slice(0, 15).map((log) => {
    const time = new Date(log.timestamp).toLocaleString('it-IT');
    const base = `[${time}] (${getErrorSourceLabel(log.source)}) ${log.message}`;
    return scrubLogLine(log.details ? `${base} — ${log.details}` : base);
  });
}

export async function submitBugReportToCloud(input: {
  category: BugCategory;
  description: string;
  reporterEmail: string;
  reporterUid: string;
  deviceContext: string;
  errorLogs: AppErrorLog[];
  includeErrors: boolean;
  appVersion?: string;
}): Promise<{ reportId: string }> {
  const rateError = checkSendRateLimit();
  if (rateError) {
    throw new Error(rateError);
  }

  const cleanDescription = input.description.trim().slice(0, 1500);
  if (!cleanDescription) {
    throw new Error('Scrivi una breve descrizione del problema prima di inviare.');
  }

  const cleanCategory: BugCategory = BUG_CATEGORIES.includes(input.category)
    ? input.category
    : 'Altro';
  const cleanEmail = input.reporterEmail.trim().slice(0, 160);
  const cleanUid = input.reporterUid.trim().slice(0, 128);
  if (!cleanUid || !SAFE_ID_RE.test(cleanUid)) {
    throw new Error('Devi accedere al tuo account verificato per inviare una segnalazione online.');
  }
  const cleanVersion = (input.appVersion || APP_VERSION).trim().slice(0, 40) || APP_VERSION;
  const cleanContext = input.deviceContext.replace(/\s+/g, ' ').trim().slice(0, 500);
  const cleanLogs = input.includeErrors ? formatLogsForCloud(input.errorLogs) : [];
  const reportId = generateReportId();
  const path = `bugReports/${reportId}`;

  try {
    await setDoc(doc(db, 'bugReports', reportId), {
      reportId,
      category: cleanCategory,
      description: cleanDescription,
      appVersion: cleanVersion,
      platform: detectAppPlatform(),
      deviceContext: cleanContext,
      errorLogs: cleanLogs,
      reporterUid: cleanUid,
      reporterEmail: cleanEmail,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    recordSendTimestamp();
    return { reportId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && !Number.isNaN(Date.parse(val))) {
    return new Date(val).toISOString();
  }
  return new Date().toISOString();
}

export async function listCloudBugReports(maxItems = 50): Promise<CloudBugReport[]> {
  const path = 'bugReports';
  try {
    const q = query(
      collection(db, 'bugReports'),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(100, Math.round(maxItems))))
    );
    const snap = await getDocs(q);
    const items: CloudBugReport[] = [];
    snap.forEach((docSnap) => {
      const raw = docSnap.data() as Record<string, unknown>;
      const category = BUG_CATEGORIES.includes(raw.category as BugCategory)
        ? (raw.category as BugCategory)
        : 'Altro';
      const platform: BugReportPlatform =
        raw.platform === 'android' || raw.platform === 'desktop' ? raw.platform : 'web';
      const status: BugReportStatus = raw.status === 'resolved' ? 'resolved' : 'open';
      const logs = Array.isArray(raw.errorLogs)
        ? raw.errorLogs.filter((l): l is string => typeof l === 'string').slice(0, 15)
        : [];
      items.push({
        reportId: typeof raw.reportId === 'string' && raw.reportId ? raw.reportId : docSnap.id,
        category,
        description: typeof raw.description === 'string' ? raw.description : '',
        appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : 'n/d',
        platform,
        deviceContext: typeof raw.deviceContext === 'string' ? raw.deviceContext : '',
        errorLogs: logs,
        reporterUid: typeof raw.reporterUid === 'string' ? raw.reporterUid : '',
        reporterEmail: typeof raw.reporterEmail === 'string' ? raw.reporterEmail : '',
        status,
        createdAtIso: toIsoString(raw.createdAt),
      });
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateCloudBugReportStatus(
  reportId: string,
  status: BugReportStatus
): Promise<void> {
  const path = `bugReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'bugReports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudBugReport(reportId: string): Promise<void> {
  const path = `bugReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'bugReports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
