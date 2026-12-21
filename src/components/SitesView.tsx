import React, { type ReactNode, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  FolderPlus,
  Globe,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { discoverFeed } from '../lib/clientRss';
import { logAppError } from '../lib/errorLogger';
import { DISCOVERY_CATALOG, type CatalogPublication } from '../lib/recommendations';
import {
  CATEGORIES,
  getSwatchByIndex,
  getSwatchForCategory,
  isSafeHttpUrl,
  type DiscoveredFeed,
  type FeedFetchStatus,
  type FeedSource,
} from '../types/feed';
import { AddSiteModal } from './AddSiteModal';
import { SourceFavicon } from './ArticleImage';

interface SitesViewProps {
  feeds: FeedSource[];
  feedStatuses: Record<string, FeedFetchStatus>;
  allCategories: string[];
  customCategories: string[];
  onAddFeed: (
    feed: Omit<FeedSource, 'id' | 'enabled'> & { id?: string },
    onSuccess?: () => void
  ) => void;
  onAddCustomCategory: (name: string) => string | null;
  onRemoveCustomCategory: (name: string) => void;
  onUpdateCategory: (feed: FeedSource, nextCategory: string) => void;
  onToggleFeed: (feed: FeedSource) => void;
  onRemoveFeed: (feed: FeedSource) => void;
  proposedSitesBlock: ReactNode;
  onBack?: () => void;
}

const DEFAULT_CATEGORY_SET = new Set(CATEGORIES.map((c) => c.toLowerCase()));

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extractHostSafe(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function SitesView({
  feeds,
  feedStatuses,
  allCategories,
  customCategories,
  onAddFeed,
  onAddCustomCategory,
  onRemoveCustomCategory,
  onUpdateCategory,
  onToggleFeed,
  onRemoveFeed,
  proposedSitesBlock,
  onBack,
}: SitesViewProps) {
  const [activeCategory, setActiveCategory] = useState<string>('Tutte');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');

  // Inline site search engine state
  const [siteQuery, setSiteQuery] = useState('');
  const [searchingWeb, setSearchingWeb] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredFeed | null>(null);
  const [discoveredName, setDiscoveredName] = useState('');
  const [discoveredCategory, setDiscoveredCategory] = useState('Notizie');
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);

  const existingUrlSet = useMemo(
    () => new Set(feeds.map((f) => f.url.toLowerCase().trim())),
    [feeds]
  );

  const existingHostSet = useMemo(
    () =>
      new Set(
        feeds
          .flatMap((f) => [extractHostSafe(f.url), extractHostSafe(f.siteUrl)])
          .filter(Boolean)
      ),
    [feeds]
  );

  const isCatalogSiteAdded = (pub: CatalogPublication): boolean => {
    if (existingUrlSet.has(pub.url.toLowerCase())) return true;
    const host = extractHostSafe(pub.siteUrl);
    return Boolean(host && existingHostSet.has(host));
  };

  const catalogMatches = useMemo(() => {
    const q = normalizeSearchText(siteQuery);
    if (q.length < 2) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return DISCOVERY_CATALOG.map((pub) => {
      const nameNorm = normalizeSearchText(pub.name);
      const hostNorm = normalizeSearchText(extractHostSafe(pub.siteUrl));
      const catNorm = normalizeSearchText(pub.category);
      const descNorm = normalizeSearchText(pub.description);
      const tagsNorm = pub.tags.map(normalizeSearchText).join(' ');
      const haystack = `${nameNorm} ${hostNorm} ${catNorm} ${descNorm} ${tagsNorm}`;
      if (!tokens.every((t) => haystack.includes(t))) {
        return null;
      }
      let score = 0;
      if (nameNorm.startsWith(q) || hostNorm.startsWith(q)) score += 100;
      else if (nameNorm.includes(q) || hostNorm.includes(q)) score += 60;
      else if (catNorm.includes(q)) score += 35;
      else score += 15;
      return { pub, score };
    })
      .filter((item): item is { pub: CatalogPublication; score: number } => item !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((item) => item.pub);
  }, [siteQuery]);

  // Count how many sites belong to each category
  const countByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of feeds) {
      const cat = f.category || 'Generale';
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return map;
  }, [feeds]);

  // Categories shown in the filter strip: any category with sites + any custom category created by user
  const tabCategories = useMemo(() => {
    const result: string[] = [];
    const seen = new Set<string>();
    for (const cat of allCategories) {
      const hasFeeds = (countByCategory.get(cat) || 0) > 0;
      const isCustom = customCategories.some(
        (c) => c.toLowerCase() === cat.toLowerCase()
      );
      if (hasFeeds || isCustom) {
        const lower = cat.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          result.push(cat);
        }
      }
    }
    return result;
  }, [allCategories, countByCategory, customCategories]);

  // Keep activeCategory valid if a custom category was removed
  const effectiveCategory =
    activeCategory === 'Tutte' ||
    tabCategories.some((c) => c.toLowerCase() === activeCategory.toLowerCase())
      ? activeCategory
      : 'Tutte';

  // Group sites by category for clear visual separation
  const groupedFeeds = useMemo(() => {
    const groups = new Map<string, FeedSource[]>();

    for (const feed of feeds) {
      const cat = feed.category || 'Generale';
      if (
        effectiveCategory !== 'Tutte' &&
        cat.toLowerCase() !== effectiveCategory.toLowerCase()
      ) {
        continue;
      }
      const list = groups.get(cat) || [];
      list.push(feed);
      groups.set(cat, list);
    }

    // Order groups consistently with allCategories order
    const ordered: Array<{ category: string; items: FeedSource[] }> = [];
    for (const cat of allCategories) {
      const items = groups.get(cat);
      if (items && items.length > 0) {
        ordered.push({ category: cat, items });
        groups.delete(cat);
      }
    }
    for (const [category, items] of groups.entries()) {
      ordered.push({ category, items });
    }
    return ordered;
  }, [feeds, effectiveCategory, allCategories]);

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const created = onAddCustomCategory(newCategoryInput);
    if (!created) return;
    setNewCategoryInput('');
    setCreatingCategory(false);
    setActiveCategory(created);
  };

  const handleQuickAddCatalog = (pub: CatalogPublication) => {
    onAddFeed(
      {
        name: pub.name,
        url: pub.url,
        siteUrl: pub.siteUrl,
        category: pub.category,
        faviconUrl: pub.faviconUrl,
      },
      () => {
        setAddedFeedback(`«${pub.name}» aggiunto ai tuoi siti.`);
        setSiteQuery('');
        setDiscovered(null);
        setSearchError(null);
      }
    );
  };

  const handleSearchSite = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = siteQuery.trim();
    if (!trimmed) return;

    setSearchingWeb(true);
    setSearchError(null);
    setDiscovered(null);
    setAddedFeedback(null);

    const looksLikeDomainOrUrl =
      /^https?:\/\//i.test(trimmed) ||
      (/[a-z0-9-]+\.[a-z]{2,}/i.test(trimmed) && !/\s/.test(trimmed));

    try {
      let data: DiscoveredFeed;
      if (looksLikeDomainOrUrl) {
        data = await discoverFeed(trimmed);
      } else {
        const slug = normalizeSearchText(trimmed).replace(/[^a-z0-9-]/g, '');
        if (slug.length < 2) {
          throw new Error('Inserisci il nome o l’indirizzo web di un sito (es. ilpost.it).');
        }
        data = await Promise.any([
          discoverFeed(`https://www.${slug}.it`),
          discoverFeed(`https://www.${slug}.com`),
        ]);
      }

      setDiscovered(data);
      setDiscoveredName(data.name || '');
      setDiscoveredCategory(
        effectiveCategory !== 'Tutte' ? effectiveCategory : 'Notizie'
      );
    } catch (err) {
      const msg = looksLikeDomainOrUrl
        ? err instanceof Error && err.message
          ? err.message
          : 'Impossibile trovare automaticamente il feed su questo indirizzo.'
        : 'Nessun feed trovato automaticamente con quel nome. Prova a scrivere l’indirizzo completo del sito (es. nomesito.it).';
      setSearchError(msg);
      if (looksLikeDomainOrUrl) {
        logAppError({
          source: 'rss',
          message: msg,
          details: trimmed,
        });
      }
    } finally {
      setSearchingWeb(false);
    }
  };

  const handleManualAddressFallback = () => {
    const trimmed = siteQuery.trim();
    if (!trimmed) return;
    const normalizedUrl = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    try {
      const parsed = new URL(normalizedUrl);
      const cleanHost = parsed.hostname.replace(/^www\./, '');
      setDiscovered({
        feedUrl: parsed.toString(),
        siteUrl: parsed.origin,
        name: cleanHost,
        description: '',
        faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`,
        sampleCount: 0,
        sampleTitle: '',
      });
      setDiscoveredName(cleanHost);
      setDiscoveredCategory(
        effectiveCategory !== 'Tutte' ? effectiveCategory : 'Notizie'
      );
      setSearchError(null);
    } catch {
      setSearchError('Inserisci un indirizzo web valido (es. ilpost.it o https://sito.it/feed).');
    }
  };

  const handleConfirmDiscovered = () => {
    if (!discovered) return;
    const finalName = discoveredName.trim() || discovered.name;
    onAddFeed(
      {
        name: finalName,
        url: discovered.feedUrl,
        siteUrl: discovered.siteUrl,
        category: discoveredCategory,
        faviconUrl: discovered.faviconUrl,
      },
      () => {
        setAddedFeedback(`«${finalName}» aggiunto ai tuoi siti.`);
        setSiteQuery('');
        setDiscovered(null);
        setSearchError(null);
      }
    );
  };

  const trimmedQuery = siteQuery.trim();
  const canTryManualAddress =
    Boolean(trimmedQuery) &&
    (/^https?:\/\//i.test(trimmedQuery) ||
      (/[a-z0-9-]+\.[a-z]{2,}/i.test(trimmedQuery) && !/\s/.test(trimmedQuery)));

  return (
    <section className="space-y-6 max-w-3xl mx-auto md:max-w-none">
      {/* Header */}
      <div className="space-y-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna alle impostazioni</span>
          </button>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-pal-deep dark:text-pal-mist">
              I miei siti
            </h1>
            <p className="mt-1 text-sm text-pal-muted dark:text-pal-lilac">
              Divisi per categoria e salvati su questo dispositivo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              aria-label="Aggiungi sito"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg shadow-xs transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi sito</span>
            </button>

            <button
              type="button"
              onClick={() => setCreatingCategory((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-pal-lilac/30 dark:bg-pal-dark-card dark:hover:bg-pal-royal/60 border border-pal-lilac/85 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-mist transition-colors whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Nuova categoria</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Site Search & Quick-Add Engine */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/30 p-4 space-y-3">
        <form onSubmit={handleSearchSite} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={siteQuery}
              onChange={(e) => {
                setSiteQuery(e.target.value);
                setSearchError(null);
                setDiscovered(null);
                setAddedFeedback(null);
              }}
              placeholder="Cerca un sito (es. Gazzetta, Wired) o incolla un indirizzo web…"
              aria-label="Cerca un sito o incolla un indirizzo web per aggiungerlo"
              className="w-full h-10 pl-9 pr-9 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
            />
            {siteQuery && (
              <button
                type="button"
                onClick={() => {
                  setSiteQuery('');
                  setDiscovered(null);
                  setSearchError(null);
                }}
                aria-label="Cancella ricerca"
                className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 absolute right-1.5 top-1/2 -translate-y-1/2 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={searchingWeb || !trimmedQuery}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors whitespace-nowrap shrink-0"
          >
            {searchingWeb ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Globe className="w-4 h-4" />
            )}
            <span>{searchingWeb ? 'Cerco…' : 'Cerca'}</span>
          </button>
        </form>

        {/* Quick Confirmation Feedback */}
        {addedFeedback && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/80 dark:border-pal-amethyst/30 px-3 py-2 text-xs font-medium text-pal-deep dark:text-pal-mist"
          >
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-pal-royal dark:text-pal-lilac shrink-0" />
              <span>{addedFeedback}</span>
            </span>
            <button
              type="button"
              onClick={() => setAddedFeedback(null)}
              aria-label="Chiudi avviso"
              className="text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Instant Matching Sites from Built-in Catalog */}
        {!discovered && catalogMatches.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Risultati rapidi · premi Aggiungi o «Cerca» per cercare online
            </p>
            <div className="divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/20 rounded-xl border border-pal-lilac/70 dark:border-pal-amethyst/25 overflow-hidden">
              {catalogMatches.map((pub) => {
                const alreadyAdded = isCatalogSiteAdded(pub);
                return (
                  <div
                    key={pub.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 bg-pal-mist/55 dark:bg-pal-dark-bg/50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SourceFavicon
                        src={pub.faviconUrl}
                        name={pub.name}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist truncate">
                          {pub.name}
                          <span className="ml-1.5 font-normal text-pal-muted dark:text-pal-lilac">
                            · {pub.category}
                          </span>
                        </p>
                        <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                          {pub.description}
                        </p>
                      </div>
                    </div>

                    {alreadyAdded ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-pal-lilac/30 dark:bg-pal-amethyst/20 text-[11px] font-semibold text-pal-muted dark:text-pal-lilac shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span>Aggiunto</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleQuickAddCatalog(pub)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Aggiungi</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Discovery Error + Optional Manual Fallback */}
        {searchError && (
          <div
            role="alert"
            className="rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 p-3 space-y-2"
          >
            <p className="text-xs text-pal-deep dark:text-pal-mist leading-relaxed">
              {searchError}
            </p>
            {canTryManualAddress && (
              <button
                type="button"
                onClick={handleManualAddressFallback}
                className="text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline"
              >
                Aggiungi comunque questo indirizzo manualmente
              </button>
            )}
          </div>
        )}

        {/* Live Discovered Feed Inline Confirmation Card */}
        {discovered && (
          <div className="rounded-xl bg-pal-mist/70 dark:bg-pal-dark-bg/75 border border-pal-amethyst/45 dark:border-pal-amethyst/35 p-3.5 space-y-3">
            <div className="flex items-start gap-2.5">
              <SourceFavicon
                src={discovered.faviconUrl}
                name={discoveredName || discovered.name}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist truncate">
                  Feed trovato
                  {discovered.sampleCount > 0 && (
                    <span className="ml-1.5 font-mono tabular-nums font-normal text-pal-muted dark:text-pal-lilac">
                      · {discovered.sampleCount} articoli
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                  {discovered.feedUrl}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={discoveredName}
                onChange={(e) => setDiscoveredName(e.target.value)}
                placeholder="Nome del sito"
                aria-label="Nome del sito trovato"
                maxLength={120}
                className="h-9 px-3 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 text-xs font-medium text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
              />
              <select
                aria-label="Categoria per il sito trovato"
                value={discoveredCategory}
                onChange={(e) => setDiscoveredCategory(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 text-xs font-medium text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
              >
                {allCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDiscovered(null)}
                className="h-9 px-3 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-muted dark:text-pal-lilac"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={handleConfirmDiscovered}
                disabled={existingUrlSet.has(discovered.feedUrl.toLowerCase())}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {existingUrlSet.has(discovered.feedUrl.toLowerCase())
                    ? 'Già presente'
                    : 'Aggiungi sito'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline Custom Category Creation Bar */}
      {creatingCategory && (
        <form
          onSubmit={handleCreateCategory}
          className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-amethyst/55 dark:border-pal-amethyst/35 p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <input
            type="text"
            value={newCategoryInput}
            onChange={(e) => setNewCategoryInput(e.target.value)}
            placeholder="Es. Gaming, Lavoro, Cucina, Podcast…"
            aria-label="Nome nuova categoria"
            maxLength={40}
            autoFocus
            className="flex-1 h-10 px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={!newCategoryInput.trim()}
              className="flex-1 sm:flex-none h-10 px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors whitespace-nowrap"
            >
              Crea categoria
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingCategory(false);
                setNewCategoryInput('');
              }}
              aria-label="Chiudi creazione categoria"
              className="inline-flex items-center justify-center h-10 w-10 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-muted dark:text-pal-lilac"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Tabs */}
      {tabCategories.length > 0 && (
        <div
          role="tablist"
          aria-label="Filtra i tuoi siti per categoria"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={effectiveCategory === 'Tutte'}
            onClick={() => setActiveCategory('Tutte')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              effectiveCategory === 'Tutte'
                ? 'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst'
                : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
            }`}
          >
            <span>Tutte</span>
            <span className="font-mono tabular-nums opacity-80">{feeds.length}</span>
          </button>

          {tabCategories.map((cat) => {
            const active =
              effectiveCategory.toLowerCase() === cat.toLowerCase();
            const count = countByCategory.get(cat) || 0;
            const isCustom = !DEFAULT_CATEGORY_SET.has(cat.toLowerCase());
            const swatch = getSwatchForCategory(cat);

            return (
              <div
                key={cat}
                className={`inline-flex items-center rounded-xl border shrink-0 transition-colors ${
                  active
                    ? swatch.activeTabClass
                    : 'bg-white dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveCategory(cat)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  <span>{cat}</span>
                  <span className="font-mono tabular-nums opacity-80">
                    {count}
                  </span>
                </button>

                {isCustom && count === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveCustomCategory(cat);
                      if (active) setActiveCategory('Tutte');
                    }}
                    aria-label={`Elimina categoria ${cat}`}
                    title="Elimina categoria vuota"
                    className="pr-2 pl-0.5 py-2 opacity-75 hover:opacity-100 transition-opacity"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Sites Grouped by Category */}
      {feeds.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-6">
          <p className="text-sm text-pal-muted dark:text-pal-lilac">
            Qui appariranno i siti che aggiungi, divisi automaticamente nelle categorie che scegli.
          </p>
        </div>
      ) : groupedFeeds.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-6 space-y-2">
          <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
            Nessun sito in «{effectiveCategory}»
          </p>
          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            Torna su «Tutte» per spostare un sito esistente in questa categoria, oppure aggiungine uno nuovo con il tasto «+ Aggiungi sito» qui sopra.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedFeeds.map((group, groupIdx) => (
            <div key={group.category} className="space-y-3">
              {/* Category Group Heading */}
              <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-pal-lilac/55 dark:border-pal-amethyst/20">
                <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                  {group.category}
                </h2>
                <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
                  {group.items.length}{' '}
                  {group.items.length === 1 ? 'sito' : 'siti'}
                </span>
              </div>

              <div className="space-y-2.5 md:space-y-0 md:grid md:grid-cols-2 md:gap-3.5">
                {group.items.map((feed, itemIdx) => {
                  const status = feedStatuses[feed.id];
                  const safeSite = isSafeHttpUrl(feed.siteUrl)
                    ? feed.siteUrl
                    : '';
                  const swatch = getSwatchByIndex(groupIdx + itemIdx);

                  return (
                    <div
                      key={feed.id}
                      className={`rounded-2xl border flex flex-col sm:flex-row sm:items-center md:flex-col md:items-stretch xl:flex-row xl:items-center justify-between gap-4 p-4 sm:p-5 transition-colors ${swatch.cardClass}`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="mt-0.5">
                          <SourceFavicon
                            src={feed.faviconUrl}
                            name={feed.name}
                            size="md"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                              {feed.name}
                            </h3>
                            {safeSite && (
                              <a
                                href={safeSite}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Apri ${feed.name}`}
                                className="text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist shrink-0"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                            {feed.url}
                          </p>
                          {status && feed.enabled && (
                            <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
                              {status.ok ? (
                                <span className="font-mono tabular-nums">
                                  {status.count} articoli caricati
                                </span>
                              ) : (
                                <span className="text-pal-royal dark:text-pal-lilac font-medium">
                                  {status.error || 'Feed non raggiungibile'}
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        <select
                          aria-label={`Categoria per ${feed.name}`}
                          value={feed.category}
                          onChange={(e) =>
                            onUpdateCategory(feed, e.target.value)
                          }
                          className="h-9 px-2.5 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/30 text-xs font-medium text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                        >
                          {allCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => onToggleFeed(feed)}
                          className={`h-9 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            feed.enabled
                              ? 'bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg'
                              : 'bg-pal-mist dark:bg-pal-dark-bg/60 border border-pal-lilac dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac'
                          }`}
                        >
                          {feed.enabled ? 'Attivo' : 'In pausa'}
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemoveFeed(feed)}
                          aria-label={`Rimuovi ${feed.name}`}
                          title="Rimuovi sito"
                          className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-pal-muted dark:text-pal-lilac hover:text-pal-deep hover:bg-pal-lilac/45 dark:hover:bg-pal-royal/60 dark:hover:text-pal-mist transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {proposedSitesBlock}

      <AddSiteModal
        open={addModalOpen}
        existingFeeds={feeds}
        categories={allCategories}
        onClose={() => setAddModalOpen(false)}
        onRequestAddFeed={onAddFeed}
      />
    </section>
  );
}
