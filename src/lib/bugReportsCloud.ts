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
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { BUG_CATEGORIES, type BugCategory } from './errorLogger';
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

export function isBugReportAdmin(user: User | null | undefined, emailVerified: boolean): boolean {
  if (!user || !emailVerified) return false;
  return (user.email || '').trim().toLowerCase() === BUG_REPORT_ADMIN_EMAIL;
}

export function getPlatformLabel(platform: BugReportPlatform): string {
  if (platform === 'android') return 'Android';
  if (platform === 'desktop') return 'Windows';
  return 'Web';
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
