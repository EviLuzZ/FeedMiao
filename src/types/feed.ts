export interface FeedSource {
  id: string;
  name: string;
  url: string;
  siteUrl: string;
  category: string;
  faviconUrl: string;
  enabled: boolean;
  addedAt?: string;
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

export type ArticleLink = {text:string;href:string;start?:number;end?:number};
export type ArticleBlock =
  | { type: 'heading'; text: string; links?:ArticleLink[] }
  | { type: 'paragraph'; text: string; links?:ArticleLink[] }
  | { type: 'quote'; text: string; links?:ArticleLink[] }
  | { type: 'list'; items: string[]; itemLinks?:ArticleLink[][] }
  | { type: 'image'; src: string; alt: string; caption?: string };

export interface FullArticleContent {
  url: string;
  title?: string;
  author?: string;
  leadImageUrl?: string;
  blocks: ArticleBlock[];
  wordCount: number;
  readMinutes: number;
  source: 'full' | 'rss';
}

export interface FeedFetchStatus {
  feedId: string;
  ok: boolean;
  count: number;
  error?: string;
  /** Time the resource was actually verified by the network, not the cache read. */
  validatedAt?: string;
  fromCache?: boolean;
  retryAt?: string;
}

export interface DiscoveredFeed {
  feedUrl: string;
  siteUrl: string;
  name: string;
  description: string;
  faviconUrl: string;
  sampleCount: number;
  sampleTitle: string;
  referenceOnly?: boolean;
}

export type ActiveView =
  | 'today'
  | 'feed'
  | 'sources'
  | 'saved'
  | 'telegram'
  | 'youtube'
  | 'amazon'
  | 'alerts'
  | 'settings'
  | 'readingStats'
  | 'digest'
  | 'quest';
export type ThemeMode = 'light' | 'dark' | 'auto';
export type DesignStyle = 'minimal' | 'drawer';
export type ColorPalette =
  | 'violet'
  | 'sage'
  | 'ocean'
  | 'terracotta'
  | 'graphite'
  | 'magenta'
  | 'coral'
  | 'crimson'
  | 'amber'
  | 'lime'
  | 'cyan'
  | 'cobalt';
export type TextSize = 'sm' | 'md' | 'lg' | 'xl';
export type FontPreset =
  | 'space'
  | 'playfair'
  | 'sora'
  | 'instrument'
  | 'outfit'
  | 'jakarta'
  | 'manrope'
  | 'lora';

export const COLOR_PALETTE_OPTIONS: Array<{
  id: ColorPalette;
  name: string;
  subtitle: string;
  swatches: [string, string, string, string, string];
}> = [
  {
    id: 'violet',
    name: 'FeedMiao',
    subtitle: 'Viola profondo predefinito',
    swatches: ['#F9F8FC', '#230D56', '#4F1FA6', '#7540D6', '#E6E2F0'],
  },
  {
    id: 'sage',
    name: 'Salvia',
    subtitle: 'Verde botanico rilassante',
    swatches: ['#F1F7F4', '#173428', '#2B624B', '#6AA48B', '#B7D8C9'],
  },
  {
    id: 'ocean',
    name: 'Ardesia Blu',
    subtitle: 'Blu nordico essenziale',
    swatches: ['#F0F5FA', '#162A45', '#285185', '#6892C4', '#B5CEE8'],
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    subtitle: 'Toni caldi da rivista',
    swatches: ['#FAF3EF', '#422018', '#8B422E', '#C77E67', '#E6BFB2'],
  },
  {
    id: 'graphite',
    name: 'Grafite',
    subtitle: 'Monocromatico minimal',
    swatches: ['#F4F4F5', '#1D1D20', '#45454D', '#9A9AA6', '#C8C8D0'],
  },
  {
    id: 'magenta',
    name: 'Fucsia Pop',
    subtitle: 'Magenta elettrico e vivace',
    swatches: ['#FDF2F8', '#3B0A23', '#B81868', '#E9328E', '#F9A8D4'],
  },
  {
    id: 'coral',
    name: 'Corallo Neon',
    subtitle: 'Arancio-corallo carico',
    swatches: ['#FFF4F0', '#3E1208', '#C23514', '#F45830', '#FDBA9B'],
  },
  {
    id: 'crimson',
    name: 'Rosso Ciliegia',
    subtitle: 'Rosso intenso ad alta energia',
    swatches: ['#FEF2F2', '#450A0A', '#B91C1C', '#EF4444', '#FCA5A5'],
  },
  {
    id: 'amber',
    name: 'Giallo Sole',
    subtitle: 'Ambra dorata e luminosa',
    swatches: ['#FFFBEB', '#3B2304', '#92400E', '#F59E0B', '#FDE047'],
  },
  {
    id: 'lime',
    name: 'Lime Acid',
    subtitle: 'Verde acido brillante',
    swatches: ['#F5FDE8', '#1E3107', '#3F6212', '#84CC16', '#BEF264'],
  },
  {
    id: 'cyan',
    name: 'Turchese',
    subtitle: 'Acqua tropicale elettrica',
    swatches: ['#ECFEFF', '#082F3A', '#0E7490', '#06B6D4', '#67E8F9'],
  },
  {
    id: 'cobalt',
    name: 'Blu Elettrico',
    subtitle: 'Cobalto puro e brillante',
    swatches: ['#EFF5FF', '#0C1E4B', '#1D4ED8', '#3B82F6', '#93C5FD'],
  },
];

export const TEXT_SIZE_OPTIONS: Array<{ id: TextSize; label: string; short: string }> = [
  { id: 'sm', label: 'Piccolo', short: '90%' },
  { id: 'md', label: 'Normale', short: '100%' },
  { id: 'lg', label: 'Grande', short: '110%' },
  { id: 'xl', label: 'Extra', short: '120%' },
];

export const FONT_PRESET_OPTIONS: Array<{
  id: FontPreset;
  name: string;
  subtitle: string;
  previewClass: string;
}> = [
  {
    id: 'space',
    name: 'Space Grotesk',
    subtitle: 'Architettonico e deciso',
    previewClass: 'font-preview-space',
  },
  {
    id: 'playfair',
    name: 'Playfair Display',
    subtitle: 'Elegante da rivista',
    previewClass: 'font-preview-playfair',
  },
  {
    id: 'sora',
    name: 'Sora',
    subtitle: 'Futuristico e affilato',
    previewClass: 'font-preview-sora',
  },
  {
    id: 'instrument',
    name: 'Instrument Serif',
    subtitle: 'Editoriale d’autore',
    previewClass: 'font-preview-instrument',
  },
  {
    id: 'outfit',
    name: 'Outfit',
    subtitle: 'Geometrico e leggero',
    previewClass: 'font-preview-outfit',
  },
  {
    id: 'jakarta',
    name: 'Plus Jakarta',
    subtitle: 'Minimal contemporaneo',
    previewClass: 'font-preview-jakarta',
  },
  {
    id: 'manrope',
    name: 'Manrope',
    subtitle: 'Essenziale e nitido',
    previewClass: 'font-preview-manrope',
  },
  {
    id: 'lora',
    name: 'Newsreader & Lora',
    subtitle: 'Classico da lettura',
    previewClass: 'font-preview-lora',
  },
];

export function formatDurationIt(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec < 60) {
    return `${sec} s`;
  }
  const minutes = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (minutes < 60) {
    return remSec > 0 && minutes < 10 ? `${minutes} min ${remSec} s` : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const remMin = minutes % 60;
  return remMin > 0 ? `${hours} h ${remMin} min` : `${hours} h`;
}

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
    url: 'https://www.ilpost.it/feed',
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
    url: 'https://www.lescienze.it/rss',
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
  {
    id: 'feed_repubblica',
    name: 'la Repubblica',
    url: 'https://www.repubblica.it/rss/homepage/rss2.0.xml',
    siteUrl: 'https://www.repubblica.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.repubblica.it&sz=64',
  },
  {
    id: 'feed_fattoquotidiano',
    name: 'Il Fatto Quotidiano',
    url: 'https://www.ilfattoquotidiano.it/feed/',
    siteUrl: 'https://www.ilfattoquotidiano.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ilfattoquotidiano.it&sz=64',
  },
  {
    id: 'feed_tomshw',
    name: 'Tom’s Hardware Italia',
    url: 'https://www.tomshw.it/feed',
    siteUrl: 'https://www.tomshw.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.tomshw.it&sz=64',
  },
  {
    id: 'feed_everyeye',
    name: 'Everyeye',
    url: 'https://www.everyeye.it/feed/feed_news_rss.asp',
    siteUrl: 'https://www.everyeye.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.everyeye.it&sz=64',
  },
  {
    id: 'feed_smartworld',
    name: 'SmartWorld',
    url: 'https://www.smartworld.it/feed/',
    siteUrl: 'https://www.smartworld.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.smartworld.it&sz=64',
  },
  {
    id: 'feed_puntoinformatico',
    name: 'Punto Informatico',
    url: 'https://www.punto-informatico.it/feed/',
    siteUrl: 'https://www.punto-informatico.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.punto-informatico.it&sz=64',
  },
  {
    id: 'feed_focus',
    name: 'Focus.it',
    url: 'https://www.focus.it/rss',
    siteUrl: 'https://www.focus.it',
    category: 'Scienza',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.focus.it&sz=64',
  },
  {
    id: 'feed_gazzetta',
    name: 'La Gazzetta dello Sport',
    url: 'https://www.gazzetta.it/rss/home.xml',
    siteUrl: 'https://www.gazzetta.it',
    category: 'Sport',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.gazzetta.it&sz=64',
  },
  {
    id: 'feed_giallozafferano',
    name: 'GialloZafferano',
    url: 'https://www.giallozafferano.it/feed/',
    siteUrl: 'https://www.giallozafferano.it',
    category: 'Generale',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.giallozafferano.it&sz=64',
  },
  {
    id: 'feed_movieplayer',
    name: 'Movieplayer.it',
    url: 'https://movieplayer.it/feed/',
    siteUrl: 'https://movieplayer.it',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=movieplayer.it&sz=64',
  },
  {
    id: 'feed_rollingstone',
    name: 'Rolling Stone Italia',
    url: 'https://www.rollingstone.it/feed/',
    siteUrl: 'https://www.rollingstone.it',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.rollingstone.it&sz=64',
  },
  {
    id: 'feed_fumettologica',
    name: 'Fumettologica',
    url: 'https://fumettologica.it/feed/',
    siteUrl: 'https://fumettologica.it',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=fumettologica.it&sz=64',
  },
  {
    id: 'feed_siviaggia',
    name: 'SiViaggia',
    url: 'https://siviaggia.it/feed/',
    siteUrl: 'https://siviaggia.it',
    category: 'Generale',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=siviaggia.it&sz=64',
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

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'short',
});

const TIME_ONLY_FORMATTER = new Intl.DateTimeFormat('it-IT', {
  hour: '2-digit',
  minute: '2-digit',
});

const SHORT_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const TZ_OFFSET_MAP: Record<string, string> = {
  UT: '+0000',
  UTC: '+0000',
  GMT: '+0000',
  WET: '+0000',
  WEST: '+0100',
  BST: '+0100',
  CET: '+0100',
  CEST: '+0200',
  EET: '+0200',
  EEST: '+0300',
  EST: '-0500',
  EDT: '-0400',
  CST: '-0600',
  CDT: '-0500',
  MST: '-0700',
  MDT: '-0600',
  PST: '-0800',
  PDT: '-0700',
};

const IT_MONTH_TO_EN: Record<string, string> = {
  gennaio: 'Jan',
  gen: 'Jan',
  febbraio: 'Feb',
  feb: 'Feb',
  marzo: 'Mar',
  mar: 'Mar',
  aprile: 'Apr',
  apr: 'Apr',
  maggio: 'May',
  mag: 'May',
  giugno: 'Jun',
  giu: 'Jun',
  luglio: 'Jul',
  lug: 'Jul',
  agosto: 'Aug',
  ago: 'Aug',
  settembre: 'Sep',
  set: 'Sep',
  ottobre: 'Oct',
  ott: 'Oct',
  novembre: 'Nov',
  nov: 'Nov',
  dicembre: 'Dec',
  dic: 'Dec',
};

export function parseFeedDateToIso(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  let candidate = raw.replace(/\s+/g, ' ').trim();
  if (!candidate) return '';

  const tryParse = (str: string): string => {
    const ms = Date.parse(str);
    if (!Number.isFinite(ms)) return '';
    const year = new Date(ms).getUTCFullYear();
    if (year < 1990 || year > 2100) return '';
    return new Date(ms).toISOString();
  };

  const direct = tryParse(candidate);
  if (direct) return direct;

  // Replace European/US timezone abbreviations (e.g. CET, CEST) unsupported by V8 Date.parse
  candidate = candidate.replace(
    /\b(UTC|GMT|UT|WET|WEST|BST|CET|CEST|EET|EEST|EST|EDT|CST|CDT|MST|MDT|PST|PDT)\b$/i,
    (m) => TZ_OFFSET_MAP[m.toUpperCase()] || m
  );

  // Strip Italian weekday prefix (e.g. "Ven, 18 Dic 2026 ...")
  candidate = candidate.replace(
    /^(?:lun(?:ed[iì])?|mar(?:ted[iì])?|mer(?:coled[iì])?|gio(?:ved[iì])?|ven(?:erd[iì])?|sab(?:ato)?|dom(?:enica)?)\.?,?\s+/i,
    ''
  );

  // Translate Italian month names to English
  candidate = candidate.replace(
    /\b(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)\b/gi,
    (m) => IT_MONTH_TO_EN[m.toLowerCase()] || m
  );

  const normalizedDirect = tryParse(candidate);
  if (normalizedDirect) return normalizedDirect;

  // SQL-style: YYYY-MM-DD HH:mm(:ss)? (optional timezone)
  const sqlMatch = candidate.match(
    /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?)(?:\s*([+-]\d{2}:?\d{2}|Z))?$/i
  );
  if (sqlMatch) {
    const tz = sqlMatch[3]
      ? sqlMatch[3].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2')
      : '';
    const isoCandidate = `${sqlMatch[1]}T${sqlMatch[2]}${tz}`;
    const parsedSql = tryParse(isoCandidate);
    if (parsedSql) return parsedSql;
  }

  // European DD/MM/YYYY HH:mm(:ss)? or DD-MM-YYYY HH:mm(:ss)?
  const euMatch = candidate.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (euMatch) {
    const day = Number(euMatch[1]);
    const month = Number(euMatch[2]);
    const year = Number(euMatch[3]);
    const hour = euMatch[4] ? Number(euMatch[4]) : 0;
    const min = euMatch[5] ? Number(euMatch[5]) : 0;
    const sec = euMatch[6] ? Number(euMatch[6]) : 0;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const dt = new Date(year, month - 1, day, hour, min, sec);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toISOString();
      }
    }
  }

  return '';
}

export function getArticleTimestamp(publishedAt?: string | null): number {
  if (!publishedAt || typeof publishedAt !== 'string') return 0;
  const direct = Date.parse(publishedAt);
  if (Number.isFinite(direct)) return direct;
  const iso = parseFeedDateToIso(publishedAt);
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortArticlesByDateDesc<
  T extends { publishedAt?: string | null; articleKey?: string; title?: string }
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = getArticleTimestamp(a.publishedAt);
    const tb = getArticleTimestamp(b.publishedAt);
    if (tb !== ta) return tb - ta;
    const keyA = a.articleKey || a.title || '';
    const keyB = b.articleKey || b.title || '';
    return keyA.localeCompare(keyB);
  });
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
  return SHORT_DATE_FORMATTER.format(dt);
}

export function formatArticleTimeIt(isoDate: string): string {
  const ts = getArticleTimestamp(isoDate);
  if (!ts) return '';
  const dt = new Date(ts);
  const now = new Date();

  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (sameDay) {
    return TIME_ONLY_FORMATTER.format(dt);
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    dt.getFullYear() === yesterday.getFullYear() &&
    dt.getMonth() === yesterday.getMonth() &&
    dt.getDate() === yesterday.getDate();
  if (isYesterday) {
    return `Ieri, ${TIME_ONLY_FORMATTER.format(dt)}`;
  }

  return SHORT_DATE_TIME_FORMATTER.format(dt);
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
    name: 'mist',
    hex: 'var(--pal-mist)',
    cardClass:
      'bg-white hover:bg-pal-mist border-pal-lilac/70 dark:bg-pal-dark-card dark:hover:bg-pal-deep dark:border-pal-amethyst/25',
    activeTabClass:
      'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst',
    softSurfaceClass:
      'bg-pal-mist border-pal-lilac/70 dark:bg-pal-deep/70 dark:border-pal-amethyst/25',
  },
  {
    name: 'lilac',
    hex: 'var(--pal-lilac)',
    cardClass:
      'bg-pal-lilac/24 hover:bg-pal-lilac/36 border-pal-lilac/85 dark:bg-pal-deep/80 dark:hover:bg-pal-deep dark:border-pal-lilac/24',
    activeTabClass:
      'bg-pal-deep text-pal-mist border border-pal-deep dark:bg-pal-lilac dark:text-pal-dark-bg dark:border-pal-lilac',
    softSurfaceClass:
      'bg-pal-lilac/28 border-pal-lilac/80 dark:bg-pal-lilac/[0.10] dark:border-pal-lilac/24',
  },
  {
    name: 'amethyst',
    hex: 'var(--pal-amethyst)',
    cardClass:
      'bg-pal-amethyst/12 hover:bg-pal-amethyst/20 border-pal-amethyst/45 dark:bg-pal-amethyst/[0.12] dark:hover:bg-pal-amethyst/[0.18] dark:border-pal-amethyst/30',
    activeTabClass:
      'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst',
    softSurfaceClass:
      'bg-pal-amethyst/16 border-pal-amethyst/45 dark:bg-pal-amethyst/[0.12] dark:border-pal-amethyst/28',
  },
  {
    name: 'royal',
    hex: 'var(--pal-royal)',
    cardClass:
      'bg-white hover:bg-pal-lilac/20 border-pal-amethyst/45 dark:bg-pal-royal/25 dark:hover:bg-pal-royal/35 dark:border-pal-amethyst/35',
    activeTabClass:
      'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-lilac dark:text-pal-dark-bg dark:border-pal-lilac',
    softSurfaceClass:
      'bg-pal-royal/10 border-pal-royal/30 dark:bg-pal-royal/25 dark:border-pal-amethyst/30',
  },
  {
    name: 'deep',
    hex: 'var(--pal-deep)',
    cardClass:
      'bg-pal-lilac/18 hover:bg-pal-lilac/30 border-pal-lilac/80 dark:bg-pal-dark-card dark:hover:bg-pal-deep dark:border-pal-lilac/22',
    activeTabClass:
      'bg-pal-deep text-pal-mist border border-pal-deep dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst',
    softSurfaceClass:
      'bg-pal-deep/[0.07] border-pal-deep/25 dark:bg-pal-deep/70 dark:border-pal-lilac/24',
  },
];

const CATEGORY_SWATCH_INDEX: Record<string, number> = {
  Tutti: 3, // Royal Violet
  Notizie: 0, // Mist
  Economia: 1, // Lilac
  Sport: 1, // Lilac
  Design: 2, // Amethyst
  Cultura: 2, // Amethyst
  Tecnologia: 3, // Royal Violet
  Scienza: 4, // Deep Plum
  Generale: 4, // Deep Plum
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

