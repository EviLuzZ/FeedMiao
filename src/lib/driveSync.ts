import { isSafeHttpUrl, type FeedSource, type ThemeMode } from '../types/feed';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
export const SYNC_FILENAME = 'sfoglia-feeds.json';

export class DriveUnauthorizedError extends Error {
  constructor() {
    super('Sessione Google scaduta. Accedi nuovamente per sincronizzare.');
    this.name = 'DriveUnauthorizedError';
  }
}

export interface DriveSyncPayload {
  version: 1;
  updatedAt: string;
  theme: ThemeMode;
  feeds: FeedSource[];
}

export interface DriveLoadResult {
  fileId: string | null;
  modifiedTime: string | null;
  feeds: FeedSource[];
  theme: ThemeMode | null;
}

function sanitizeLoadedFeeds(raw: unknown): FeedSource[] {
  if (!Array.isArray(raw)) return [];
  const clean: FeedSource[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const url = typeof rec.url === 'string' ? rec.url.trim().slice(0, 1000) : '';
    if (!isSafeHttpUrl(url)) continue;
    const siteUrlRaw =
      typeof rec.siteUrl === 'string' ? rec.siteUrl.trim().slice(0, 1000) : '';
    const faviconRaw =
      typeof rec.faviconUrl === 'string' ? rec.faviconUrl.trim().slice(0, 1000) : '';
    clean.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim().slice(0, 100)
          : `feed_${clean.length + 1}`,
      name:
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 120)
          : new URL(url).hostname,
      url,
      siteUrl: isSafeHttpUrl(siteUrlRaw) ? siteUrlRaw : url,
      category:
        typeof rec.category === 'string' && rec.category.trim()
          ? rec.category.trim().slice(0, 40)
          : 'Notizie',
      faviconUrl: isSafeHttpUrl(faviconRaw) ? faviconRaw : '',
      enabled: rec.enabled !== false,
    });
  }
  return clean;
}

async function findSyncFile(
  accessToken: string
): Promise<{ id: string; modifiedTime: string | null } | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${SYNC_FILENAME}' and trashed = false`,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '1',
  });

  const res = await fetch(`${DRIVE_FILES_API}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    throw new DriveUnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Errore Google Drive (${res.status}) nella ricerca del file.`);
  }

  const data = (await res.json()) as {
    files?: Array<{ id?: string; modifiedTime?: string }>;
  };
  const first = data.files?.[0];
  if (!first?.id) return null;
  return { id: first.id, modifiedTime: first.modifiedTime || null };
}

export async function loadFeedsFromDrive(
  accessToken: string
): Promise<DriveLoadResult> {
  const existing = await findSyncFile(accessToken);
  if (!existing) {
    return { fileId: null, modifiedTime: null, feeds: [], theme: null };
  }

  const res = await fetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(existing.id)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 401) {
    throw new DriveUnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Errore Google Drive (${res.status}) nella lettura dei siti.`);
  }

  try {
    const parsed = (await res.json()) as Partial<DriveSyncPayload>;
    return {
      fileId: existing.id,
      modifiedTime: existing.modifiedTime,
      feeds: sanitizeLoadedFeeds(parsed.feeds),
      theme:
        parsed.theme === 'dark' ||
        parsed.theme === 'light' ||
        parsed.theme === 'auto'
          ? parsed.theme
          : null,
    };
  } catch {
    return {
      fileId: existing.id,
      modifiedTime: existing.modifiedTime,
      feeds: [],
      theme: null,
    };
  }
}

export async function saveFeedsToDrive(
  accessToken: string,
  existingFileId: string | null,
  feeds: FeedSource[],
  theme: ThemeMode
): Promise<{ fileId: string; modifiedTime: string }> {
  const payload: DriveSyncPayload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    theme,
    feeds,
  };
  const jsonBody = JSON.stringify(payload, null, 2);

  // If file already exists, update its media content directly
  if (existingFileId) {
    const res = await fetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonBody,
      }
    );

    if (res.status === 401) {
      throw new DriveUnauthorizedError();
    }
    if (res.ok) {
      const updated = (await res.json()) as { id?: string; modifiedTime?: string };
      return {
        fileId: updated.id || existingFileId,
        modifiedTime: updated.modifiedTime || payload.updatedAt,
      };
    }
    if (res.status !== 404) {
      throw new Error(`Errore Google Drive (${res.status}) durante il salvataggio.`);
    }
  }

  // Create new file inside appDataFolder via multipart upload
  const boundary = 'sfoglia_drive_sync_boundary';
  const metadata = JSON.stringify({
    name: SYNC_FILENAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonBody,
    `--${boundary}--`,
  ].join('\r\n');

  const createRes = await fetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,modifiedTime`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (createRes.status === 401) {
    throw new DriveUnauthorizedError();
  }
  if (!createRes.ok) {
    throw new Error(
      `Errore Google Drive (${createRes.status}) nella creazione del file di sincronizzazione.`
    );
  }

  const created = (await createRes.json()) as { id: string; modifiedTime?: string };
  return {
    fileId: created.id,
    modifiedTime: created.modifiedTime || payload.updatedAt,
  };
}

export async function deleteSyncFileFromDrive(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    throw new DriveUnauthorizedError();
  }
  if (!res.ok && res.status !== 404) {
    throw new Error(`Errore Google Drive (${res.status}) durante l’eliminazione.`);
  }
}
