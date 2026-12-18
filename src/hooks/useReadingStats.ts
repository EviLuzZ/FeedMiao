import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Article } from '../types/feed';

const LS_STATS_KEY = 'sfoglia_reading_stats_v1';
const LS_TRACKING_ENABLED_KEY = 'sfoglia_tracking_enabled_v1';
const MAX_SESSIONS = 500;
const MIN_DRAWER_DURATION_SEC = 3;
const MAX_SESSION_DURATION_SEC = 30 * 60; // Cap single session at 30 minutes

export type StatsRange = '7d' | '30d' | 'all';

export interface ReadingSession {
  id: string;
  articleKey: string;
  title: string;
  feedId: string;
  sourceName: string;
  category: string;
  durationSec: number;
  startedAt: string;
  via: 'drawer' | 'external';
}

export interface CategoryStat {
  category: string;
  seconds: number;
  articles: number;
  percentage: number;
}

export interface SourceStat {
  feedId: string;
  sourceName: string;
  category: string;
  seconds: number;
  articles: number;
  percentage: number;
}

export interface DailyActivityPoint {
  dateKey: string;
  dayLabel: string;
  seconds: number;
  articles: number;
}

export interface ComputedReadingStats {
  totalSeconds: number;
  totalSessions: number;
  uniqueArticles: number;
  avgSecondsPerArticle: number;
  activeDays: number;
  topCategory: string | null;
  byCategory: CategoryStat[];
  bySource: SourceStat[];
  dailyActivity: DailyActivityPoint[];
  recentSessions: ReadingSession[];
}

export function sanitizeReadingSessions(parsed: unknown): ReadingSession[] {
  if (!Array.isArray(parsed)) return [];
  const clean: ReadingSession[] = [];
  for (const item of parsed.slice(0, MAX_SESSIONS)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ReadingSession>;
    if (
      typeof rec.articleKey !== 'string' ||
      typeof rec.title !== 'string' ||
      typeof rec.sourceName !== 'string' ||
      typeof rec.durationSec !== 'number' ||
      !Number.isFinite(rec.durationSec) ||
      rec.durationSec <= 0
    ) {
      continue;
    }
    clean.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim().slice(0, 80)
          : `rs_${Math.random().toString(36).slice(2, 10)}`,
      articleKey: rec.articleKey.slice(0, 200),
      title: rec.title.slice(0, 240),
      feedId: typeof rec.feedId === 'string' ? rec.feedId.slice(0, 120) : '',
      sourceName: rec.sourceName.slice(0, 120),
      category:
        typeof rec.category === 'string' && rec.category
          ? rec.category.slice(0, 40)
          : 'Generale',
      durationSec: Math.min(
        MAX_SESSION_DURATION_SEC,
        Math.max(1, Math.round(rec.durationSec))
      ),
      startedAt:
        typeof rec.startedAt === 'string' &&
        !Number.isNaN(new Date(rec.startedAt).getTime())
          ? rec.startedAt
          : new Date().toISOString(),
      via: rec.via === 'external' ? 'external' : 'drawer',
    });
  }
  return clean;
}

function readStoredSessions(): ReadingSession[] {
  try {
    const raw = localStorage.getItem(LS_STATS_KEY);
    if (!raw) return [];
    return sanitizeReadingSessions(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeStoredSessions(sessions: ReadingSession[]) {
  try {
    localStorage.setItem(LS_STATS_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
  } catch {
    // Ignore storage quota / private mode error
  }
}

function readTrackingEnabled(): boolean {
  try {
    const raw = localStorage.getItem(LS_TRACKING_ENABLED_KEY);
    return raw === null ? true : raw !== 'false';
  } catch {
    return true;
  }
}

const WEEKDAY_FORMATTER = new Intl.DateTimeFormat('it-IT', { weekday: 'short' });

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeReadingStats(
  sessions: ReadingSession[],
  range: StatsRange
): ComputedReadingStats {
  const now = Date.now();
  const cutoffMs =
    range === '7d'
      ? now - 7 * 24 * 60 * 60 * 1000
      : range === '30d'
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

  const filtered = cutoffMs
    ? sessions.filter((s) => new Date(s.startedAt).getTime() >= cutoffMs)
    : sessions;

  let totalSeconds = 0;
  const uniqueKeys = new Set<string>();
  const activeDayKeys = new Set<string>();
  const categoryMap = new Map<string, { seconds: number; articles: Set<string> }>();
  const sourceMap = new Map<
    string,
    { feedId: string; sourceName: string; category: string; seconds: number; articles: Set<string> }
  >();
  const dayBuckets = new Map<string, { seconds: number; articles: Set<string> }>();

  for (const s of filtered) {
    totalSeconds += s.durationSec;
    uniqueKeys.add(s.articleKey);

    const dt = new Date(s.startedAt);
    const dayKey = toLocalDateKey(dt);
    activeDayKeys.add(dayKey);

    const catEntry = categoryMap.get(s.category) || { seconds: 0, articles: new Set<string>() };
    catEntry.seconds += s.durationSec;
    catEntry.articles.add(s.articleKey);
    categoryMap.set(s.category, catEntry);

    const sourceKey = s.feedId || s.sourceName.toLowerCase();
    const srcEntry = sourceMap.get(sourceKey) || {
      feedId: s.feedId,
      sourceName: s.sourceName,
      category: s.category,
      seconds: 0,
      articles: new Set<string>(),
    };
    srcEntry.seconds += s.durationSec;
    srcEntry.articles.add(s.articleKey);
    sourceMap.set(sourceKey, srcEntry);

    const dEntry = dayBuckets.get(dayKey) || { seconds: 0, articles: new Set<string>() };
    dEntry.seconds += s.durationSec;
    dEntry.articles.add(s.articleKey);
    dayBuckets.set(dayKey, dEntry);
  }

  const byCategory: CategoryStat[] = Array.from(categoryMap.entries())
    .map(([category, data]) => ({
      category,
      seconds: data.seconds,
      articles: data.articles.size,
      percentage: totalSeconds > 0 ? Math.round((data.seconds / totalSeconds) * 100) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds || b.articles - a.articles);

  const bySource: SourceStat[] = Array.from(sourceMap.values())
    .map((data) => ({
      feedId: data.feedId,
      sourceName: data.sourceName,
      category: data.category,
      seconds: data.seconds,
      articles: data.articles.size,
      percentage: totalSeconds > 0 ? Math.round((data.seconds / totalSeconds) * 100) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds || b.articles - a.articles);

  // Build rolling last 7 days timeline for chart (always 7 columns)
  const dailyActivity: DailyActivityPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date();
    dt.setHours(12, 0, 0, 0);
    dt.setDate(dt.getDate() - offset);
    const key = toLocalDateKey(dt);
    const bucket = dayBuckets.get(key);
    const rawLabel = WEEKDAY_FORMATTER.format(dt).replace('.', '');
    const dayLabel = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    dailyActivity.push({
      dateKey: key,
      dayLabel,
      seconds: bucket ? bucket.seconds : 0,
      articles: bucket ? bucket.articles.size : 0,
    });
  }

  const uniqueArticles = uniqueKeys.size;
  const avgSecondsPerArticle =
    uniqueArticles > 0 ? Math.round(totalSeconds / uniqueArticles) : 0;

  return {
    totalSeconds,
    totalSessions: filtered.length,
    uniqueArticles,
    avgSecondsPerArticle,
    activeDays: activeDayKeys.size,
    topCategory: byCategory.length > 0 ? byCategory[0].category : null,
    byCategory,
    bySource,
    dailyActivity,
    recentSessions: filtered.slice(0, 6),
  };
}

export function useReadingStats() {
  const [sessions, setSessions] = useState<ReadingSession[]>(() => readStoredSessions());
  const [trackingEnabled, setTrackingEnabledState] = useState<boolean>(() =>
    readTrackingEnabled()
  );

  // Track pending external read so if the user returns to the tab, we refine the time spent away
  const pendingExternalRef = useRef<{
    sessionId: string;
    leftAtMs: number;
  } | null>(null);

  useEffect(() => {
    writeStoredSessions(sessions);
  }, [sessions]);

  const setTrackingEnabled = useCallback((enabled: boolean) => {
    setTrackingEnabledState(enabled);
    try {
      localStorage.setItem(LS_TRACKING_ENABLED_KEY, String(enabled));
    } catch {
      // Ignore storage error
    }
  }, []);

  const recordSession = useCallback(
    (article: Article, durationSec: number, via: 'drawer' | 'external') => {
      if (!trackingEnabled) return null;
      const clamped = Math.min(
        MAX_SESSION_DURATION_SEC,
        Math.max(1, Math.round(durationSec))
      );
      if (via === 'drawer' && clamped < MIN_DRAWER_DURATION_SEC) {
        return null;
      }

      const id = `rs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const entry: ReadingSession = {
        id,
        articleKey: article.articleKey,
        title: article.title,
        feedId: article.feedId,
        sourceName: article.sourceName,
        category: article.category || 'Generale',
        durationSec: clamped,
        startedAt: new Date().toISOString(),
        via,
      };

      setSessions((prev) => [entry, ...prev].slice(0, MAX_SESSIONS));
      return id;
    },
    [trackingEnabled]
  );

  const recordExternalOpen = useCallback(
    (article: Article) => {
      if (!trackingEnabled) return;
      const estimatedSec = Math.min(
        4 * 60,
        Math.max(45, (article.readMinutes || 2) * 45)
      );
      const id = recordSession(article, estimatedSec, 'external');
      if (id) {
        pendingExternalRef.current = {
          sessionId: id,
          leftAtMs: Date.now(),
        };
      }
    },
    [trackingEnabled, recordSession]
  );

  // Refine external read duration when the user returns to the app tab
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const pending = pendingExternalRef.current;
      if (!pending) return;
      pendingExternalRef.current = null;

      const awaySec = Math.round((Date.now() - pending.leftAtMs) / 1000);
      if (awaySec >= 10 && awaySec <= 20 * 60) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === pending.sessionId ? { ...s, durationSec: awaySec } : s
          )
        );
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const clearStats = useCallback(() => {
    setSessions([]);
    pendingExternalRef.current = null;
    try {
      localStorage.removeItem(LS_STATS_KEY);
    } catch {
      // Ignore storage error
    }
  }, []);

  const restoreStats = useCallback(
    (rawSessions: unknown, nextTrackingEnabled?: boolean): number => {
      if (typeof nextTrackingEnabled === 'boolean') {
        setTrackingEnabled(nextTrackingEnabled);
      }
      const validIncoming = sanitizeReadingSessions(rawSessions);
      if (validIncoming.length === 0) return 0;

      const existingIds = new Set(sessions.map((s) => s.id));
      const newOnes = validIncoming.filter((s) => !existingIds.has(s.id));
      if (newOnes.length === 0) return 0;

      setSessions((prev) => {
        const prevIds = new Set(prev.map((s) => s.id));
        const merged = [
          ...validIncoming.filter((s) => !prevIds.has(s.id)),
          ...prev,
        ];
        merged.sort(
          (a, b) =>
            new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
        );
        return merged.slice(0, MAX_SESSIONS);
      });

      return newOnes.length;
    },
    [sessions, setTrackingEnabled]
  );

  const allTimeStats = useMemo(() => computeReadingStats(sessions, 'all'), [sessions]);

  return {
    sessions,
    trackingEnabled,
    setTrackingEnabled,
    recordSession,
    recordExternalOpen,
    clearStats,
    restoreStats,
    allTimeStats,
  };
}
