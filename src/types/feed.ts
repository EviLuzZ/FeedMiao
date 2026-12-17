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

export interface PastelSwatch {
  name: string;
  hex: string;
  cardClass: string;
  activeTabClass: string;
  softSurfaceClass: string;
}

export const PASTEL_SWATCHES: PastelSwatch[] = [
  {
    name: 'yellow',
    hex: '#FFF0AA',
    cardClass:
      'bg-[#FFF0AA]/32 hover:bg-[#FFF0AA]/48 border-[#F0DC7A]/70 dark:bg-[#FFF0AA]/[0.07] dark:hover:bg-[#FFF0AA]/[0.11] dark:border-[#FFF0AA]/22',
    activeTabClass:
      'bg-[#FFF0AA] text-[#1F1D2B] border border-[#EBD56E] dark:bg-[#FFF0AA] dark:text-[#1F1D2B] dark:border-[#FFF0AA]',
    softSurfaceClass:
      'bg-[#FFF0AA]/35 border-[#F0DC7A]/70 dark:bg-[#FFF0AA]/[0.08] dark:border-[#FFF0AA]/20',
  },
  {
    name: 'peach',
    hex: '#FFD0A7',
    cardClass:
      'bg-[#FFD0A7]/30 hover:bg-[#FFD0A7]/46 border-[#F3B885]/70 dark:bg-[#FFD0A7]/[0.07] dark:hover:bg-[#FFD0A7]/[0.11] dark:border-[#FFD0A7]/22',
    activeTabClass:
      'bg-[#FFD0A7] text-[#1F1D2B] border border-[#F0B580] dark:bg-[#FFD0A7] dark:text-[#1F1D2B] dark:border-[#FFD0A7]',
    softSurfaceClass:
      'bg-[#FFD0A7]/32 border-[#F3B885]/70 dark:bg-[#FFD0A7]/[0.08] dark:border-[#FFD0A7]/20',
  },
  {
    name: 'pink',
    hex: '#FCB5B8',
    cardClass:
      'bg-[#FCB5B8]/26 hover:bg-[#FCB5B8]/40 border-[#F29BA0]/65 dark:bg-[#FCB5B8]/[0.07] dark:hover:bg-[#FCB5B8]/[0.11] dark:border-[#FCB5B8]/22',
    activeTabClass:
      'bg-[#FCB5B8] text-[#1F1D2B] border border-[#F0979C] dark:bg-[#FCB5B8] dark:text-[#1F1D2B] dark:border-[#FCB5B8]',
    softSurfaceClass:
      'bg-[#FCB5B8]/28 border-[#F29BA0]/65 dark:bg-[#FCB5B8]/[0.08] dark:border-[#FCB5B8]/20',
  },
  {
    name: 'lavender',
    hex: '#DBD0FA',
    cardClass:
      'bg-[#DBD0FA]/32 hover:bg-[#DBD0FA]/48 border-[#C4B4F2]/75 dark:bg-[#DBD0FA]/[0.08] dark:hover:bg-[#DBD0FA]/[0.12] dark:border-[#DBD0FA]/24',
    activeTabClass:
      'bg-[#DBD0FA] text-[#1F1D2B] border border-[#C0AFF0] dark:bg-[#DBD0FA] dark:text-[#1F1D2B] dark:border-[#DBD0FA]',
    softSurfaceClass:
      'bg-[#DBD0FA]/34 border-[#C4B4F2]/75 dark:bg-[#DBD0FA]/[0.08] dark:border-[#DBD0FA]/24',
  },
  {
    name: 'aqua',
    hex: '#B9EDFF',
    cardClass:
      'bg-[#B9EDFF]/30 hover:bg-[#B9EDFF]/46 border-[#93DCFA]/75 dark:bg-[#B9EDFF]/[0.07] dark:hover:bg-[#B9EDFF]/[0.11] dark:border-[#B9EDFF]/22',
    activeTabClass:
      'bg-[#B9EDFF] text-[#1F1D2B] border border-[#8AD8F8] dark:bg-[#B9EDFF] dark:text-[#1F1D2B] dark:border-[#B9EDFF]',
    softSurfaceClass:
      'bg-[#B9EDFF]/32 border-[#93DCFA]/75 dark:bg-[#B9EDFF]/[0.08] dark:border-[#B9EDFF]/22',
  },
];

const CATEGORY_SWATCH_INDEX: Record<string, number> = {
  Tutti: 3, // Lavender
  Notizie: 0, // Butter Yellow
  Economia: 1, // Soft Peach
  Sport: 1, // Soft Peach
  Design: 2, // Blush Pink
  Cultura: 2, // Blush Pink
  Tecnologia: 3, // Lavender
  Scienza: 4, // Sky Aqua
  Generale: 4, // Sky Aqua
};

export function getSwatchByIndex(index: number): PastelSwatch {
  return PASTEL_SWATCHES[((index % PASTEL_SWATCHES.length) + PASTEL_SWATCHES.length) % PASTEL_SWATCHES.length];
}

export function getSwatchForCategory(category: string): PastelSwatch {
  if (category in CATEGORY_SWATCH_INDEX) {
    return PASTEL_SWATCHES[CATEGORY_SWATCH_INDEX[category]];
  }
  let sum = 0;
  for (let i = 0; i < category.length; i++) {
    sum += category.charCodeAt(i);
  }
  return getSwatchByIndex(sum);
}

