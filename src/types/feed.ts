export interface FeedSource {
  id: string;
  name: string;
  url: string;
  siteUrl: string;
  category: string;
  faviconUrl: string;
  enabled: boolean;
}

export interface Article {
  id: string;
  articleKey: string;
  feedId: string;
  title: string;
  link: string;
  sourceName: string;
  sourceUrl: string;
  faviconUrl: string;
  category: string;
  author: string;
  publishedAt: string;
  excerpt: string;
  paragraphs: string[];
  imageUrl: string;
  readMinutes: number;
}

export interface FeedFetchStatus {
  feedId: string;
  ok: boolean;
  count: number;
  error?: string;
}

export interface DiscoveredFeed {
  feedUrl: string;
  siteUrl: string;
  name: string;
  description: string;
  faviconUrl: string;
  sampleCount: number;
  sampleTitle: string;
}

export type ActiveView = 'feed' | 'sites';
export type ThemeMode = 'light' | 'dark';

export const CATEGORIES = [
  'Notizie',
  'Tecnologia',
  'Scienza',
  'Design',
  'Cultura',
  'Economia',
  'Sport',
  'Generale',
] as const;

export const EDITORIAL_FALLBACK_IMAGES: Record<string, string> = {
  Tecnologia: '/src/assets/images/editorial_tech_1797459225022.jpg',
  Scienza: '/src/assets/images/editorial_science_1797459228719.jpg',
  Design: '/src/assets/images/editorial_design_1797459226071.jpg',
  Cultura: '/src/assets/images/editorial_design_1797459226071.jpg',
  Notizie: '/src/assets/images/editorial_world_1797459229380.jpg',
  Economia: '/src/assets/images/editorial_world_1797459229380.jpg',
  Sport: '/src/assets/images/editorial_science_1797459228719.jpg',
  Generale: '/src/assets/images/editorial_world_1797459229380.jpg',
};

export function getFallbackEditorialImage(category: string): string {
  return (
    EDITORIAL_FALLBACK_IMAGES[category] ||
    '/src/assets/images/editorial_world_1797459229380.jpg'
  );
}

// Curated directory of popular Italian & international RSS publications (user chooses what to add)
export const SUGGESTED_FEEDS: Array<Omit<FeedSource, 'enabled'>> = [
  {
    id: 'feed_ilpost',
    name: 'Il Post',
    url: 'https://www.ilpost.it/feed/',
    siteUrl: 'https://www.ilpost.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ilpost.it&sz=64',
  },
  {
    id: 'feed_ansa',
    name: 'ANSA Top News',
    url: 'https://www.ansa.it/sito/ansait_rss.xml',
    siteUrl: 'https://www.ansa.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ansa.it&sz=64',
  },
  {
    id: 'feed_wired_it',
    name: 'Wired Italia',
    url: 'https://www.wired.it/feed/rss',
    siteUrl: 'https://www.wired.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.wired.it&sz=64',
  },
  {
    id: 'feed_hdblog',
    name: 'HDblog',
    url: 'https://www.hdblog.it/rss/',
    siteUrl: 'https://www.hdblog.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.hdblog.it&sz=64',
  },
  {
    id: 'feed_theverge',
    name: 'The Verge',
    url: 'https://www.theverge.com/rss/index.xml',
    siteUrl: 'https://www.theverge.com',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.theverge.com&sz=64',
  },
  {
    id: 'feed_lescienze',
    name: 'Le Scienze',
    url: 'https://www.lescienze.it/rss/all/rss2.0.xml',
    siteUrl: 'https://www.lescienze.it',
    category: 'Scienza',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.lescienze.it&sz=64',
  },
  {
    id: 'feed_internazionale',
    name: 'Internazionale',
    url: 'https://www.internazionale.it/sitemaps/rss.xml',
    siteUrl: 'https://www.internazionale.it',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.internazionale.it&sz=64',
  },
  {
    id: 'feed_dezeen',
    name: 'Dezeen',
    url: 'https://www.dezeen.com/feed/',
    siteUrl: 'https://www.dezeen.com',
    category: 'Design',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.dezeen.com&sz=64',
  },
];

export function makeSafeFeedId(url: string): string {
  const clean = url
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
  }
  return `feed_${clean || 'site'}_${hash.toString(36)}`.slice(0, 100);
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatRelativeTimeIt(isoDate: string): string {
  if (!isoDate) return 'Di recente';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return 'Di recente';
  const diffMs = Date.now() - dt.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Adesso';
  if (diffMin < 60) return `${diffMin} min fa`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'ora' : 'ore'} fa`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ${diffDays === 1 ? 'giorno' : 'giorni'} fa`;
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric',
    month: 'short',
  }).format(dt);
}
