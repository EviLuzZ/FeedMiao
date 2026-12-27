import {
  ArrowLeft,
  ChevronRight,
  FolderKanban,
  PlaySquare,
  Rss,
  Send,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import type { FeedSource } from '../types/feed';

interface SettingsSourcesViewProps {
  feeds: FeedSource[];
  telegramChannelCount: number;
  telegramActiveCount: number;
  telegramTagCount: number;
  youtubeCount: number;
  amazonCount: number;
  availableCategoriesCount: number;
  customCategoriesCount: number;
  rssAlertTagsCount: number;
  onOpenSites: () => void;
  onOpenTelegram: () => void;
  onOpenYouTube?: () => void;
  onOpenAmazon?: () => void;
  onOpenNotifications: () => void;
  onBack: () => void;
}

export function SettingsSourcesView({
  feeds,
  telegramChannelCount,
  telegramActiveCount,
  telegramTagCount,
  youtubeCount,
  amazonCount,
  availableCategoriesCount,
  customCategoriesCount,
  rssAlertTagsCount,
  onOpenSites,
  onOpenTelegram,
  onOpenYouTube,
  onOpenAmazon,
  onOpenNotifications,
  onBack,
}: SettingsSourcesViewProps) {
  const activeSitesCount = feeds.filter((f) => f.enabled).length;
  const totalTags = rssAlertTagsCount + telegramTagCount;

  const platformRows = [
    {
      id: 'rss',
      icon: Rss,
      title: 'Siti RSS',
      rightText: feeds.length > 0 ? `${activeSitesCount}/${feeds.length}` : '0',
      onClick: onOpenSites,
    },
    {
      id: 'telegram',
      icon: Send,
      title: 'Canali Telegram',
      rightText:
        telegramChannelCount > 0
          ? `${telegramActiveCount}/${telegramChannelCount}`
          : '0',
      onClick: onOpenTelegram,
    },
    ...(onOpenYouTube
      ? [
          {
            id: 'youtube',
            icon: PlaySquare,
            title: 'Canali YouTube',
            rightText: String(youtubeCount),
            onClick: onOpenYouTube,
          },
        ]
      : []),
    ...(onOpenAmazon
      ? [
          {
            id: 'amazon',
            icon: ShoppingBag,
            title: 'Prodotti Amazon monitorati',
            rightText: String(amazonCount),
            onClick: onOpenAmazon,
          },
        ]
      : []),
  ];

  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      <header className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Torna alle opzioni"
          className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={2} />
        </button>
        <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
          Fonti
        </h1>
      </header>

      {/* PIATTAFORME */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Piattaforme
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          {platformRows.map((row) => {
            const Icon = row.icon;
            return (
              <button
                key={row.id}
                type="button"
                onClick={row.onClick}
                className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Icon
                    className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                    strokeWidth={1.8}
                  />
                  <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug truncate">
                    {row.title}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                    {row.rightText}
                  </span>
                  <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ORGANIZZAZIONE */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Organizzazione
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <button
            type="button"
            onClick={onOpenSites}
            className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <FolderKanban
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug truncate">
                Categorie personalizzate
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {customCategoriesCount > 0
                  ? `${availableCategoriesCount} (${customCategoriesCount})`
                  : String(availableCategoriesCount)}
              </span>
              <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Tag
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug truncate">
                Tag e argomenti seguiti
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {totalTags}
              </span>
              <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
