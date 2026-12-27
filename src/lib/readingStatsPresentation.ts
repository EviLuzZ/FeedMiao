import type { ReadingSession, StatsRange } from '../hooks/useReadingStats';

const DAY_MS = 86400000;
function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}
function dateFor(day: number): Date {
  const d = new Date(day * DAY_MS);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
}
export function sessionsInRange(sessions: ReadingSession[], range: StatsRange, now = new Date()): ReadingSession[] {
  const cutoff = localDay(now) - (range === '7d' ? 6 : 29);
  return sessions.filter(s => {
    const d = new Date(s.startedAt);
    return Number.isFinite(d.getTime()) && d.getTime() <= now.getTime() && (range === 'all' || localDay(d) >= cutoff);
  });
}
export function buildReadingTrend(sessions: ReadingSession[], range: StatsRange, now = new Date()) {
  const filtered = sessionsInRange(sessions, range, now);
  const end = localDay(now);
  const start = range === '7d' ? end - 6 : range === '30d' ? end - 29 : Math.min(end - 6, ...filtered.map(s => localDay(new Date(s.startedAt))));
  const days = end - start + 1;
  const step = range === '7d' ? 1 : range === '30d' ? 5 : Math.ceil(days / 7);
  const dayFormat = new Intl.DateTimeFormat('it-IT', { day: '2-digit', month: '2-digit' });
  const weekday = new Intl.DateTimeFormat('it-IT', { weekday: 'short' });
  const buckets = Array.from({length: Math.ceil(days / step)}, (_, i) => {
    const first = start + i * step;
    const last = Math.min(end, first + step - 1);
    const from = dayFormat.format(dateFor(first));
    const to = dayFormat.format(dateFor(last));
    return { key: first, label: range === '7d' ? weekday.format(dateFor(first)) : from, period: first === last ? from : from + ' – ' + to, seconds: 0 };
  });
  for (const s of filtered) {
    const index = Math.floor((localDay(new Date(s.startedAt)) - start) / step);
    if (buckets[index]) buckets[index].seconds += s.durationSec;
  }
  return buckets;
}

/** Actual locally tracked reading sessions, grouped by the user's calendar day. */
export function summarizeTodayReading(sessions: readonly ReadingSession[], now = new Date()) {
  const keys = new Set<string>();
  let seconds = 0;
  for (const s of sessions) {
    const d = new Date(s.startedAt);
    if (!Number.isFinite(d.getTime()) || d.getTime() > now.getTime() ||
        localDay(d) !== localDay(now) || !Number.isFinite(s.durationSec) || s.durationSec <= 0) continue;
    keys.add(s.articleKey);
    seconds += s.durationSec;
  }
  return { articles: keys.size, seconds };
}
