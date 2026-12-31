import { feedEndpointKey } from './feedUrl';
import type { ReadingSession } from '../hooks/useReadingStats';
import { formatDurationIt, type FeedSource } from '../types/feed';

export interface CatalogPublication {
  id: string;
  name: string;
  url: string;
  siteUrl: string;
  category: string;
  faviconUrl: string;
  description: string;
  depth: 'quick' | 'deep';
  tags: string[];
}

export interface SiteRecommendation {
  site: CatalogPublication;
  reason: string;
  matchedCategory: string;
  basedOnReading: boolean;
}

// Curated directory of real Italian & international RSS publications across all 8 categories
export const DISCOVERY_CATALOG: CatalogPublication[] = [
  // Notizie
  {
    id: 'cat_ilpost',
    name: 'Il Post',
    url: 'https://www.ilpost.it/feed/',
    siteUrl: 'https://www.ilpost.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ilpost.it&sz=64',
    description: 'Attualità, politica ed esteri spiegati con chiarezza e contesto.',
    depth: 'deep',
    tags: ['politica', 'esteri', 'italia', 'governo', 'europa', 'elezioni', 'cronaca', 'societa'],
  },
  {
    id: 'cat_ansa',
    name: 'ANSA Top News',
    url: 'https://www.ansa.it/sito/ansait_rss.xml',
    siteUrl: 'https://www.ansa.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ansa.it&sz=64',
    description: 'Ultime notizie rapide e lanci di agenzia dall’Italia e dal mondo.',
    depth: 'quick',
    tags: ['cronaca', 'italia', 'mondo', 'ultimora', 'politica', 'ansa'],
  },
  {
    id: 'cat_corriere',
    name: 'Corriere della Sera',
    url: 'https://xml2.corriereobjects.it/rss/homepage.xml',
    siteUrl: 'https://www.corriere.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.corriere.it&sz=64',
    description: 'Quotidiano nazionale con cronaca, esteri, commenti e inchieste.',
    depth: 'deep',
    tags: ['cronaca', 'politica', 'milano', 'italia', 'esteri', 'commenti'],
  },
  {
    id: 'cat_repubblica',
    name: 'la Repubblica',
    url: 'https://www.repubblica.it/rss/homepage/rss2.0.xml',
    siteUrl: 'https://www.repubblica.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.repubblica.it&sz=64',
    description: 'Notizie in tempo reale, reportage e approfondimenti quotidiani.',
    depth: 'quick',
    tags: ['roma', 'italia', 'politica', 'cronaca', 'esteri', 'attualita'],
  },
  {
    id: 'cat_open',
    name: 'Open Online',
    url: 'https://www.open.online/feed/',
    siteUrl: 'https://www.open.online',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.open.online&sz=64',
    description: 'Fact-checking, attualità e notizie pensate per una lettura veloce.',
    depth: 'quick',
    tags: ['fact', 'social', 'italia', 'politica', 'giovani', 'cronaca'],
  },
  {
    id: 'cat_ilfatto',
    name: 'Il Fatto Quotidiano',
    url: 'https://www.ilfattoquotidiano.it/feed/',
    siteUrl: 'https://www.ilfattoquotidiano.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ilfattoquotidiano.it&sz=64',
    description: 'Inchieste, politica italiana, giustizia e cronaca quotidiana.',
    depth: 'deep',
    tags: ['politica', 'giustizia', 'inchieste', 'italia', 'cronaca', 'governo'],
  },
  {
    id: 'cat_linkiesta',
    name: 'Linkiesta',
    url: 'https://www.linkiesta.it/feed/',
    siteUrl: 'https://www.linkiesta.it',
    category: 'Notizie',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.linkiesta.it&sz=64',
    description: 'Analisi politiche, scenari europei, economia e approfondimenti editoriali.',
    depth: 'deep',
    tags: ['europa', 'politica', 'esteri', 'opinioni', 'economia', 'italia'],
  },

  // Tecnologia
  {
    id: 'cat_wired_it',
    name: 'Wired Italia',
    url: 'https://www.wired.it/feed/rss',
    siteUrl: 'https://www.wired.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.wired.it&sz=64',
    description: 'Innovazione, intelligenza artificiale, cultura digitale e futuro.',
    depth: 'deep',
    tags: ['ai', 'intelligenza', 'artificiale', 'tech', 'privacy', 'internet', 'startup', 'scienza'],
  },
  {
    id: 'cat_hdblog',
    name: 'HDblog',
    url: 'https://www.hdblog.it/rss/',
    siteUrl: 'https://www.hdblog.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.hdblog.it&sz=64',
    description: 'Recensioni, smartphone, Android, Apple, hardware e motori elettrici.',
    depth: 'quick',
    tags: ['android', 'iphone', 'apple', 'samsung', 'smartphone', 'google', 'recensione', 'app'],
  },
  {
    id: 'cat_dday',
    name: 'DDay.it',
    url: 'https://www.dday.it/rss',
    siteUrl: 'https://www.dday.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.dday.it&sz=64',
    description: 'Elettronica di consumo, audio-video, fotografia e prove tecniche.',
    depth: 'deep',
    tags: ['tv', 'oled', 'audio', 'fotografia', 'streaming', 'apple', 'hardware', 'smart'],
  },
  {
    id: 'cat_theverge',
    name: 'The Verge',
    url: 'https://www.theverge.com/rss/index.xml',
    siteUrl: 'https://www.theverge.com',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.theverge.com&sz=64',
    description: 'Tecnologia consumer, big tech, software e recensioni internazionali.',
    depth: 'quick',
    tags: ['ai', 'apple', 'google', 'microsoft', 'tech', 'software', 'gadget', 'openai'],
  },
  {
    id: 'cat_arstechnica',
    name: 'Ars Technica',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
    siteUrl: 'https://arstechnica.com',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=arstechnica.com&sz=64',
    description: 'Analisi tecniche approfondite su informatica, sicurezza, spazio e AI.',
    depth: 'deep',
    tags: ['linux', 'sicurezza', 'cpu', 'gpu', 'ai', 'codice', 'spazio', 'software', 'open'],
  },
  {
    id: 'cat_puntoinformatico',
    name: 'Punto Informatico',
    url: 'https://www.punto-informatico.it/feed/',
    siteUrl: 'https://www.punto-informatico.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.punto-informatico.it&sz=64',
    description: 'Notizie quotidiane su cyber-sicurezza, cloud, software e normative UE.',
    depth: 'quick',
    tags: ['sicurezza', 'windows', 'chrome', 'cloud', 'privacy', 'software', 'ai'],
  },
  {
    id: 'cat_tomshw',
    name: 'Tom’s Hardware Italia',
    url: 'https://www.tomshw.it/feed/',
    siteUrl: 'https://www.tomshw.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.tomshw.it&sz=64',
    description: 'Hardware PC, schede video, gaming, smartphone e guide all’acquisto.',
    depth: 'deep',
    tags: ['hardware', 'pc', 'gpu', 'cpu', 'gaming', 'smartphone', 'tech', 'recensioni'],
  },
  {
    id: 'cat_smartworld',
    name: 'SmartWorld',
    url: 'https://www.smartworld.it/feed',
    siteUrl: 'https://www.smartworld.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.smartworld.it&sz=64',
    description: 'Android, iOS, app, domotica e novità dal mondo mobile.',
    depth: 'quick',
    tags: ['android', 'smartphone', 'app', 'smart', 'domotica', 'apple', 'offerte'],
  },
  {
    id: 'cat_hwupgrade',
    name: 'Hardware Upgrade',
    url: 'https://www.hwupgrade.it/rss_news.xml',
    siteUrl: 'https://www.hwupgrade.it',
    category: 'Tecnologia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.hwupgrade.it&sz=64',
    description: 'Notizie tecniche su processori, informatica, AI, energia e mobilità.',
    depth: 'deep',
    tags: ['cpu', 'hardware', 'informatica', 'ai', 'linux', 'windows', 'auto'],
  },

  // Scienza
  {
    id: 'cat_lescienze',
    name: 'Le Scienze',
    url: 'https://www.lescienze.it/rss/all/rss2.0.xml',
    siteUrl: 'https://www.lescienze.it',
    category: 'Scienza',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.lescienze.it&sz=64',
    description: 'Edizione italiana di Scientific American: fisica, medicina e ambiente.',
    depth: 'deep',
    tags: ['fisica', 'medicina', 'clima', 'spazio', 'ricerca', 'biologia', 'salute', 'cervello'],
  },
  {
    id: 'cat_focus',
    name: 'Focus.it',
    url: 'https://www.focus.it/site_stored/rss/rss.xml',
    siteUrl: 'https://www.focus.it',
    category: 'Scienza',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.focus.it&sz=64',
    description: 'Divulgazione scientifica accessibile, natura, storia e curiosità.',
    depth: 'quick',
    tags: ['natura', 'animali', 'spazio', 'storia', 'salute', 'curiosita', 'pianeta'],
  },
  {
    id: 'cat_quantamagazine',
    name: 'Quanta Magazine',
    url: 'https://www.quantamagazine.org/feed/',
    siteUrl: 'https://www.quantamagazine.org',
    category: 'Scienza',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.quantamagazine.org&sz=64',
    description: 'Saggi rigorosi su matematica, fisica teorica, informatica e biologia.',
    depth: 'deep',
    tags: ['matematica', 'fisica', 'quantum', 'biologia', 'ai', 'algoritmo', 'universo'],
  },
  {
    id: 'cat_media_inaf',
    name: 'Media INAF',
    url: 'https://www.media.inaf.it/feed/',
    siteUrl: 'https://www.media.inaf.it',
    category: 'Scienza',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.media.inaf.it&sz=64',
    description: 'Astronomia, astrofisica e missioni spaziali a cura dell’INAF.',
    depth: 'deep',
    tags: ['spazio', 'astronomia', 'telescopio', 'marte', 'stelle', 'galassie', 'nasa', 'esa'],
  },
  {
    id: 'cat_scienzainrete',
    name: 'Scienza in Rete',
    url: 'https://www.scienzainrete.it/rss.xml',
    siteUrl: 'https://www.scienzainrete.it',
    category: 'Scienza',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.scienzainrete.it&sz=64',
    description: 'Ricerca scientifica, medicina, ambiente e politiche della scienza in Italia.',
    depth: 'deep',
    tags: ['ricerca', 'medicina', 'salute', 'clima', 'ambiente', 'universita', 'scienza'],
  },

  // Design
  {
    id: 'cat_dezeen',
    name: 'Dezeen',
    url: 'https://www.dezeen.com/feed/',
    siteUrl: 'https://www.dezeen.com',
    category: 'Design',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.dezeen.com&sz=64',
    description: 'Architettura contemporanea, interior design e progetti industriali.',
    depth: 'quick',
    tags: ['architettura', 'design', 'interni', 'casa', 'mobili', 'minimal', 'progetto'],
  },
  {
    id: 'cat_domus',
    name: 'Domus',
    url: 'https://www.domusweb.it/it.rss.xml',
    siteUrl: 'https://www.domusweb.it',
    category: 'Design',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.domusweb.it&sz=64',
    description: 'Rivista storica italiana di architettura, urbanistica e arti applicate.',
    depth: 'deep',
    tags: ['architettura', 'milano', 'urbanistica', 'design', 'arte', 'mostra', 'citta'],
  },
  {
    id: 'cat_frizzifrizzi',
    name: 'Frizzifrizzi',
    url: 'https://www.frizzifrizzi.it/feed/',
    siteUrl: 'https://www.frizzifrizzi.it',
    category: 'Design',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.frizzifrizzi.it&sz=64',
    description: 'Illustrazione, grafica, editoria indipendente e cultura visiva.',
    depth: 'deep',
    tags: ['grafica', 'illustrazione', 'tipografia', 'libri', 'font', 'colore', 'creativita'],
  },
  {
    id: 'cat_itsnicethat',
    name: 'It’s Nice That',
    url: 'https://www.itsnicethat.com/rss',
    siteUrl: 'https://www.itsnicethat.com',
    category: 'Design',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.itsnicethat.com&sz=64',
    description: 'Storie visive, fotografia, branding e progetti creativi dal mondo.',
    depth: 'quick',
    tags: ['branding', 'fotografia', 'grafica', 'illustrazione', 'creativo', 'visual'],
  },
  {
    id: 'cat_designboom',
    name: 'designboom',
    url: 'https://www.designboom.com/feed/',
    siteUrl: 'https://www.designboom.com',
    category: 'Design',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.designboom.com&sz=64',
    description: 'Architettura, product design, arte digitale e tecnologie creative.',
    depth: 'quick',
    tags: ['design', 'architettura', 'arte', 'prodotto', 'innovazione', 'interni'],
  },

  // Cultura
  {
    id: 'cat_internazionale',
    name: 'Internazionale',
    url: 'https://www.internazionale.it/sitemaps/rss.xml',
    siteUrl: 'https://www.internazionale.it',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.internazionale.it&sz=64',
    description: 'Il meglio della stampa estera, reportage, cultura e società.',
    depth: 'deep',
    tags: ['cultura', 'esteri', 'reportage', 'libri', 'cinema', 'societa', 'diritti'],
  },
  {
    id: 'cat_artribune',
    name: 'Artribune',
    url: 'https://www.artribune.com/feed/',
    siteUrl: 'https://www.artribune.com',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.artribune.com&sz=64',
    description: 'Arte contemporanea, mostre, musei, teatro e fotografia in Italia.',
    depth: 'quick',
    tags: ['arte', 'mostre', 'museo', 'fotografia', 'cinema', 'cultura', 'teatro'],
  },
  {
    id: 'cat_rivistastudio',
    name: 'Rivista Studio',
    url: 'https://www.rivistastudio.com/feed/',
    siteUrl: 'https://www.rivistastudio.com',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.rivistastudio.com&sz=64',
    description: 'Longform su cultura pop, letteratura, serie TV, moda e costume.',
    depth: 'deep',
    tags: ['libri', 'cinema', 'serie', 'musica', 'cultura', 'costume', 'moda'],
  },
  {
    id: 'cat_illibraio',
    name: 'ilLibraio.it',
    url: 'https://www.illibraio.it/feed/',
    siteUrl: 'https://www.illibraio.it',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.illibraio.it&sz=64',
    description: 'Consigli di lettura, interviste agli autori e novità editoriali.',
    depth: 'quick',
    tags: ['libri', 'romanzo', 'scrittori', 'lettura', 'editoria', 'poesia'],
  },
  {
    id: 'cat_rollingstone_it',
    name: 'Rolling Stone Italia',
    url: 'https://www.rollingstone.it/feed/',
    siteUrl: 'https://www.rollingstone.it',
    category: 'Cultura',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.rollingstone.it&sz=64',
    description: 'Musica, cinema, serie TV, interviste e cultura contemporanea.',
    depth: 'quick',
    tags: ['musica', 'cinema', 'serie', 'cultura', 'concerti', 'interviste'],
  },

  // Economia
  {
    id: 'cat_sole24ore',
    name: 'Il Sole 24 Ore',
    url: 'https://www.ilsole24ore.com/rss/italia--attualita.xml',
    siteUrl: 'https://www.ilsole24ore.com',
    category: 'Economia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ilsole24ore.com&sz=64',
    description: 'Finanza, mercati, fisco, lavoro e analisi macroeconomiche.',
    depth: 'deep',
    tags: ['economia', 'finanza', 'mercati', 'borsa', 'lavoro', 'fisco', 'banche', 'aziende'],
  },
  {
    id: 'cat_startupitalia',
    name: 'StartupItalia',
    url: 'https://startupitalia.eu/feed/',
    siteUrl: 'https://startupitalia.eu',
    category: 'Economia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=startupitalia.eu&sz=64',
    description: 'Startup, venture capital, innovazione d’impresa e lavoro digitale.',
    depth: 'quick',
    tags: ['startup', 'investimenti', 'imprese', 'innovazione', 'ai', 'lavoro', 'digitale'],
  },
  {
    id: 'cat_economist',
    name: 'Financial Times · World',
    url: 'https://www.ft.com/world?format=rss',
    siteUrl: 'https://www.ft.com',
    category: 'Economia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ft.com&sz=64',
    description: 'Scenari economici internazionali, geopolitica e finanza globale.',
    depth: 'deep',
    tags: ['mercati', 'geopolitica', 'europa', 'usa', 'finanza', 'economia', 'banche'],
  },
  {
    id: 'cat_forbes_it',
    name: 'Forbes Italia',
    url: 'https://forbes.it/feed/',
    siteUrl: 'https://forbes.it',
    category: 'Economia',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=forbes.it&sz=64',
    description: 'Imprenditoria, leader, finanza personale, aziende e lifestyle business.',
    depth: 'quick',
    tags: ['imprese', 'economia', 'finanza', 'startup', 'lavoro', 'aziende'],
  },

  // Sport
  {
    id: 'cat_gazzetta',
    name: 'La Gazzetta dello Sport',
    url: 'https://www.gazzetta.it/rss/home.xml',
    siteUrl: 'https://www.gazzetta.it',
    category: 'Sport',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.gazzetta.it&sz=64',
    description: 'Serie A, tennis, Formula 1, MotoGP e risultati in diretta.',
    depth: 'quick',
    tags: ['calcio', 'serie', 'tennis', 'formula', 'motogp', 'basket', 'sport', 'champions'],
  },
  {
    id: 'cat_ultimouomo',
    name: 'L’Ultimo Uomo',
    url: 'https://www.ultimouomo.com/feed/',
    siteUrl: 'https://www.ultimouomo.com',
    category: 'Sport',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.ultimouomo.com&sz=64',
    description: 'Racconti lunghi, tattica e analisi culturale su calcio, NBA e tennis.',
    depth: 'deep',
    tags: ['calcio', 'tattica', 'nba', 'tennis', 'basket', 'sport', 'storia'],
  },
  {
    id: 'cat_oasport',
    name: 'OA Sport',
    url: 'https://www.oasport.it/feed/',
    siteUrl: 'https://www.oasport.it',
    category: 'Sport',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.oasport.it&sz=64',
    description: 'Copertura completa di ciclismo, nuoto, atletica, sci e sport olimpici.',
    depth: 'quick',
    tags: ['ciclismo', 'tennis', 'atletica', 'olimpiadi', 'sci', 'nuoto', 'sport'],
  },
  {
    id: 'cat_formulapassion',
    name: 'FormulaPassion',
    url: 'https://www.formulapassion.it/feed',
    siteUrl: 'https://www.formulapassion.it',
    category: 'Sport',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.formulapassion.it&sz=64',
    description: 'Formula 1, MotoGP, motorsport, tecnica e notizie dal paddock.',
    depth: 'quick',
    tags: ['formula', 'motogp', 'ferrari', 'motori', 'sport', 'auto'],
  },

  // Generale
  {
    id: 'cat_aeon',
    name: 'Aeon Essays',
    url: 'https://aeon.co/feed.rss',
    siteUrl: 'https://aeon.co',
    category: 'Generale',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=aeon.co&sz=64',
    description: 'Saggi trasversali su filosofia, psicologia, società e grandi idee.',
    depth: 'deep',
    tags: ['filosofia', 'psicologia', 'storia', 'idee', 'societa', 'mente', 'scienza'],
  },
  {
    id: 'cat_dissapore',
    name: 'Dissapore',
    url: 'https://www.dissapore.com/feed/',
    siteUrl: 'https://www.dissapore.com',
    category: 'Generale',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.dissapore.com&sz=64',
    description: 'Gastronomia, ricette, ristoranti, vino e cultura del cibo in Italia.',
    depth: 'quick',
    tags: ['cucina', 'cibo', 'ricette', 'ristoranti', 'vino', 'italia'],
  },
];

function normalizeHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return rawUrl.toLowerCase();
  }
}

function extractTitleTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

export function getRecommendedSites(
  sessions: ReadingSession[],
  existingFeeds: FeedSource[],
  limit = 6,
  dismissedIds: readonly string[] = []
): SiteRecommendation[] {
  const existingUrls = new Set(existingFeeds.map((f) => feedEndpointKey(f.url)));
  const existingHosts = new Set(
    existingFeeds.flatMap((f) => [normalizeHost(f.url), normalizeHost(f.siteUrl)])
  );
  const dismissedSet = new Set(dismissedIds);

  const candidates = DISCOVERY_CATALOG.filter((pub) => {
    if (dismissedSet.has(pub.id)) return false;
    if (existingUrls.has(feedEndpointKey(pub.url))) return false;
    if (existingHosts.has(normalizeHost(pub.siteUrl))) return false;
    return true;
  });

  if (candidates.length === 0) return [];

  const hasReadingData = sessions.length > 0;

  // Build weighted interest maps from real reading sessions
  const catSeconds = new Map<string, number>();
  const catArticles = new Map<string, number>();
  const keywordWeights = new Map<string, number>();
  const topSourceByCat = new Map<string, { name: string; seconds: number }>();

  let totalSec = 0;
  for (const s of sessions) {
    totalSec += s.durationSec;
    catSeconds.set(s.category, (catSeconds.get(s.category) || 0) + s.durationSec);
    catArticles.set(s.category, (catArticles.get(s.category) || 0) + 1);

    const prevTop = topSourceByCat.get(s.category);
    if (!prevTop || s.durationSec > prevTop.seconds) {
      topSourceByCat.set(s.category, { name: s.sourceName, seconds: s.durationSec });
    }

    // Weight keywords by reading duration so longer reads carry more signal
    const weight = Math.min(6, Math.max(1, s.durationSec / 45));
    for (const token of extractTitleTokens(s.title)) {
      keywordWeights.set(token, (keywordWeights.get(token) || 0) + weight);
    }
  }

  // Average session duration determines preference for quick updates vs deep reads
  const avgDurationSec = sessions.length > 0 ? totalSec / sessions.length : 0;
  const prefersDeep = avgDurationSec >= 90;

  // Fallback category signals from currently subscribed sites (lighter weight)
  const followedCatCounts = new Map<string, number>();
  for (const f of existingFeeds) {
    followedCatCounts.set(f.category, (followedCatCounts.get(f.category) || 0) + 1);
  }

  const scored = candidates.map((pub, idx) => {
    let score = 0;
    let matchedTag: string | null = null;
    let bestTagWeight = 0;

    const cSec = catSeconds.get(pub.category) || 0;
    const cArt = catArticles.get(pub.category) || 0;
    const followedCount = followedCatCounts.get(pub.category) || 0;

    if (hasReadingData) {
      // Primary signal: actual reading time & volume in this category
      if (totalSec > 0 && cSec > 0) {
        score += (cSec / totalSec) * 100 + Math.min(25, cArt * 4);
      }

      // Secondary signal: keyword overlap with titles the user actually read
      for (const tag of pub.tags) {
        const w = keywordWeights.get(tag) || 0;
        if (w > 0) {
          score += Math.min(30, w * 5);
          if (w > bestTagWeight) {
            bestTagWeight = w;
            matchedTag = tag;
          }
        }
      }

      // Reading-depth affinity (long reads vs quick updates)
      if (prefersDeep && pub.depth === 'deep') {
        score += 12;
      } else if (!prefersDeep && pub.depth === 'quick') {
        score += 10;
      }

      // Small boost if the user also follows other feeds in the same category
      if (followedCount > 0) {
        score += Math.min(12, followedCount * 4);
      }
    } else if (followedCount > 0) {
      // No reading sessions yet: match subscribed categories
      score += 40 + followedCount * 10;
    } else {
      // Cold start: spread across diverse categories
      score += 10 - (idx % 5);
    }

    // Build honest, transparent Italian explanation
    let reason: string;
    if (hasReadingData && cSec > 0) {
      const topSrc = topSourceByCat.get(pub.category);
      if (matchedTag && bestTagWeight >= 2) {
        reason = `Affine ai tuoi articoli su «${matchedTag}» e a ${pub.category} (${formatDurationIt(cSec)})`;
      } else if (prefersDeep && pub.depth === 'deep' && cSec >= 90) {
        reason = `Approfondimenti in linea con le tue letture di ${pub.category} (${formatDurationIt(cSec)})`;
      } else if (topSrc) {
        reason = `Simile a ${topSrc.name} · ${formatDurationIt(cSec)} letti in ${pub.category}`;
      } else {
        reason = `In base ai ${formatDurationIt(cSec)} dedicati a ${pub.category}`;
      }
    } else if (hasReadingData && matchedTag) {
      reason = `Correlato agli argomenti su «${matchedTag}» che hai letto di recente`;
    } else if (followedCount > 0) {
      reason = `Completa i tuoi siti nella categoria ${pub.category}`;
    } else {
      reason = `Selezione editoriale · ${pub.category}`;
    }

    return {
      site: pub,
      score,
      reason,
      matchedCategory: pub.category,
      basedOnReading: hasReadingData && (cSec > 0 || Boolean(matchedTag)),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Pick top results while keeping pleasant category variety (max 3 per category when possible)
  const picked: SiteRecommendation[] = [];
  const catCount = new Map<string, number>();

  for (const item of scored) {
    if (picked.length >= limit) break;
    const count = catCount.get(item.site.category) || 0;
    if (count >= 3 && scored.length > limit) continue;
    picked.push({
      site: item.site,
      reason: item.reason,
      matchedCategory: item.matchedCategory,
      basedOnReading: item.basedOnReading,
    });
    catCount.set(item.site.category, count + 1);
  }

  return picked;
}
