import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  CheckCheck,
  Compass,
  FilterX,
  Keyboard,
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
  Video,
  X,
} from 'lucide-react';
import { AddSiteModal } from './components/AddSiteModal';
import { SourceFavicon } from './components/ArticleImage';
import { DesktopWidgetBar } from './components/DesktopWidgetBar';
import { DiscoverCard } from './components/DiscoverCard';
import { DrawerMenu } from './components/DrawerMenu';
import { GlobalSearchDialog } from './components/GlobalSearchDialog';
import { selectDigestArticles } from './lib/digestSelection';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { ReaderDrawer } from './components/ReaderDrawer';
import { ShareActionModal } from './components/ShareActionModal';
import { SitesView } from './components/SitesView';
import { SwipeArticleCard } from './components/SwipeArticleCard';
import { TelegramImportModal } from './components/TelegramImportModal';
import { TelegramManagePanel } from './components/TelegramManagePanel';

const AmazonView = lazy(() =>
  import('./components/AmazonView').then((m) => ({ default: m.AmazonView }))
);
const NotificationsView = lazy(() =>
  import('./components/NotificationsView').then((m) => ({
    default: m.NotificationsView,
  }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const TelegramView = lazy(() =>
  import('./components/TelegramView').then((m) => ({ default: m.TelegramView }))
);
const YouTubeView = lazy(() =>
  import('./components/YouTubeView').then((m) => ({ default: m.YouTubeView }))
);
import {
  WelcomeOnboarding,
  type StarterFeedInput,
} from './components/WelcomeOnboarding';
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
  loadArticleAnnotations,
  loadSavedCollections,
  normalizeCollectionName,
  saveArticleAnnotations,
  saveSavedCollections,
  updateAnnotationForKey,
  type AnnotationsMap,
  type ArticleAnnotation,
} from './lib/articleAnnotations';
import {
  articleMatchesMutedKeyword,
  clusterSimilarArticles,
  dispatchDailyDigestNotification,
  getLocalDateKey,
  loadDigestSettings,
  loadGroupDuplicates,
  loadMutedKeywords,
  loadReadArticleKeys,
  saveDigestSettings,
  saveGroupDuplicates,
  saveMutedKeywords,
  saveReadArticleKeys,
  shouldTriggerDailyDigest,
  type DigestSettings,
} from './lib/readerTools';
import {
  consumeUrlShareParams,
  drainPendingAndroidShare,
  type IncomingSharedPayload,
} from './lib/shareTarget';
import { isYouTubeFeed, isYouTubeUrl } from './lib/youtube';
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
  formatFriendlyError,
  loadAmazonLastSuccessMap,
  loadFeedLastSuccessMap,
  loadNavVisibility,
  saveAmazonLastSuccessMap,
  saveFeedLastSuccessMap,
  saveNavVisibility,
  type NavVisibility,
} from './lib/statusFormatting';
import {
  SectionEmptyState,
  SectionErrorBanner,
  SectionLoadingState,
} from './components/SectionState';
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
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [readArticleKeys, setReadArticleKeys] = useState<string[]>(() =>
    loadReadArticleKeys()
  );
  const [mutedKeywords, setMutedKeywords] = useState<string[]>(() =>
    loadMutedKeywords()
  );
  const [groupDuplicates, setGroupDuplicates] = useState<boolean>(() =>
    loadGroupDuplicates()
  );
  const [digestSettings, setDigestSettings] = useState<DigestSettings>(() =>
    loadDigestSettings()
  );
  const [annotations, setAnnotations] = useState<AnnotationsMap>(() =>
    loadArticleAnnotations()
  );
  const [savedCollections, setSavedCollections] = useState<string[]>(() =>
    loadSavedCollections()
  );
  const [selectedCollection, setSelectedCollection] = useState<string>('Tutte');
  const [focusedArticleIndex, setFocusedArticleIndex] = useState<number>(-1);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [incomingShare, setIncomingShare] = useState<IncomingSharedPayload | null>(null);
  const [sharedAddFeedUrl, setSharedAddFeedUrl] = useState<string | null>(null);
  const [youtubeAddChannelOpen, setYoutubeAddChannelOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [feedStatuses, setFeedStatuses] = useState<Record<string, FeedFetchStatus>>({});
  const [loadingFeeds, setLoadingFeeds] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [navVisibility, setNavVisibility] = useState<NavVisibility>(() =>
    loadNavVisibility()
  );
  const [feedLastSuccessMap, setFeedLastSuccessMap] = useState<Record<string, string>>(
    () => loadFeedLastSuccessMap()
  );
  const [amazonLastSuccessMap, setAmazonLastSuccessMap] = useState<Record<string, string>>(
    () => loadAmazonLastSuccessMap()
  );
  const [telegramLastUpdated, setTelegramLastUpdated] = useState<string | null>(null);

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
  const lastAmazonRefreshMsRef = useRef<number>(0);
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

  const youtubeFeeds = useMemo(
    () => library.feeds.filter(isYouTubeFeed),
    [library.feeds]
  );

  const youtubeFeedIdSet = useMemo(
    () => new Set(youtubeFeeds.map((f) => f.id)),
    [youtubeFeeds]
  );

  const enabledFeeds = useMemo(
    () => library.feeds.filter((f) => f.enabled && !isYouTubeFeed(f)),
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

        const nowIso = data.fetchedAt || new Date().toISOString();
        const statusMap: Record<string, FeedFetchStatus> = {};
        let succeededCount = 0;
        const okUpdates: Record<string, string> = {};
        if (Array.isArray(data.feedStatuses)) {
          for (const st of data.feedStatuses as FeedFetchStatus[]) {
            statusMap[st.feedId] = st;
            if (st.ok) {
              succeededCount += 1;
              okUpdates[st.feedId] = nowIso;
            } else if (st.error) {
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
        if (Object.keys(okUpdates).length > 0) {
          setFeedLastSuccessMap((prev) => {
            const next = { ...prev, ...okUpdates };
            saveFeedLastSuccessMap(next);
            return next;
          });
        }
        if (succeededCount > 0 || !Array.isArray(data.feedStatuses) || data.feedStatuses.length === 0) {
          setLastUpdated(nowIso);
          lastUpdatedMsRef.current = Date.now();
        }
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
      if (Object.values(nextStatuses).some((st) => st.ok)) {
        setTelegramLastUpdated(new Date().toISOString());
      }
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

      if (result.ok && result.price !== null) {
        setAmazonLastSuccessMap((prev) => {
          const next = { ...prev, [productId]: nowIso };
          saveAmazonLastSuccessMap(next);
          return next;
        });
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
      lastAmazonRefreshMsRef.current = Date.now();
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
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (lastUpdatedMsRef.current > 0 && now - lastUpdatedMsRef.current >= intervalMs) {
        void fetchAllFeeds(true, true);
        if (telegramChannelsRef.current.some((c) => c.enabled)) {
          void fetchTelegramChannels(true);
        }
      }
      const amazonCooldownMs = Math.max(intervalMs, 30 * 60 * 1000);
      if (
        amazonProductsRef.current.some((p) => p.enabled) &&
        (lastAmazonRefreshMsRef.current === 0 ||
          now - lastAmazonRefreshMsRef.current >= amazonCooldownMs)
      ) {
        void refreshAllAmazonProducts(true);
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
            const ordered = [...ups].sort(
              (a, b) => (Date.parse(a.recordedAt) || 0) - (Date.parse(b.recordedAt) || 0)
            );
            let history = p.priceHistory;
            let currentPrice = p.currentPrice;
            let lastCheckedAt = p.lastCheckedAt;
            let hasUnreadDrop = p.hasUnreadDrop;
            for (const u of ordered) {
              history = appendPricePoint(history, u.price, 'auto', u.recordedAt);
              const uMs = Date.parse(u.recordedAt) || 0;
              const prevMs = lastCheckedAt ? Date.parse(lastCheckedAt) || 0 : 0;
              if (uMs >= prevMs) {
                currentPrice = u.price;
                lastCheckedAt = new Date(uMs || Date.now()).toISOString();
              }
              if (u.isDrop) hasUnreadDrop = true;
            }
            return {
              ...p,
              priceHistory: history,
              currentPrice,
              lastCheckedAt,
              hasUnreadDrop,
              lastError: null,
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
        digest: digestSettings,
        mutedKeywords,
        digestReadKeys: readArticleKeys.slice(-2000),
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
    digestSettings,
    mutedKeywords,
    readArticleKeys,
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

  const handleOpenYouTubeView = useCallback(() => {
    setShowSavedOnly(false);
    setActiveView('youtube');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenAmazonView = useCallback(() => {
    setShowSavedOnly(false);
    setActiveView('amazon');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleUpdateNavVisibility = useCallback(
    (next: NavVisibility) => {
      setNavVisibility(next);
      saveNavVisibility(next);
      setActiveView((prev) => {
        if (prev === 'telegram' && !next.telegram) return 'feed';
        if (prev === 'youtube' && !next.youtube) return 'feed';
        if (prev === 'amazon' && !next.amazon) return 'feed';
        return prev;
      });
    },
    []
  );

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

  const handleAddStarterFeeds = useCallback(
    (starterFeeds: StarterFeedInput[]) => {
      for (const feed of starterFeeds) {
        library.requestAddFeed(feed);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [library.requestAddFeed]
  );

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

  const readKeySet = useMemo(() => new Set(readArticleKeys), [readArticleKeys]);

  const handleMarkArticleRead = useCallback((articleKey: string) => {
    setReadArticleKeys((prev) => {
      if (prev.includes(articleKey)) return prev;
      const next = [...prev, articleKey].slice(-2000);
      saveReadArticleKeys(next);
      return next;
    });
  }, []);

  const handleToggleReadArticle = useCallback((article: Article) => {
    setReadArticleKeys((prev) => {
      const exists = prev.includes(article.articleKey);
      const next = exists
        ? prev.filter((k) => k !== article.articleKey)
        : [...prev, article.articleKey].slice(-2000);
      saveReadArticleKeys(next);
      return next;
    });
  }, []);

  const handleUpdateMutedKeywords = useCallback((next: string[]) => {
    setMutedKeywords(next);
    saveMutedKeywords(next);
  }, []);

  const handleToggleGroupDuplicates = useCallback((enabled: boolean) => {
    setGroupDuplicates(enabled);
    saveGroupDuplicates(enabled);
  }, []);

  const handleUpdateDigestSettings = useCallback((next: DigestSettings) => {
    setDigestSettings(next);
    saveDigestSettings(next);
  }, []);

  const handleUpdateAnnotation = useCallback(
    (
      articleKey: string,
      patch: Partial<Pick<ArticleAnnotation, 'note' | 'highlights' | 'collection'>>
    ) => {
      setAnnotations((prev) => {
        const next = updateAnnotationForKey(prev, articleKey, patch);
        saveArticleAnnotations(next);
        return next;
      });
    },
    []
  );

  const handleCreateCollection = useCallback((rawName: string) => {
    const clean = normalizeCollectionName(rawName);
    if (!clean) return;
    setSavedCollections((prev) => {
      if (prev.some((c) => c.toLowerCase() === clean.toLowerCase())) return prev;
      const next = [...prev, clean].slice(0, 24);
      saveSavedCollections(next);
      return next;
    });
  }, []);

  const digestPool = useMemo(() => {
    const activeFeedIds = new Set(enabledFeeds.map((f) => f.id));
    const pool = [
      ...articles.filter((a) => activeFeedIds.has(a.feedId)),
      ...enabledTelegramChannels.flatMap((ch) => telegramPostsByChannel[ch.id] ?? []),
    ];
    return pool.filter((a) => !articleMatchesMutedKeyword(a, mutedKeywords));
  }, [articles, enabledFeeds, enabledTelegramChannels, telegramPostsByChannel, mutedKeywords]);

  const handleSendDigestNow = useCallback(() => {
    // Preview uses the same filters but never consumes the scheduled daily notification.
    return dispatchDailyDigestNotification(selectDigestArticles(digestPool, readKeySet), digestSettings.maxItems);
  }, [digestPool, readKeySet, digestSettings.maxItems]);

  // Foreground delivery; Android shares its native once-per-date gate with the background job.
  useEffect(() => {
    if (!digestSettings.enabled || digestPool.length === 0) return;
    const checkDigest = () => {
      if (!shouldTriggerDailyDigest(digestSettings)) return;
      const pool = selectDigestArticles(digestPool, readKeySet);
      const sent = dispatchDailyDigestNotification(pool, digestSettings.maxItems, true);
      if (sent) {
        const updated = { ...digestSettings, lastSentDate: getLocalDateKey() };
        setDigestSettings(updated);
        saveDigestSettings(updated);
      }
    };
    checkDigest();
    const timer = window.setInterval(checkDigest, 60_000);
    return () => window.clearInterval(timer);
  }, [digestSettings, digestPool, readKeySet]);

  // Listen for incoming shared URLs (Android ACTION_SEND + web ?share= params)
  useEffect(() => {
    const fromUrl = consumeUrlShareParams();
    if (fromUrl) {
      setIncomingShare(fromUrl);
      return;
    }
    const checkAndroidShare = () => {
      const pending = drainPendingAndroidShare();
      if (pending) {
        setIncomingShare(pending);
      }
    };
    checkAndroidShare();
    window.addEventListener('sfoglia-shared-url', checkAndroidShare);
    window.addEventListener('focus', checkAndroidShare);
    return () => {
      window.removeEventListener('sfoglia-shared-url', checkAndroidShare);
      window.removeEventListener('focus', checkAndroidShare);
    };
  }, []);

  const handleOpenReader = useCallback(
    (article: Article) => {
      setReaderAutoSummarize(false);
      setReaderArticle(article);
      handleMarkArticleRead(article.articleKey);
    },
    [handleMarkArticleRead]
  );
  const handleSummarizeArticle = useCallback(
    (article: Article) => {
      setReaderAutoSummarize(true);
      setReaderArticle(article);
      handleMarkArticleRead(article.articleKey);
    },
    [handleMarkArticleRead]
  );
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
    if (
      activeView === 'telegram' ||
      activeView === 'youtube' ||
      activeView === 'amazon' ||
      activeView === 'alerts'
    ) {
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

  const { filteredArticles, mutedHiddenCount, relatedByArticleKey, unreadFeedCount } = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    const baseList: Article[] = showSavedOnly ? savedArticles : articles;
    let hiddenCount = 0;

    const afterBasic = baseList.filter((art) => {
      if (!showSavedOnly && (youtubeFeedIdSet.has(art.feedId) || isYouTubeUrl(art.link))) {
        return false;
      }
      if (!showSavedOnly && mutedKeywords.length > 0 && articleMatchesMutedKeyword(art, mutedKeywords)) {
        hiddenCount += 1;
        return false;
      }
      if (!showSavedOnly && selectedCategory !== 'Tutti' && art.category !== selectedCategory) {
        return false;
      }
      if (!showSavedOnly && selectedSourceId && art.feedId !== selectedSourceId) {
        return false;
      }
      if (showSavedOnly && selectedCollection !== 'Tutte') {
        const col = annotations[art.articleKey]?.collection || '';
        if (col !== selectedCollection) return false;
      }
      if (queryLower) {
        const hay = `${art.title} ${art.excerpt} ${art.sourceName} ${art.category}`.toLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });

    const unreadTotal = afterBasic.reduce(
      (acc, art) => acc + (readKeySet.has(art.articleKey) ? 0 : 1),
      0
    );

    const afterUnread = unreadOnly
      ? afterBasic.filter((art) => !readKeySet.has(art.articleKey))
      : afterBasic;

    if (!showSavedOnly && groupDuplicates && afterUnread.length > 1) {
      const clusters = clusterSimilarArticles(afterUnread);
      const relMap: Record<string, Article[]> = {};
      const primaries: Article[] = [];
      for (const c of clusters) {
        primaries.push(c.primary);
        if (c.related.length > 0) {
          relMap[c.primary.articleKey] = c.related;
        }
      }
      return {
        filteredArticles: primaries,
        mutedHiddenCount: hiddenCount,
        relatedByArticleKey: relMap,
        unreadFeedCount: unreadTotal,
      };
    }

    return {
      filteredArticles: afterUnread,
      mutedHiddenCount: hiddenCount,
      relatedByArticleKey: {} as Record<string, Article[]>,
      unreadFeedCount: unreadTotal,
    };
  }, [
    articles,
    savedArticles,
    showSavedOnly,
    selectedCategory,
    selectedSourceId,
    searchQuery,
    mutedKeywords,
    unreadOnly,
    readKeySet,
    groupDuplicates,
    selectedCollection,
    annotations,
    youtubeFeedIdSet,
  ]);

  const handleMarkAllVisibleRead = useCallback(() => {
    if (filteredArticles.length === 0) return;
    setReadArticleKeys((prev) => {
      const set = new Set(prev);
      for (const art of filteredArticles) {
        set.add(art.articleKey);
      }
      const next = Array.from(set).slice(-2000);
      saveReadArticleKeys(next);
      return next;
    });
  }, [filteredArticles]);

  // Reset pagination chunk and keyboard focus when filters change
  useEffect(() => {
    setVisibleCount(INFINITE_PAGE_SIZE);
    setFocusedArticleIndex(-1);
  }, [showSavedOnly, selectedCategory, selectedSourceId, searchQuery, unreadOnly, selectedCollection]);

  // Web & Desktop keyboard shortcuts (j/k, Enter, s, m, o, u, r, /, ?)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || globalSearchOpen) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (readerArticle || shortcutsOpen || globalSearchOpen || incomingShare || sharedAddFeedUrl || youtubeAddChannelOpen) return;
      if (activeView !== 'feed') return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        setUnreadOnly((prev) => !prev);
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        if (enabledFeeds.length > 0 && !loadingFeeds) {
          e.preventDefault();
          handleRefreshFeeds();
        }
        return;
      }
      const list = filteredArticles.slice(0, visibleCount);
      if (list.length === 0) return;

      if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedArticleIndex((prev) => Math.min(list.length - 1, prev + 1));
      } else if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedArticleIndex((prev) => Math.max(0, prev <= 0 ? 0 : prev - 1));
      } else if (e.key === 'Enter' && focusedArticleIndex >= 0 && list[focusedArticleIndex]) {
        e.preventDefault();
        handleOpenReader(list[focusedArticleIndex]);
      } else if ((e.key === 's' || e.key === 'S') && focusedArticleIndex >= 0 && list[focusedArticleIndex]) {
        e.preventDefault();
        handleToggleSaveArticle(list[focusedArticleIndex]);
      } else if ((e.key === 'm' || e.key === 'M') && focusedArticleIndex >= 0 && list[focusedArticleIndex]) {
        e.preventDefault();
        handleToggleReadArticle(list[focusedArticleIndex]);
      } else if ((e.key === 'o' || e.key === 'O') && focusedArticleIndex >= 0 && list[focusedArticleIndex]) {
        e.preventDefault();
        const url = list[focusedArticleIndex].link;
        if (url && /^https?:\/\//i.test(url)) {
          const a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.click();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    readerArticle,
    shortcutsOpen,
    globalSearchOpen,
    incomingShare,
    sharedAddFeedUrl,
    youtubeAddChannelOpen,
    enabledFeeds.length,
    loadingFeeds,
    handleRefreshFeeds,
    filteredArticles,
    visibleCount,
    focusedArticleIndex,
    handleOpenReader,
    handleToggleSaveArticle,
    handleToggleReadArticle,
  ]);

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

    const markOgDone = (key: string) => {
      if (ogDoneRef.current.size >= 1000) {
        const oldest = ogDoneRef.current.values().next().value;
        if (oldest !== undefined) ogDoneRef.current.delete(oldest);
      }
      ogDoneRef.current.add(key);
    };

    const drainNext = async () => {
      ogWorkersRef.current += 1;
      try {
        while (ogMountedRef.current && ogQueueRef.current.length > 0) {
          const item = ogQueueRef.current.shift();
          if (!item) break;
          try {
            const found = await fetchArticleOgImage(item.link);
            markOgDone(item.articleKey);
            if (ogMountedRef.current && found) {
              handleArticleImageResolved(item.articleKey, found);
            }
          } catch {
            markOgDone(item.articleKey);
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
  }, [lastUpdated]);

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
        <div className="grid grid-cols-1 gap-3">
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
        : activeView === 'youtube'
          ? 'YouTube'
          : activeView === 'amazon'
            ? 'Amazon'
            : activeView === 'alerts'
              ? 'Avvisi'
              : 'Opzioni';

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

  const isDesktopWidget =
    typeof window !== 'undefined' && Boolean(window.FeedMiaoDesktop?.isDesktop);

  useEffect(() => {
    if (!isDesktopWidget) return;
    void window.FeedMiaoDesktop?.syncTheme(library.resolvedTheme);
  }, [isDesktopWidget, library.resolvedTheme]);

  return (
    <div
      className={`min-h-dvh bg-pal-mist dark:bg-pal-dark-bg text-pal-deep dark:text-pal-mist safe-px ${
        isDrawerStyle ? 'drawer-main-pb' : 'safe-main-pb'
      }`}
    >
      {isDesktopWidget && <DesktopWidgetBar />}

      {isDrawerStyle ? (
        /* Sticky Top Bar with Hamburger Menu (Menù a panino mode) */
        <header
          className={`sticky z-40 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md safe-pt ${
            isDesktopWidget ? 'top-[34px]' : 'top-0'
          }`}
        >
          <div className="max-w-3xl mx-auto h-14 px-2.5 sm:px-5 flex items-center justify-between gap-2">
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
              <button type="button" onClick={() => setGlobalSearchOpen(true)} aria-label="Cerca in FeedMiao" title="Ricerca universale" className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-white/[0.07]">
                <Search className="w-[18px] h-[18px]" />
              </button>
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
          className={`sticky z-40 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md safe-pt ${
            isDesktopWidget ? 'top-[34px]' : 'top-0'
          }`}
          aria-hidden="true"
        >
          <div className="h-1.5 w-full pastel-ribbon" />
        </div>
      )}

      <main>
        <div className={`max-w-3xl mx-auto px-4 sm:px-6 ${isDrawerStyle ? 'pt-4 sm:pt-6' : 'pt-5 sm:pt-7'}`}>
        {!isDrawerStyle && (
          <button type="button" onClick={() => setGlobalSearchOpen(true)} className="mb-4 w-full flex items-center gap-2 h-10 px-3 rounded-xl border border-pal-lilac/80 dark:border-pal-amethyst/30 bg-white dark:bg-pal-dark-card text-sm text-pal-muted dark:text-pal-lilac">
            <Search className="w-4 h-4 text-pal-amethyst" /> Cerca in FeedMiao
          </button>
        )}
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
          <div className="max-w-3xl mx-auto">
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
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {!isDrawerStyle && (
                    <img
                      src={APP_ICON_URL}
                      alt={APP_NAME}
                      width={46}
                      height={46}
                      className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
                    />
                  )}
                  <div className="min-w-0">
                    {!(isDrawerStyle && showSavedOnly) && (
                      <p className="text-xs font-medium leading-4 text-pal-muted dark:text-pal-lilac truncate">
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
                    <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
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
                      ref={searchInputRef}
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
                  isDrawerStyle && showSavedOnly ? 'hidden' : 'flex'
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
                      ? `${isDrawerStyle ? 'hidden' : 'inline-flex'} items-center gap-1.5 pb-2.5 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          showSavedOnly
                            ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                            : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                        }`
                      : `${isDrawerStyle ? 'hidden' : 'inline-flex'} items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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

              {/* Read/Unread quick toolbar + muted filter indicator + desktop shortcuts trigger */}
              {!loadingFeeds && (articles.length > 0 || showSavedOnly) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setUnreadOnly((prev) => !prev)}
                      aria-pressed={unreadOnly}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold border transition-colors ${
                        unreadOnly
                          ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                          : 'bg-white dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25'
                      }`}
                    >
                      <span>Solo non letti</span>
                      <span className="font-mono tabular-nums opacity-80">
                        {unreadFeedCount}
                      </span>
                    </button>

                    {unreadFeedCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllVisibleRead}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist font-semibold transition-colors"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Segna tutti letti</span>
                      </button>
                    )}

                    {!showSavedOnly && mutedHiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={handleOpenNotificationSettings}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-royal dark:hover:text-pal-mist"
                      >
                        <FilterX className="w-3.5 h-3.5" />
                        <span>{mutedHiddenCount} nascosti</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShortcutsOpen(true)}
                    title="Scorciatoie da tastiera (?)"
                    aria-label="Mostra scorciatoie da tastiera"
                    className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist text-[11px] font-medium transition-colors"
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    <span>Tasti</span>
                  </button>
                </div>
              )}

              {/* Collections filter chips inside Saved view */}
              {showSavedOnly && savedArticles.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {['Tutte', ...savedCollections].map((col) => {
                    const active = selectedCollection === col;
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setSelectedCollection(col)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                            : 'bg-white dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                        }`}
                      >
                        {col}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Fetch Error */}
              {fetchError && (
                <SectionErrorBanner
                  message={formatFriendlyError(
                    fetchError,
                    'Impossibile aggiornare i feed in questo momento.'
                  )}
                  onRetry={() => void fetchAllFeeds(true)}
                  retryLoading={loadingFeeds}
                />
              )}

              {/* Partial feed errors */}
              {!fetchError &&
                enabledFeeds.some(
                  (f) => feedStatuses[f.id] && !feedStatuses[f.id].ok
                ) && (() => {
                  const failedFeeds = enabledFeeds.filter(
                    (f) => feedStatuses[f.id] && !feedStatuses[f.id].ok
                  );
                  const firstErr = failedFeeds[0]
                    ? formatFriendlyError(
                        feedStatuses[failedFeeds[0].id]?.error,
                        'Feed temporaneamente non raggiungibile.'
                      )
                    : undefined;
                  return (
                    <SectionErrorBanner
                      message={
                        failedFeeds.length === 1
                          ? `Impossibile aggiornare ${failedFeeds[0].name}.`
                          : `${failedFeeds.length} feed non si sono aggiornati correttamente.`
                      }
                      detail={
                        failedFeeds.length === 1
                          ? firstErr
                          : `${failedFeeds.map((f) => f.name).slice(0, 3).join(', ')}${failedFeeds.length > 3 ? '…' : ''}`
                      }
                      onRetry={() => void fetchAllFeeds(true)}
                      retryLoading={loadingFeeds}
                    />
                  );
                })()}

              {/* Loading Skeletons or Article Stream */}
              {loadingFeeds && articles.length === 0 ? (
                <SectionLoadingState
                  variant="articles"
                  count={4}
                  label="Caricamento articoli…"
                />
              ) : !showSavedOnly && library.feeds.length === 0 ? (
                <WelcomeOnboarding
                  onAddStarterFeeds={handleAddStarterFeeds}
                  onOpenSites={handleOpenSitesInSettings}
                  onOpenTelegram={handleOpenTelegramView}
                  onOpenAmazon={handleOpenAmazonView}
                />
              ) : filteredArticles.length === 0 ? (
                <SectionEmptyState
                  title={
                    showSavedOnly
                      ? searchQuery.trim()
                        ? 'Nessun articolo salvato trovato'
                        : 'Nessun articolo salvato'
                      : 'Nessun articolo trovato'
                  }
                  description={
                    showSavedOnly
                      ? searchQuery.trim()
                        ? 'Prova a rimuovere la ricerca per rivedere tutti gli articoli salvati.'
                        : 'Tocca l’icona del segnalibro su un articolo per ritrovarlo qui in qualsiasi momento.'
                      : 'Prova a cambiare filtro o a rimuovere la ricerca.'
                  }
                  actionLabel={
                    showSavedOnly
                      ? searchQuery.trim()
                        ? 'Mostra tutti i salvati'
                        : 'Torna al feed'
                      : 'Mostra tutto'
                  }
                  onAction={() => {
                    if (showSavedOnly && searchQuery.trim()) {
                      setSearchQuery('');
                    } else {
                      setShowSavedOnly(false);
                      setSelectedCategory('Tutti');
                      setSelectedSourceId(null);
                      setSearchQuery('');
                    }
                  }}
                />
              ) : (
                /* Unified Discover Infinite Stream (same layout on smartphone and tablet) */
                <div className={isMinimal ? 'space-y-0' : 'space-y-4'}>
                  {visibleArticles.map((article, idx) => {
                    const isRead = readKeySet.has(article.articleKey);
                    const isSaved = savedKeySet.has(article.articleKey);
                    const ann = annotations[article.articleKey];
                    const hasAnn = Boolean(
                      ann && (ann.note.trim() || ann.highlights.length > 0 || ann.collection)
                    );
                    const related = relatedByArticleKey[article.articleKey] ?? [];
                    return (
                      <SwipeArticleCard
                        key={article.articleKey}
                        read={isRead}
                        saved={isSaved}
                        minimal={isMinimal}
                        onToggleRead={() => handleToggleReadArticle(article)}
                        onToggleSave={() => handleToggleSaveArticle(article)}
                      >
                        <DiscoverCard
                          article={article}
                          variant={idx === 0 ? 'lead' : 'compact'}
                          paletteIndex={idx}
                          minimal={isMinimal}
                          saved={isSaved}
                          read={isRead}
                          hasAnnotation={hasAnn}
                          relatedCount={related.length}
                          focused={idx === focusedArticleIndex}
                          onToggleSave={handleToggleSaveArticle}
                          onToggleRead={handleToggleReadArticle}
                          onSummarize={handleSummarizeArticle}
                          onOpen={handleOpenReader}
                          onExternalRead={(art) => {
                            readingStats.recordExternalOpen(art);
                            handleMarkArticleRead(art.articleKey);
                          }}
                          onFilterSource={handleFilterSource}
                        />
                      </SwipeArticleCard>
                    );
                  })}

                  {hasMoreArticles ? (
                    <div
                      ref={sentinelRef}
                      className="pt-2 pb-4 flex flex-col items-center justify-center gap-2"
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
                    <p className="pt-2 pb-4 text-center text-xs text-pal-muted dark:text-pal-lilac">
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

        <Suspense
          fallback={
            <div className="flex items-center justify-center py-20 text-pal-muted dark:text-pal-lilac">
              <Loader2 className="w-6 h-6 animate-spin" aria-label="Caricamento sezione" />
            </div>
          }
        >
        {activeView === 'telegram' && (
          <TelegramView
            channels={telegramChannels}
            statuses={telegramStatuses}
            postsByChannel={telegramPostsByChannel}
            loading={loadingTelegram}
            lastUpdated={telegramLastUpdated}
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
            showAppIcon={!isDrawerStyle}
          />
        )}

        {activeView === 'youtube' && (
          <YouTubeView
            youtubeFeeds={youtubeFeeds}
            savedKeySet={savedKeySet}
            onToggleSave={handleToggleSaveArticle}
            onAddManualChannel={() => setYoutubeAddChannelOpen(true)}
            onAddSuggestedChannel={(ch) => {
              library.requestAddFeed({
                id: `yt_${ch.channelId}`,
                name: ch.name,
                url: ch.feedUrl,
                siteUrl: ch.siteUrl,
                category: 'YouTube',
                faviconUrl: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64',
              });
            }}
            onRemoveFeed={(feedId) => {
              const target = youtubeFeeds.find((f) => f.id === feedId);
              if (target) library.requestRemoveFeed(target);
            }}
            minimal={isMinimal}
            showAppIcon={!isDrawerStyle}
          />
        )}

        {activeView === 'amazon' && (
          <AmazonView
            products={amazonProducts}
            statuses={amazonStatuses}
            lastSuccessMap={amazonLastSuccessMap}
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
            showAppIcon={!isDrawerStyle}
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
            showAppIcon={!isDrawerStyle}
            digestSettings={digestSettings}
            onUpdateDigestSettings={handleUpdateDigestSettings}
            onSendDigestNow={handleSendDigestNow}
            mutedKeywords={mutedKeywords}
            onUpdateMutedKeywords={handleUpdateMutedKeywords}
            groupDuplicates={groupDuplicates}
            onToggleGroupDuplicates={handleToggleGroupDuplicates}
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
            navVisibility={navVisibility}
            onUpdateNavVisibility={handleUpdateNavVisibility}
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
            digestSettings={digestSettings}
            onUpdateDigestSettings={handleUpdateDigestSettings}
            onSendDigestNow={handleSendDigestNow}
            mutedKeywords={mutedKeywords}
            onUpdateMutedKeywords={handleUpdateMutedKeywords}
            groupDuplicates={groupDuplicates}
            onToggleGroupDuplicates={handleToggleGroupDuplicates}
            initialSubView={settingsNav.subView}
            navigationNonce={settingsNav.nonce}
            showAppIcon={!isDrawerStyle}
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
              onDeleteAccount: cloudSync.deleteAccount,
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
                lastSuccessMap={feedLastSuccessMap}
                onRetryAll={handleRefreshFeeds}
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
              <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Torna alle opzioni</span>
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
        </Suspense>
        </div>
      </main>

      {/* Bottom Navigation Bar (smartphone & tablet) — hidden in Menù a panino mode */}
      {!isDrawerStyle && (
      <nav
        aria-label="Navigazione principale"
        className={`fixed bottom-0 inset-x-0 z-30 border-t safe-pb safe-px ${
          isMinimal
            ? 'bg-pal-mist/92 dark:bg-pal-dark-bg/92 backdrop-blur-lg border-pal-lilac/60 dark:border-white/[0.08]'
            : 'bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md border-pal-lilac/65 dark:border-pal-amethyst/25'
        }`}
      >
        <div
          className={`max-w-xl mx-auto grid ${
            (() => {
              const count =
                3 +
                (navVisibility.telegram ? 1 : 0) +
                (navVisibility.youtube ? 1 : 0) +
                (navVisibility.amazon ? 1 : 0);
              return count === 3
                ? 'grid-cols-3'
                : count === 4
                  ? 'grid-cols-4'
                  : count === 5
                    ? 'grid-cols-5'
                    : 'grid-cols-6';
            })()
          } h-16 px-1 items-center gap-0.5`}
        >
          <button
            type="button"
            onClick={handleOpenFeedView}
            aria-current={activeView === 'feed' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[10px] sm:text-[11px] whitespace-nowrap transition-colors ${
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

          {navVisibility.telegram && (
            <button
              type="button"
              onClick={handleOpenTelegramView}
              aria-current={activeView === 'telegram' ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[10px] sm:text-[11px] whitespace-nowrap transition-colors ${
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
          )}

          {navVisibility.youtube && (
            <button
              type="button"
              onClick={handleOpenYouTubeView}
              aria-current={activeView === 'youtube' ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[10px] sm:text-[11px] whitespace-nowrap transition-colors ${
                activeView === 'youtube'
                  ? isMinimal
                    ? 'font-bold text-pal-royal dark:text-pal-amethyst'
                    : 'font-semibold text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                  : 'font-medium text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
              }`}
            >
              <Video className="w-5 h-5" />
              <span>YouTube</span>
              {isMinimal && activeView === 'youtube' && (
                <span
                  aria-hidden="true"
                  className="h-1 w-1 rounded-full bg-pal-royal dark:bg-pal-amethyst"
                />
              )}
            </button>
          )}

          {navVisibility.amazon && (
            <button
              type="button"
              onClick={handleOpenAmazonView}
              aria-current={activeView === 'amazon' ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[10px] sm:text-[11px] whitespace-nowrap transition-colors ${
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
          )}

          <button
            type="button"
            onClick={handleOpenAlertsView}
            aria-current={activeView === 'alerts' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[10px] sm:text-[11px] whitespace-nowrap transition-colors ${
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
            aria-label="Opzioni"
            aria-current={activeView === 'settings' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[10px] sm:text-[11px] whitespace-nowrap transition-colors ${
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
          youtubeCount={youtubeFeeds.length}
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
          onOpenYouTube={handleOpenYouTubeView}
          onOpenAmazon={handleOpenAmazonView}
          onOpenAlerts={handleOpenAlertsView}
          onOpenSettings={handleOpenSettingsView}
          navVisibility={navVisibility}
        />
      )}

      <TelegramImportModal
        open={settingsTelegramImportOpen}
        existingChannels={telegramChannels}
        onClose={() => setSettingsTelegramImportOpen(false)}
        onAddChannel={handleAddTelegramChannel}
      />

      {/* Modals */}
      {globalSearchOpen && (
        <GlobalSearchDialog
          rss={articles.filter((a) => !youtubeFeedIdSet.has(a.feedId) && !isYouTubeUrl(a.link))}
          telegram={Object.values(telegramPostsByChannel).flat()}
          saved={savedArticles}
          amazon={amazonProducts}
          youtubeFeeds={youtubeFeeds}
          mutedKeywords={mutedKeywords}
          onClose={() => setGlobalSearchOpen(false)}
          onOpenArticle={handleOpenReader}
          onOpenProduct={(id) => { handleOpenAmazonView(); handleSelectAmazonProduct(id); }}
        />
      )}
      <ReaderDrawer
        article={readerArticle}
        onClose={handleCloseReader}
        onReadingComplete={handleReadingComplete}
        onExternalRead={(art) => {
          readingStats.recordExternalOpen(art);
          handleMarkArticleRead(art.articleKey);
        }}
        onImageResolved={handleArticleImageResolved}
        isSaved={Boolean(readerArticle && savedKeySet.has(readerArticle.articleKey))}
        onToggleSave={handleToggleSaveArticle}
        isRead={Boolean(readerArticle && readKeySet.has(readerArticle.articleKey))}
        onToggleRead={handleToggleReadArticle}
        annotation={readerArticle ? annotations[readerArticle.articleKey] : undefined}
        collections={savedCollections}
        onUpdateAnnotation={handleUpdateAnnotation}
        onCreateCollection={handleCreateCollection}
        relatedArticles={
          readerArticle ? (relatedByArticleKey[readerArticle.articleKey] ?? []) : []
        }
        onOpenRelated={handleOpenReader}
        autoSummarize={readerAutoSummarize}
        ttsVoice={library.ttsVoice}
        ttsDeviceVoiceUri={library.ttsDeviceVoiceUri}
        ttsRate={library.ttsRate}
        onSetTtsRate={library.setTtsRate}
      />

      <ShareActionModal
        payload={incomingShare}
        onClose={() => setIncomingShare(null)}
        onSaveArticle={(p) => {
          const host = (() => {
            try {
              return new URL(p.url).hostname.replace(/^www\./, '');
            } catch {
              return 'Link condiviso';
            }
          })();
          const synthetic: Article = {
            id: `shared_${Date.now()}`,
            articleKey: `shared:${p.url}`,
            feedId: 'shared',
            title: p.title || host,
            link: p.url,
            sourceName: host,
            sourceUrl: p.url,
            faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
            category: 'Generale',
            author: '',
            publishedAt: new Date().toISOString(),
            excerpt: p.url,
            paragraphs: [],
            imageUrl: '',
            readMinutes: 1,
          };
          if (!savedKeySet.has(synthetic.articleKey)) {
            handleToggleSaveArticle(synthetic);
          }
          setActiveToast({
            item: {
              id: `share_saved_${Date.now()}`,
              articleKey: synthetic.articleKey,
              matchedTags: ['Salvato'],
              title: synthetic.title,
              sourceName: host,
              category: 'Generale',
              link: p.url,
              publishedAt: synthetic.publishedAt,
              receivedAt: synthetic.publishedAt,
              read: true,
            },
            extraCount: 0,
          });
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
          toastTimerRef.current = setTimeout(() => setActiveToast(null), 4000);
        }}
        onOpenInReader={(p) => {
          const host = (() => {
            try {
              return new URL(p.url).hostname.replace(/^www\./, '');
            } catch {
              return 'Link condiviso';
            }
          })();
          handleOpenReader({
            id: `shared_${Date.now()}`,
            articleKey: `shared:${p.url}`,
            feedId: 'shared',
            title: p.title || host,
            link: p.url,
            sourceName: host,
            sourceUrl: p.url,
            faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
            category: 'Generale',
            author: '',
            publishedAt: new Date().toISOString(),
            excerpt: '',
            paragraphs: [],
            imageUrl: '',
            readMinutes: 2,
          });
        }}
        onAddFeed={(p) => {
          setSharedAddFeedUrl(p.url);
        }}
        onTrackAmazon={() => {
          setActiveView('amazon');
        }}
        onAddTelegram={() => {
          setActiveView('telegram');
        }}
        onOpenYouTube={() => {
          setActiveView('youtube');
        }}
      />

      <AddSiteModal
        open={Boolean(sharedAddFeedUrl) || youtubeAddChannelOpen}
        existingFeeds={library.feeds}
        categories={library.allCategories}
        initialUrl={sharedAddFeedUrl ?? undefined}
        mode={youtubeAddChannelOpen && !sharedAddFeedUrl ? 'youtube' : 'default'}
        onClose={() => {
          setSharedAddFeedUrl(null);
          setYoutubeAddChannelOpen(false);
        }}
        onRequestAddFeed={library.requestAddFeed}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
