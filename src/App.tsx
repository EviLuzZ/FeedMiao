import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Compass,
  Loader2,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { AmazonView } from './components/AmazonView';
import { SourceFavicon } from './components/ArticleImage';
import { DiscoverCard } from './components/DiscoverCard';
import { DrawerMenu } from './components/DrawerMenu';
import { NotificationsView } from './components/NotificationsView';
import { ReaderDrawer } from './components/ReaderDrawer';
import { SettingsView } from './components/SettingsView';
import { SitesView } from './components/SitesView';
import { TelegramImportModal } from './components/TelegramImportModal';
import { TelegramManagePanel } from './components/TelegramManagePanel';
import { TelegramView } from './components/TelegramView';
import { useCloudSync } from './hooks/useCloudSync';
import { useFeedLibrary } from './hooks/useFeedLibrary';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { useReadingStats } from './hooks/useReadingStats';
import { APP_ICON_URL, APP_NAME } from './lib/appInfo';
import {
  clearArchivedArticles,
  loadArchivedArticles,
  mergeArticlesWithArchive,
  saveArchivedArticles,
} from './lib/articleArchive';
import {
  hasRegisteredBackHandlers,
  subscribeBackHandlers,
  useBackHandler,
  useBrowserBackNavigation,
} from './lib/backNavigation';
import {
  loadSavedArticles,
  saveSavedArticles,
  toggleSavedArticleList,
  type SavedArticle,
} from './lib/savedArticles';
import {
  fetchTelegramChannel,
  isTelegramFeedId,
  isTelegramPostUrl,
  loadTelegramChannels,
  loadTelegramPostsCache,
  saveTelegramChannels,
  saveTelegramPostsCache,
  type TelegramChannel,
  type TelegramChannelStatus,
} from './lib/telegram';
import {
  fetchArticleOgImage,
  fetchBatchFeeds,
  syncNativeWidget,
  syncNativeWidgetTextSize,
} from './lib/clientRss';
import { readWidgetTextSize, writeWidgetTextSize } from './lib/widgetSettings';
import { logAppError } from './lib/errorLogger';
import {
  appendPricePoint,
  fetchAmazonProduct,
  formatAmazonPrice,
  loadAmazonProducts,
  saveAmazonProducts,
  type AmazonFetchResult,
  type AmazonProduct,
  type AmazonProductStatus,
} from './lib/amazon';
import {
  AUTO_REFRESH_OPTIONS,
  dispatchSystemPriceDropNotification,
  dispatchSystemTagNotification,
  drainNativeBackgroundEvents,
  matchArticleAgainstTags,
  readNotificationHistory,
  readNotificationSettings,
  readNotifiedArticleKeys,
  syncNativeBackgroundConfig,
  writeNotificationHistory,
  writeNotificationSettings,
  writeNotifiedArticleKeys,
  type NotificationSettings,
  type TagNotificationItem,
} from './lib/notifications';
import { getRecommendedSites } from './lib/recommendations';
import {
  formatRelativeTimeIt,
  getSwatchByIndex,
  getSwatchForCategory,
  type ActiveView,
  type Article,
  type FeedFetchStatus,
  type FeedSource,
} from './types/feed';

const INFINITE_PAGE_SIZE = 12;

export default function App() {
  const library = useFeedLibrary();
  const readingStats = useReadingStats();
  const [activeView, setActiveView] = useState<ActiveView>('feed');
  const [settingsNav, setSettingsNav] = useState<{
    subView: 'main' | 'sites' | 'telegram' | 'notifications' | 'cloud';
    nonce: number;
  }>({ subView: 'main', nonce: 0 });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsTelegramImportOpen, setSettingsTelegramImportOpen] = useState(false);

  const [articles, setArticles] = useState<Article[]>(() =>
    loadArchivedArticles().filter((a) => !isTelegramFeedId(a.feedId))
  );
  const [savedArticles, setSavedArticles] = useState<SavedArticle[]>(() =>
    loadSavedArticles()
  );
  const [telegramChannels, setTelegramChannels] = useState<TelegramChannel[]>(() =>
    loadTelegramChannels()
  );
  const [telegramStatuses, setTelegramStatuses] = useState<
    Record<string, TelegramChannelStatus>
  >({});
  const [telegramPostsByChannel, setTelegramPostsByChannel] = useState<
    Record<string, Article[]>
  >(() => loadTelegramPostsCache());
  const [loadingTelegram, setLoadingTelegram] = useState(false);
  const [amazonProducts, setAmazonProducts] = useState<AmazonProduct[]>(() =>
    loadAmazonProducts()
  );
  const [amazonStatuses, setAmazonStatuses] = useState<
    Record<string, AmazonProductStatus>
  >({});
  const [checkingAmazonAll, setCheckingAmazonAll] = useState(false);
  const [openedAmazonProductId, setOpenedAmazonProductId] = useState<string | null>(
    null
  );
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [feedStatuses, setFeedStatuses] = useState<Record<string, FeedFetchStatus>>({});
  const [loadingFeeds, setLoadingFeeds] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('Tutti');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState<number>(INFINITE_PAGE_SIZE);

  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(
    () => readNotificationSettings()
  );
  const [notificationHistory, setNotificationHistory] = useState<TagNotificationItem[]>(
    () => readNotificationHistory()
  );
  const [activeToast, setActiveToast] = useState<{
    item: TagNotificationItem;
    extraCount: number;
  } | null>(null);

  const [readerArticle, setReaderArticle] = useState<Article | null>(null);
  const [readerAutoSummarize, setReaderAutoSummarize] = useState(false);
  const [showAllSuggested, setShowAllSuggested] = useState(false);
  const [lastDismissedSite, setLastDismissedSite] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const articlesRef = useRef<Article[]>(articles);
  articlesRef.current = articles;
  const telegramChannelsRef = useRef<TelegramChannel[]>(telegramChannels);
  telegramChannelsRef.current = telegramChannels;
  const telegramPostsRef = useRef<Record<string, Article[]>>(telegramPostsByChannel);
  telegramPostsRef.current = telegramPostsByChannel;
  const amazonProductsRef = useRef<AmazonProduct[]>(amazonProducts);
  amazonProductsRef.current = amazonProducts;
  const notifSettingsRef = useRef<NotificationSettings>(notificationSettings);
  notifSettingsRef.current = notificationSettings;
  const notifiedKeysRef = useRef<string[]>(readNotifiedArticleKeys());
  const hasSeededKeysRef = useRef<boolean>(notifiedKeysRef.current.length > 0);
  const lastUpdatedMsRef = useRef<number>(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cloudPreferences = useMemo(
    () => ({
      theme: library.theme,
      designStyle: library.designStyle,
      colorPalette: library.colorPalette,
      textSize: library.textSize,
      fontPreset: library.fontPreset,
      ttsVoice: library.ttsVoice,
      ttsDeviceVoiceUri: library.ttsDeviceVoiceUri,
      ttsRate: library.ttsRate,
      widgetTextSize: readWidgetTextSize(),
      customCategories: library.customCategories,
      dismissedSiteIds: library.dismissedSiteIds,
      notificationSettings,
      trackingEnabled: readingStats.trackingEnabled,
    }),
    [
      library.theme,
      library.designStyle,
      library.colorPalette,
      library.textSize,
      library.fontPreset,
      library.ttsVoice,
      library.ttsDeviceVoiceUri,
      library.ttsRate,
      library.customCategories,
      library.dismissedSiteIds,
      notificationSettings,
      readingStats.trackingEnabled,
    ]
  );

  const cloudSyncLocalState = useMemo(
    () => ({
      preferences: cloudPreferences,
      feeds: library.feeds,
      savedArticles,
      telegramChannels,
      amazonProducts,
    }),
    [cloudPreferences, library.feeds, savedArticles, telegramChannels, amazonProducts]
  );

  const cloudSyncHandlers = useMemo(
    () => ({
      applyPreferences: (prefs: typeof cloudPreferences) => {
        library.setTheme(prefs.theme);
        library.setDesignStyle(prefs.designStyle);
        library.setColorPalette(prefs.colorPalette);
        library.setTextSize(prefs.textSize);
        library.setFontPreset(prefs.fontPreset);
        library.setTtsVoice(prefs.ttsVoice);
        library.setTtsDeviceVoiceUri(prefs.ttsDeviceVoiceUri);
        library.setTtsRate(prefs.ttsRate);
        writeWidgetTextSize(prefs.widgetTextSize);
        syncNativeWidgetTextSize(prefs.widgetTextSize);
        library.replaceCustomCategories(prefs.customCategories);
        library.replaceDismissedSiteIds(prefs.dismissedSiteIds);
        setNotificationSettings(prefs.notificationSettings);
        writeNotificationSettings(prefs.notificationSettings);
        readingStats.setTrackingEnabled(prefs.trackingEnabled);
      },
      applyFeeds: (feeds: FeedSource[]) => {
        library.replaceFeeds(feeds);
      },
      applySavedArticles: (items: SavedArticle[]) => {
        setSavedArticles(items);
        saveSavedArticles(items);
      },
      applyTelegramChannels: (channels: TelegramChannel[]) => {
        setTelegramChannels(channels);
        saveTelegramChannels(channels);
      },
      applyAmazonProducts: (products: AmazonProduct[]) => {
        setAmazonProducts(products);
        saveAmazonProducts(products);
      },
    }),
    [
      library.setTheme,
      library.setDesignStyle,
      library.setColorPalette,
      library.setTextSize,
      library.setFontPreset,
      library.setTtsVoice,
      library.setTtsDeviceVoiceUri,
      library.setTtsRate,
      library.replaceCustomCategories,
      library.replaceDismissedSiteIds,
      library.replaceFeeds,
      readingStats.setTrackingEnabled,
    ]
  );

  const cloudSync = useCloudSync(cloudSyncLocalState, cloudSyncHandlers);

  const recommendedProposals = useMemo(
    () =>
      getRecommendedSites(
        readingStats.sessions,
        library.feeds,
        10,
        library.dismissedSiteIds
      ),
    [readingStats.sessions, library.feeds, library.dismissedSiteIds]
  );

  const visibleProposals = showAllSuggested
    ? recommendedProposals
    : recommendedProposals.slice(0, 2);

  const enabledFeeds = useMemo(
    () => library.feeds.filter((f) => f.enabled),
    [library.feeds]
  );

  const enabledTelegramChannels = useMemo(
    () => telegramChannels.filter((c) => c.enabled),
    [telegramChannels]
  );

  const enabledTelegramSignature = useMemo(
    () =>
      enabledTelegramChannels
        .map((c) => c.id)
        .sort()
        .join(';;'),
    [enabledTelegramChannels]
  );

  const totalTelegramTags = useMemo(() => {
    const set = new Set<string>();
    for (const tag of notificationSettings.telegramGlobalTags ?? []) {
      set.add(tag.toLowerCase());
    }
    for (const ch of telegramChannels) {
      for (const tag of ch.tags) {
        set.add(tag.toLowerCase());
      }
    }
    return set.size;
  }, [telegramChannels, notificationSettings.telegramGlobalTags]);

  const enabledFeedsSignature = useMemo(
    () =>
      enabledFeeds
        .map((f) => `${f.id}|${f.url}|${f.name}|${f.category}`)
        .sort()
        .join(';;'),
    [enabledFeeds]
  );

  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef(0);

  const processTagNotifications = useCallback((candidates: Article[]) => {
    const settings = notifSettingsRef.current;
    if (candidates.length === 0) return;

    // Seed baseline keys silently on first run so existing old articles don't spam alerts
    if (!hasSeededKeysRef.current) {
      hasSeededKeysRef.current = true;
      const seeded = Array.from(
        new Set([
          ...notifiedKeysRef.current,
          ...articlesRef.current.map((a) => a.articleKey),
          ...candidates.map((a) => a.articleKey),
        ])
      ).slice(-350);
      notifiedKeysRef.current = seeded;
      writeNotifiedArticleKeys(seeded);
      return;
    }

    const seenSet = new Set(notifiedKeysRef.current);
    const created: TagNotificationItem[] = [];
    const nowIso = new Date().toISOString();

    const channelById = new Map(
      telegramChannelsRef.current.map((ch) => [ch.id, ch])
    );

    for (const art of candidates) {
      if (seenSet.has(art.articleKey)) continue;
      seenSet.add(art.articleKey);
      notifiedKeysRef.current.push(art.articleKey);

      const isTg = isTelegramFeedId(art.feedId);
      if (isTg && settings.telegramPushEnabled === false) continue;

      const tgChannel = isTg ? channelById.get(art.feedId) : undefined;
      const tgGlobalTags = isTg ? (settings.telegramGlobalTags ?? []) : [];
      const globalTags = settings.enabled ? settings.tags : [];
      const channelTags = tgChannel?.enabled ? tgChannel.tags : [];
      const effectiveTags = Array.from(
        new Set([...tgGlobalTags, ...globalTags, ...channelTags])
      );
      if (effectiveTags.length === 0) continue;

      const matchedTags = matchArticleAgainstTags(art, effectiveTags);
      if (matchedTags.length === 0) continue;

      created.push({
        id: `notif_${art.articleKey}_${Date.now().toString(36)}`,
        articleKey: art.articleKey,
        matchedTags,
        title: art.title,
        sourceName: art.sourceName,
        category: art.category,
        link: art.link,
        publishedAt: art.publishedAt,
        receivedAt: nowIso,
        read: false,
      });
    }

    if (notifiedKeysRef.current.length > 350) {
      notifiedKeysRef.current = notifiedKeysRef.current.slice(-350);
    }
    writeNotifiedArticleKeys(notifiedKeysRef.current);

    if (created.length === 0) return;

    setNotificationHistory((prev) => {
      const next = [...created, ...prev].slice(0, 40);
      writeNotificationHistory(next);
      return next;
    });

    // Fire up to 3 system notifications per refresh cycle to avoid flooding
    created.slice(0, 3).forEach((item) => {
      dispatchSystemTagNotification(item);
    });

    // Show non-blocking in-app toast banner
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setActiveToast({
      item: created[0],
      extraCount: Math.max(0, created.length - 1),
    });
    toastTimerRef.current = setTimeout(() => {
      setActiveToast(null);
    }, 7000);
  }, []);

  const fetchAllFeeds = useCallback(
    async (forceRefresh = false, silent = false) => {
      fetchAbortRef.current?.abort();
      const requestSeq = ++fetchSeqRef.current;

      if (enabledFeeds.length === 0) {
        fetchAbortRef.current = null;
        setArticles([]);
        saveArchivedArticles([]);
        setFeedStatuses({});
        setLoadingFeeds(false);
        setFetchError(null);
        return;
      }

      const controller = new AbortController();
      fetchAbortRef.current = controller;

      setLoadingFeeds(true);
      if (!silent) {
        setFetchError(null);
      }
      try {
        const data = await fetchBatchFeeds(
          enabledFeeds.map((f) => ({
            id: f.id,
            url: f.url,
            name: f.name,
            siteUrl: f.siteUrl,
            category: f.category,
            faviconUrl: f.faviconUrl,
          })),
          forceRefresh,
          controller.signal
        );
        if (requestSeq !== fetchSeqRef.current) return;

        const incoming = Array.isArray(data.articles) ? data.articles : [];
        const enabledIds = new Set(enabledFeeds.map((f) => f.id));
        const { merged, newlyAdded } = mergeArticlesWithArchive(
          articlesRef.current,
          incoming,
          enabledIds
        );

        setArticles(merged);
        saveArchivedArticles(merged);

        if (newlyAdded.length > 0 || !hasSeededKeysRef.current) {
          processTagNotifications(hasSeededKeysRef.current ? newlyAdded : merged);
        }

        const statusMap: Record<string, FeedFetchStatus> = {};
        if (Array.isArray(data.feedStatuses)) {
          for (const st of data.feedStatuses as FeedFetchStatus[]) {
            statusMap[st.feedId] = st;
            if (!st.ok && st.error) {
              const failedFeed = enabledFeeds.find((f) => f.id === st.feedId);
              logAppError({
                source: 'rss',
                message: st.error,
                details: failedFeed ? failedFeed.name : st.feedId,
              });
            }
          }
        }
        setFeedStatuses(statusMap);
        const nowIso = data.fetchedAt || new Date().toISOString();
        setLastUpdated(nowIso);
        lastUpdatedMsRef.current = Date.now();
        setFetchError(null);
      } catch (err) {
        if (controller.signal.aborted || requestSeq !== fetchSeqRef.current) {
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Errore di rete durante il caricamento dei feed RSS.';
        if (!silent || articlesRef.current.length === 0) {
          setFetchError(msg);
        }
        logAppError({
          source: 'network',
          message: msg,
        });
      } finally {
        if (requestSeq === fetchSeqRef.current) {
          setLoadingFeeds(false);
        }
      }
    },
    [enabledFeeds, processTagNotifications]
  );

  useEffect(() => {
    fetchAllFeeds(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabledFeedsSignature]);

  const fetchTelegramChannels = useCallback(
    async (forceRefresh = false) => {
      const activeChannels = telegramChannelsRef.current.filter((c) => c.enabled);
      if (activeChannels.length === 0) {
        setTelegramStatuses({});
        setLoadingTelegram(false);
        return;
      }

      setLoadingTelegram(true);
      const nextStatuses: Record<string, TelegramChannelStatus> = {};
      const postsMap: Record<string, Article[]> = {};
      const allIncoming: Article[] = [];
      let metaChanged = false;
      const metaUpdates = new Map<string, Partial<TelegramChannel>>();

      await Promise.all(
        activeChannels.map(async (ch) => {
          try {
            const res = await fetchTelegramChannel(ch.username, {
              forceRefresh,
              category: ch.category || 'Telegram',
            });
            nextStatuses[ch.id] = {
              channelId: ch.id,
              ok: true,
              count: res.articles.length,
              fetchedAt: res.fetchedAt,
            };
            postsMap[ch.id] = res.articles;
            allIncoming.push(...res.articles);
            if (
              (res.title && res.title !== ch.name) ||
              (res.avatarUrl && res.avatarUrl !== ch.avatarUrl) ||
              (res.description && res.description !== ch.description)
            ) {
              metaChanged = true;
              metaUpdates.set(ch.id, {
                name: res.title || ch.name,
                avatarUrl: res.avatarUrl || ch.avatarUrl,
                description: res.description || ch.description,
              });
            }
          } catch (err) {
            nextStatuses[ch.id] = {
              channelId: ch.id,
              ok: false,
              count: 0,
              error:
                err instanceof Error && err.message
                  ? err.message
                  : 'Canale non raggiungibile.',
            };
          }
        })
      );

      setTelegramStatuses((prev) => ({ ...prev, ...nextStatuses }));
      if (Object.keys(postsMap).length > 0) {
        const nextPosts = { ...telegramPostsRef.current, ...postsMap };
        telegramPostsRef.current = nextPosts;
        setTelegramPostsByChannel(nextPosts);
        saveTelegramPostsCache(nextPosts);
      }

      if (metaChanged) {
        setTelegramChannels((prev) => {
          const next = prev.map((ch) => {
            const patch = metaUpdates.get(ch.id);
            return patch ? { ...ch, ...patch } : ch;
          });
          saveTelegramChannels(next);
          return next;
        });
      }

      if (allIncoming.length > 0) {
        processTagNotifications(allIncoming);
      }
      setLoadingTelegram(false);
    },
    [processTagNotifications]
  );

  useEffect(() => {
    if (enabledTelegramChannels.length === 0) return;
    void fetchTelegramChannels(false);
  }, [enabledTelegramSignature]);

  const notifyAmazonPriceDrop = useCallback(
    (
      product: AmazonProduct,
      previousPrice: number,
      newPrice: number,
      hitTarget: boolean
    ) => {
      const percentDrop =
        previousPrice > 0
          ? Math.max(1, Math.round(((previousPrice - newPrice) / previousPrice) * 100))
          : 0;
      const formattedPrev = formatAmazonPrice(previousPrice, product.currency);
      const formattedCurr = formatAmazonPrice(newPrice, product.currency);
      const label = hitTarget
        ? `Obiettivo ${formattedCurr}`
        : `Ribasso -${percentDrop}%`;
      const nowIso = new Date().toISOString();

      const item: TagNotificationItem = {
        id: `amzdrop_${product.id}_${Date.now().toString(36)}`,
        articleKey: `amzdrop_${product.id}_${newPrice}`,
        matchedTags: [label],
        title: `${product.title} · ora ${formattedCurr} (prima ${formattedPrev})`,
        sourceName: 'Amazon',
        category: 'Prezzi',
        link: product.url,
        publishedAt: nowIso,
        receivedAt: nowIso,
        read: false,
        kind: 'amazon_price',
        amazonProductId: product.id,
      };

      setNotificationHistory((prev) => {
        const next = [item, ...prev].slice(0, 40);
        writeNotificationHistory(next);
        return next;
      });

      dispatchSystemPriceDropNotification({
        productId: product.id,
        productTitle: product.title,
        previousPrice,
        currentPrice: newPrice,
        formattedPrev,
        formattedCurr,
        percentDrop,
        hitTarget,
        linkUrl: product.url,
      });

      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setActiveToast({ item, extraCount: 0 });
      toastTimerRef.current = setTimeout(() => {
        setActiveToast(null);
      }, 9000);
    },
    []
  );

  const applyAmazonFetchResult = useCallback(
    (productId: string, result: AmazonFetchResult) => {
      const nowIso = result.fetchedAt || new Date().toISOString();
      let dropEvent: {
        product: AmazonProduct;
        prevPrice: number;
        newPrice: number;
        hitTarget: boolean;
      } | null = null;

      setAmazonProducts((prev) => {
        const next = prev.map((p) => {
          if (p.id !== productId) return p;
          const prevPrice = p.currentPrice;
          const newPrice = result.price;
          const updatedHistory =
            newPrice !== null
              ? appendPricePoint(p.priceHistory, newPrice, 'auto', nowIso)
              : p.priceHistory;

          const isDrop =
            prevPrice !== null && newPrice !== null && newPrice < prevPrice - 0.005;
          const hitTarget =
            p.targetPrice !== null &&
            newPrice !== null &&
            newPrice <= p.targetPrice &&
            (prevPrice === null || prevPrice > p.targetPrice);
          const shouldNotify =
            (hitTarget || (isDrop && p.notifyOnAnyDrop)) && newPrice !== null;

          const updated: AmazonProduct = {
            ...p,
            title: result.title || p.title,
            imageUrl: result.imageUrl || p.imageUrl,
            currency: result.currency || p.currency,
            currentPrice: newPrice !== null ? newPrice : p.currentPrice,
            listPrice: result.listPrice !== null ? result.listPrice : p.listPrice,
            availability: result.availability,
            hasUnreadDrop: shouldNotify ? true : p.hasUnreadDrop,
            priceHistory: updatedHistory,
            lastCheckedAt: nowIso,
            lastError:
              newPrice === null
                ? 'Prezzo momentaneamente non leggibile su questa pagina.'
                : null,
          };

          if (shouldNotify && newPrice !== null) {
            dropEvent = {
              product: updated,
              prevPrice: prevPrice ?? newPrice,
              newPrice,
              hitTarget,
            };
          }
          return updated;
        });
        saveAmazonProducts(next);
        return next;
      });

      if (dropEvent) {
        const ev = dropEvent as {
          product: AmazonProduct;
          prevPrice: number;
          newPrice: number;
          hitTarget: boolean;
        };
        notifyAmazonPriceDrop(ev.product, ev.prevPrice, ev.newPrice, ev.hitTarget);
      }

      setAmazonStatuses((prev) => ({
        ...prev,
        [productId]: { productId, checking: false, ok: true },
      }));
    },
    [notifyAmazonPriceDrop]
  );

  const refreshAmazonProduct = useCallback(
    async (
      productId: string,
      forceRefresh = true
    ): Promise<AmazonFetchResult | null> => {
      const target = amazonProductsRef.current.find((p) => p.id === productId);
      if (!target) return null;

      setAmazonStatuses((prev) => ({
        ...prev,
        [productId]: { productId, checking: true },
      }));

      try {
        const result = await fetchAmazonProduct(target.url, { forceRefresh });
        const nowIso = result.fetchedAt || new Date().toISOString();

        if (!result.ok) {
          setAmazonProducts((prev) => {
            const next = prev.map((p) =>
              p.id === productId
                ? {
                    ...p,
                    imageUrl: p.imageUrl || result.imageUrl || '',
                    lastCheckedAt: nowIso,
                    lastError: result.error || 'Controllo temporaneamente non riuscito.',
                  }
                : p
            );
            saveAmazonProducts(next);
            return next;
          });
          setAmazonStatuses((prev) => ({
            ...prev,
            [productId]: {
              productId,
              checking: false,
              ok: false,
              blocked: result.blocked,
              error: result.error,
            },
          }));
          return result;
        }

        applyAmazonFetchResult(productId, result);
        return result;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossibile controllare il prezzo Amazon.';
        setAmazonProducts((prev) => {
          const next = prev.map((p) =>
            p.id === productId
              ? { ...p, lastCheckedAt: new Date().toISOString(), lastError: msg }
              : p
          );
          saveAmazonProducts(next);
          return next;
        });
        setAmazonStatuses((prev) => ({
          ...prev,
          [productId]: { productId, checking: false, ok: false, error: msg },
        }));
        return null;
      }
    },
    [applyAmazonFetchResult]
  );

  const refreshAllAmazonProducts = useCallback(
    async (forceRefresh = true) => {
      const targets = amazonProductsRef.current.filter((p) => p.enabled);
      if (targets.length === 0) return;
      setCheckingAmazonAll(true);
      try {
        // Sequential checks with small spacing reduce bot challenges on Amazon
        for (const p of targets) {
          await refreshAmazonProduct(p.id, forceRefresh);
        }
      } finally {
        setCheckingAmazonAll(false);
      }
    },
    [refreshAmazonProduct]
  );

  // Automatic silent refresh every 5 or 10 minutes + resume check when returning to app
  useEffect(() => {
    const minutes = notificationSettings.autoRefreshMinutes;
    if (
      !minutes ||
      (enabledFeeds.length === 0 &&
        enabledTelegramChannels.length === 0 &&
        amazonProducts.length === 0)
    ) {
      return;
    }

    const intervalMs = minutes * 60 * 1000;
    const timer = window.setInterval(() => {
      void fetchAllFeeds(true, true);
      if (telegramChannelsRef.current.some((c) => c.enabled)) {
        void fetchTelegramChannels(true);
      }
      if (amazonProductsRef.current.some((p) => p.enabled)) {
        void refreshAllAmazonProducts(true);
      }
    }, intervalMs);

    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        lastUpdatedMsRef.current > 0 &&
        Date.now() - lastUpdatedMsRef.current >= intervalMs
      ) {
        void fetchAllFeeds(true, true);
        if (telegramChannelsRef.current.some((c) => c.enabled)) {
          void fetchTelegramChannels(true);
        }
        if (amazonProductsRef.current.some((p) => p.enabled)) {
          void refreshAllAmazonProducts(true);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    notificationSettings.autoRefreshMinutes,
    enabledFeeds.length,
    enabledTelegramChannels.length,
    amazonProducts.length,
    fetchAllFeeds,
    fetchTelegramChannels,
    refreshAllAmazonProducts,
  ]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Keep Android home screen widget updated without wiping cached items during cold-start loading
  useEffect(() => {
    if (articles.length > 0 || enabledFeeds.length === 0) {
      syncNativeWidget(articles, library.feeds);
      syncNativeWidgetTextSize(readWidgetTextSize());
    }
  }, [articles, enabledFeeds.length, library.feeds]);

  // Drain notifications & Amazon price updates discovered by Android background checker
  useEffect(() => {
    const drain = () => {
      const drained = drainNativeBackgroundEvents();
      if (!drained) return;

      if (drained.notifiedKeys.length > 0) {
        const merged = Array.from(
          new Set([...notifiedKeysRef.current, ...drained.notifiedKeys])
        ).slice(-350);
        notifiedKeysRef.current = merged;
        hasSeededKeysRef.current = merged.length > 0;
        writeNotifiedArticleKeys(merged);
      }

      if (drained.notifications.length > 0) {
        setNotificationHistory((prev) => {
          const existingIds = new Set(prev.map((n) => n.id));
          const fresh = drained.notifications.filter((n) => !existingIds.has(n.id));
          if (fresh.length === 0) return prev;
          const next = [...fresh.reverse(), ...prev].slice(0, 40);
          writeNotificationHistory(next);
          return next;
        });
      }

      if (drained.amazonUpdates.length > 0) {
        const updatesById = new Map<
          string,
          Array<{ price: number; recordedAt: string; isDrop: boolean }>
        >();
        for (const u of drained.amazonUpdates) {
          const list = updatesById.get(u.productId) ?? [];
          list.push(u);
          updatesById.set(u.productId, list);
        }
        setAmazonProducts((prev) => {
          let changed = false;
          const next = prev.map((p) => {
            const ups = updatesById.get(p.id);
            if (!ups || ups.length === 0) return p;
            changed = true;
            let history = p.priceHistory;
            let currentPrice = p.currentPrice;
            let lastCheckedAt = p.lastCheckedAt;
            let hasUnreadDrop = p.hasUnreadDrop;
            for (const u of ups) {
              history = appendPricePoint(history, u.price, 'auto', u.recordedAt);
              currentPrice = u.price;
              lastCheckedAt = u.recordedAt;
              if (u.isDrop) hasUnreadDrop = true;
            }
            return {
              ...p,
              priceHistory: history,
              currentPrice,
              lastCheckedAt,
              hasUnreadDrop,
            };
          });
          if (changed) {
            saveAmazonProducts(next);
            return next;
          }
          return prev;
        });
      }
    };

    drain();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        drain();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Keep Android battery-optimized background check config in sync with user settings & sources
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const bgInterval =
        notificationSettings.backgroundIntervalMinutes === 15 ||
        notificationSettings.backgroundIntervalMinutes === 60
          ? notificationSettings.backgroundIntervalMinutes
          : 30;
      syncNativeBackgroundConfig({
        backgroundEnabled: notificationSettings.backgroundEnabled !== false,
        backgroundIntervalMinutes: bgInterval,
        backgroundWifiOnly: notificationSettings.backgroundWifiOnly === true,
        respectBatterySaver: true,
        tagsEnabled: notificationSettings.enabled,
        telegramPushEnabled: notificationSettings.telegramPushEnabled !== false,
        tags: notificationSettings.tags,
        telegramGlobalTags: notificationSettings.telegramGlobalTags ?? [],
        feeds: enabledFeeds.slice(0, 20).map((f) => ({
          name: f.name,
          url: f.url,
          category: f.category || '',
        })),
        telegramChannels: enabledTelegramChannels.slice(0, 15).map((ch) => ({
          username: ch.username,
          name: ch.name,
          category: ch.category || 'Telegram',
          tags: ch.tags ?? [],
        })),
        amazonProducts: amazonProducts
          .filter((p) => p.enabled)
          .slice(0, 15)
          .map((p) => ({
            id: p.id,
            url: p.url,
            title: p.title,
            currency: p.currency,
            currentPrice: p.currentPrice,
            targetPrice: p.targetPrice,
            notifyOnAnyDrop: p.notifyOnAnyDrop,
          })),
        notifiedKeys: notifiedKeysRef.current.slice(-350),
      });
    }, 800);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    notificationSettings,
    enabledFeeds,
    enabledTelegramChannels,
    amazonProducts,
  ]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const f of enabledFeeds) {
      if (f.category) set.add(f.category);
    }
    return Array.from(set);
  }, [enabledFeeds]);

  // Clear stale filters if the user removes or pauses the currently filtered source/category
  useEffect(() => {
    if (selectedSourceId && !enabledFeeds.some((f) => f.id === selectedSourceId)) {
      setSelectedSourceId(null);
    }
  }, [enabledFeeds, selectedSourceId]);

  useEffect(() => {
    if (
      selectedCategory !== 'Tutti' &&
      !availableCategories.includes(selectedCategory)
    ) {
      setSelectedCategory('Tutti');
    }
  }, [availableCategories, selectedCategory]);

  const savedKeySet = useMemo(
    () => new Set(savedArticles.map((art) => art.articleKey)),
    [savedArticles]
  );

  const handleToggleSaveArticle = useCallback((article: Article) => {
    setSavedArticles((prev) => {
      const { next } = toggleSavedArticleList(prev, article);
      saveSavedArticles(next);
      return next;
    });
  }, []);

  const handleFilterSource = useCallback((id: string) => {
    setShowSavedOnly(false);
    setSelectedSourceId(id);
    setSelectedCategory('Tutti');
  }, []);

  const handleOpenFeedView = useCallback(() => {
    setShowSavedOnly(false);
    setActiveView('feed');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenTelegramView = useCallback(() => {
    setShowSavedOnly(false);
    setActiveView('telegram');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenAmazonView = useCallback(() => {
    setShowSavedOnly(false);
    setActiveView('amazon');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const handleSelectAmazonProduct = useCallback((productId: string | null) => {
    setOpenedAmazonProductId(productId);
    if (productId) {
      setAmazonProducts((prev) => {
        let changed = false;
        const next = prev.map((p) => {
          if (p.id === productId && p.hasUnreadDrop) {
            changed = true;
            return { ...p, hasUnreadDrop: false };
          }
          return p;
        });
        if (changed) {
          saveAmazonProducts(next);
          return next;
        }
        return prev;
      });
    }
  }, []);

  const handleAddAmazonProduct = useCallback((product: AmazonProduct) => {
    setAmazonProducts((prev) => {
      const next = [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 40);
      saveAmazonProducts(next);
      return next;
    });
  }, []);

  const handleUpdateAmazonProduct = useCallback(
    (productId: string, patch: Partial<AmazonProduct>) => {
      setAmazonProducts((prev) => {
        const next = prev.map((p) =>
          p.id === productId ? { ...p, ...patch } : p
        );
        saveAmazonProducts(next);
        return next;
      });
    },
    []
  );

  const handleRecordManualAmazonPrice = useCallback(
    (productId: string, price: number) => {
      const nowIso = new Date().toISOString();
      let dropEvent: {
        product: AmazonProduct;
        prevPrice: number;
        newPrice: number;
        hitTarget: boolean;
      } | null = null;

      setAmazonProducts((prev) => {
        const next = prev.map((p) => {
          if (p.id !== productId) return p;
          const prevPrice = p.currentPrice;
          const isDrop = prevPrice !== null && price < prevPrice - 0.005;
          const hitTarget =
            p.targetPrice !== null &&
            price <= p.targetPrice &&
            (prevPrice === null || prevPrice > p.targetPrice);
          const shouldNotify = hitTarget || (isDrop && p.notifyOnAnyDrop);
          const updated: AmazonProduct = {
            ...p,
            currentPrice: price,
            priceHistory: appendPricePoint(p.priceHistory, price, 'manual', nowIso),
            lastCheckedAt: nowIso,
            lastError: null,
            hasUnreadDrop: shouldNotify ? true : p.hasUnreadDrop,
          };
          if (shouldNotify) {
            dropEvent = {
              product: updated,
              prevPrice: prevPrice ?? price,
              newPrice: price,
              hitTarget,
            };
          }
          return updated;
        });
        saveAmazonProducts(next);
        return next;
      });

      if (dropEvent) {
        const ev = dropEvent as {
          product: AmazonProduct;
          prevPrice: number;
          newPrice: number;
          hitTarget: boolean;
        };
        notifyAmazonPriceDrop(ev.product, ev.prevPrice, ev.newPrice, ev.hitTarget);
      }
    },
    [notifyAmazonPriceDrop]
  );

  const handleDeleteAmazonPricePoint = useCallback(
    (productId: string, recordedAt: string) => {
      setAmazonProducts((prev) => {
        const next = prev.map((p) => {
          if (p.id !== productId) return p;
          const filtered = p.priceHistory.filter((pt) => pt.recordedAt !== recordedAt);
          if (filtered.length === 0) return p;
          const latest = filtered[filtered.length - 1].price;
          return { ...p, priceHistory: filtered, currentPrice: latest };
        });
        saveAmazonProducts(next);
        return next;
      });
    },
    []
  );

  const handleRemoveAmazonProduct = useCallback((productId: string) => {
    setAmazonProducts((prev) => {
      const next = prev.filter((p) => p.id !== productId);
      saveAmazonProducts(next);
      return next;
    });
    setAmazonStatuses((prev) => {
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
  }, []);

  const handleOpenSavedView = useCallback(() => {
    setSelectedSourceId(null);
    setSelectedCategory('Tutti');
    setShowSavedOnly(true);
    setActiveView('feed');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenAlertsView = useCallback(() => {
    setShowSavedOnly(false);
    setActiveView('alerts');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenSettingsView = useCallback(() => {
    setShowSavedOnly(false);
    setSettingsNav((prev) => ({ subView: 'main', nonce: prev.nonce + 1 }));
    setActiveView('settings');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenNotificationSettings = useCallback(() => {
    setShowSavedOnly(false);
    setSettingsNav((prev) => ({ subView: 'notifications', nonce: prev.nonce + 1 }));
    setActiveView('settings');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenSitesInSettings = useCallback(() => {
    setSettingsNav((prev) => ({ subView: 'sites', nonce: prev.nonce + 1 }));
    setActiveView('settings');
  }, []);

  const handleReadingComplete = useCallback(
    (art: Article, sec: number) => readingStats.recordSession(art, sec, 'drawer'),
    [readingStats.recordSession]
  );

  const handleArticleImageResolved = useCallback(
    (articleKey: string, imageUrl: string) => {
      if (!articleKey || !imageUrl) return;
      setArticles((prev) => {
        let changed = false;
        const next = prev.map((art) => {
          if (art.articleKey === articleKey && art.imageUrl !== imageUrl) {
            changed = true;
            return { ...art, imageUrl };
          }
          return art;
        });
        if (changed) {
          saveArchivedArticles(next);
          return next;
        }
        return prev;
      });
      setSavedArticles((prev) => {
        let changed = false;
        const next = prev.map((art) => {
          if (art.articleKey === articleKey && art.imageUrl !== imageUrl) {
            changed = true;
            return { ...art, imageUrl };
          }
          return art;
        });
        if (changed) {
          saveSavedArticles(next);
          return next;
        }
        return prev;
      });
      setReaderArticle((prev) =>
        prev && prev.articleKey === articleKey && prev.imageUrl !== imageUrl
          ? { ...prev, imageUrl }
          : prev
      );
    },
    []
  );

  const handleAddTelegramChannel = useCallback(
    (channel: TelegramChannel, initialPosts: Article[]) => {
      // Seed initial posts silently so adding a channel does not spam old notifications
      const seen = new Set(notifiedKeysRef.current);
      for (const p of initialPosts) {
        if (!seen.has(p.articleKey)) {
          seen.add(p.articleKey);
          notifiedKeysRef.current.push(p.articleKey);
        }
      }
      if (notifiedKeysRef.current.length > 350) {
        notifiedKeysRef.current = notifiedKeysRef.current.slice(-350);
      }
      writeNotifiedArticleKeys(notifiedKeysRef.current);
      hasSeededKeysRef.current = true;

      setTelegramChannels((prev) => {
        const next = [channel, ...prev.filter((c) => c.id !== channel.id)].slice(0, 25);
        saveTelegramChannels(next);
        return next;
      });
      const nextPosts = {
        ...telegramPostsRef.current,
        [channel.id]: initialPosts,
      };
      telegramPostsRef.current = nextPosts;
      setTelegramPostsByChannel(nextPosts);
      saveTelegramPostsCache(nextPosts);
      setTelegramStatuses((prev) => ({
        ...prev,
        [channel.id]: {
          channelId: channel.id,
          ok: true,
          count: initialPosts.length,
          fetchedAt: new Date().toISOString(),
        },
      }));
    },
    []
  );

  const handleUpdateTelegramChannel = useCallback(
    (channelId: string, patch: Partial<TelegramChannel>) => {
      const next = telegramChannelsRef.current.map((ch) =>
        ch.id === channelId ? { ...ch, ...patch } : ch
      );
      saveTelegramChannels(next);
      setTelegramChannels(next);
    },
    []
  );

  const handleRemoveTelegramChannel = useCallback((channelId: string) => {
    setTelegramChannels((prev) => {
      const next = prev.filter((ch) => ch.id !== channelId);
      saveTelegramChannels(next);
      return next;
    });
    const nextPosts = { ...telegramPostsRef.current };
    delete nextPosts[channelId];
    telegramPostsRef.current = nextPosts;
    setTelegramPostsByChannel(nextPosts);
    saveTelegramPostsCache(nextPosts);
    setTelegramStatuses((prev) => {
      const copy = { ...prev };
      delete copy[channelId];
      return copy;
    });
  }, []);

  const handleRefreshFeeds = useCallback(() => {
    void fetchAllFeeds(true);
  }, [fetchAllFeeds]);

  const pullToRefresh = usePullToRefresh({
    enabled:
      activeView === 'feed' &&
      !readerArticle &&
      enabledFeeds.length > 0,
    isRefreshing: loadingFeeds,
    onRefresh: handleRefreshFeeds,
  });

  const handleOpenReader = useCallback((article: Article) => {
    setReaderAutoSummarize(false);
    setReaderArticle(article);
  }, []);
  const handleSummarizeArticle = useCallback((article: Article) => {
    setReaderAutoSummarize(true);
    setReaderArticle(article);
  }, []);
  const handleCloseReader = useCallback(() => {
    setReaderArticle(null);
    setReaderAutoSummarize(false);
  }, []);

  const hasTopLevelBackTarget =
    activeView !== 'feed' ||
    showSavedOnly ||
    Boolean(selectedSourceId) ||
    selectedCategory !== 'Tutti' ||
    Boolean(searchQuery.trim());

  useBackHandler(hasTopLevelBackTarget, 10, () => {
    if (activeView === 'settings') {
      setActiveView('feed');
      return true;
    }
    if (activeView === 'telegram' || activeView === 'amazon' || activeView === 'alerts') {
      setActiveView('feed');
      return true;
    }
    if (showSavedOnly) {
      setShowSavedOnly(false);
      return true;
    }
    if (selectedSourceId) {
      setSelectedSourceId(null);
      return true;
    }
    if (selectedCategory !== 'Tutti') {
      setSelectedCategory('Tutti');
      return true;
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
      return true;
    }
    return false;
  });

  const [hasAnyBackHandler, setHasAnyBackHandler] = useState<boolean>(() =>
    hasRegisteredBackHandlers()
  );

  useEffect(() => {
    setHasAnyBackHandler(hasRegisteredBackHandlers());
    return subscribeBackHandlers(() => {
      setHasAnyBackHandler(hasRegisteredBackHandlers());
    });
  }, []);

  useBrowserBackNavigation(hasAnyBackHandler);

  const handleExportBackup = useCallback(
    () =>
      library.exportBackup({
        readingSessions: readingStats.sessions,
        trackingEnabled: readingStats.trackingEnabled,
      }),
    [library.exportBackup, readingStats.sessions, readingStats.trackingEnabled]
  );

  const handleImportBackupText = useCallback(
    (rawText: string) => {
      const res = library.importBackupFromText(rawText, readingStats.restoreStats);
      if (res.ok) {
        setNotificationSettings(readNotificationSettings());
        setSavedArticles(loadSavedArticles());
        setTelegramChannels(loadTelegramChannels());
        setAmazonProducts(loadAmazonProducts());
      }
      return res;
    },
    [library.importBackupFromText, readingStats.restoreStats]
  );

  const handleUpdateNotificationSettings = useCallback((next: NotificationSettings) => {
    setNotificationSettings(next);
    writeNotificationSettings(next);
    // When adding tags for the first time, mark currently visible articles as seen so only future ones notify
    if (
      (next.tags.length > 0 || (next.telegramGlobalTags ?? []).length > 0) &&
      !hasSeededKeysRef.current
    ) {
      hasSeededKeysRef.current = true;
      const seeded = Array.from(
        new Set([
          ...articlesRef.current.map((a) => a.articleKey),
          ...Object.values(telegramPostsRef.current)
            .flat()
            .map((a) => a.articleKey),
        ])
      ).slice(-350);
      notifiedKeysRef.current = seeded;
      writeNotifiedArticleKeys(seeded);
    }
  }, []);

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotificationHistory((prev) => {
      const next = prev.map((n) => (n.read ? n : { ...n, read: true }));
      writeNotificationHistory(next);
      return next;
    });
  }, []);

  const handleClearNotificationHistory = useCallback(() => {
    setNotificationHistory([]);
    writeNotificationHistory([]);
  }, []);

  const handleClearArchive = useCallback(() => {
    clearArchivedArticles();
    setArticles([]);
    setVisibleCount(INFINITE_PAGE_SIZE);
    setLastUpdated(null);
    lastUpdatedMsRef.current = 0;
  }, []);

  const handleOpenNotificationItem = useCallback((item: TagNotificationItem) => {
    setNotificationHistory((prev) => {
      const next = prev.map((n) => (n.id === item.id ? { ...n, read: true } : n));
      writeNotificationHistory(next);
      return next;
    });
    setActiveToast(null);

    if (item.kind === 'amazon_price' && item.amazonProductId) {
      setActiveView('amazon');
      handleSelectAmazonProduct(item.amazonProductId);
      return;
    }

    const existing =
      articlesRef.current.find((a) => a.articleKey === item.articleKey) ||
      Object.values(telegramPostsRef.current)
        .flat()
        .find((a) => a.articleKey === item.articleKey);
    if (existing) {
      setReaderArticle(existing);
      return;
    }

    setReaderArticle({
      id: item.articleKey,
      articleKey: item.articleKey,
      feedId: '',
      title: item.title,
      link: item.link,
      sourceName: item.sourceName,
      sourceUrl: item.link,
      faviconUrl: '',
      category: item.category,
      author: '',
      publishedAt: item.publishedAt,
      excerpt: '',
      paragraphs: [],
      imageUrl: '',
      readMinutes: 2,
    });
  }, []);

  const tagNotificationHistory = useMemo(
    () => notificationHistory.filter((n) => n.kind !== 'amazon_price'),
    [notificationHistory]
  );

  const unreadNotificationsCount = useMemo(
    () => tagNotificationHistory.filter((n) => !n.read).length,
    [tagNotificationHistory]
  );

  const unreadAmazonDropsCount = useMemo(
    () => amazonProducts.filter((p) => p.hasUnreadDrop).length,
    [amazonProducts]
  );

  const filteredArticles = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    const baseList: Article[] = showSavedOnly ? savedArticles : articles;
    if (!showSavedOnly && selectedCategory === 'Tutti' && !selectedSourceId && !queryLower) {
      return baseList;
    }
    return baseList.filter((art) => {
      if (!showSavedOnly && selectedCategory !== 'Tutti' && art.category !== selectedCategory) {
        return false;
      }
      if (!showSavedOnly && selectedSourceId && art.feedId !== selectedSourceId) {
        return false;
      }
      if (queryLower) {
        const hay = `${art.title} ${art.excerpt} ${art.sourceName} ${art.category}`.toLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });
  }, [articles, savedArticles, showSavedOnly, selectedCategory, selectedSourceId, searchQuery]);

  // Reset pagination chunk only when user changes filters or search query (never on auto-refresh)
  useEffect(() => {
    setVisibleCount(INFINITE_PAGE_SIZE);
  }, [showSavedOnly, selectedCategory, selectedSourceId, searchQuery]);

  const visibleArticles = useMemo(
    () => filteredArticles.slice(0, visibleCount),
    [filteredArticles, visibleCount]
  );
  const hasMoreArticles = visibleCount < filteredArticles.length;

  // Infinite scroll IntersectionObserver
  useEffect(() => {
    if (activeView !== 'feed' || !hasMoreArticles) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) =>
            Math.min(prev + INFINITE_PAGE_SIZE, filteredArticles.length)
          );
        }
      },
      { rootMargin: '420px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [activeView, hasMoreArticles, filteredArticles.length, visibleCount]);

  // Persistent background queue fetching OpenGraph/article cover images for visible articles lacking one in RSS
  const ogDoneRef = useRef<Set<string>>(new Set());
  const ogInFlightRef = useRef<Set<string>>(new Set());
  const ogQueueRef = useRef<Array<{ articleKey: string; link: string }>>([]);
  const ogWorkersRef = useRef(0);
  const ogMountedRef = useRef(true);

  useEffect(() => {
    ogMountedRef.current = true;
    return () => {
      ogMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (activeView !== 'feed' || visibleArticles.length === 0) return;

    for (const art of visibleArticles) {
      if (art.imageUrl || !art.link || isTelegramPostUrl(art.link)) continue;
      if (ogDoneRef.current.has(art.articleKey) || ogInFlightRef.current.has(art.articleKey)) {
        continue;
      }
      if (ogQueueRef.current.length >= 48) break;
      ogInFlightRef.current.add(art.articleKey);
      ogQueueRef.current.push({ articleKey: art.articleKey, link: art.link });
    }

    const drainNext = async () => {
      ogWorkersRef.current += 1;
      try {
        while (ogMountedRef.current && ogQueueRef.current.length > 0) {
          const item = ogQueueRef.current.shift();
          if (!item) break;
          try {
            const found = await fetchArticleOgImage(item.link);
            ogDoneRef.current.add(item.articleKey);
            if (ogMountedRef.current && found) {
              handleArticleImageResolved(item.articleKey, found);
            }
          } catch {
            ogDoneRef.current.add(item.articleKey);
          } finally {
            ogInFlightRef.current.delete(item.articleKey);
          }
        }
      } finally {
        ogWorkersRef.current = Math.max(0, ogWorkersRef.current - 1);
      }
    };

    const maxConcurrency = 3;
    while (ogWorkersRef.current < maxConcurrency && ogQueueRef.current.length > 0) {
      void drainNext();
    }
  }, [activeView, visibleArticles, handleArticleImageResolved]);

  const todayFormatted = useMemo(() => {
    const raw = new Intl.DateTimeFormat('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date());
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, []);

  const selectedSourceObj = selectedSourceId
    ? library.feeds.find((f) => f.id === selectedSourceId) || null
    : null;

  // Proposed sites block: 2 cards at the bottom with dismiss-for-new-suggestion, undo & "Mostra altri" toggle
  const proposedSitesBlock = (recommendedProposals.length > 0 ||
    library.dismissedSiteIds.length > 0) && (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
            Siti proposti
          </h2>
          <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
            Tocca un sito per aggiungerlo oppure × per sostituirlo con uno nuovo.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {library.dismissedSiteIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                library.resetDismissedSites();
                setLastDismissedSite(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-royal dark:hover:text-pal-mist transition-colors whitespace-nowrap"
              title="Mostra di nuovo i siti scartati"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ripristina ({library.dismissedSiteIds.length})</span>
            </button>
          )}
          {recommendedProposals.length > 2 && (
            <button
              type="button"
              onClick={() => setShowAllSuggested((prev) => !prev)}
              className="text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline whitespace-nowrap"
            >
              {showAllSuggested
                ? 'Mostra meno'
                : `Mostra altri (${recommendedProposals.length - 2})`}
            </button>
          )}
        </div>
      </div>

      {lastDismissedSite && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 px-3.5 py-2 text-xs text-pal-muted dark:text-pal-lilac"
        >
          <span className="truncate">
            «{lastDismissedSite.name}» rimosso dai consigli.
          </span>
          <button
            type="button"
            onClick={() => {
              library.undismissSuggestedSite(lastDismissedSite.id);
              setLastDismissedSite(null);
            }}
            className="font-semibold text-pal-royal dark:text-pal-lilac hover:underline whitespace-nowrap shrink-0"
          >
            Annulla
          </button>
        </div>
      )}

      {recommendedProposals.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {visibleProposals.map((rec, idx) => (
            <div
              key={rec.site.id}
              className={`flex items-center justify-between gap-2 p-2.5 pl-3.5 rounded-2xl border transition-colors ${getSwatchByIndex(idx).cardClass}`}
            >
              <button
                type="button"
                onClick={() =>
                  library.requestAddFeed({
                    name: rec.site.name,
                    url: rec.site.url,
                    siteUrl: rec.site.siteUrl,
                    category: rec.site.category,
                    faviconUrl: rec.site.faviconUrl,
                  })
                }
                className="flex items-center gap-3 min-w-0 flex-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac rounded-xl"
              >
                <SourceFavicon
                  src={rec.site.faviconUrl}
                  name={rec.site.name}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                    {rec.site.name}
                  </p>
                  <p className="text-xs text-pal-muted dark:text-pal-lilac truncate">
                    {rec.basedOnReading ? rec.reason : rec.site.category}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    library.requestAddFeed({
                      name: rec.site.name,
                      url: rec.site.url,
                      siteUrl: rec.site.siteUrl,
                      category: rec.site.category,
                      faviconUrl: rec.site.faviconUrl,
                    })
                  }
                  aria-label={`Aggiungi ${rec.site.name}`}
                  title={`Aggiungi ${rec.site.name}`}
                  className="inline-flex items-center justify-center h-9 w-9 rounded-xl text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/40 dark:hover:bg-pal-royal/50 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    library.dismissSuggestedSite(rec.site.id);
                    setLastDismissedSite({
                      id: rec.site.id,
                      name: rec.site.name,
                    });
                  }}
                  aria-label={`Rimuovi ${rec.site.name} dai siti proposti e proponi un altro sito`}
                  title="Non mi piace · proponi un altro"
                  className="inline-flex items-center justify-center h-9 w-9 rounded-xl text-pal-muted dark:text-pal-lilac/80 hover:text-pal-deep hover:bg-pal-lilac/40 dark:hover:bg-pal-royal/50 dark:hover:text-pal-mist transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            Hai già aggiunto o scartato tutti i siti del catalogo consigliato.
          </p>
          <button
            type="button"
            onClick={() => {
              library.resetDismissedSites();
              setLastDismissedSite(null);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Ripristina siti proposti</span>
          </button>
        </div>
      )}
    </div>
  );

  const isDrawerStyle = library.designStyle === 'drawer';
  const isMinimal = true;

  useEffect(() => {
    if (!isDrawerStyle && drawerOpen) {
      setDrawerOpen(false);
    }
  }, [isDrawerStyle, drawerOpen]);

  const drawerTopTitle =
    activeView === 'feed'
      ? showSavedOnly
        ? 'Salvati'
        : APP_NAME
      : activeView === 'telegram'
        ? 'Telegram'
        : activeView === 'amazon'
          ? 'Amazon'
          : activeView === 'alerts'
            ? 'Avvisi'
            : 'Impostazioni';

  const hasDrawerBadge =
    unreadNotificationsCount > 0 || unreadAmazonDropsCount > 0;

  const canRefreshActiveView =
    (activeView === 'feed' && enabledFeeds.length > 0 && !loadingFeeds) ||
    (activeView === 'telegram' &&
      enabledTelegramChannels.length > 0 &&
      !loadingTelegram) ||
    (activeView === 'amazon' &&
      amazonProducts.length > 0 &&
      !checkingAmazonAll);

  const isRefreshingActiveView =
    (activeView === 'feed' && loadingFeeds) ||
    (activeView === 'telegram' && loadingTelegram) ||
    (activeView === 'amazon' && checkingAmazonAll);

  const handleRefreshActiveView = () => {
    if (activeView === 'feed') {
      handleRefreshFeeds();
    } else if (activeView === 'telegram') {
      void fetchTelegramChannels(true);
    } else if (activeView === 'amazon') {
      void refreshAllAmazonProducts(true);
    }
  };

  return (
    <div
      className={`min-h-dvh bg-pal-mist dark:bg-pal-dark-bg text-pal-deep dark:text-pal-mist safe-px ${
        isDrawerStyle ? 'drawer-main-pb' : 'safe-main-pb'
      }`}
    >
      {isDrawerStyle ? (
        /* Sticky Top Bar with Hamburger Menu (Menù a panino mode) */
        <header className="sticky top-0 z-40 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md safe-pt">
          <div className="max-w-[1360px] mx-auto h-14 px-2.5 sm:px-5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Apri menù di navigazione"
                aria-expanded={drawerOpen}
                className="relative inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-white/[0.07] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
              >
                <Menu className="w-5 h-5" />
                {hasDrawerBadge && (
                  <span
                    aria-label="Nuove notifiche disponibili"
                    className={`absolute top-2.5 right-2.5 h-2 w-2 rounded-full ring-2 ring-pal-mist dark:ring-pal-dark-bg ${
                      unreadAmazonDropsCount > 0 && unreadNotificationsCount === 0
                        ? 'bg-emerald-600'
                        : 'bg-pal-royal dark:bg-pal-amethyst'
                    }`}
                  />
                )}
              </button>

              <button
                type="button"
                onClick={handleOpenFeedView}
                className="flex items-center gap-2.5 min-w-0 rounded-xl px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
              >
                <img
                  src={APP_ICON_URL}
                  alt={APP_NAME}
                  width={28}
                  height={28}
                  className="h-7 w-7 rounded-lg shadow-xs shrink-0 select-none"
                />
                <span className="font-editorial text-lg font-semibold tracking-tight text-pal-deep dark:text-pal-mist truncate">
                  {drawerTopTitle}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {activeView !== 'settings' && (
                <button
                  type="button"
                  onClick={handleRefreshActiveView}
                  disabled={!canRefreshActiveView && !isRefreshingActiveView}
                  aria-label="Aggiorna"
                  title="Aggiorna"
                  className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-white/[0.07] disabled:opacity-45 transition-colors"
                >
                  <RefreshCw
                    className={`w-[18px] h-[18px] ${
                      isRefreshingActiveView ? 'animate-spin' : ''
                    }`}
                  />
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  library.setTheme(
                    library.resolvedTheme === 'dark' ? 'light' : 'dark'
                  )
                }
                aria-label={
                  library.resolvedTheme === 'dark'
                    ? 'Passa al tema chiaro'
                    : 'Passa al tema scuro'
                }
                title={
                  library.resolvedTheme === 'dark' ? 'Tema chiaro' : 'Tema scuro'
                }
                className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-white/[0.07] transition-colors"
              >
                {library.resolvedTheme === 'dark' ? (
                  <Sun className="w-[18px] h-[18px]" />
                ) : (
                  <Moon className="w-[18px] h-[18px]" />
                )}
              </button>
            </div>
          </div>
          <div className="h-1.5 w-full pastel-ribbon" aria-hidden="true" />
        </header>
      ) : (
        /* Signature 5-Color Ribbon (1px hairline in minimal mode) with top safe-area inset */
        <div
          className="sticky top-0 z-40 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md safe-pt"
          aria-hidden="true"
        >
          <div className="h-1.5 w-full pastel-ribbon" />
        </div>
      )}

      {/* Tablet Left Navigation Rail (md+) — hidden in Menù a panino mode */}
      <aside
        aria-label="Navigazione tablet"
        className={`${
          isDrawerStyle ? 'hidden' : 'hidden md:flex md:flex-col'
        } fixed inset-y-0 left-0 z-30 w-[84px] lg:w-[228px] bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md border-r border-pal-lilac/65 dark:border-pal-amethyst/25 safe-pt safe-pb safe-pl`}
      >
        <div className="flex flex-col h-full pt-7 pb-4 px-3 lg:px-4 gap-5">
          {/* Brand mark */}
          <button
            type="button"
            onClick={handleOpenFeedView}
            className="flex items-center justify-center lg:justify-start gap-3 px-1 lg:px-2 py-1 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
            aria-label={APP_NAME}
          >
            <img
              src={APP_ICON_URL}
              alt={APP_NAME}
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl shadow-xs shrink-0 select-none"
            />
            <span className="hidden lg:block font-editorial text-xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist truncate">
              {APP_NAME}
            </span>
          </button>

          {/* Primary destinations */}
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleOpenFeedView}
              aria-current={activeView === 'feed' && !showSavedOnly ? 'page' : undefined}
              title="Feed"
              className={`relative flex items-center justify-center lg:justify-start gap-3 min-h-[48px] px-3 rounded-xl text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                activeView === 'feed' && !showSavedOnly
                  ? isMinimal
                    ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                    : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/45 dark:bg-pal-royal/55'
                  : 'font-medium text-pal-muted dark:text-pal-lilac/80 hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/30'
              }`}
            >
              {isMinimal && activeView === 'feed' && !showSavedOnly && (
                <span
                  aria-hidden="true"
                  className="hidden lg:block absolute left-1 h-1.5 w-1.5 rounded-full bg-pal-royal dark:bg-pal-amethyst"
                />
              )}
              <Compass className="w-5 h-5 shrink-0" />
              <span className="hidden lg:inline">Feed</span>
            </button>

            <button
              type="button"
              onClick={handleOpenTelegramView}
              aria-current={activeView === 'telegram' ? 'page' : undefined}
              title="Telegram"
              className={`relative flex items-center justify-center lg:justify-between gap-3 min-h-[48px] px-3 rounded-xl text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                activeView === 'telegram'
                  ? isMinimal
                    ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                    : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/45 dark:bg-pal-royal/55'
                  : 'font-medium text-pal-muted dark:text-pal-lilac/80 hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/30'
              }`}
            >
              {isMinimal && activeView === 'telegram' && (
                <span
                  aria-hidden="true"
                  className="hidden lg:block absolute left-1 h-1.5 w-1.5 rounded-full bg-pal-royal dark:bg-pal-amethyst"
                />
              )}
              <span className="flex items-center gap-3">
                <Send className="w-5 h-5 shrink-0" />
                <span className="hidden lg:inline">Telegram</span>
              </span>
              {enabledTelegramChannels.length > 0 && (
                <span className="hidden lg:inline font-mono tabular-nums text-xs opacity-75">
                  {enabledTelegramChannels.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenAmazonView}
              aria-current={activeView === 'amazon' ? 'page' : undefined}
              title="Amazon"
              className={`relative flex items-center justify-center lg:justify-between gap-3 min-h-[48px] px-3 rounded-xl text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                activeView === 'amazon'
                  ? isMinimal
                    ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                    : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/45 dark:bg-pal-royal/55'
                  : 'font-medium text-pal-muted dark:text-pal-lilac/80 hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/30'
              }`}
            >
              {isMinimal && activeView === 'amazon' && (
                <span
                  aria-hidden="true"
                  className="hidden lg:block absolute left-1 h-1.5 w-1.5 rounded-full bg-pal-royal dark:bg-pal-amethyst"
                />
              )}
              <span className="flex items-center gap-3">
                <div className="relative shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                  {unreadAmazonDropsCount > 0 && (
                    <span
                      aria-label={`${unreadAmazonDropsCount} prezzi in calo`}
                      className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-2 ring-pal-mist dark:ring-pal-dark-bg"
                    />
                  )}
                </div>
                <span className="hidden lg:inline">Amazon</span>
              </span>
              {amazonProducts.length > 0 && (
                <span className="hidden lg:inline font-mono tabular-nums text-xs opacity-75">
                  {amazonProducts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenSavedView}
              aria-current={activeView === 'feed' && showSavedOnly ? 'page' : undefined}
              title="Articoli salvati"
              className={`relative flex items-center justify-center lg:justify-between gap-3 min-h-[48px] px-3 rounded-xl text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                activeView === 'feed' && showSavedOnly
                  ? isMinimal
                    ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                    : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/45 dark:bg-pal-royal/55'
                  : 'font-medium text-pal-muted dark:text-pal-lilac/80 hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/30'
              }`}
            >
              {isMinimal && activeView === 'feed' && showSavedOnly && (
                <span
                  aria-hidden="true"
                  className="hidden lg:block absolute left-1 h-1.5 w-1.5 rounded-full bg-pal-royal dark:bg-pal-amethyst"
                />
              )}
              <span className="flex items-center gap-3">
                <Bookmark
                  className={`w-5 h-5 shrink-0 ${
                    activeView === 'feed' && showSavedOnly ? 'fill-current' : ''
                  }`}
                />
                <span className="hidden lg:inline">Salvati</span>
              </span>
              {savedArticles.length > 0 && (
                <span className="hidden lg:inline font-mono tabular-nums text-xs opacity-75">
                  {savedArticles.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenAlertsView}
              aria-current={activeView === 'alerts' ? 'page' : undefined}
              title="Avvisi"
              className={`relative flex items-center justify-center lg:justify-between gap-3 min-h-[48px] px-3 rounded-xl text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                activeView === 'alerts'
                  ? isMinimal
                    ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                    : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/45 dark:bg-pal-royal/55'
                  : 'font-medium text-pal-muted dark:text-pal-lilac/80 hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/30'
              }`}
            >
              {isMinimal && activeView === 'alerts' && (
                <span
                  aria-hidden="true"
                  className="hidden lg:block absolute left-1 h-1.5 w-1.5 rounded-full bg-pal-royal dark:bg-pal-amethyst"
                />
              )}
              <span className="flex items-center gap-3">
                <div className="relative shrink-0">
                  <Bell
                    className={`w-5 h-5 ${activeView === 'alerts' ? 'fill-current' : ''}`}
                  />
                  {unreadNotificationsCount > 0 && (
                    <span
                      aria-label={`${unreadNotificationsCount} nuovi avvisi`}
                      className="lg:hidden absolute -top-1 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg text-[9.5px] font-bold leading-none flex items-center justify-center ring-2 ring-pal-mist dark:ring-pal-dark-bg"
                    >
                      {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                    </span>
                  )}
                </div>
                <span className="hidden lg:inline">Avvisi</span>
              </span>
              {unreadNotificationsCount > 0 && (
                <span className="hidden lg:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg font-mono tabular-nums text-[10.5px] font-bold leading-none">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenSettingsView}
              aria-current={activeView === 'settings' ? 'page' : undefined}
              title="Impostazioni"
              className={`relative flex items-center justify-center lg:justify-start gap-3 min-h-[48px] px-3 rounded-xl text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                activeView === 'settings'
                  ? isMinimal
                    ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                    : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/45 dark:bg-pal-royal/55'
                  : 'font-medium text-pal-muted dark:text-pal-lilac/80 hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/30'
              }`}
            >
              {isMinimal && activeView === 'settings' && (
                <span
                  aria-hidden="true"
                  className="hidden lg:block absolute left-1 h-1.5 w-1.5 rounded-full bg-pal-royal dark:bg-pal-amethyst"
                />
              )}
              <SlidersHorizontal className="w-5 h-5 shrink-0" />
              <span className="hidden lg:inline">Impostazioni</span>
            </button>
          </div>

          {/* Bottom utilities */}
          <div className="mt-auto pt-3 border-t border-pal-lilac/55 dark:border-pal-amethyst/20 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() =>
                library.setTheme(
                  library.resolvedTheme === 'dark' ? 'light' : 'dark'
                )
              }
              aria-label={
                library.resolvedTheme === 'dark'
                  ? 'Passa al tema chiaro'
                  : 'Passa al tema scuro'
              }
              title={
                library.resolvedTheme === 'dark' ? 'Tema chiaro' : 'Tema scuro'
              }
              className="flex items-center justify-center lg:justify-start gap-3 min-h-[44px] px-3 rounded-xl text-sm font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-royal/30 transition-colors whitespace-nowrap"
            >
              {library.resolvedTheme === 'dark' ? (
                <Sun className="w-5 h-5 shrink-0" />
              ) : (
                <Moon className="w-5 h-5 shrink-0" />
              )}
              <span className="hidden lg:inline">
                {library.resolvedTheme === 'dark' ? 'Tema chiaro' : 'Tema scuro'}
              </span>
            </button>
          </div>
        </div>
      </aside>

      <main className={isDrawerStyle ? '' : 'md:pl-[84px] lg:pl-[228px]'}>
        <div className={`max-w-[1360px] mx-auto px-4 sm:px-6 md:px-7 lg:px-9 ${isDrawerStyle ? 'pt-4 sm:pt-6' : 'pt-5 sm:pt-7'}`}>
        {/* Non-blocking In-App Tag Notification Banner */}
        {activeToast && (
          <div
            role="status"
            className="mb-4 rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-royal/40 dark:border-pal-lilac/40 shadow-md p-3.5 flex items-start gap-3"
          >
            <div className="h-9 w-9 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/25 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <button
              type="button"
              onClick={() => handleOpenNotificationItem(activeToast.item)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="text-[11px] font-semibold text-pal-royal dark:text-pal-lilac truncate">
                {activeToast.item.matchedTags.map((t) => `#${t}`).join(' · ')}
                {activeToast.extraCount > 0
                  ? ` · +${activeToast.extraCount} altri`
                  : ''}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                {activeToast.item.title}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveToast(null)}
              aria-label="Chiudi notifica"
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeView === 'feed' && (
          <div className="max-w-3xl mx-auto md:max-w-none">
            {/* Pull-to-refresh indicator */}
            <div
              aria-live="polite"
              style={{
                height: `${pullToRefresh.pullDistance}px`,
                opacity: pullToRefresh.pullDistance > 6 ? Math.min(1, pullToRefresh.progress * 1.15) : 0,
                transition: pullToRefresh.isPulling
                  ? 'none'
                  : 'height 220ms ease, opacity 180ms ease',
              }}
              className="overflow-hidden flex items-center justify-center pointer-events-none select-none"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/35 shadow-xs text-xs font-semibold text-pal-royal dark:text-pal-lilac">
                <RefreshCw
                  style={
                    loadingFeeds && pullToRefresh.pullDistance > 0
                      ? undefined
                      : { transform: `rotate(${Math.round(pullToRefresh.progress * 270)}deg)` }
                  }
                  className={`w-3.5 h-3.5 ${
                    loadingFeeds && pullToRefresh.pullDistance > 0 ? 'animate-spin' : ''
                  }`}
                />
                <span>
                  {loadingFeeds && pullToRefresh.pullDistance > 0
                    ? 'Aggiornamento…'
                    : pullToRefresh.isTriggered
                      ? 'Rilascia per aggiornare'
                      : 'Trascina per aggiornare'}
                </span>
              </div>
            </div>

            {/* Main Discover RSS Feed Stream */}
            <div className="min-w-0 space-y-5">
              {/* Utility Bar */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {!isDrawerStyle && (
                    <img
                      src={APP_ICON_URL}
                      alt={APP_NAME}
                      width={46}
                      height={46}
                      className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none md:hidden"
                    />
                  )}
                  <div className="min-w-0">
                    {!(isDrawerStyle && showSavedOnly) && (
                      <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac truncate">
                        {todayFormatted}
                        <span aria-hidden="true" className="mx-2">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {enabledFeeds.length}{' '}
                          {enabledFeeds.length === 1 ? 'sito attivo' : 'siti attivi'}
                        </span>
                        {notificationSettings.autoRefreshMinutes > 0 && (
                          <>
                            <span aria-hidden="true" className="mx-2">
                              ·
                            </span>
                            <span>
                              {
                                AUTO_REFRESH_OPTIONS.find(
                                  (o) => o.id === notificationSettings.autoRefreshMinutes
                                )?.shortLabel
                              }
                            </span>
                          </>
                        )}
                        {lastUpdated && (
                          <>
                            <span aria-hidden="true" className="mx-2">
                              ·
                            </span>
                            <span>Aggiornato {formatRelativeTimeIt(lastUpdated)}</span>
                          </>
                        )}
                      </p>
                    )}
                    <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist truncate">
                      {showSavedOnly
                        ? 'Articoli salvati'
                        : selectedSourceObj
                          ? selectedSourceObj.name
                          : APP_NAME}
                    </h1>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-52 md:w-64">
                    <Search
                      className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cerca nei titoli…"
                      aria-label="Cerca tra gli articoli"
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                    />
                  </div>

                  {!isDrawerStyle && (
                    <>
                      <button
                        type="button"
                        onClick={handleRefreshFeeds}
                        disabled={loadingFeeds || enabledFeeds.length === 0}
                        aria-label="Aggiorna feed RSS"
                        title="Aggiorna feed"
                        className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${loadingFeeds ? 'animate-spin' : ''}`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          library.setTheme(
                            library.resolvedTheme === 'dark' ? 'light' : 'dark'
                          )
                        }
                        aria-label={
                          library.resolvedTheme === 'dark'
                            ? 'Passa al tema chiaro'
                            : 'Passa al tema scuro'
                        }
                        title={
                          library.resolvedTheme === 'dark'
                            ? 'Tema chiaro'
                            : 'Tema scuro'
                        }
                        className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 transition-colors"
                      >
                        {library.resolvedTheme === 'dark' ? (
                          <Sun className="w-4 h-4" />
                        ) : (
                          <Moon className="w-4 h-4" />
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Category Filter Row + Salvati shortcut (on phones in drawer mode Salvati lives inside the drawer) */}
              <div
                className={`${
                  isDrawerStyle && showSavedOnly ? 'hidden md:flex' : 'flex'
                } items-center overflow-x-auto no-scrollbar ${
                  isMinimal
                    ? 'gap-5 border-b border-black/[0.08] dark:border-white/[0.09]'
                    : 'gap-2'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowSavedOnly(false);
                    setSelectedCategory('Tutti');
                    setSelectedSourceId(null);
                  }}
                  className={
                    isMinimal
                      ? `pb-2.5 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          !showSavedOnly && selectedCategory === 'Tutti' && !selectedSourceId
                            ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                            : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                        }`
                      : `px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          !showSavedOnly && selectedCategory === 'Tutti' && !selectedSourceId
                            ? getSwatchForCategory('Tutti').activeTabClass
                            : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                        }`
                  }
                >
                  Tutti
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowSavedOnly(true);
                    setSelectedCategory('Tutti');
                    setSelectedSourceId(null);
                  }}
                  className={
                    isMinimal
                      ? `${isDrawerStyle ? 'hidden md:inline-flex' : 'inline-flex'} items-center gap-1.5 pb-2.5 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          showSavedOnly
                            ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                            : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                        }`
                      : `${isDrawerStyle ? 'hidden md:inline-flex' : 'inline-flex'} items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          showSavedOnly
                            ? 'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst'
                            : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                        }`
                  }
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${showSavedOnly ? 'fill-current' : ''}`}
                  />
                  <span>Salvati</span>
                  {savedArticles.length > 0 && (
                    <span className="font-mono tabular-nums opacity-85">
                      {savedArticles.length}
                    </span>
                  )}
                </button>

                {availableCategories.map((cat) => {
                  const active =
                    !showSavedOnly && selectedCategory === cat && !selectedSourceId;
                  const swatch = getSwatchForCategory(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setShowSavedOnly(false);
                        setSelectedCategory(cat);
                        setSelectedSourceId(null);
                      }}
                      className={
                        isMinimal
                          ? `pb-2.5 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                                : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                            }`
                          : `px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? swatch.activeTabClass
                                : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                            }`
                      }
                    >
                      {cat}
                    </button>
                  );
                })}

                {selectedSourceObj && !showSavedOnly && (
                  <button
                    type="button"
                    onClick={() => setSelectedSourceId(null)}
                    className={
                      isMinimal
                        ? 'inline-flex items-center gap-1 pb-2.5 -mb-px border-b-2 border-pal-royal dark:border-pal-amethyst text-xs font-semibold text-pal-royal dark:text-pal-amethyst whitespace-nowrap shrink-0'
                        : 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0'
                    }
                  >
                    <span>{selectedSourceObj.name}</span>
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Fetch Error */}
              {fetchError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 p-4 flex items-center justify-between gap-4"
                >
                  <p className="text-sm text-pal-deep dark:text-pal-mist">
                    {fetchError}
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchAllFeeds(true)}
                    className="px-3.5 py-1.5 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Riprova
                  </button>
                </div>
              )}

              {/* Loading Skeletons or Article Stream */}
              {loadingFeeds && articles.length === 0 ? (
                <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-5 xl:grid-cols-3">
                  {[0, 1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className={`rounded-2xl border overflow-hidden animate-pulse ${
                        n === 0
                          ? 'md:col-span-2 xl:col-span-3 md:grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]'
                          : ''
                      } ${getSwatchByIndex(n).cardClass}`}
                    >
                      <div
                        className={`bg-pal-lilac/35 dark:bg-pal-deep ${
                          n === 0
                            ? 'aspect-[16/9] md:aspect-auto md:min-h-[270px]'
                            : 'aspect-[16/9] md:aspect-[16/10]'
                        }`}
                      />
                      <div className={`space-y-2.5 ${n === 0 ? 'p-5 md:p-7' : 'p-5'}`}>
                        <div className="h-3 w-36 rounded bg-pal-lilac/55 dark:bg-pal-amethyst/25" />
                        <div className="h-5 w-11/12 rounded bg-pal-lilac/55 dark:bg-pal-amethyst/25" />
                        <div className="h-5 w-2/3 rounded bg-pal-lilac/40 dark:bg-pal-amethyst/20" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : !showSavedOnly && library.feeds.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-10 text-center">
                  <h2 className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist">
                    Nessun sito aggiunto
                  </h2>
                  <p className="mt-2 text-sm text-pal-muted dark:text-pal-lilac">
                    Apri I miei siti nelle Impostazioni per iniziare.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenSitesInSettings}
                    className="mt-4 px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-sm font-medium text-pal-mist dark:text-pal-dark-bg transition-colors"
                  >
                    Vai a I miei siti
                  </button>
                </div>
              ) : filteredArticles.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-10 text-center">
                  <h2 className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist">
                    {showSavedOnly
                      ? searchQuery.trim()
                        ? 'Nessun articolo salvato trovato'
                        : 'Nessun articolo salvato'
                      : 'Nessun articolo trovato'}
                  </h2>
                  <p className="mt-2 text-sm text-pal-muted dark:text-pal-lilac">
                    {showSavedOnly
                      ? searchQuery.trim()
                        ? 'Prova a rimuovere la ricerca per rivedere tutti gli articoli salvati.'
                        : 'Tocca l’icona del segnalibro su un articolo per ritrovarlo qui in qualsiasi momento.'
                      : 'Prova a cambiare filtro o a rimuovere la ricerca.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (showSavedOnly && searchQuery.trim()) {
                        setSearchQuery('');
                      } else {
                        setShowSavedOnly(false);
                        setSelectedCategory('Tutti');
                        setSelectedSourceId(null);
                        setSearchQuery('');
                      }
                    }}
                    className="mt-4 px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-sm font-medium text-pal-mist dark:text-pal-dark-bg transition-colors"
                  >
                    {showSavedOnly
                      ? searchQuery.trim()
                        ? 'Mostra tutti i salvati'
                        : 'Torna al feed'
                      : 'Mostra tutto'}
                  </button>
                </div>
              ) : (
                /* Google Discover Infinite Stream on mobile, Editorial Magazine Grid on tablet */
                <div
                  className={
                    isMinimal
                      ? 'space-y-0 md:grid md:grid-cols-2 md:gap-5 xl:grid-cols-3'
                      : 'space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-5 xl:grid-cols-3'
                  }
                >
                  {visibleArticles.map((article, idx) => (
                    <DiscoverCard
                      key={article.articleKey}
                      article={article}
                      variant={idx === 0 ? 'lead' : 'compact'}
                      paletteIndex={idx}
                      minimal={isMinimal}
                      saved={savedKeySet.has(article.articleKey)}
                      onToggleSave={handleToggleSaveArticle}
                      onSummarize={handleSummarizeArticle}
                      onOpen={handleOpenReader}
                      onExternalRead={readingStats.recordExternalOpen}
                      onFilterSource={handleFilterSource}
                    />
                  ))}

                  {hasMoreArticles ? (
                    <div
                      ref={sentinelRef}
                      className="pt-2 pb-4 md:col-span-2 xl:col-span-3 flex flex-col items-center justify-center gap-2"
                    >
                      <div className="inline-flex items-center gap-2 text-xs font-medium text-pal-muted dark:text-pal-lilac">
                        <Loader2 className="w-4 h-4 animate-spin text-pal-royal dark:text-pal-lilac" />
                        <span>
                          Carico altri articoli ({visibleArticles.length} di{' '}
                          {filteredArticles.length})…
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleCount((prev) =>
                            Math.min(prev + INFINITE_PAGE_SIZE, filteredArticles.length)
                          )
                        }
                        className="px-4 py-2 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/25 dark:hover:bg-pal-deep transition-colors"
                      >
                        Carica altri articoli
                      </button>
                    </div>
                  ) : (
                    <p className="pt-2 pb-4 md:col-span-2 xl:col-span-3 text-center text-xs text-pal-muted dark:text-pal-lilac">
                      {showSavedOnly
                        ? `Hai visto tutti gli articoli salvati (${filteredArticles.length}).`
                        : `Hai visto tutti gli articoli in archivio (${filteredArticles.length}).`}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {activeView === 'telegram' && (
          <TelegramView
            channels={telegramChannels}
            statuses={telegramStatuses}
            postsByChannel={telegramPostsByChannel}
            loading={loadingTelegram}
            globalTags={Array.from(
              new Set([
                ...(notificationSettings.telegramGlobalTags ?? []),
                ...(notificationSettings.enabled ? notificationSettings.tags : []),
              ])
            )}
            notificationSettings={notificationSettings}
            onUpdateNotificationSettings={handleUpdateNotificationSettings}
            savedKeySet={savedKeySet}
            onToggleSave={handleToggleSaveArticle}
            onSummarize={handleSummarizeArticle}
            onExternalRead={readingStats.recordExternalOpen}
            onRefreshAll={() => void fetchTelegramChannels(true)}
            onAddChannel={handleAddTelegramChannel}
            onUpdateChannel={handleUpdateTelegramChannel}
            onRemoveChannel={handleRemoveTelegramChannel}
            onOpenPost={handleOpenReader}
            minimal={isMinimal}
          />
        )}

        {activeView === 'amazon' && (
          <AmazonView
            products={amazonProducts}
            statuses={amazonStatuses}
            checkingAll={checkingAmazonAll}
            openedProductId={openedAmazonProductId}
            onSelectProduct={handleSelectAmazonProduct}
            onAddProduct={handleAddAmazonProduct}
            onUpdateProduct={handleUpdateAmazonProduct}
            onRecordManualPrice={handleRecordManualAmazonPrice}
            onDeletePricePoint={handleDeleteAmazonPricePoint}
            onRemoveProduct={handleRemoveAmazonProduct}
            onRefreshOne={(id) => refreshAmazonProduct(id, true)}
            onApplyResolvedResult={applyAmazonFetchResult}
            onRefreshAll={() => refreshAllAmazonProducts(true)}
            minimal={isMinimal}
          />
        )}

        {activeView === 'alerts' && (
          <NotificationsView
            alertsOnly
            onOpenNotificationSettings={handleOpenNotificationSettings}
            settings={notificationSettings}
            onUpdateSettings={handleUpdateNotificationSettings}
            history={tagNotificationHistory}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onClearHistory={handleClearNotificationHistory}
            onOpenNotification={handleOpenNotificationItem}
            availableCategories={availableCategories}
            lastUpdated={lastUpdated}
            loadingFeeds={loadingFeeds}
            onRefreshNow={handleRefreshFeeds}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            sessions={readingStats.sessions}
            allTimeSummary={readingStats.allTimeStats}
            trackingEnabled={readingStats.trackingEnabled}
            onToggleTracking={readingStats.setTrackingEnabled}
            onClearStats={readingStats.clearStats}
            feeds={library.feeds}
            articles={articles}
            loadingFeeds={loadingFeeds}
            onRefreshFeeds={handleRefreshFeeds}
            theme={library.theme}
            onSetTheme={library.setTheme}
            designStyle={library.designStyle}
            onSetDesignStyle={library.setDesignStyle}
            colorPalette={library.colorPalette}
            onSetColorPalette={library.setColorPalette}
            textSize={library.textSize}
            onSetTextSize={library.setTextSize}
            fontPreset={library.fontPreset}
            onSetFontPreset={library.setFontPreset}
            ttsVoice={library.ttsVoice}
            onSetTtsVoice={library.setTtsVoice}
            ttsDeviceVoiceUri={library.ttsDeviceVoiceUri}
            onSetTtsDeviceVoiceUri={library.setTtsDeviceVoiceUri}
            ttsRate={library.ttsRate}
            onSetTtsRate={library.setTtsRate}
            onOpenFeedView={handleOpenFeedView}
            customCategoriesCount={library.customCategories.length}
            notificationSettings={notificationSettings}
            onUpdateNotificationSettings={handleUpdateNotificationSettings}
            notificationHistory={notificationHistory}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onClearNotificationHistory={handleClearNotificationHistory}
            onOpenNotificationItem={handleOpenNotificationItem}
            availableCategories={availableCategories}
            lastUpdated={lastUpdated}
            onExportBackup={handleExportBackup}
            onImportBackupText={handleImportBackupText}
            onClearArchive={handleClearArchive}
            initialSubView={settingsNav.subView}
            navigationNonce={settingsNav.nonce}
            cloudSync={{
              authReady: cloudSync.authReady,
              user: cloudSync.user,
              emailVerified: cloudSync.emailVerified,
              status: cloudSync.status,
              errorMessage: cloudSync.errorMessage,
              infoMessage: cloudSync.infoMessage,
              lastSyncedAt: cloudSync.lastSyncedAt,
              autoSyncEnabled: cloudSync.autoSyncEnabled,
              onToggleAutoSync: cloudSync.setAutoSyncEnabled,
              onSignInGoogle: () => {
                void cloudSync.signInWithGoogle();
              },
              onSignInEmail: cloudSync.signInWithEmail,
              onRegisterEmail: cloudSync.registerWithEmail,
              onResendVerification: () => {
                void cloudSync.resendVerificationEmail();
              },
              onCheckEmailVerified: () => {
                void cloudSync.checkEmailVerified();
              },
              onSendPasswordReset: cloudSync.sendPasswordReset,
              onSignOut: () => {
                void cloudSync.signOutCloud();
              },
              onSyncNow: () => {
                void cloudSync.syncNow();
              },
              counts: {
                feeds: library.feeds.length,
                saved: savedArticles.length,
                telegram: telegramChannels.length,
                amazon: amazonProducts.length,
                tags:
                  notificationSettings.tags.length +
                  (notificationSettings.telegramGlobalTags ?? []).length,
              },
            }}
            renderSites={(onBack) => (
              <SitesView
                feeds={library.feeds}
                feedStatuses={feedStatuses}
                allCategories={library.allCategories}
                customCategories={library.customCategories}
                onAddFeed={library.requestAddFeed}
                onAddCustomCategory={library.addCustomCategory}
                onRemoveCustomCategory={library.removeCustomCategory}
                onUpdateCategory={library.requestUpdateCategory}
                onToggleFeed={library.requestToggleFeed}
                onRemoveFeed={library.requestRemoveFeed}
                proposedSitesBlock={proposedSitesBlock}
                onBack={onBack}
              />
            )}
            renderTelegram={(onBack) => (
              <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Torna alle impostazioni</span>
                  </button>

                  <div>
                    <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
                      Telegram
                    </h1>
                    <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
                      Aggiungi o rimuovi canali pubblici, gestisci i tag di avviso e le notifiche push.
                    </p>
                  </div>
                </div>

                <TelegramManagePanel
                  channels={telegramChannels}
                  statuses={telegramStatuses}
                  notificationSettings={notificationSettings}
                  onUpdateNotificationSettings={handleUpdateNotificationSettings}
                  onAddChannel={handleAddTelegramChannel}
                  onUpdateChannel={handleUpdateTelegramChannel}
                  onRemoveChannel={handleRemoveTelegramChannel}
                  onOpenImport={() => setSettingsTelegramImportOpen(true)}
                />
              </section>
            )}
            telegramChannelCount={telegramChannels.length}
            telegramActiveCount={enabledTelegramChannels.length}
            telegramTagCount={totalTelegramTags}
          />
        )}
        </div>
      </main>

      {/* Smartphone Bottom Navigation Bar (< md) — hidden in Menù a panino mode */}
      {!isDrawerStyle && (
      <nav
        aria-label="Navigazione principale"
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 border-t safe-pb safe-px ${
          isMinimal
            ? 'bg-pal-mist/92 dark:bg-pal-dark-bg/92 backdrop-blur-lg border-pal-lilac/60 dark:border-white/[0.08]'
            : 'bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md border-pal-lilac/65 dark:border-pal-amethyst/25'
        }`}
      >
        <div className="max-w-lg mx-auto grid grid-cols-5 h-16 px-1.5 items-center gap-0.5">
          <button
            type="button"
            onClick={handleOpenFeedView}
            aria-current={activeView === 'feed' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] whitespace-nowrap transition-colors ${
              activeView === 'feed'
                ? isMinimal
                  ? 'font-bold text-pal-royal dark:text-pal-amethyst'
                  : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'font-medium text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span>Feed</span>
            {isMinimal && activeView === 'feed' && (
              <span
                aria-hidden="true"
                className="h-1 w-1 rounded-full bg-pal-royal dark:bg-pal-amethyst"
              />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenTelegramView}
            aria-current={activeView === 'telegram' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] whitespace-nowrap transition-colors ${
              activeView === 'telegram'
                ? isMinimal
                  ? 'font-bold text-pal-royal dark:text-pal-amethyst'
                  : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'font-medium text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <Send className="w-5 h-5" />
            <span>Telegram</span>
            {isMinimal && activeView === 'telegram' && (
              <span
                aria-hidden="true"
                className="h-1 w-1 rounded-full bg-pal-royal dark:bg-pal-amethyst"
              />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenAmazonView}
            aria-current={activeView === 'amazon' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] whitespace-nowrap transition-colors ${
              activeView === 'amazon'
                ? isMinimal
                  ? 'font-bold text-pal-royal dark:text-pal-amethyst'
                  : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'font-medium text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <div className="relative">
              <ShoppingBag className="w-5 h-5" />
              {unreadAmazonDropsCount > 0 && (
                <span
                  aria-label={`${unreadAmazonDropsCount} prezzi in calo`}
                  className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-2 ring-pal-mist dark:ring-pal-dark-bg"
                />
              )}
            </div>
            <span>Amazon</span>
            {isMinimal && activeView === 'amazon' && (
              <span
                aria-hidden="true"
                className="h-1 w-1 rounded-full bg-pal-royal dark:bg-pal-amethyst"
              />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenAlertsView}
            aria-current={activeView === 'alerts' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] whitespace-nowrap transition-colors ${
              activeView === 'alerts'
                ? isMinimal
                  ? 'font-bold text-pal-royal dark:text-pal-amethyst'
                  : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'font-medium text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <div className="relative">
              <Bell
                className={`w-5 h-5 ${activeView === 'alerts' ? 'fill-current' : ''}`}
              />
              {unreadNotificationsCount > 0 && (
                <span
                  aria-label={`${unreadNotificationsCount} nuovi avvisi`}
                  className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg text-[9.5px] font-bold leading-none flex items-center justify-center ring-2 ring-pal-mist dark:ring-pal-dark-bg"
                >
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </div>
            <span>Avvisi</span>
            {isMinimal && activeView === 'alerts' && (
              <span
                aria-hidden="true"
                className="h-1 w-1 rounded-full bg-pal-royal dark:bg-pal-amethyst"
              />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenSettingsView}
            aria-label="Impostazioni"
            aria-current={activeView === 'settings' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] whitespace-nowrap transition-colors ${
              activeView === 'settings'
                ? isMinimal
                  ? 'font-bold text-pal-royal dark:text-pal-amethyst'
                  : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'font-medium text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <SlidersHorizontal className="w-5 h-5" />
            <span>Opzioni</span>
            {isMinimal && activeView === 'settings' && (
              <span
                aria-hidden="true"
                className="h-1 w-1 rounded-full bg-pal-royal dark:bg-pal-amethyst"
              />
            )}
          </button>
        </div>
      </nav>
      )}

      {/* Slide-out Hamburger Drawer Menu */}
      {isDrawerStyle && (
        <DrawerMenu
          open={drawerOpen}
          onClose={handleCloseDrawer}
          activeView={activeView}
          showSavedOnly={showSavedOnly}
          enabledFeedsCount={enabledFeeds.length}
          savedCount={savedArticles.length}
          telegramActiveCount={enabledTelegramChannels.length}
          amazonCount={amazonProducts.length}
          unreadAmazonDropsCount={unreadAmazonDropsCount}
          unreadNotificationsCount={unreadNotificationsCount}
          resolvedTheme={library.resolvedTheme}
          onToggleTheme={() =>
            library.setTheme(
              library.resolvedTheme === 'dark' ? 'light' : 'dark'
            )
          }
          onOpenFeed={handleOpenFeedView}
          onOpenSaved={handleOpenSavedView}
          onOpenTelegram={handleOpenTelegramView}
          onOpenAmazon={handleOpenAmazonView}
          onOpenAlerts={handleOpenAlertsView}
          onOpenSettings={handleOpenSettingsView}
        />
      )}

      <TelegramImportModal
        open={settingsTelegramImportOpen}
        existingChannels={telegramChannels}
        onClose={() => setSettingsTelegramImportOpen(false)}
        onAddChannel={handleAddTelegramChannel}
      />

      {/* Modals */}
      <ReaderDrawer
        article={readerArticle}
        onClose={handleCloseReader}
        onReadingComplete={handleReadingComplete}
        onExternalRead={readingStats.recordExternalOpen}
        onImageResolved={handleArticleImageResolved}
        isSaved={Boolean(readerArticle && savedKeySet.has(readerArticle.articleKey))}
        onToggleSave={handleToggleSaveArticle}
        autoSummarize={readerAutoSummarize}
        ttsVoice={library.ttsVoice}
        ttsDeviceVoiceUri={library.ttsDeviceVoiceUri}
        ttsRate={library.ttsRate}
        onSetTtsRate={library.setTtsRate}
      />
    </div>
  );
}
