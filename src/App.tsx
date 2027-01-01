import {openEditorialSite} from './lib/openEditorialSite';
import {canFetchEditorialFeed} from './lib/editorialRegistry';
import {QUEST_ENABLED} from './lib/questFlags';
import {useMiaoQuest} from './hooks/useMiaoQuest';
import {MiaoQuestView} from './components/MiaoQuestView';
import {effectiveSectionTags} from "./lib/notifications";
import {TagControlDialog} from './components/TagControlDialog';
import {filterTelegramAlertTags} from './lib/notifications';
import {openYouTubeNative,installYouTubeLinkHandler} from './lib/openYouTube';
import {loadWeatherAccountPrefs,applyWeatherAccountPrefs,WEATHER_CHANGED} from './lib/miaoWeather';
import {ChangelogDialog,SetupWizard,NotificationSetupDialog} from './components/LaunchExperience';
import {initialLaunchExperience,completeLaunchExperience,markSetupPending,needsNotificationSetup,markNotificationSetup} from './lib/launchExperience';
import { useContribution } from './hooks/useContribution';
import { ContributionConsent } from './components/ContributionConsent';
import { readErrorLogs } from './lib/errorLogger';
import { APP_VERSION, IS_MIGRATION_PREVIEW } from './lib/appInfo';
import { nextDigestDelay } from './lib/digestSchedule';
import { isNetworkOnline, OfflineError, createForegroundRefreshScheduler } from './lib/networkAvailability';
import { advanceVerifiedTimestamp } from './lib/statusFormatting';
import {usePersonalPalettes,savePersonalPalettes} from './lib/customPalettes';
import type {CloudPreferencesPayload} from './lib/cloudSync';
import { isAmazonObservationCurrent, isAmazonRefreshTargetCurrent } from './lib/amazonRefreshGuard';
import {loadFeedView,saveFeedView,orderFeedClusters,type FeedOrder} from './lib/feedViewPrefs';
import { useAmazonProductsState } from './hooks/useAmazonProductsState';
import { BackoffError, retryAtForError } from './lib/requestBackoff';
import { beginMeasuredRefresh, recordDiagnosticError, countBackgroundWake } from './lib/diagnosticCounters';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { SourceFavicon } from './components/ArticleImage';
import { BottomNavV2 } from './components/BottomNavV2';
import { DesktopWidgetBar } from './components/DesktopWidgetBar';
import { selectDigestArticles } from './lib/digestSelection';
import { ArticleActionsDialog } from './components/ArticleActionsDialog';
import { loadHiddenArticleKeys, saveHiddenArticleKeys, loadGesturePreferences, saveGesturePreferences, hasSeenGestureTutorial, markGestureTutorialSeen, isTouchGestureDevice, shouldOfferGestureTutorial, type GesturePreferences } from './lib/articleGestures';
import { ArticleGestureContext } from './hooks/useArticleGestures';
import { GestureTutorial } from './components/GestureTutorial';
import { DigestView } from './components/DigestView';
import { consumePendingNativeDigest, DIGEST_OPEN_EVENT, DIGEST_SAVED_EVENT, loadLatestDigest, rememberLatestDigest, resolveDigestArticle, sanitizeDigestSnapshot, type DigestSnapshot } from './lib/digestNotification';
import { SourcesHubView, type SourcesHubTab } from './components/SourcesHubView';
import { TodayView } from './components/TodayView';
import {clearManualCoverLoads} from './components/ArticleCover';
import {buildUnifiedFeed,EMPTY_FEED_MODEL,NO_READ_FILTER} from './lib/unifiedFeed';
import { ReadingStatsView } from './components/ReadingStatsView';
import {
  UnifiedFeedView,
  type UnifiedPlatformFilter,
} from './components/UnifiedFeedView';
import {
  isWithinQuietHours,
  loadDashboardPrefs,
  saveDashboardPrefs,
  type DashboardPreferences,
} from './lib/dashboardPrefs';
import type { StarterFeedInput } from './components/WelcomeOnboarding';

const AddSiteModal = lazy(() =>
  import('./components/AddSiteModal').then((m) => ({ default: m.AddSiteModal }))
);
const AmazonView = lazy(() =>
  import('./components/AmazonView').then((m) => ({ default: m.AmazonView }))
);
const GlobalSearchDialog = lazy(() =>
  import('./components/GlobalSearchDialog').then((m) => ({
    default: m.GlobalSearchDialog,
  }))
);
const KeyboardShortcutsModal = lazy(() =>
  import('./components/KeyboardShortcutsModal').then((m) => ({
    default: m.KeyboardShortcutsModal,
  }))
);
const NotificationsView = lazy(() =>
  import('./components/NotificationsView').then((m) => ({
    default: m.NotificationsView,
  }))
);
const ReaderDrawer = lazy(() =>
  import('./components/ReaderDrawer').then((m) => ({ default: m.ReaderDrawer }))
);
const SavedView = lazy(() =>
  import('./components/SavedView').then((m) => ({ default: m.SavedView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const ShareActionModal = lazy(() =>
  import('./components/ShareActionModal').then((m) => ({
    default: m.ShareActionModal,
  }))
);
const SitesView = lazy(() =>
  import('./components/SitesView').then((m) => ({ default: m.SitesView }))
);
const TelegramView = lazy(() =>
  import('./components/TelegramView').then((m) => ({ default: m.TelegramView }))
);
const WelcomeOnboarding = lazy(() =>
  import('./components/WelcomeOnboarding').then((m) => ({
    default: m.WelcomeOnboarding,
  }))
);
const YouTubeView = lazy(() =>
  import('./components/YouTubeView').then((m) => ({ default: m.YouTubeView }))
);
import { useCloudSync } from './hooks/useCloudSync';
import { useFeedLibrary } from './hooks/useFeedLibrary';
import type { FeedEdit } from './lib/feedEdit';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { useYouTubeContent } from './hooks/useYouTubeContent';
import { useReadingStats } from './hooks/useReadingStats';
import { useKeyboardViewport } from './hooks/useKeyboardViewport';
import {
  clearArchivedArticles,
  loadArchivedArticles,
  mergeArticlesWithArchive, reuseArticleList,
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
import {
  isYouTubeFeed,
  isYouTubeUrl,
} from './lib/youtube';
import {
  fetchTelegramChannel,
  isTelegramFeedId,
  loadTelegramChannels,
  loadTelegramPostsCache,
  saveTelegramChannels,
  saveTelegramPostsCache,
  type TelegramChannel,
  type TelegramChannelStatus,
} from './lib/telegram';
import {
  clearNativeWidgetArchive,
  clearTemporaryNetworkCaches, pruneTemporaryNetworkCaches, trimReaderCaches,
  consumePendingNativeWidgetAction,
  consumePendingNativeWidgetMutations,
  fetchBatchFeeds,
  syncNativeWidget,
  syncNativeWidgetArticleState,
  syncNativeWidgetConfig,
  syncNativeWidgetTextSize,
} from './lib/clientRss';
import {
  readWidgetConfig,
  readWidgetTextSize,
  writeWidgetTextSize,
  type WidgetQuickActionId,
} from './lib/widgetSettings';
import { useAmoledEnabled } from './lib/settingsPrefs';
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
  normalizedAlertUrl,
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
  saveAmazonLastSuccessMap,
  saveFeedLastSuccessMap,
} from './lib/statusFormatting';
import {
  getSwatchByIndex,
  isSafeHttpUrl,
  type ActiveView,
  type Article,
  type FeedFetchStatus,
  type FeedSource,
} from './types/feed';

const INFINITE_PAGE_SIZE = 24;

export default function App() {
  const [notificationIntro,setNotificationIntro]=useState(false);
  const [launchExperience,setLaunchExperience]=useState(()=>IS_MIGRATION_PREVIEW?null:initialLaunchExperience(APP_VERSION));
  useEffect(()=>{if(launchExperience==='setup')markSetupPending();},[launchExperience]);
  const library = useFeedLibrary();
  const readingStats = useReadingStats();
  const keyboardVisible = useKeyboardViewport();
  const [activeView, setActiveView] = useState<ActiveView>('today');
  const [gesturePrefs, setGesturePrefs] = useState(loadGesturePreferences);
  const [gestureTutorialSeen, setGestureTutorialSeen] = useState(hasSeenGestureTutorial);
  const [gestureTutorialMode, setGestureTutorialMode] = useState<'auto' | 'manual' | null>(null);
  const handleUpdateGesturePrefs = useCallback((next: GesturePreferences) => {
    saveGesturePreferences(next);
    setGesturePrefs(next);
  }, []);
  const openGestureTutorial = useCallback((mode: 'auto' | 'manual') => {
    markGestureTutorialSeen();
    setGestureTutorialSeen(true);
    setGestureTutorialMode(mode);
  }, []);
  const closeGestureTutorial = useCallback(() => setGestureTutorialMode(null), []);

  const [openedDigest, setOpenedDigest] = useState<DigestSnapshot | null>(null);
  const [latestDigest, setLatestDigest] = useState<DigestSnapshot | null>(loadLatestDigest);
  const [digestBackView, setDigestBackView] = useState<'today' | 'alerts'>('alerts');
  const [actionArticle, setActionArticle] = useState<Article | null>(null);
  const [hiddenArticleKeys, setHiddenArticleKeys] = useState<string[]>(loadHiddenArticleKeys);
  const hiddenKeys = useMemo(() => new Set(hiddenArticleKeys), [hiddenArticleKeys]);
  const [hiddenUndoKey, setHiddenUndoKey] = useState<string | null>(null);
  useEffect(() => {
    if (!hiddenUndoKey) return;
    const timeout = window.setTimeout(() => setHiddenUndoKey(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [hiddenUndoKey]);
  const hideArticle = useCallback((article: Article) => {
    setHiddenArticleKeys(prev => {
      const next = [...prev.filter(key => key !== article.articleKey), article.articleKey].slice(-2000);
      saveHiddenArticleKeys(next);
      return next;
    });
    setHiddenUndoKey(article.articleKey);
  }, []);
  const restoreHidden = useCallback((key?: string) => {
    setHiddenArticleKeys(prev => {
      const next = key ? prev.filter(k => k !== key) : [];
      saveHiddenArticleKeys(next);
      return next;
    });
    setHiddenUndoKey(null);
  }, []);
  const [dashboardPrefs, setDashboardPrefs] = useState<DashboardPreferences>(() =>
    loadDashboardPrefs()
  );
  const [unifiedPlatformFilter, setUnifiedPlatformFilter] =
    useState<UnifiedPlatformFilter>(()=>loadFeedView().platform);
  const [feedOrder,setFeedOrder]=useState<FeedOrder>(()=>loadFeedView().order);
  const [sourcesHubTab, setSourcesHubTab] = useState<SourcesHubTab>('rss');
  const [settingsNav, setSettingsNav] = useState<{
    subView: 'main' | 'notifications' | 'cloud';
    nonce: number;
  }>({ subView: 'main', nonce: 0 });
  const [rssAddRequested, setRssAddRequested] = useState(false);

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
  const { products: amazonProducts, write: setAmazonProducts, ref: amazonProductsRef } = useAmazonProductsState();
  const [amazonStatuses, setAmazonStatuses] = useState<
    Record<string, AmazonProductStatus>
  >({});
  const [checkingAmazonAll, setCheckingAmazonAll] = useState(false);
  const [openedAmazonProductId, setOpenedAmazonProductId] = useState<string | null>(
    null
  );
  const [unreadOnly, setUnreadOnly] = useState(()=>loadFeedView().unreadOnly);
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
  const [sharedFollowDraft, setSharedFollowDraft] = useState<{ kind: 'amazon' | 'telegram'; url: string } | null>(null);
  const clearSharedFollowDraft = useCallback(() => setSharedFollowDraft(null), []);
  const [sharedAddFeedUrl, setSharedAddFeedUrl] = useState<string | null>(null);
  const [youtubeAddChannelOpen, setYoutubeAddChannelOpen] = useState(false);
  const [feedStatuses, setFeedStatuses] = useState<Record<string, FeedFetchStatus>>({});
  const [loadingFeeds, setLoadingFeeds] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [feedLastSuccessMap, setFeedLastSuccessMap] = useState<Record<string, string>>(
    () => loadFeedLastSuccessMap()
  );
  const [amazonLastSuccessMap, setAmazonLastSuccessMap] = useState<Record<string, string>>(
    () => loadAmazonLastSuccessMap()
  );
  const [telegramLastUpdated, setTelegramLastUpdated] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>(()=>loadFeedView().category);
  useEffect(()=>saveFeedView({platform:unifiedPlatformFilter,category:selectedCategory,unreadOnly,order:feedOrder}),[unifiedPlatformFilter,selectedCategory,unreadOnly,feedOrder]);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [swipedReadKeys,setSwipedReadKeys]=useState<ReadonlySet<string>>(()=>new Set());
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
  const gestureTutorialBlocked = Boolean(launchExperience || readerArticle || actionArticle || globalSearchOpen || incomingShare ||
    sharedAddFeedUrl || youtubeAddChannelOpen || shortcutsOpen || keyboardVisible);
  useEffect(() => {
    if (gestureTutorialMode || !shouldOfferGestureTutorial({
      seen: gestureTutorialSeen, enabled: gesturePrefs.enabled, touch: isTouchGestureDevice(),
      view: activeView, blocked: gestureTutorialBlocked,
    })) return;
    // Allow cold-start native notification / widget actions to route before tutoring.
    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      if (document.visibilityState !== 'visible') return;
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') openGestureTutorial('auto');
      }, 750);
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [gestureTutorialSeen, gesturePrefs.enabled, activeView, gestureTutorialBlocked, gestureTutorialMode, openGestureTutorial]);
  useEffect(() => {
    if (gestureTutorialMode && (gestureTutorialBlocked ||
        (gestureTutorialMode === 'auto' && activeView !== 'today' && activeView !== 'feed') ||
        (gestureTutorialMode === 'manual' && activeView !== 'settings'))) closeGestureTutorial();
  }, [gestureTutorialMode, gestureTutorialBlocked, activeView, closeGestureTutorial]);

  const [readerAutoSummarize, setReaderAutoSummarize] = useState(false);
  const [readerAutoSpeak, setReaderAutoSpeak] = useState(false);
  const amoledEnabled = useAmoledEnabled();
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
  const lastAmazonRefreshMsRef = useRef<number>(0);
  const firstAmazonScheduleRef = useRef<number>(0);
  const notifSettingsRef = useRef<NotificationSettings>(notificationSettings);
  notifSettingsRef.current = notificationSettings;
  const notifiedKeysRef = useRef<string[]>(readNotifiedArticleKeys());
  const hasSeededKeysRef = useRef<boolean>(notifiedKeysRef.current.length > 0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const personalPalettes = usePersonalPalettes();
  const [weatherAccountPrefs,setWeatherAccountPrefs]=useState(loadWeatherAccountPrefs);
  useEffect(()=>{const update=()=>setWeatherAccountPrefs(prev=>{const next=loadWeatherAccountPrefs();return JSON.stringify(prev)===JSON.stringify(next)?prev:next;});window.addEventListener(WEATHER_CHANGED,update);return()=>window.removeEventListener(WEATHER_CHANGED,update);},[]);
  const [tagControl,setTagControl]=useState<'all'|'telegram'|null>(null);
  const cloudPreferences = useMemo<CloudPreferencesPayload>(
    () => ({
      personalPalettes,
      feedTags:notificationSettings.feedTags??[],
      dashboard:dashboardPrefs,
      weather:weatherAccountPrefs,
      feedView: {platform:unifiedPlatformFilter,category:selectedCategory,unreadOnly,order:feedOrder},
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
      reading:{schema:1,clearedAt:readingStats.clearedAt,sessions:readingStats.sessions},
    }),
    [
      personalPalettes, dashboardPrefs, weatherAccountPrefs, unifiedPlatformFilter, selectedCategory, unreadOnly, feedOrder,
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
      readingStats.trackingEnabled,readingStats.sessions,readingStats.clearedAt,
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
      applyPreferences: (prefs: CloudPreferencesPayload,replaceReading=false) => {
        readingStats.applyCloudReadingStats(prefs.reading,replaceReading);
        if(prefs.personalPalettes) savePersonalPalettes(prefs.personalPalettes);
        if(prefs.dashboard){setDashboardPrefs(prefs.dashboard);saveDashboardPrefs(prefs.dashboard);}
        if(prefs.weather)applyWeatherAccountPrefs(prefs.weather);
        if(prefs.feedView) {
          setUnifiedPlatformFilter(prefs.feedView.platform);
          setSelectedCategory(prefs.feedView.category);
          setUnreadOnly(prefs.feedView.unreadOnly);
          setFeedOrder(prefs.feedView.order);
        }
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
        // Notification master switch and battery-saver policy are device-local.
        const localNotifications=readNotificationSettings();
        const nextNotifications={...prefs.notificationSettings,enabled:localNotifications.enabled,feedTags:prefs.feedTags??prefs.notificationSettings.feedTags??localNotifications.feedTags,respectBatterySaver:localNotifications.respectBatterySaver!==false,telegramSilentTags:localNotifications.telegramSilentTags,quietHoursEnabled:localNotifications.quietHoursEnabled,quietHoursStart:localNotifications.quietHoursStart,quietHoursEnd:localNotifications.quietHoursEnd};
        setNotificationSettings(nextNotifications);
        writeNotificationSettings(nextNotifications);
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
      readingStats.setTrackingEnabled,readingStats.applyCloudReadingStats,
    ]
  );

  const cloudSync = useCloudSync(cloudSyncLocalState, cloudSyncHandlers);
  const quest = useMiaoQuest(cloudSync.user?.uid??null,cloudSync.user?.emailVerified===true,cloudSync.authReady,cloudSync.autoSyncEnabled);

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

  const rssFollowedFeeds=useMemo(()=>library.feeds.filter(f=>!isYouTubeFeed(f)),[library.feeds]);
  const youtubeFeeds = useMemo(
    () => library.feeds.filter(isYouTubeFeed),
    [library.feeds]
  );

  const {videos:youtubeVideoItems, loading:loadingYouTube, loadError:youtubeError, lastUpdated:youtubeLastUpdated, statuses:youtubeStatuses, refresh:refreshYouTube, clear:clearYouTube} = useYouTubeContent(youtubeFeeds);
  const enabledYouTubeCount = youtubeFeeds.filter(f=>f.enabled).length;

  const youtubeFeedIdSet = useMemo(
    () => new Set(youtubeFeeds.map((f) => f.id)),
    [youtubeFeeds]
  );

  const enabledFeeds = useMemo(() => rssFollowedFeeds.filter(f => f.enabled), [rssFollowedFeeds]);
  const subscribedRssIds = useMemo(() => new Set(rssFollowedFeeds.map(f=>f.id)), [rssFollowedFeeds]);

  // Pausing hides a feed but must not delete its offline archive. Remove only actually unfollowed sources.
  useEffect(() => {
    const { merged } = mergeArticlesWithArchive(articlesRef.current, [], subscribedRssIds);
    if (merged !== articlesRef.current) { articlesRef.current = merged; setArticles(merged); saveArchivedArticles(merged); }
  }, [subscribedRssIds]);

  const enabledTelegramChannels = useMemo(
    () => telegramChannels.filter((c) => c.enabled),
    [telegramChannels]
  );

  const contribution=useContribution({version:APP_VERSION,enabledSources:{rss:enabledFeeds.length,telegram:enabledTelegramChannels.length,youtube:enabledYouTubeCount,amazon:amazonProducts.filter(p=>p.enabled).length},foregroundMinutes:notificationSettings.autoRefreshMinutes||0,backgroundEnabled:notificationSettings.backgroundEnabled!==false,lastRssSync:lastUpdated,cloudStatus:cloudSync.status,lastCloudSync:cloudSync.lastSyncedAt,recordedErrors:readErrorLogs().length},!gestureTutorialBlocked&&!gestureTutorialMode&&(gestureTutorialSeen||!gesturePrefs.enabled||!isTouchGestureDevice())&&(activeView==='today'||activeView==='feed'));

  const enabledTelegramSignature = useMemo(
    () =>
      enabledTelegramChannels
        .map((c) => JSON.stringify([c.id,c.username,c.category]))
        .sort()
        .join(';;'),
    [enabledTelegramChannels]
  );

  const refreshableFeeds=useMemo(()=>enabledFeeds.filter(f=>canFetchEditorialFeed(f.url)),[enabledFeeds]);
  const enabledFeedsSignature = useMemo(
    () =>
      enabledFeeds
        .map((f) => JSON.stringify([f.id,f.url,f.name,f.category,f.siteUrl,f.faviconUrl]))
        .sort()
        .join(';;'),
    [enabledFeeds]
  );

  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef(0);
  const fetchScopeRef = useRef('');
  const telegramRequestRef = useRef<{scope:string;controller:AbortController}|null>(null);
  const amazonCheckingRef = useRef(false);
  const amazonProductRequests = useRef(new Set<string>());
  const lastForegroundRefreshRef = useRef(Date.now());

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
    const alreadyRead=new Set(loadReadArticleKeys());
    const deliveredUrls=new Set(readNotificationHistory().filter(n=>n.kind!=='amazon_price').map(n=>normalizedAlertUrl(n.link)).filter(Boolean));
    const created: TagNotificationItem[] = [];
    const nowIso = new Date().toISOString();

    const channelById = new Map(
      telegramChannelsRef.current.map((ch) => [ch.id, ch])
    );

    for (const art of candidates) {
      if (seenSet.has(art.articleKey)) continue;
      seenSet.add(art.articleKey);
      notifiedKeysRef.current.push(art.articleKey);

      const normalized=normalizedAlertUrl(art.link);
      if(alreadyRead.has(art.articleKey)||(normalized&&deliveredUrls.has(normalized)))continue;
      const isTg = isTelegramFeedId(art.feedId);
      if (isTg && settings.telegramPushEnabled === false) continue;

      const tgChannel = isTg ? channelById.get(art.feedId) : undefined;
      const effectiveTags=effectiveSectionTags(settings,isTg,tgChannel?.enabled?tgChannel.tags:[]);
      if (effectiveTags.length === 0) continue;

      const matchedTags = matchArticleAgainstTags(art, isTg?filterTelegramAlertTags(effectiveTags,settings.telegramSilentTags):effectiveTags);
      if (matchedTags.length === 0) continue;

      if(normalized)deliveredUrls.add(normalized);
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
        platform: isTg ? 'telegram' : 'feed',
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

    // Respect quiet hours / Focus mode before firing system notifications
    const quiet =
      notifSettingsRef.current.quietHoursEnabled === true &&
      isWithinQuietHours(
        notifSettingsRef.current.quietHoursStart,
        notifSettingsRef.current.quietHoursEnd
      );
    if (!quiet) {
      // Fire up to 3 system notifications per refresh cycle to avoid flooding
      created.slice(0, 3).forEach((item) => {
        dispatchSystemTagNotification(item);
      });
    }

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
      if (fetchAbortRef.current && !fetchAbortRef.current.signal.aborted && fetchScopeRef.current === enabledFeedsSignature) return;
      fetchAbortRef.current?.abort();
      fetchScopeRef.current = enabledFeedsSignature;
      const requestSeq = ++fetchSeqRef.current;

      if (refreshableFeeds.length === 0) {
        fetchAbortRef.current = null;
        setFeedStatuses({});
        setLoadingFeeds(false);
        setFetchError(null);
        return;
      }

      const controller = new AbortController();
      fetchAbortRef.current = controller;

      const finishMeasurement=beginMeasuredRefresh('rss');
      let succeededCount=0, failedCount=refreshableFeeds.length;
      setLoadingFeeds(true);
      if (!silent) {
        setFetchError(null);
      }
      try {
        const data = await fetchBatchFeeds(
          refreshableFeeds.map((f) => ({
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
        const { merged, newlyAdded } = mergeArticlesWithArchive(
          articlesRef.current,
          incoming,
          subscribedRssIds
        );

        if(merged!==articlesRef.current){
          articlesRef.current=merged;
          setArticles(merged);
          saveArchivedArticles(merged);
        }

        if (newlyAdded.length > 0 || !hasSeededKeysRef.current) {
          processTagNotifications(hasSeededKeysRef.current ? newlyAdded : merged.filter(a=>enabledFeeds.some(f=>f.id===a.feedId)));
        }

        const nowIso = data.fetchedAt || new Date().toISOString();
        const statusMap: Record<string, FeedFetchStatus> = {};
        const okUpdates: Record<string, string> = {};
        if (Array.isArray(data.feedStatuses)) {
          for (const st of data.feedStatuses as FeedFetchStatus[]) {
            statusMap[st.feedId] = st;
            if (st.ok) {
              succeededCount += 1;
              // Cache hits must not pretend to be fresh network syncs.
              const actual = st.validatedAt || (st.fromCache ? null : nowIso);
              if(actual && Number.isFinite(Date.parse(actual))) okUpdates[st.feedId] = actual;
            } else if (st.error) {
              recordDiagnosticError('rss',st.error);
              if(st.error.startsWith('Aggiornamento sospeso temporaneamente'))continue;
              const failedFeed = refreshableFeeds.find((f) => f.id === st.feedId);
              logAppError({
                source: 'rss',
                message: st.error,
                details: failedFeed ? failedFeed.name : st.feedId,
              });
            }
          }
        }
        failedCount=Math.max(0,refreshableFeeds.length-succeededCount);
        setFeedStatuses(statusMap);
        if (Object.keys(okUpdates).length > 0) {
          setFeedLastSuccessMap((prev) => {
            const next = { ...prev };
            for(const [id,actual] of Object.entries(okUpdates)){
              if(!next[id] || Date.parse(actual)>Date.parse(next[id]))next[id]=actual;
            }
            saveFeedLastSuccessMap(next);
            return next;
          });
        }
        const latestVerified = Object.values(okUpdates).sort().at(-1);
        if(latestVerified) setLastUpdated(prev=>!prev||Date.parse(latestVerified)>Date.parse(prev)?latestVerified:prev);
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
        finishMeasurement(succeededCount,failedCount,controller.signal.aborted||requestSeq!==fetchSeqRef.current);
        if (requestSeq === fetchSeqRef.current) {
          fetchAbortRef.current = null;
          setLoadingFeeds(false);
        }
      }
    },
    [enabledFeeds, refreshableFeeds, enabledFeedsSignature, processTagNotifications, subscribedRssIds]
  );

  const handleEditFeed = useCallback((original: FeedSource, edit: FeedEdit) => {
    const result=library.requestEditFeed(original,edit);
    if(result.ok && result.urlChanged){
      // Do not display a validation time or error from the old URL for the new one.
      setFeedStatuses(prev=>{const next={...prev};delete next[original.id];return next;});
      setFeedLastSuccessMap(prev=>{const next={...prev};delete next[original.id];saveFeedLastSuccessMap(next);return next;});
      if(enabledFeeds.some(feed=>feed.id===original.id)){
        fetchAbortRef.current?.abort();
        fetchAbortRef.current=null;
        ++fetchSeqRef.current;
      }
    }
    return result;
  }, [library.requestEditFeed,enabledFeeds]);

  useEffect(() => {
    fetchAllFeeds(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabledFeedsSignature]);

  const fetchTelegramChannels = useCallback(
    async (forceRefresh = false) => {
      const activeChannels = telegramChannelsRef.current.filter((c) => c.enabled);
      const scope = activeChannels.map(c=>JSON.stringify([c.id,c.username,c.category])).sort().join(';;');
      if (telegramRequestRef.current?.scope === scope) return;
      telegramRequestRef.current?.controller.abort();
      telegramRequestRef.current = activeChannels.length ? {scope,controller:new AbortController()} : null;
      const request = telegramRequestRef.current;
      if (activeChannels.length === 0) {
        setTelegramStatuses({});
        setLoadingTelegram(false);
        return;
      }

      const finishMeasurement=beginMeasuredRefresh('telegram');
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
              signal:request?.controller.signal,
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
            if(!request?.controller.signal.aborted)recordDiagnosticError('telegram',err);
            nextStatuses[ch.id] = {
              channelId: ch.id,
              ok: false,
              count: 0,
              retryAt:retryAtForError(err),
              error:
                err instanceof Error && err.message
                  ? err.message
                  : 'Canale non raggiungibile.',
            };
          }
        })
      );

      const successfulChannels=Object.values(nextStatuses).filter(st=>st.ok).length;
      finishMeasurement(successfulChannels,activeChannels.length-successfulChannels,telegramRequestRef.current!==request||request?.controller.signal.aborted===true);
      if (telegramRequestRef.current !== request) return;
      telegramRequestRef.current = null;
      setTelegramStatuses((prev) => ({ ...prev, ...nextStatuses }));
      const latest=Object.values(nextStatuses).filter(st=>st.ok&&st.fetchedAt&&Number.isFinite(Date.parse(st.fetchedAt))).map(st=>st.fetchedAt!).sort().at(-1);
      if (latest) setTelegramLastUpdated(prev=>advanceVerifiedTimestamp(prev,latest));
      if (Object.keys(postsMap).length > 0) {
        const current=telegramPostsRef.current;
        let nextPosts=current;
        for(const [id,posts] of Object.entries(postsMap)){
          const next=reuseArticleList(current[id]??[],posts);
          if(next!==current[id]){
            if(nextPosts===current)nextPosts={...current};
            nextPosts[id]=next;
          }
        }
        if(nextPosts!==current){
          telegramPostsRef.current=nextPosts;
          setTelegramPostsByChannel(nextPosts);
          saveTelegramPostsCache(nextPosts);
        }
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

      if (!(notifSettingsRef.current.quietHoursEnabled && isWithinQuietHours(
        notifSettingsRef.current.quietHoursStart, notifSettingsRef.current.quietHoursEnd
      ))) dispatchSystemPriceDropNotification({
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

  const clearAmazonPendingStatus = useCallback((productId: string) => {
    setAmazonStatuses(prev => prev[productId]?.checking
      ? { ...prev, [productId]: { productId, checking: false } }
      : prev);
  }, []);

  const applyAmazonFetchResult = useCallback(
    (productId: string, result: AmazonFetchResult) => {
      const nowIso = result.fetchedAt || new Date().toISOString();
      if (!isAmazonObservationCurrent(amazonProductsRef.current.find(p => p.id === productId), nowIso)) return false;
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
            currency: newPrice !== null ? (result.currency || p.currency) : p.currency,
            currentPrice: newPrice !== null ? newPrice : p.currentPrice,
            listPrice: newPrice !== null && result.listPrice !== null ? result.listPrice : p.listPrice,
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
        [productId]: { productId, checking: false, ok: result.price !== null, retryAt:result.retryAt,
          error: result.price === null ? 'Prezzo momentaneamente non leggibile su questa pagina.' : undefined },
      }));
      return result.price !== null;
    },
    [notifyAmazonPriceDrop]
  );

  const refreshAmazonProduct = useCallback(
    async (
      productId: string,
      forceRefresh = true, measure = true
    ): Promise<AmazonFetchResult | null> => {
      const target = amazonProductsRef.current.find((p) => p.id === productId);
      if (!target || amazonProductRequests.current.has(productId)) return null;
      amazonProductRequests.current.add(productId);
      const finishMeasurement=measure?beginMeasuredRefresh('amazon'):null;
      let priceRead=false;
      let discarded=false;
      const isCurrentTarget = () => isAmazonRefreshTargetCurrent(
        target, amazonProductsRef.current.find(p => p.id === productId)
      );
      const discard = () => {
        discarded=true;
        clearAmazonPendingStatus(productId);
        return null;
      };

      setAmazonStatuses((prev) => ({
        ...prev,
        [productId]: { productId, checking: true },
      }));

      try {
        const result = await fetchAmazonProduct(target.url, { forceRefresh });
        const nowIso = result.fetchedAt || new Date().toISOString();
        if (!isCurrentTarget() || !isAmazonObservationCurrent(target, nowIso)) return discard();

        if (!result.ok) {
          recordDiagnosticError('amazon',result.error);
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
              retryAt: result.retryAt,
              error: result.error,
            },
          }));
          return result;
        }

        priceRead=result.price!==null;
        if(!priceRead)recordDiagnosticError('amazon','Prezzo non leggibile');
        applyAmazonFetchResult(productId, result);
        return result;
      } catch (err) {
        if (!isCurrentTarget()) return discard();
        recordDiagnosticError('amazon',err);
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossibile controllare il prezzo Amazon.';
        if (err instanceof BackoffError || err instanceof OfflineError) {
          discarded = true;
          setAmazonStatuses(prev => ({ ...prev, [productId]: { productId, checking: false, ok: false, error: msg, retryAt:retryAtForError(err) } }));
          return null;
        }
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
      } finally {
        finishMeasurement?.(!discarded&&priceRead?1:0,!discarded&&!priceRead?1:0,discarded);
        amazonProductRequests.current.delete(productId);
      }
    },
    [applyAmazonFetchResult, clearAmazonPendingStatus]
  );

  const refreshAllAmazonProducts = useCallback(
    async (forceRefresh = true) => {
      const targets = amazonProductsRef.current.filter((p) => p.enabled);
      if (targets.length === 0 || amazonCheckingRef.current) return;
      amazonCheckingRef.current = true;
      if (isNetworkOnline()) lastAmazonRefreshMsRef.current = Date.now();
      setCheckingAmazonAll(true);
      const finishMeasurement=beginMeasuredRefresh('amazon');
      let ok=0, failed=0;
      try {
        for (const p of targets) {
          if(!amazonProductsRef.current.some(current=>current.id===p.id&&current.enabled)||amazonProductRequests.current.has(p.id))continue;
          const result=await refreshAmazonProduct(p.id, forceRefresh, false);
          if(result?.ok&&result.price!==null)ok++;else failed++;
        }
      } finally {
        finishMeasurement(ok,failed);
        amazonCheckingRef.current = false;
        setCheckingAmazonAll(false);
      }
    },
    [refreshAmazonProduct]
  );

  const hasEnabledAmazonProducts=amazonProducts.some(p=>p.enabled);
  // Automatic silent refresh every 5 or 10 minutes + resume check when returning to app
  useEffect(() => {
    const minutes = notificationSettings.autoRefreshMinutes;
    if (
      !minutes ||
      (enabledFeeds.length === 0 &&
        enabledTelegramChannels.length === 0 &&
        enabledYouTubeCount === 0 &&
        !hasEnabledAmazonProducts)
    ) {
      return;
    }

    const intervalMs = minutes * 60 * 1000;
    const refreshNews = () => {
      lastForegroundRefreshRef.current = Date.now();
      if (refreshableFeeds.length) void fetchAllFeeds(false, true);
      if (telegramChannelsRef.current.some((c) => c.enabled)) {
        void fetchTelegramChannels(false);
      }
      if (enabledYouTubeCount) void refreshYouTube(false);
    };
    const checkAmazon=()=>{
      const now=Date.now();
      if(amazonProductsRef.current.some(p=>p.enabled)&&
        (!lastAmazonRefreshMsRef.current||now-lastAmazonRefreshMsRef.current>=Math.max(intervalMs,30*60_000)))
        void refreshAllAmazonProducts(true);
    };
    const amazonInterval=Math.max(intervalMs,30*60_000);
    if (!hasEnabledAmazonProducts) firstAmazonScheduleRef.current=0;
    else if (!firstAmazonScheduleRef.current) firstAmazonScheduleRef.current=Date.now()+intervalMs;
    const scheduler=createForegroundRefreshScheduler({
      intervalMs,now:Date.now,lastAttempt:()=>lastForegroundRefreshRef.current,
      visible:()=>document.visibilityState==='visible',online:isNetworkOnline,
      hasNewsWork:()=>Boolean(refreshableFeeds.length||enabledTelegramChannels.length||enabledYouTubeCount),
      nextAmazonAt:()=>!amazonProductsRef.current.some(p=>p.enabled)?null:amazonCheckingRef.current?Date.now()+30_000:(lastAmazonRefreshMsRef.current?lastAmazonRefreshMsRef.current+amazonInterval:firstAmazonScheduleRef.current),
      onWake:countBackgroundWake,
      refresh:refreshNews,checkAmazon,setTimer:(callback,delay)=>window.setTimeout(callback,delay),clearTimer:id=>window.clearTimeout(id),
    });
    scheduler.start();
    document.addEventListener('visibilitychange',scheduler.visibility);
    window.addEventListener('offline',scheduler.offline);
    window.addEventListener('online',scheduler.online);
    return()=>{
      scheduler.stop();
      document.removeEventListener('visibilitychange',scheduler.visibility);
      window.removeEventListener('offline',scheduler.offline);
      window.removeEventListener('online',scheduler.online);
    };

  }, [
    notificationSettings.autoRefreshMinutes,
    enabledFeeds.length,
    refreshableFeeds.length,
    enabledTelegramChannels.length,
    enabledYouTubeCount,
    refreshYouTube,
    hasEnabledAmazonProducts,
    fetchAllFeeds,
    fetchTelegramChannels,
    refreshAllAmazonProducts,
  ]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      fetchSeqRef.current++;
      telegramRequestRef.current?.controller.abort();
      telegramRequestRef.current = null;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(()=>{
    const onVisibility=()=>{if(document.visibilityState!=='visible')pruneTemporaryNetworkCaches();};
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('feedmiao-memory-pressure',trimReaderCaches);
    return()=>{document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('feedmiao-memory-pressure',trimReaderCaches);};
  },[]);

  // Keep Android home screen widget updated without wiping cached items during cold-start loading
  useEffect(() => {
    if (articles.length > 0 || enabledFeeds.length === 0) {
      const enabledIds=new Set(enabledFeeds.map(f=>f.id));
      syncNativeWidget(articles.filter(a=>enabledIds.has(a.feedId)), rssFollowedFeeds);
    }
  }, [articles, enabledFeeds, rssFollowedFeeds]);

  useEffect(()=>{
    const cfg=readWidgetConfig('default');
    syncNativeWidgetConfig(cfg as unknown as Record<string,unknown>);
    syncNativeWidgetTextSize(readWidgetTextSize());
  },[]);

  // Sync read & saved article links down to Android widget so unread-only filter & bookmark icons stay accurate
  useEffect(() => {
    if(typeof (window as unknown as {SfogliaNative?:{syncWidgetArticleState?:unknown}}).SfogliaNative?.syncWidgetArticleState!=='function')return;
    const readSet = new Set(readArticleKeys);
    const readLinks: string[] = [];
    for (const art of articles) {
      if (readSet.has(art.articleKey) && art.link) {
        readLinks.push(art.link);
      }
    }
    const savedLinks = savedArticles.map((art) => art.link).filter(Boolean);
    syncNativeWidgetArticleState(readLinks, savedLinks);
  }, [articles, readArticleKeys, savedArticles]);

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
          const urls=new Set(prev.filter(n=>n.kind!=='amazon_price').map(n=>normalizedAlertUrl(n.link)).filter(Boolean));
          const fresh = drained.notifications.filter(n=>{
            if(existingIds.has(n.id))return false;existingIds.add(n.id);
            if(n.kind==='amazon_price')return true;
            const url=normalizedAlertUrl(n.link);if(url&&urls.has(url))return false;if(url)urls.add(url);
            return true;
          });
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
            let lastError = p.lastError;
            for (const u of ordered) {
              const uMs = Date.parse(u.recordedAt);
              const addedMs = Date.parse(p.addedAt);
              if (!Number.isFinite(uMs) || (Number.isFinite(addedMs) && uMs < addedMs)) continue;
              history = appendPricePoint(history, u.price, 'auto', u.recordedAt);
              const prevMs = lastCheckedAt ? Date.parse(lastCheckedAt) || 0 : 0;
              if (uMs >= prevMs) {
                currentPrice = u.price;
                lastCheckedAt = new Date(uMs).toISOString();
                lastError = null;
                if (u.isDrop) hasUnreadDrop = true;
              }
            }
            return {
              ...p,
              priceHistory: history,
              currentPrice,
              lastCheckedAt,
              hasUnreadDrop,
              lastError,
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
        respectBatterySaver: notificationSettings.respectBatterySaver !== false,
        tagsEnabled: notificationSettings.enabled,
        telegramPushEnabled: notificationSettings.telegramPushEnabled !== false,
        quietHoursEnabled: notificationSettings.quietHoursEnabled === true,
        quietHoursStart: notificationSettings.quietHoursStart,
        quietHoursEnd: notificationSettings.quietHoursEnd,
        tags: notificationSettings.tags,
        feedTags: notificationSettings.feedTags??[],
        telegramGlobalTags: notificationSettings.telegramGlobalTags ?? [],
        telegramSilentTags: notificationSettings.telegramSilentTags ?? [],
        feeds: enabledFeeds.filter(f=>canFetchEditorialFeed(f.url)).slice(0, 20).map((f) => ({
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

  const feedSources=useMemo(()=>[
    ...enabledFeeds.map(f=>({id:f.id,name:f.name,category:f.category,faviconUrl:f.faviconUrl,platform:'rss' as const,referenceOnly:!canFetchEditorialFeed(f.url)})),
    ...enabledTelegramChannels.map(c=>({id:c.id,name:c.name,category:'Telegram',platform:'telegram' as const})),
    ...youtubeFeeds.filter(f=>f.enabled).map(f=>({id:f.id,name:f.name,category:'YouTube',platform:'youtube' as const})),
  ],[enabledFeeds,enabledTelegramChannels,youtubeFeeds]);
  // Clear stale filters if the user removes or pauses the currently filtered source/category
  useEffect(() => {
    if (selectedSourceId && !feedSources.some(f=>f.id===selectedSourceId&&f.platform===unifiedPlatformFilter)) {
      setSelectedSourceId(null);
    }
  }, [feedSources, selectedSourceId,unifiedPlatformFilter]);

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

  const handleUpdateDashboardPrefs = useCallback((next: DashboardPreferences) => {
    setDashboardPrefs(next);
    saveDashboardPrefs(next);
  }, []);

  const handleOpenTodayView = useCallback(() => {

    setActiveView('today');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenReadingStats = useCallback(() => {

    setActiveView('readingStats');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const openFilteredSource=useCallback((id:string,platform:'rss'|'telegram'|'youtube')=>{
    if(platform==='rss'){const source=rssFollowedFeeds.find(f=>f.id===id);if(source&&!canFetchEditorialFeed(source.url)){openEditorialSite(source.siteUrl);return;}}
    setUnifiedPlatformFilter(platform);setSelectedCategory('Tutti');setSelectedSourceId(id);setUnreadOnly(false);setSwipedReadKeys(new Set());setActiveView('feed');window.scrollTo({top:0,behavior:'auto'});
  },[rssFollowedFeeds]);

  const handleOpenFeedView = useCallback(() => {

    setActiveView('feed');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenSourcesView = useCallback((tab: SourcesHubTab = 'rss') => {

    setSourcesHubTab(tab);
    setActiveView('sources');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenAmazonView = useCallback(() => {

    setSourcesHubTab('amazon');
    setActiveView('sources');
    window.scrollTo({ top: 0, behavior: 'auto' });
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

    setActiveView('saved');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenAlertsView = useCallback(() => {

    setActiveView('alerts');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenSettingsView = useCallback(() => {

    setSettingsNav((prev) => ({ subView: 'main', nonce: prev.nonce + 1 }));
    setActiveView('settings');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenNotificationSettings = useCallback(() => {

    setSettingsNav((prev) => ({ subView: 'notifications', nonce: prev.nonce + 1 }));
    setActiveView('settings');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenSitesInSettings = useCallback(() => setRssAddRequested(true), []);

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
    if (isNetworkOnline()) lastForegroundRefreshRef.current = Date.now();
    if (enabledFeeds.length) void fetchAllFeeds(true);
    if (telegramChannelsRef.current.some(c=>c.enabled)) void fetchTelegramChannels(true);
    if (enabledYouTubeCount) void refreshYouTube(true);
  }, [fetchAllFeeds, fetchTelegramChannels, refreshYouTube, enabledFeeds.length, enabledYouTubeCount]);

  const sourceRefreshing=sourcesHubTab==='rss'?loadingFeeds:sourcesHubTab==='telegram'?loadingTelegram:sourcesHubTab==='youtube'?loadingYouTube:checkingAmazonAll;
  const sourceRefreshEnabled=sourcesHubTab==='rss'?refreshableFeeds.length>0:sourcesHubTab==='telegram'?enabledTelegramChannels.length>0:sourcesHubTab==='youtube'?enabledYouTubeCount>0:hasEnabledAmazonProducts&&!openedAmazonProductId;
  const refreshActiveSource=()=>{
    if(!isNetworkOnline())return;
    if(sourcesHubTab==='rss')void fetchAllFeeds(true);
    else if(sourcesHubTab==='telegram')void fetchTelegramChannels(true);
    else if(sourcesHubTab==='youtube')void refreshYouTube(true);
    else void refreshAllAmazonProducts(true);
  };
  const refreshingVisibleView=activeView==='sources'?sourceRefreshing:loadingFeeds||loadingTelegram||loadingYouTube;
  const pullToRefresh = usePullToRefresh({
    enabled: !gestureTutorialMode && !gestureTutorialBlocked &&
      (activeView==='sources'?sourceRefreshEnabled:(activeView==='feed'||activeView==='today')&&(enabledFeeds.length>0||enabledTelegramChannels.length>0||enabledYouTubeCount>0)),
    isRefreshing:refreshingVisibleView,
    onRefresh:activeView==='sources'?refreshActiveSource:handleRefreshFeeds,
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

  const handleFeedSwipeRead=useCallback((article:Article)=>{
    if(!readKeySet.has(article.articleKey))setSwipedReadKeys(prev=>new Set([...prev,article.articleKey]));
    else setSwipedReadKeys(prev=>{const next=new Set(prev);next.delete(article.articleKey);return next;});
    handleToggleReadArticle(article);
  },[readKeySet,handleToggleReadArticle]);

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
    const nativeOwnsBackground=notificationSettings.backgroundEnabled!==false&&typeof (window as unknown as {SfogliaNative?:{showDigestNotification?:unknown}}).SfogliaNative?.showDigestNotification==='function';
    const checkDigest = ():boolean => {
      if (document.visibilityState!=='visible' && nativeOwnsBackground) return false;
      if (!shouldTriggerDailyDigest(digestSettings)) return false;
      countBackgroundWake('digest');
      if (notifSettingsRef.current.quietHoursEnabled && isWithinQuietHours(
        notifSettingsRef.current.quietHoursStart, notifSettingsRef.current.quietHoursEnd
      )) return false;
      const pool = selectDigestArticles(digestPool, readKeySet);
      const sent = dispatchDailyDigestNotification(pool, digestSettings.maxItems, true);
      if (sent) {
        const updated = { ...digestSettings, lastSentDate: getLocalDateKey() };
        setDigestSettings(updated);
        saveDigestSettings(updated);
      }
      return sent;
    };
    let timer:number|undefined;
    const schedule=()=>{
      if(timer!==undefined)window.clearTimeout(timer);
      timer=undefined;
      if(document.visibilityState!=='visible'&&nativeOwnsBackground)return;
      const delivered=checkDigest();
      timer=window.setTimeout(schedule,nextDigestDelay(digestSettings,new Date(),delivered));
    };
    schedule();
    document.addEventListener('visibilitychange',schedule);
    return()=>{if(timer!==undefined)window.clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);};
  }, [digestSettings, digestPool, readKeySet, notificationSettings.backgroundEnabled]);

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

  useEffect(()=>installYouTubeLinkHandler(),[]);
  const handleOpenReader = useCallback(
    (article: Article) => {
      if(openYouTubeNative(article.link)){handleMarkArticleRead(article.articleKey);return;}
      setReaderAutoSummarize(false);
      setReaderAutoSpeak(false);
      setReaderArticle(article);
      handleMarkArticleRead(article.articleKey);
    },
    [handleMarkArticleRead]
  );
  const handleSummarizeArticle = useCallback(
    (article: Article) => {
      setReaderAutoSummarize(true);
      setReaderAutoSpeak(false);
      setReaderArticle(article);
      handleMarkArticleRead(article.articleKey);
    },
    [handleMarkArticleRead]
  );
  const handleSpeakArticle = useCallback(
    (article: Article) => {
      setReaderAutoSummarize(false);
      setReaderAutoSpeak(true);
      setReaderArticle(article);
      handleMarkArticleRead(article.articleKey);
    },
    [handleMarkArticleRead]
  );
  const handleCloseReader = useCallback(() => {
    setReaderArticle(null);
    setReaderAutoSummarize(false);
    setReaderAutoSpeak(false);
  }, []);

  const handleOpenDigest = useCallback((digest: DigestSnapshot, from: 'today' | 'alerts' = 'alerts') => {
    handleCloseReader();
    closeGestureTutorial();
    setActionArticle(null);
    rememberLatestDigest(digest);
    setLatestDigest(current => !current || digest.createdAt >= current.createdAt ? digest : current);
    setDigestBackView(from);
    setGlobalSearchOpen(false);
    setIncomingShare(null);

    setOpenedDigest(digest);
    setActiveView('digest');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [handleCloseReader, closeGestureTutorial]);

  useEffect(() => {
    const updateLatest = () => {
      const latest = loadLatestDigest();
      if (latest) setLatestDigest(prev => !prev || latest.createdAt > prev.createdAt ? latest : prev);
    };
    const onSaved = (event: Event) => {
      const digest = sanitizeDigestSnapshot((event as CustomEvent).detail);
      if (digest) setLatestDigest(prev => !prev || digest.createdAt > prev.createdAt ? digest : prev);
    };
    const drain = () => {
      updateLatest();
      const digest = consumePendingNativeDigest();
      if (digest) handleOpenDigest(digest);
    };
    const onWebDigest = (event: Event) => {
      const digest = sanitizeDigestSnapshot((event as CustomEvent).detail);
      if (digest) handleOpenDigest(digest);
    };
    const onVisibility = () => { if (document.visibilityState === 'visible') drain(); };
    window.addEventListener('sfoglia-digest-action', drain);
    window.addEventListener(DIGEST_OPEN_EVENT, onWebDigest);
    window.addEventListener(DIGEST_SAVED_EVENT, onSaved);
    window.addEventListener('storage', updateLatest);
    window.addEventListener('focus', drain);
    document.addEventListener('visibilitychange', onVisibility);
    drain();
    const retry = window.setTimeout(drain, 300);
    return () => {
      window.clearTimeout(retry);
      window.removeEventListener('sfoglia-digest-action', drain);
      window.removeEventListener(DIGEST_OPEN_EVENT, onWebDigest);
      window.removeEventListener(DIGEST_SAVED_EVENT, onSaved);
      window.removeEventListener('storage', updateLatest);
      window.removeEventListener('focus', drain);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleOpenDigest]);

  const handleWidgetQuickAction = useCallback(
    (action: WidgetQuickActionId | 'open_article', payload?: { url?: string; title?: string; sourceName?: string }) => {
      if (action === 'refresh') {
        handleRefreshFeeds();
        return;
      }
      if (action === 'search') {
        setGlobalSearchOpen(true);
        return;
      }
      if (action === 'saved') {

        setActiveView('saved');
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      if (action === 'notifications') {
        handleOpenAlertsView();
        return;
      }
      if (action === 'amazon') {
        handleOpenAmazonView();
        return;
      }
      if (action === 'sources') {
        handleOpenSourcesView('rss');
        return;
      }
      if (action === 'tts') {
        const pool = articlesRef.current;
        const firstUnread = pool.find((a) => !readKeySet.has(a.articleKey)) ?? pool[0];
        if (firstUnread) {
          handleSpeakArticle(firstUnread);
        } else {
          handleOpenFeedView();
        }
        return;
      }
      if (action === 'open_article' && payload?.url) {
        const targetUrl = payload.url.trim();
        const normalized=normalizedAlertUrl(targetUrl);
        setNotificationHistory(prev=>{const next=prev.map(n=>n.kind!=='amazon_price'&&normalized&&normalizedAlertUrl(n.link)===normalized?{...n,read:true}:n);writeNotificationHistory(next);return next;});
        const found = [...articlesRef.current,...Object.values(telegramPostsRef.current).flat()].find(a=>a.link.trim()===targetUrl||(normalized&&normalizedAlertUrl(a.link)===normalized));
        if (found) {
          handleOpenReader(found);
          return;
        }
        if (isSafeHttpUrl(targetUrl)) {
          const host = (() => {
            try {
              return new URL(targetUrl).hostname.replace(/^www\./, '');
            } catch {
              return payload.sourceName || 'FeedMiao';
            }
          })();
          const synthetic: Article = {
            id: `widget_${Date.now()}`,
            articleKey: `widget:${targetUrl}`,
            feedId: 'widget',
            title: payload.title || host,
            link: targetUrl,
            sourceName: payload.sourceName || host,
            sourceUrl: targetUrl,
            faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
            category: 'Generale',
            author: '',
            publishedAt: new Date().toISOString(),
            excerpt: '',
            paragraphs: [],
            imageUrl: '',
            readMinutes: 1,
          };
          handleOpenReader(synthetic);
          return;
        }
      }
      handleOpenTodayView();
    },
    [
      handleOpenAlertsView,
      handleOpenAmazonView,
      handleOpenFeedView,
      handleOpenReader,
      handleOpenSourcesView,
      handleOpenTodayView,
      handleRefreshFeeds,
      handleSpeakArticle,
      readKeySet,
    ]
  );

  // Listen for Android widget deep-link actions & reconcile offline save/read mutations
  useEffect(() => {
    const syncNativeWidgetBridge = () => {
      const mutations = consumePendingNativeWidgetMutations();
      if (mutations) {
        if (mutations.readLinks.length > 0) {
          const readSet = new Set(mutations.readLinks);
          for (const art of articlesRef.current) {
            if (readSet.has(art.link)) {
              handleMarkArticleRead(art.articleKey);
            }
          }
        }
        if (mutations.savedToggles.length > 0) {
          setSavedArticles((prev) => {
            let next = prev;
            for (const mut of mutations.savedToggles) {
              const existingIdx = next.findIndex((item) => item.link === mut.link);
              if (mut.saved && existingIdx === -1) {
                const matched = articlesRef.current.find((a) => a.link === mut.link);
                const host = (() => {
                  try {
                    return new URL(mut.link).hostname.replace(/^www\./, '');
                  } catch {
                    return mut.sourceName || 'FeedMiao';
                  }
                })();
                const toSave: Article = matched ?? {
                  id: `widget_saved_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  articleKey: `widget:${mut.link}`,
                  feedId: 'widget',
                  title: mut.title || host,
                  link: mut.link,
                  sourceName: mut.sourceName || host,
                  sourceUrl: mut.link,
                  faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
                  category: 'Generale',
                  author: '',
                  publishedAt: mut.publishedAt || new Date().toISOString(),
                  excerpt: '',
                  paragraphs: [],
                  imageUrl: mut.imageUrl || '',
                  readMinutes: 1,
                };
                next = toggleSavedArticleList(next, toSave).next;
              } else if (!mut.saved && existingIdx !== -1) {
                next = next.filter((item) => item.link !== mut.link);
              }
            }
            if (next !== prev) {
              saveSavedArticles(next);
            }
            return next;
          });
        }
      }

      const pendingAction = consumePendingNativeWidgetAction();
      if (pendingAction) {
        handleWidgetQuickAction(
          pendingAction.action as WidgetQuickActionId | 'open_article',
          {
            url: pendingAction.url,
            title: pendingAction.title,
            sourceName: pendingAction.sourceName,
          }
        );
      }
    };

    syncNativeWidgetBridge();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNativeWidgetBridge();
      }
    };
    window.addEventListener('sfoglia-widget-action', syncNativeWidgetBridge);
    window.addEventListener('focus', syncNativeWidgetBridge);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('sfoglia-widget-action', syncNativeWidgetBridge);
      window.removeEventListener('focus', syncNativeWidgetBridge);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleMarkArticleRead, handleWidgetQuickAction]);

  const hasTopLevelBackTarget =
    activeView !== 'today' ||
    Boolean(selectedSourceId) ||
    selectedCategory !== 'Tutti';

  useBackHandler(hasTopLevelBackTarget, 10, () => {
    if (activeView === 'digest') {
      if (digestBackView === 'today') handleOpenTodayView(); else handleOpenAlertsView();
      return true;
    }
    if (activeView === 'settings' || activeView === 'readingStats') {
      setActiveView('today');
      return true;
    }
    if (
      activeView === 'feed' ||
      activeView === 'sources' ||
      activeView === 'saved' ||
      activeView === 'telegram' ||
      activeView === 'youtube' ||
      activeView === 'amazon' ||
      activeView === 'alerts' || activeView === 'quest'
    ) {
      setActiveView('today');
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
        setReadArticleKeys(loadReadArticleKeys());
        setMutedKeywords(loadMutedKeywords());
        setGroupDuplicates(loadGroupDuplicates());
        const restoredFeedView=loadFeedView();
        setUnifiedPlatformFilter(restoredFeedView.platform);setSelectedCategory(restoredFeedView.category);setUnreadOnly(restoredFeedView.unreadOnly);setFeedOrder(restoredFeedView.order);
        setDigestSettings(loadDigestSettings());
        setAnnotations(loadArticleAnnotations());
        setSavedCollections(loadSavedCollections());
        setDashboardPrefs(loadDashboardPrefs());
        setGesturePrefs(loadGesturePreferences());
        setHiddenArticleKeys(loadHiddenArticleKeys());
        syncNativeWidgetConfig(readWidgetConfig() as unknown as Record<string, unknown>);
        syncNativeWidgetTextSize(readWidgetTextSize());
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
      (next.tags.length > 0 || (next.feedTags??[]).length > 0 || (next.telegramGlobalTags ?? []).length > 0) &&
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
    // A response already in flight must not repopulate the archive after deletion.
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    fetchSeqRef.current++;
    setLoadingFeeds(false);
    clearArchivedArticles();
    clearNativeWidgetArchive();
    articlesRef.current = [];
    setArticles([]);
    setVisibleCount(INFINITE_PAGE_SIZE);
    setLastUpdated(null);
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
      handleOpenReader(existing);
      return;
    }

    handleOpenReader({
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
  }, [handleOpenReader,handleSelectAmazonProduct]);

  const unreadNotificationsCount = useMemo(
    () => notificationHistory.filter((n) => !n.read).length,
    [notificationHistory]
  );

  const unreadAmazonDropsCount = useMemo(
    () => amazonProducts.filter((p) => p.hasUnreadDrop).length,
    [amazonProducts]
  );

  const handleBulkMarkRead = useCallback((keys: string[]) => {
    if (keys.length === 0) return;
    setReadArticleKeys((prev) => {
      const set = new Set(prev);
      for (const k of keys) {
        set.add(k);
      }
      const next = Array.from(set).slice(-2000);
      saveReadArticleKeys(next);
      return next;
    });
  }, []);

  const allTelegramPosts = useMemo(() => {
    const enabledIds = new Set(enabledTelegramChannels.map((c) => c.id));
    const list: Article[] = [];
    for (const [channelId, posts] of Object.entries(telegramPostsByChannel)) {
      if (!enabledIds.has(channelId)) continue;
      for (const post of posts) {
        if (mutedKeywords.length > 0 && articleMatchesMutedKeyword(post, mutedKeywords)) continue;
        list.push(post);
      }
    }
    return list;
  }, [enabledTelegramChannels, telegramPostsByChannel, mutedKeywords]);

  const rssOnlyArticles = useMemo(() => {
    const enabledIds = new Set(enabledFeeds.map(f=>f.id));
    return articles.filter((art) => {
      if (!enabledIds.has(art.feedId) || youtubeFeedIdSet.has(art.feedId) || isYouTubeUrl(art.link)) return false;
      if (mutedKeywords.length > 0 && articleMatchesMutedKeyword(art, mutedKeywords)) return false;
      return true;
    });
  }, [articles, youtubeFeedIdSet, mutedKeywords, enabledFeeds]);

  const youtubeAsArticles = useMemo<Article[]>(() => {
    const enabled = new Set(youtubeFeeds.filter(f=>f.enabled).map(f=>f.id));
    return youtubeVideoItems
      .filter(video=>enabled.has(video.channelId))
      .map((video) => {
        const safeUrl = isSafeHttpUrl(video.url) ? video.url : '';
        return {
          id: `yt_${video.videoId}`,
          articleKey: `yt:${video.videoId}`,
          feedId: video.channelId || 'youtube',
          title: video.title,
          link: safeUrl,
          sourceName: video.channelTitle || 'YouTube',
          sourceUrl: safeUrl,
          faviconUrl: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64',
          category: 'YouTube',
          author: video.channelTitle || '',
          publishedAt: video.publishedAt || new Date().toISOString(),
          excerpt: video.description || '',
          paragraphs: video.description ? [video.description] : [],
          imageUrl: isSafeHttpUrl(video.thumbnailUrl) ? video.thumbnailUrl : '',
          readMinutes: 5,
        };
      })
      .filter((art) =>
        mutedKeywords.length > 0 ? !articleMatchesMutedKeyword(art, mutedKeywords) : true
      );
  }, [youtubeVideoItems, mutedKeywords, youtubeFeeds]);

  const visibleRss = useMemo(() => rssOnlyArticles.filter(a => !hiddenKeys.has(a.articleKey)), [rssOnlyArticles, hiddenKeys]);
  const visibleTelegram = useMemo(() => allTelegramPosts.filter(a => !hiddenKeys.has(a.articleKey)), [allTelegramPosts, hiddenKeys]);
  const visibleYouTube = useMemo(() => youtubeAsArticles.filter(a => !hiddenKeys.has(a.articleKey)), [youtubeAsArticles, hiddenKeys]);
  const visibleSavedToday = useMemo(() => savedArticles.filter(a => !hiddenKeys.has(a.articleKey)), [savedArticles, hiddenKeys]);

  const highlightTags=useMemo(()=>({rss:effectiveSectionTags(notificationSettings,false),telegram:effectiveSectionTags(notificationSettings,true),youtube:notificationSettings.enabled?notificationSettings.tags:[]}),[notificationSettings]);

  const needsFeedModel=activeView==='feed'||Boolean(readerArticle);
  const readFilter=activeView==='feed'&&unreadOnly?readKeySet:NO_READ_FILTER;
  const baseFeedModel=useMemo(()=>{
    if(!needsFeedModel)return EMPTY_FEED_MODEL;
    return buildUnifiedFeed({rss:visibleRss,telegram:visibleTelegram,youtube:visibleYouTube},{
      platform:activeView==='feed'?unifiedPlatformFilter:'all',
      sourceId:activeView==='feed'?selectedSourceId:null,
      dismissedReadKeys:activeView==='feed'?swipedReadKeys:undefined,
      category:activeView==='feed'?selectedCategory:'Tutti',
      unreadOnly:activeView==='feed'&&unreadOnly,
      groupDuplicates,showTelegram:true,showYouTube:true,
    },readFilter);
  },[activeView,needsFeedModel,visibleRss,visibleTelegram,visibleYouTube,unifiedPlatformFilter,selectedSourceId,selectedCategory,unreadOnly,groupDuplicates,readFilter,swipedReadKeys]);
  const feedModel=useMemo(()=>({...baseFeedModel,clusters:orderFeedClusters(baseFeedModel.clusters,feedOrder,readKeySet),unreadKeys:baseFeedModel.unreadKeys.filter(key=>!readKeySet.has(key))}),[baseFeedModel,readKeySet,feedOrder]);
  const filteredArticles=useMemo(()=>feedModel.clusters.map(c=>c.primary),[feedModel.clusters]);
  const relatedArticles=useMemo(()=>{
    if(!readerArticle)return [];
    const key=readerArticle.articleKey;
    const cluster=baseFeedModel.clusters.find(c=>c.primary.articleKey===key||c.related.some(a=>a.articleKey===key));
    return cluster?[cluster.primary,...cluster.related].filter(a=>a.articleKey!==key):[];
  },[baseFeedModel,readerArticle]);

  // Reset pagination chunk and keyboard focus when filters change
  useEffect(() => {
    setVisibleCount(INFINITE_PAGE_SIZE);
    setFocusedArticleIndex(-1);
    setSwipedReadKeys(prev=>prev.size?new Set():prev);
  }, [activeView, selectedCategory, selectedSourceId, unifiedPlatformFilter, unreadOnly, groupDuplicates, feedOrder]);

  // Web & Desktop keyboard shortcuts (j/k, Enter, s, m, o, u, r, /, ?)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || globalSearchOpen || gestureTutorialMode || actionArticle) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (readerArticle || shortcutsOpen || globalSearchOpen || incomingShare || sharedAddFeedUrl || youtubeAddChannelOpen) return;

      if (e.key === '/') {
        e.preventDefault();
        setGlobalSearchOpen(true);
        return;
      }
      if (activeView !== 'feed') return;
      if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        setUnreadOnly((prev) => !prev);
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        if ((enabledFeeds.length>0||enabledTelegramChannels.length>0||enabledYouTubeCount>0) && !loadingFeeds && !loadingTelegram && !loadingYouTube) {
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
    gestureTutorialMode,
    actionArticle,
    shortcutsOpen,
    globalSearchOpen,
    incomingShare,
    sharedAddFeedUrl,
    youtubeAddChannelOpen,
    enabledFeeds.length, enabledTelegramChannels.length, enabledYouTubeCount,
    loadingFeeds, loadingTelegram, loadingYouTube,
    handleRefreshFeeds,
    filteredArticles,
    visibleCount,
    focusedArticleIndex,
    handleOpenReader,
    handleToggleSaveArticle,
    handleToggleReadArticle,
  ]);

  const selectedSourceObj=feedSources.find(f=>f.id===selectedSourceId&&f.platform===unifiedPlatformFilter)??null;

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

  const isMinimal = true;

  const isDesktopWidget =
    typeof window !== 'undefined' && Boolean(window.FeedMiaoDesktop?.isDesktop);

  useEffect(() => {
    if (!isDesktopWidget) return;
    const desktopTheme =
      library.resolvedTheme === 'dark' && amoledEnabled
        ? 'amoled'
        : library.resolvedTheme;
    void window.FeedMiaoDesktop?.syncTheme(desktopTheme);
  }, [isDesktopWidget, library.resolvedTheme, amoledEnabled]);

  const parsedLastUpdated = lastUpdated ? new Date(lastUpdated) : null;
  const validLastUpdated =
    parsedLastUpdated && !Number.isNaN(parsedLastUpdated.getTime())
      ? parsedLastUpdated
      : null;

  return (
    <ArticleGestureContext.Provider value={gesturePrefs}>
    <div className={`min-h-dvh bg-pal-mist dark:bg-pal-dark-bg text-pal-deep dark:text-pal-mist safe-px ${keyboardVisible ? 'safe-keyboard-pb' : 'safe-main-pb'}`}>
      {isDesktopWidget && (
        <DesktopWidgetBar
          lastUpdated={validLastUpdated}
          loadingFeeds={loadingFeeds}
          onQuickAction={(action) => handleWidgetQuickAction(action)}
        />
      )}

      {/* Signature 5-Color Ribbon with top safe-area inset (DesktopWidgetBar includes its own integrated top bar) */}
      {!isDesktopWidget && (
        <div
          className="sticky top-0 z-40 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md safe-pt"
          aria-hidden="true"
        >
          <div className="h-1.5 w-full pastel-ribbon" />
        </div>
      )}

      <main>
        {pullToRefresh.pullDistance > 16 && (
          <div
            aria-live="polite"
            className="flex justify-center pt-3"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 shadow-xs text-xs font-semibold text-pal-royal dark:text-pal-lilac">
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  refreshingVisibleView || pullToRefresh.isTriggered ? 'animate-spin' : ''
                }`}
              />
              <span>
                {refreshingVisibleView
                  ? 'Aggiornamento…'
                  : pullToRefresh.isTriggered
                    ? 'Rilascia per aggiornare'
                    : 'Trascina per aggiornare'}
              </span>
            </div>
          </div>
        )}
        <div
          className={`mx-auto px-4 sm:px-6 ${
            activeView === 'today' ||
            activeView === 'feed' ||
            activeView === 'sources' ||
            activeView === 'saved'
              ? 'max-w-5xl'
              : 'max-w-3xl'
          } pt-3 sm:pt-6`}
        >
        {activeView !== 'today' &&
          activeView !== 'feed' &&
          activeView !== 'sources' &&
          activeView !== 'saved' &&
          activeView !== 'settings' &&
          activeView !== 'alerts' &&
          activeView !== 'readingStats' &&
          activeView !== 'digest' && activeView !== 'quest' && (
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

        {activeView === 'today' && (
          <TodayView
            articles={visibleRss}
            telegramPosts={visibleTelegram}
            telegramChannelsCount={enabledTelegramChannels.length}
            youtubeChannelsCount={enabledYouTubeCount}
            youtubeVideos={visibleYouTube}
            feeds={enabledFeeds}
            feedStatuses={feedStatuses}
            amazonProducts={amazonProducts}
            savedArticles={visibleSavedToday}
            savedKeySet={savedKeySet}
            readKeySet={readKeySet}
            highlightTags={highlightTags}
            latestDigest={latestDigest}
            onOpenDigest={digest => handleOpenDigest(digest, 'today')}
            onToggleRead={handleToggleReadArticle}
            onArticleActions={setActionArticle}
            dashboardPrefs={dashboardPrefs}
            onUpdateDashboardPrefs={handleUpdateDashboardPrefs}
            onOpenSearch={() => setGlobalSearchOpen(true)}
            onOpenReadingStats={handleOpenReadingStats}
            onOpenSettings={handleOpenSettingsView}
            onOpenUnread={(platform = 'all') => {
              setUnifiedPlatformFilter(platform);

              setSelectedSourceId(null);
              setSelectedCategory('Tutti');
              setUnreadOnly(true);
              setActiveView('feed');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onOpenFeed={(platform) => {
              if (platform) setUnifiedPlatformFilter(platform);

              setSelectedSourceId(null);
              setSelectedCategory('Tutti');
              setUnreadOnly(false);
              setActiveView('feed');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onOpenSources={(tab) => handleOpenSourcesView(tab ?? 'rss')}
            onOpenSaved={handleOpenSavedView}
            onOpenAmazonProduct={id => { handleOpenAmazonView(); handleSelectAmazonProduct(id); }}
            onOpenArticle={handleOpenReader}
            onImageResolved={handleArticleImageResolved}
            onToggleSave={handleToggleSaveArticle}
            onSelectSourceShortcut={feedId=>openFilteredSource(feedId,'rss')}
            onRetryFeeds={handleRefreshFeeds}
            highlightsRefreshing={refreshingVisibleView}
          />
        )}

        {activeView === 'feed' && (
          <UnifiedFeedView
            model={feedModel}
            visibleCount={visibleCount}
            onLoadMore={()=>setVisibleCount(n=>n+INFINITE_PAGE_SIZE)}
            focusedIndex={focusedArticleIndex}
            availableCategories={availableCategories}
            sources={feedSources}
            onSelectSource={(source)=>openFilteredSource(source.id,source.platform)}
            selectedCategory={selectedCategory}
            onSelectCategory={(cat) => {
              setSelectedCategory(cat);
              setSelectedSourceId(null);
              if(cat!=='Tutti')setUnifiedPlatformFilter('rss');
            }}
            selectedSource={selectedSourceObj}
            onClearSelectedSource={() => {setSelectedSourceId(null);setSelectedCategory('Tutti');setSwipedReadKeys(new Set());}}
            unreadOnly={unreadOnly}
            onToggleUnreadOnly={() => setUnreadOnly((prev) => !prev)}
            groupDuplicates={groupDuplicates}
            onToggleGroupDuplicates={() => handleToggleGroupDuplicates(!groupDuplicates)}
            platformFilter={unifiedPlatformFilter}
            onChangePlatformFilter={(platform)=>{setUnifiedPlatformFilter(platform);setSelectedSourceId(null);setSelectedCategory('Tutti');}}
            order={feedOrder}
            onChangeOrder={setFeedOrder}
            savedKeySet={savedKeySet}
            readKeySet={readKeySet}
            loading={loadingFeeds && articles.length === 0}
            refreshing={loadingFeeds || loadingTelegram || loadingYouTube}
            errorMessage={fetchError ? formatFriendlyError(fetchError) : null}
            onRefresh={handleRefreshFeeds}
            onOpenSearch={() => setGlobalSearchOpen(true)}
            onOpenSaved={QUEST_ENABLED?handleOpenSavedView:undefined}
            onOpenArticle={handleOpenReader}
            onImageResolved={handleArticleImageResolved}
            onToggleSave={handleToggleSaveArticle}
            onMarkAllRead={handleBulkMarkRead}
            onToggleRead={handleToggleReadArticle}
            onSwipeRead={handleFeedSwipeRead}
            swipedReadCount={swipedReadKeys.size} onRestoreSwipedRead={()=>{setSwipedReadKeys(new Set());setUnreadOnly(false);}}
            onArticleActions={setActionArticle}
            hiddenCount={hiddenArticleKeys.length}
            onRestoreHidden={() => restoreHidden()}
          />
        )}

        {QUEST_ENABLED&&activeView==='quest'&&<MiaoQuestView quest={quest} onAccount={()=>{setSettingsNav(prev=>({subView:'cloud',nonce:prev.nonce+1}));setActiveView('settings');window.scrollTo({top:0,behavior:'auto'});}}/>}

        {activeView === 'saved' && (
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-20 text-pal-muted dark:text-pal-lilac">
                <Loader2 className="w-6 h-6 animate-spin" aria-label="Caricamento salvati" />
              </div>
            }
          >
            <SavedView
              savedArticles={savedArticles}
              annotations={annotations}
              collections={savedCollections}
              selectedCollection={selectedCollection}
              onSelectCollection={setSelectedCollection}
              onCreateCollection={handleCreateCollection}
              onOpenSearch={()=>setGlobalSearchOpen(true)} readKeySet={readKeySet} onToggleRead={handleToggleReadArticle}
              onOpenArticle={handleOpenReader}
              onImageResolved={handleArticleImageResolved}
              onToggleSave={handleToggleSaveArticle}
              onArticleActions={setActionArticle}
            />
          </Suspense>
        )}

        {activeView === 'sources' && (
          <SourcesHubView
            activeTab={sourcesHubTab}
            onChangeTab={(tab) => { setSharedFollowDraft(null); setSourcesHubTab(tab); }}
            feeds={rssFollowedFeeds}
            telegramCount={telegramChannels.length}
            youtubeCount={youtubeFeeds.length}
            amazonCount={amazonProducts.length}
            unreadDropsCount={unreadAmazonDropsCount}
            renderRss={() => (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-16 text-pal-muted dark:text-pal-lilac">
                    <Loader2 className="w-6 h-6 animate-spin" aria-label="Caricamento fonti RSS" />
                  </div>
                }
              >
                <div className="space-y-3">
                  {rssFollowedFeeds.length === 0 && (
                    <WelcomeOnboarding
                      onAddStarterFeeds={handleAddStarterFeeds}
                      onOpenSites={handleOpenSitesInSettings}
                      onOpenTelegram={() => setSourcesHubTab('telegram')}
                      onOpenAmazon={() => setSourcesHubTab('amazon')}
                    />
                  )}
                  <SitesView
                    inHub
                    addRequested={rssAddRequested}
                    onAddRequestHandled={() => setRssAddRequested(false)}
                    feeds={rssFollowedFeeds}
                    feedStatuses={feedStatuses}
                    lastSuccessMap={feedLastSuccessMap}
                    onRetryAll={() => void fetchAllFeeds(true)}
                    refreshing={loadingFeeds}
                    allCategories={library.allCategories}
                    customCategories={library.customCategories}
                    onAddFeed={library.requestAddFeed}
                    onAddCustomCategory={library.addCustomCategory}
                    onRemoveCustomCategory={library.removeCustomCategory}
                    onUpdateCategory={library.requestUpdateCategory}
                    onEditFeed={handleEditFeed}
                    onOpenFeedArticles={feed=>openFilteredSource(feed.id,'rss')}
                    onToggleFeed={library.requestToggleFeed}
                    onRemoveFeed={library.requestRemoveFeed}
                    proposedSitesBlock={proposedSitesBlock}
                    onBack={handleOpenTodayView}
                  />
                </div>
              </Suspense>
            )}
            renderTelegram={() => (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-16 text-pal-muted dark:text-pal-lilac">
                    <Loader2 className="w-6 h-6 animate-spin" aria-label="Caricamento Telegram" />
                  </div>
                }
              >
                <TelegramView
                  prefillUrl={sharedFollowDraft?.kind === 'telegram' ? sharedFollowDraft.url : undefined}
                  onPrefillConsumed={clearSharedFollowDraft}
                  channels={telegramChannels}
                  statuses={telegramStatuses}
                  postsByChannel={telegramPostsByChannel}
                  loading={loadingTelegram}
                  lastUpdated={telegramLastUpdated}
                  globalTags={Array.from(new Set([...(notificationSettings.telegramGlobalTags ?? []), ...(notificationSettings.enabled ? notificationSettings.tags : [])]))}
                  notificationSettings={notificationSettings}
                  onUpdateNotificationSettings={handleUpdateNotificationSettings}
                  onOpenTagControl={()=>setTagControl('telegram')}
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
                  showAppIcon={false}
                />
              </Suspense>
            )}
            renderYouTube={() => (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-16 text-pal-muted dark:text-pal-lilac">
                    <Loader2 className="w-6 h-6 animate-spin" aria-label="Caricamento YouTube" />
                  </div>
                }
              >
                <YouTubeView
                  youtubeFeeds={youtubeFeeds}
                  statuses={youtubeStatuses}
                  onToggleFeed={library.requestToggleFeed}
                  onRenameFeed={handleEditFeed}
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
                  videos={youtubeVideoItems}
                  loading={loadingYouTube}
                  loadError={youtubeError}
                  lastUpdated={youtubeLastUpdated}
                  onRefresh={refreshYouTube}
                  minimal={isMinimal}
                  showAppIcon={false}
                />
              </Suspense>
            )}
            renderAmazon={() => (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-16 text-pal-muted dark:text-pal-lilac">
                    <Loader2 className="w-6 h-6 animate-spin" aria-label="Caricamento Amazon" />
                  </div>
                }
              >
                <AmazonView
                  prefillUrl={sharedFollowDraft?.kind === 'amazon' ? sharedFollowDraft.url : undefined}
                  onPrefillConsumed={clearSharedFollowDraft}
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
                  showAppIcon={false}
                />
              </Suspense>
            )}
          />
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
            onOpenTagControl={()=>setTagControl('telegram')}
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
            showAppIcon
          />
        )}

        {activeView === 'youtube' && (
          <YouTubeView
            youtubeFeeds={youtubeFeeds}
            statuses={youtubeStatuses}
            onToggleFeed={library.requestToggleFeed}
            onRenameFeed={handleEditFeed}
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
            videos={youtubeVideoItems}
            loading={loadingYouTube}
            loadError={youtubeError}
            lastUpdated={youtubeLastUpdated}
            onRefresh={refreshYouTube}
            minimal={isMinimal}
            showAppIcon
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
            showAppIcon
          />
        )}

        {activeView === 'alerts' && (
          <NotificationsView
            alertsOnly
            onOpenSearch={() => setGlobalSearchOpen(true)}
            onOpenNotificationSettings={handleOpenNotificationSettings}
            settings={notificationSettings}
            onUpdateSettings={handleUpdateNotificationSettings}
            history={notificationHistory}
            latestDigest={latestDigest}
            onOpenDigest={digest=>handleOpenDigest(digest)}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onClearHistory={handleClearNotificationHistory}
            onOpenNotification={handleOpenNotificationItem}
            availableCategories={availableCategories}
            showAppIcon
            digestSettings={digestSettings}
            onUpdateDigestSettings={handleUpdateDigestSettings}
            onSendDigestNow={handleSendDigestNow}
          />
        )}

        {activeView === 'digest' && openedDigest && (
          <DigestView digest={openedDigest} readKeys={readKeySet} onBack={digestBackView === 'today' ? handleOpenTodayView : handleOpenAlertsView}
            backLabel={digestBackView === 'today' ? 'Torna a Oggi' : 'Torna agli avvisi'}
            onOpenFeed={handleOpenFeedView}
            onOpenArticle={(item) => handleOpenReader(resolveDigestArticle(item, [...articles, ...allTelegramPosts, ...youtubeAsArticles]))} />
        )}

        {activeView === 'readingStats' && <ReadingStatsView sessions={readingStats.sessions} trackingEnabled={readingStats.trackingEnabled} onBack={handleOpenTodayView} />}

        {activeView === 'settings' && (
          <SettingsView
            sessions={readingStats.sessions}
            trackingEnabled={readingStats.trackingEnabled}
            onToggleTracking={readingStats.setTrackingEnabled}
            onClearStats={readingStats.clearStats}
            feeds={library.feeds}
            articles={articles}
            loadingFeeds={loadingFeeds}
            onRefreshFeeds={handleRefreshFeeds}
            theme={library.theme}
            onSetTheme={library.setTheme}
            colorPalette={library.colorPalette}
            onSetColorPalette={library.chooseBuiltInPalette}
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
            notificationSettings={notificationSettings}
            onUpdateNotificationSettings={handleUpdateNotificationSettings}
            onOpenTagControl={()=>setTagControl('all')}
            notificationHistory={notificationHistory}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onClearNotificationHistory={handleClearNotificationHistory}
            onOpenNotificationItem={handleOpenNotificationItem}
            availableCategories={availableCategories}
            lastUpdated={lastUpdated}
            onExportBackup={handleExportBackup}
            onImportBackupText={handleImportBackupText}
            onClearArchive={handleClearArchive}
            savedCount={savedArticles.length}
            readKeySet={readKeySet}
            savedKeySet={savedKeySet}
            resolvedTheme={library.resolvedTheme}
            onAfterClearCache={() => {
              telegramRequestRef.current?.controller.abort();
              telegramRequestRef.current = null;
              telegramPostsRef.current = {};
              setLoadingTelegram(false);
              setTelegramPostsByChannel({});
              clearYouTube();
              clearTemporaryNetworkCaches();
              clearManualCoverLoads();
            }}
            digestSettings={digestSettings}
            onUpdateDigestSettings={handleUpdateDigestSettings}
            onSendDigestNow={handleSendDigestNow}
            mutedKeywords={mutedKeywords}
            onUpdateMutedKeywords={handleUpdateMutedKeywords}
            groupDuplicates={groupDuplicates}
            onToggleGroupDuplicates={handleToggleGroupDuplicates}
            gesturePreferences={gesturePrefs}
            onUpdateGesturePreferences={handleUpdateGesturePrefs}
            onOpenGestureTutorial={() => openGestureTutorial('manual')}
            onOpenSetup={()=>setLaunchExperience('setup')}
            initialSubView={settingsNav.subView}
            navigationNonce={settingsNav.nonce}
            showAppIcon
            cloudSync={{
              authReady: cloudSync.authReady,
              user: cloudSync.user,
              emailVerified: cloudSync.emailVerified,
              status: cloudSync.status,
              errorMessage: cloudSync.errorMessage,
              infoMessage: cloudSync.infoMessage,
              lastSyncedAt: cloudSync.lastSyncedAt,
              accountDevices: cloudSync.accountDevices,
              questStatus: QUEST_ENABLED?(!quest.state.profile&&quest.sync==='synced'?'Da configurare':quest.sync==='synced'?'Sincronizzato':quest.sync==='syncing'?'In corso…':quest.sync==='unavailable'?'Non disponibile':quest.state.profile?'Progressi locali':'Da configurare'):undefined,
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
                if(QUEST_ENABLED)quest.retry();
              },
              onDeleteAccount: cloudSync.deleteAccount,
              counts: {
                feeds: library.feeds.length,
                saved: savedArticles.length,
                telegram: telegramChannels.length,
                amazon: amazonProducts.length,
                tags:
                  notificationSettings.tags.length + (notificationSettings.feedTags??[]).length +
                  (notificationSettings.telegramGlobalTags ?? []).length,
              },
            }}
            onOpenSources={handleOpenSourcesView}
            onOpenReadingStats={handleOpenReadingStats}
          />
        )}
        </Suspense>
        </div>
      </main>

      {/* FeedMiao 2.0 5-Tab Bottom Navigation Bar */}
      {!keyboardVisible && <BottomNavV2
        activeView={activeView}
        unreadAlertsCount={unreadNotificationsCount}
        unreadDropsCount={unreadAmazonDropsCount}
        onSelect={(view) => {
          if (view === 'today') handleOpenTodayView();
          else if (view === 'feed') handleOpenFeedView();
          else if (view === 'sources') handleOpenSourcesView(sourcesHubTab);
          else if (view === 'quest' && QUEST_ENABLED) {setActiveView('quest');window.scrollTo({top:0,behavior:'auto'});}
          else if (view === 'saved') {

            setActiveView('saved');
            window.scrollTo({ top: 0, behavior: 'auto' });
          } else handleOpenAlertsView();
        }}
      />}

      <Suspense fallback={null}>
        {/* Modals */}
        {launchExperience==='changelog'&&<ChangelogDialog onClose={()=>{completeLaunchExperience(APP_VERSION);setLaunchExperience(null);}}/>}
        {tagControl&&<TagControlDialog key={tagControl} initialTelegram={tagControl==='telegram'} settings={notificationSettings} channels={telegramChannels} onSettings={handleUpdateNotificationSettings} onChannel={handleUpdateTelegramChannel} onClose={()=>setTagControl(null)}/>}
        {launchExperience==='setup'&&<SetupWizard user={cloudSync.user} theme={library.theme} onTheme={library.setTheme} onAddFeeds={handleAddStarterFeeds} prefs={dashboardPrefs} onPrefs={handleUpdateDashboardPrefs} onQuestProfile={QUEST_ENABLED?quest.profile:undefined} onClose={()=>{completeLaunchExperience(APP_VERSION);setLaunchExperience(null);markGestureTutorialSeen();setGestureTutorialSeen(true);if(needsNotificationSetup())setNotificationIntro(true);}}/>}
        {notificationIntro&&<NotificationSetupDialog onChoice={enabled=>{handleUpdateNotificationSettings({...notificationSettings,enabled});markNotificationSetup();setNotificationIntro(false);}}/>}
        {gestureTutorialMode && <GestureTutorial preferences={gesturePrefs} onClose={closeGestureTutorial}/>}
        {contribution.show && <ContributionConsent onClose={contribution.close}/>}
        {actionArticle && <ArticleActionsDialog key={actionArticle.articleKey} article={actionArticle}
          read={readKeySet.has(actionArticle.articleKey)} saved={savedKeySet.has(actionArticle.articleKey)}
          onClose={() => setActionArticle(null)}
          onToggleRead={() => handleToggleReadArticle(actionArticle)}
          onToggleSave={() => handleToggleSaveArticle(actionArticle)}
          onHide={hiddenKeys.has(actionArticle.articleKey) ? undefined : () => hideArticle(actionArticle)}
          onExternalRead={() => { readingStats.recordExternalOpen(actionArticle); handleMarkArticleRead(actionArticle.articleKey); }}
        />}
        {hiddenUndoKey && (activeView === 'today' || activeView === 'feed') && <div role="status" className="fixed bottom-[calc(94px+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-md z-[55] flex items-center gap-3 justify-between px-4 py-2 rounded-2xl bg-pal-deep text-white dark:bg-pal-lilac dark:text-pal-dark-bg shadow-lg text-sm"><span>Articolo nascosto</span><button type="button" onClick={() => restoreHidden(hiddenUndoKey)} className="min-h-[40px] font-semibold">Annulla</button></div>}
        {globalSearchOpen && (
          <GlobalSearchDialog
            rss={rssOnlyArticles}
            telegram={allTelegramPosts}
            saved={savedArticles}
            amazon={amazonProducts}
            youtubeFeeds={youtubeFeeds}
            mutedKeywords={mutedKeywords}
            onClose={() => setGlobalSearchOpen(false)}
            onOpenArticle={handleOpenReader}
            onOpenProduct={(id) => { handleOpenAmazonView(); handleSelectAmazonProduct(id); }}
          />
        )}
        {readerArticle && (
          <ReaderDrawer
            key={readerArticle.articleKey}
            article={readerArticle}
            onClose={handleCloseReader}
            onReadingComplete={handleReadingComplete}
            onQuestReadingComplete={QUEST_ENABLED?(art,sec)=>quest.read(art.articleKey,art.feedId||art.sourceName,sec):undefined}
            onExternalRead={(art) => {
              readingStats.recordExternalOpen(art);
              handleMarkArticleRead(art.articleKey);
            }}
            onImageResolved={handleArticleImageResolved}
            isSaved={savedKeySet.has(readerArticle.articleKey)}
            onToggleSave={handleToggleSaveArticle}
            isRead={readKeySet.has(readerArticle.articleKey)}
            onToggleRead={handleToggleReadArticle}
            annotation={annotations[readerArticle.articleKey]}
            collections={savedCollections}
            onUpdateAnnotation={handleUpdateAnnotation}
            onCreateCollection={handleCreateCollection}
            relatedArticles={relatedArticles}
            onOpenRelated={handleOpenReader}
            autoSummarize={readerAutoSummarize}
            autoSpeak={readerAutoSpeak}
            ttsVoice={library.ttsVoice}
            ttsDeviceVoiceUri={library.ttsDeviceVoiceUri}
            ttsRate={library.ttsRate}
            onSetTtsRate={library.setTtsRate}
          />
        )}

        {incomingShare && (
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
            onTrackAmazon={(p) => { setSharedFollowDraft({kind: 'amazon', url: p.url}); setOpenedAmazonProductId(null); handleOpenSourcesView('amazon'); }}
            onAddTelegram={(p) => { setSharedFollowDraft({kind: 'telegram', url: p.url}); handleOpenSourcesView('telegram'); }}
            onOpenYouTube={() => handleOpenSourcesView('youtube')}
          />
        )}

        {(Boolean(sharedAddFeedUrl) || youtubeAddChannelOpen) && (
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
        )}

        {shortcutsOpen && (
          <KeyboardShortcutsModal
            open={shortcutsOpen}
            onClose={() => setShortcutsOpen(false)}
          />
        )}
      </Suspense>
    </div>
    </ArticleGestureContext.Provider>
  );
}
