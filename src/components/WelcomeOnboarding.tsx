import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Cpu,
  FlaskConical,
  Newspaper,
  Palette,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { APP_ICON_URL, APP_NAME } from '../lib/appInfo';
import { SUGGESTED_FEEDS, type FeedSource } from '../types/feed';

export type StarterFeedInput = Omit<FeedSource, 'id' | 'enabled'> & {
  id?: string;
};

interface StarterPack {
  id: string;
  title: string;
  subtitle: string;
  feedIds: string[];
  icon: typeof Newspaper;
}

const STARTER_PACKS: StarterPack[] = [
  {
    id: 'news',
    title: 'Notizie & Attualità',
    subtitle: 'Il Post, ANSA, Internazionale',
    feedIds: ['feed_ilpost', 'feed_ansa', 'feed_internazionale'],
    icon: Newspaper,
  },
  {
    id: 'tech',
    title: 'Tecnologia',
    subtitle: 'Wired Italia, HDblog, The Verge',
    feedIds: ['feed_wired_it', 'feed_hdblog', 'feed_theverge'],
    icon: Cpu,
  },
  {
    id: 'science',
    title: 'Scienza & Cultura',
    subtitle: 'Le Scienze, Internazionale',
    feedIds: ['feed_lescienze', 'feed_internazionale'],
    icon: FlaskConical,
  },
  {
    id: 'design',
    title: 'Design & Idee',
    subtitle: 'Dezeen, Wired Italia',
    feedIds: ['feed_dezeen', 'feed_wired_it'],
    icon: Palette,
  },
];

const FEED_BY_ID = new Map(SUGGESTED_FEEDS.map((f) => [f.id, f]));

interface WelcomeOnboardingProps {
  onAddStarterFeeds: (feeds: StarterFeedInput[]) => void;
  onOpenSites: () => void;
  onOpenTelegram: () => void;
  onOpenAmazon: () => void;
}

export function WelcomeOnboarding({
  onAddStarterFeeds,
  onOpenSites,
  onOpenTelegram,
  onOpenAmazon,
}: WelcomeOnboardingProps) {
  const [selectedPackIds, setSelectedPackIds] = useState<string[]>([
    'news',
    'tech',
  ]);

  const selectedFeeds = useMemo(() => {
    const seen = new Set<string>();
    const list: StarterFeedInput[] = [];
    for (const packId of selectedPackIds) {
      const pack = STARTER_PACKS.find((p) => p.id === packId);
      if (!pack) continue;
      for (const feedId of pack.feedIds) {
        const feed = FEED_BY_ID.get(feedId);
        if (!feed) continue;
        const key = feed.url.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          id: feed.id,
          name: feed.name,
          url: feed.url,
          siteUrl: feed.siteUrl,
          category: feed.category,
          faviconUrl: feed.faviconUrl,
        });
      }
    }
    return list;
  }, [selectedPackIds]);

  const togglePack = (packId: string) => {
    setSelectedPackIds((prev) =>
      prev.includes(packId)
        ? prev.filter((id) => id !== packId)
        : [...prev, packId]
    );
  };

  const handleStart = () => {
    if (selectedFeeds.length === 0) return;
    onAddStarterFeeds(selectedFeeds);
  };

  return (
    <section
      aria-label={`Benvenuto su ${APP_NAME}`}
      className="rounded-3xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/25 shadow-sm overflow-hidden"
    >
      {/* Top gradient accent stripe aligned with icon */}
      <div
        aria-hidden="true"
        className="h-1.5 w-full pastel-ribbon"
      />

      <div className="p-5 sm:p-7 space-y-6">
        {/* Hero */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <img
            src={APP_ICON_URL}
            alt={APP_NAME}
            width={64}
            height={64}
            className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl shadow-md shrink-0 select-none"
          />
          <div className="min-w-0 space-y-1">
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist">
              Benvenuto su {APP_NAME}
            </h2>
            <p className="text-sm leading-relaxed text-pal-muted dark:text-pal-lilac">
              News, canali Telegram e prezzi Amazon in un’unica app. Senza pubblicità e senza algoritmi.
            </p>
          </div>
        </div>

        {/* Concise trust points */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-pal-body dark:text-pal-dark-body">
          <div className="flex items-center gap-2 rounded-xl bg-pal-mist/85 dark:bg-pal-dark-bg/65 border border-pal-lilac/65 dark:border-white/[0.06] px-3 py-2.5">
            <ShieldCheck className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0" />
            <span className="font-medium">Zero pubblicità e tracking</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-pal-mist/85 dark:bg-pal-dark-bg/65 border border-pal-lilac/65 dark:border-white/[0.06] px-3 py-2.5">
            <Sparkles className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0" />
            <span className="font-medium">Solo le fonti che scegli tu</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-pal-mist/85 dark:bg-pal-dark-bg/65 border border-pal-lilac/65 dark:border-white/[0.06] px-3 py-2.5">
            <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-medium">Avvisi sui cali di prezzo</span>
          </div>
        </div>

        {/* Starter packs */}
        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-pal-muted dark:text-pal-lilac">
              Scegli da dove iniziare
            </h3>
            <span className="text-xs font-mono tabular-nums text-pal-subtle dark:text-pal-lilac/80">
              {selectedFeeds.length}{' '}
              {selectedFeeds.length === 1 ? 'sito selezionato' : 'siti selezionati'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {STARTER_PACKS.map((pack) => {
              const Icon = pack.icon;
              const isSelected = selectedPackIds.includes(pack.id);
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => togglePack(pack.id)}
                  aria-pressed={isSelected}
                  className={`group flex items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                    isSelected
                      ? 'bg-pal-royal/[0.07] dark:bg-pal-amethyst/[0.14] border-pal-royal/70 dark:border-pal-amethyst/70 shadow-xs'
                      : 'bg-pal-mist/45 dark:bg-pal-dark-bg/45 border-pal-lilac/75 dark:border-white/[0.08] hover:border-pal-amethyst/55 dark:hover:border-pal-amethyst/40'
                  }`}
                >
                  <div
                    className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg'
                        : 'bg-white dark:bg-pal-dark-card text-pal-royal dark:text-pal-lilac border border-pal-lilac/70 dark:border-white/[0.08]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                      {pack.title}
                    </p>
                    <p className="text-xs text-pal-muted dark:text-pal-lilac truncate">
                      {pack.subtitle}
                    </p>
                  </div>

                  <span
                    aria-hidden="true"
                    className={`h-5 w-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-pal-royal dark:bg-pal-amethyst border-pal-royal dark:border-pal-amethyst text-white dark:text-pal-dark-bg'
                        : 'border-pal-lilac dark:border-pal-amethyst/40 bg-white dark:bg-pal-dark-card'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleStart}
            disabled={selectedFeeds.length === 0}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold shadow-xs disabled:opacity-45 disabled:pointer-events-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <span>
              {selectedFeeds.length > 0
                ? `Inizia con ${selectedFeeds.length} ${selectedFeeds.length === 1 ? 'sito' : 'siti'}`
                : 'Seleziona almeno un pacchetto'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSites}
            className="inline-flex items-center justify-center min-h-[46px] px-4 rounded-xl bg-white dark:bg-pal-dark-bg/70 hover:bg-pal-mist dark:hover:bg-white/[0.06] border border-pal-lilac/85 dark:border-pal-amethyst/30 text-sm font-medium text-pal-deep dark:text-pal-mist transition-colors"
          >
            Aggiungi a mano
          </button>
        </div>

        {/* Quick links to the other two core superpowers */}
        <div className="pt-4 border-t border-pal-lilac/65 dark:border-white/[0.08] flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs">
          <button
            type="button"
            onClick={onOpenTelegram}
            className="inline-flex items-center gap-1.5 font-medium text-pal-royal dark:text-pal-amethyst hover:underline"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Collega canali Telegram</span>
          </button>
          <button
            type="button"
            onClick={onOpenAmazon}
            className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Segui un prezzo Amazon</span>
          </button>
        </div>
      </div>
    </section>
  );
}
