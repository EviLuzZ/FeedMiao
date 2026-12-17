import React, { type ReactNode, useMemo, useState } from 'react';
import { ExternalLink, FolderPlus, Trash2, X } from 'lucide-react';
import { SYNC_FILENAME } from '../lib/driveSync';
import {
  CATEGORIES,
  getSwatchByIndex,
  getSwatchForCategory,
  isSafeHttpUrl,
  type FeedFetchStatus,
  type FeedSource,
} from '../types/feed';
import { SourceFavicon } from './ArticleImage';

interface SitesViewProps {
  feeds: FeedSource[];
  feedStatuses: Record<string, FeedFetchStatus>;
  allCategories: string[];
  customCategories: string[];
  needsAuth: boolean;
  driveFileId: string | null;
  onAddCustomCategory: (name: string) => string | null;
  onRemoveCustomCategory: (name: string) => void;
  onUpdateCategory: (feed: FeedSource, nextCategory: string) => void;
  onToggleFeed: (feed: FeedSource) => void;
  onRemoveFeed: (feed: FeedSource) => void;
  onDeleteAllFromDrive: () => void;
  proposedSitesBlock: ReactNode;
}

const DEFAULT_CATEGORY_SET = new Set(CATEGORIES.map((c) => c.toLowerCase()));

export function SitesView({
  feeds,
  feedStatuses,
  allCategories,
  customCategories,
  needsAuth,
  driveFileId,
  onAddCustomCategory,
  onRemoveCustomCategory,
  onUpdateCategory,
  onToggleFeed,
  onRemoveFeed,
  onDeleteAllFromDrive,
  proposedSitesBlock,
}: SitesViewProps) {
  const [activeCategory, setActiveCategory] = useState<string>('Tutte');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');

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

  return (
    <section className="space-y-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-pal-deep dark:text-pal-mist">
            I miei siti
          </h1>
          <p className="mt-1 text-sm text-pal-muted dark:text-pal-lilac">
            {needsAuth
              ? 'Divisi per categoria e salvati su questo dispositivo.'
              : `Divisi per categoria e sincronizzati in ${SYNC_FILENAME}.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCreatingCategory((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-pal-lilac/30 dark:bg-pal-dark-card dark:hover:bg-pal-royal/60 border border-pal-lilac/85 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-mist transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Nuova categoria</span>
          </button>

          {!needsAuth && driveFileId && (
            <button
              type="button"
              onClick={onDeleteAllFromDrive}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pal-deep/10 hover:bg-pal-deep/18 border border-pal-deep/25 dark:bg-pal-lilac/12 dark:border-pal-lilac/30 text-xs font-semibold text-pal-deep dark:text-pal-lilac transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Svuota su Drive</span>
            </button>
          )}
        </div>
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
            Torna su «Tutte» per spostare un sito esistente in questa categoria, oppure aggiungine uno nuovo dal tasto «+» in basso.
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

              <div className="space-y-2.5">
                {group.items.map((feed, itemIdx) => {
                  const status = feedStatuses[feed.id];
                  const safeSite = isSafeHttpUrl(feed.siteUrl)
                    ? feed.siteUrl
                    : '';
                  const swatch = getSwatchByIndex(groupIdx + itemIdx);

                  return (
                    <div
                      key={feed.id}
                      className={`rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 transition-colors ${swatch.cardClass}`}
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
    </section>
  );
}
