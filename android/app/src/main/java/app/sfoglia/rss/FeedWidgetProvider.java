package app.sfoglia.rss;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class FeedWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_REFRESH = "app.sfoglia.rss.WIDGET_REFRESH";
    public static final String ACTION_LOAD_MORE = "app.sfoglia.rss.WIDGET_LOAD_MORE";
    public static final String ACTION_OPEN_ARTICLE = "app.sfoglia.rss.WIDGET_OPEN_ARTICLE";
    public static final String ACTION_QUICK_ACTION = "app.sfoglia.rss.WIDGET_QUICK_ACTION";

    public static final String EXTRA_ARTICLE_URL = "extra_article_url";
    public static final String EXTRA_ARTICLE_TITLE = "extra_article_title";
    public static final String EXTRA_ARTICLE_SOURCE = "extra_article_source";
    public static final String EXTRA_ARTICLE_IMAGE = "extra_article_image";
    public static final String EXTRA_ARTICLE_PUBLISHED = "extra_article_published";
    public static final String EXTRA_ITEM_ACTION = "extra_item_action";
    public static final String EXTRA_QUICK_ACTION = "extra_quick_action";
    public static final String EXTRA_LOAD_MORE = "extra_load_more";
    public static final String EXTRA_APPWIDGET_ID = "extra_appwidget_id";

    // Intent extras passed to MainActivity for native deep-link actions
    public static final String EXTRA_MAIN_WIDGET_ACTION = "feedmiao_widget_action";
    public static final String EXTRA_MAIN_WIDGET_URL = "feedmiao_widget_url";
    public static final String EXTRA_MAIN_WIDGET_TITLE = "feedmiao_widget_title";
    public static final String EXTRA_MAIN_WIDGET_SOURCE = "feedmiao_widget_source";
    public static final String EXTRA_MAIN_WIDGET_ID = "feedmiao_widget_id";

    public static final int PAGE_SIZE = 20;

    private static final int[] QA_SLOT_IDS = new int[] {
        R.id.widget_qa_slot_0,
        R.id.widget_qa_slot_1,
        R.id.widget_qa_slot_2,
        R.id.widget_qa_slot_3,
        R.id.widget_qa_slot_4,
        R.id.widget_qa_slot_5
    };
    private static final int[] QA_ICON_IDS = new int[] {
        R.id.widget_qa_icon_0,
        R.id.widget_qa_icon_1,
        R.id.widget_qa_icon_2,
        R.id.widget_qa_icon_3,
        R.id.widget_qa_icon_4,
        R.id.widget_qa_icon_5
    };
    private static final int[] QA_LABEL_IDS = new int[] {
        R.id.widget_qa_label_0,
        R.id.widget_qa_label_1,
        R.id.widget_qa_label_2,
        R.id.widget_qa_label_3,
        R.id.widget_qa_label_4,
        R.id.widget_qa_label_5
    };

    private static final ExecutorService REFRESH_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean REFRESHING = new AtomicBoolean(false);
    private static final AtomicBoolean LOADING_MORE = new AtomicBoolean(false);
    private static volatile int loadedArticleLimit = PAGE_SIZE;

    public static int getLoadedArticleLimit() {
        return loadedArticleLimit;
    }

    public static boolean isLoadingMore() {
        return LOADING_MORE.get();
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (context == null || appWidgetManager == null || appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId, REFRESHING.get());
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        Bundle newOptions
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        if (context == null || appWidgetManager == null) return;
        updateSingleWidget(context, appWidgetManager, appWidgetId, REFRESHING.get());
        appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_list);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        super.onDeleted(context, appWidgetIds);
        if (context == null || appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            FeedWidgetStore.deleteWidgetConfig(context, appWidgetId);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (ACTION_REFRESH.equals(action)) {
            triggerBackgroundRefresh(context.getApplicationContext());
            return;
        }
        if (ACTION_LOAD_MORE.equals(action)) {
            triggerLoadMore(context.getApplicationContext());
            return;
        }
        if (ACTION_QUICK_ACTION.equals(action)) {
            String qa = intent.getStringExtra(EXTRA_QUICK_ACTION);
            int widgetId = intent.getIntExtra(EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            handleQuickAction(context.getApplicationContext(), qa, widgetId);
            return;
        }
        if (ACTION_OPEN_ARTICLE.equals(action)) {
            if (intent.getBooleanExtra(EXTRA_LOAD_MORE, false)) {
                triggerLoadMore(context.getApplicationContext());
                return;
            }
            handleItemAction(context.getApplicationContext(), intent);
        }
    }

    private void handleQuickAction(Context appCtx, String qa, int widgetId) {
        if (qa == null || qa.trim().isEmpty()) {
            launchMainApp(appCtx, "open_app", null, null, null, widgetId);
            return;
        }
        if ("refresh".equals(qa)) {
            triggerBackgroundRefresh(appCtx);
            return;
        }
        launchMainApp(appCtx, qa, null, null, null, widgetId);
    }

    private void handleItemAction(Context appCtx, Intent intent) {
        String itemAction = intent.getStringExtra(EXTRA_ITEM_ACTION);
        String url = intent.getStringExtra(EXTRA_ARTICLE_URL);
        String title = intent.getStringExtra(EXTRA_ARTICLE_TITLE);
        String source = intent.getStringExtra(EXTRA_ARTICLE_SOURCE);
        String imageUrl = intent.getStringExtra(EXTRA_ARTICLE_IMAGE);
        long publishedMs = intent.getLongExtra(EXTRA_ARTICLE_PUBLISHED, 0L);
        int widgetId = intent.getIntExtra(EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);

        if ("save".equals(itemAction)) {
            if (FeedWidgetStore.isSafeHttpUrl(url)) {
                FeedWidgetStore.toggleLinkSavedFromWidget(appCtx, url, title, source, imageUrl, publishedMs);
                refreshWidgetsDataOnly(appCtx);
            }
            return;
        }

        if ("mark_read".equals(itemAction)) {
            if (FeedWidgetStore.isSafeHttpUrl(url)) {
                FeedWidgetStore.markLinkReadFromWidget(appCtx, url);
                refreshWidgetsDataOnly(appCtx);
            }
            return;
        }

        // Default: open directly inside FeedMiao reader & mark as read
        if (FeedWidgetStore.isSafeHttpUrl(url)) {
            FeedWidgetStore.markLinkReadFromWidget(appCtx, url);
            refreshWidgetsDataOnly(appCtx);
            launchMainApp(appCtx, "open_article", url.trim(), title, source, widgetId);
        } else {
            launchMainApp(appCtx, "open_app", null, null, null, widgetId);
        }
    }

    private static void launchMainApp(
        Context appCtx,
        String actionId,
        String url,
        String title,
        String sourceName,
        int widgetId
    ) {
        try {
            Intent launch = new Intent(appCtx, MainActivity.class);
            launch.setAction(Intent.ACTION_MAIN);
            launch.addCategory(Intent.CATEGORY_LAUNCHER);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            launch.putExtra(EXTRA_MAIN_WIDGET_ACTION, actionId != null ? actionId : "open_app");
            if (url != null && !url.isEmpty()) {
                launch.putExtra(EXTRA_MAIN_WIDGET_URL, url);
            }
            if (title != null && !title.isEmpty()) {
                launch.putExtra(EXTRA_MAIN_WIDGET_TITLE, title);
            }
            if (sourceName != null && !sourceName.isEmpty()) {
                launch.putExtra(EXTRA_MAIN_WIDGET_SOURCE, sourceName);
            }
            if (widgetId > 0) {
                launch.putExtra(EXTRA_MAIN_WIDGET_ID, widgetId);
            }
            appCtx.startActivity(launch);
        } catch (Exception ex) {
            if (FeedWidgetStore.isSafeHttpUrl(url)) {
                try {
                    Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    appCtx.startActivity(fallback);
                } catch (Exception ignored) {
                    // Ignore
                }
            }
        }
    }

    private void triggerBackgroundRefresh(Context appCtx) {
        if (!REFRESHING.compareAndSet(false, true)) {
            return;
        }
        loadedArticleLimit = PAGE_SIZE;
        updateAllWidgetsWithState(appCtx, true);

        final PendingResult pendingResult = goAsync();
        REFRESH_EXECUTOR.execute(() -> {
            try {
                FeedWidgetStore.refreshFromFeeds(appCtx);
            } finally {
                REFRESHING.set(false);
                updateAllWidgetsWithState(appCtx, false);
                if (pendingResult != null) {
                    pendingResult.finish();
                }
            }
        });
    }

    private void triggerLoadMore(Context appCtx) {
        if (!LOADING_MORE.compareAndSet(false, true)) {
            return;
        }
        List<FeedWidgetStore.ArticleItem> all = FeedWidgetStore.loadArticles(appCtx);
        if (loadedArticleLimit >= all.size()) {
            LOADING_MORE.set(false);
            return;
        }

        final int previousLimit = loadedArticleLimit;
        final int nextLimit = Math.min(all.size(), previousLimit + PAGE_SIZE);
        notifyWidgetsListChanged(appCtx);

        final PendingResult pendingResult = goAsync();
        REFRESH_EXECUTOR.execute(() -> {
            try {
                FeedWidgetStore.prefetchThumbnailsForRange(appCtx, previousLimit, nextLimit - previousLimit);
                loadedArticleLimit = nextLimit;
            } finally {
                LOADING_MORE.set(false);
                updateAllWidgetsWithState(appCtx, REFRESHING.get());
                if (pendingResult != null) {
                    pendingResult.finish();
                }
            }
        });
    }

    public static void updateAllWidgets(Context context) {
        if (context == null) return;
        loadedArticleLimit = PAGE_SIZE;
        updateAllWidgetsWithState(context.getApplicationContext(), REFRESHING.get());
    }

    private static void refreshWidgetsDataOnly(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        ComponentName component = new ComponentName(context, FeedWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids == null || ids.length == 0) return;
        for (int id : ids) {
            updateSingleWidget(context, manager, id, REFRESHING.get());
        }
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    private static void notifyWidgetsListChanged(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        ComponentName component = new ComponentName(context, FeedWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids == null || ids.length == 0) return;
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    private static void updateAllWidgetsWithState(Context context, boolean refreshing) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        ComponentName component = new ComponentName(context, FeedWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids == null || ids.length == 0) return;
        for (int id : ids) {
            updateSingleWidget(context, manager, id, refreshing);
        }
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    public static String resolveEffectiveLayout(
        Context context,
        AppWidgetManager manager,
        int appWidgetId,
        FeedWidgetStore.WidgetConfig cfg
    ) {
        if (cfg != null && !"auto".equals(cfg.layout)) {
            return cfg.layout;
        }
        if (manager == null || appWidgetId <= 0) {
            return "4x2";
        }
        try {
            Bundle opts = manager.getAppWidgetOptions(appWidgetId);
            if (opts == null) return "4x2";
            int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
            int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 180);
            if (minW < 210) {
                return "2x2";
            }
            if (minH >= 240) {
                return "4x4";
            }
            return "4x2";
        } catch (Exception ignored) {
            return "4x2";
        }
    }

    public static String resolveEffectiveTheme(Context context, FeedWidgetStore.WidgetConfig cfg) {
        if (cfg != null && !"auto".equals(cfg.theme)) {
            return cfg.theme;
        }
        if (context != null) {
            int nightMode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            if (nightMode == Configuration.UI_MODE_NIGHT_YES) {
                return "dark";
            }
        }
        return "light";
    }

    public static int getThemeTitleColor(String theme) {
        return "light".equals(theme) ? Color.parseColor("#15101F") : Color.parseColor("#F6F5F9");
    }

    public static int getThemeTitleReadColor(String theme) {
        if ("light".equals(theme)) return Color.parseColor("#7A7289");
        if ("amoled".equals(theme)) return Color.parseColor("#766E85");
        return Color.parseColor("#8E84A2");
    }

    public static int getThemeAccentColor(String theme) {
        return "light".equals(theme) ? Color.parseColor("#4B1F96") : Color.parseColor("#D2B2F8");
    }

    public static int getThemeMutedColor(String theme) {
        if ("light".equals(theme)) return Color.parseColor("#5C556B");
        if ("amoled".equals(theme)) return Color.parseColor("#A69DB8");
        return Color.parseColor("#B8AFC8");
    }

    public static int getThemeDividerColor(String theme) {
        if ("light".equals(theme)) return Color.parseColor("#ECE6F6");
        if ("amoled".equals(theme)) return Color.parseColor("#1F1F26");
        return Color.parseColor("#2B2236");
    }

    public static int getMaxQuickActions(String effectiveLayout) {
        if ("2x2".equals(effectiveLayout)) return 3;
        if ("4x2".equals(effectiveLayout)) return 5;
        return 6;
    }

    private static int getQuickActionIconRes(String actionId) {
        switch (actionId) {
            case "refresh":
                return R.drawable.ic_wa_refresh;
            case "search":
                return R.drawable.ic_wa_search;
            case "saved":
                return R.drawable.ic_wa_saved;
            case "notifications":
                return R.drawable.ic_wa_notifications;
            case "amazon":
                return R.drawable.ic_wa_amazon;
            case "sources":
                return R.drawable.ic_wa_sources;
            case "tts":
                return R.drawable.ic_wa_tts;
            case "open_app":
            default:
                return R.drawable.ic_wa_open_app;
        }
    }

    private static String getQuickActionShortLabel(String actionId) {
        switch (actionId) {
            case "refresh":
                return "Aggiorna";
            case "search":
                return "Cerca";
            case "saved":
                return "Salvati";
            case "notifications":
                return "Avvisi";
            case "amazon":
                return "Amazon";
            case "sources":
                return "Fonti";
            case "tts":
                return "Ascolta";
            case "open_app":
            default:
                return "App";
        }
    }

    public static void updateSingleWidget(
        Context context,
        AppWidgetManager manager,
        int appWidgetId,
        boolean refreshing
    ) {
        FeedWidgetStore.WidgetConfig cfg = FeedWidgetStore.loadWidgetConfig(context, appWidgetId);
        String layout = resolveEffectiveLayout(context, manager, appWidgetId, cfg);
        String theme = resolveEffectiveTheme(context, cfg);
        boolean isCompact = "2x2".equals(layout);
        boolean isLarge = "4x4".equals(layout);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_feed);

        // Theme background + smooth transparency
        int bgRes;
        if ("amoled".equals(theme)) {
            bgRes = R.drawable.widget_bg_amoled;
        } else if ("dark".equals(theme)) {
            bgRes = R.drawable.widget_bg_dark;
        } else {
            bgRes = R.drawable.widget_bg_light;
        }
        views.setImageViewResource(R.id.widget_bg_layer, bgRes);
        views.setInt(R.id.widget_bg_layer, "setColorFilter", "amoled".equals(theme)
            ? Color.TRANSPARENT : FeedWidgetStore.paletteColor(context, theme, "surface", Color.TRANSPARENT));
        int alpha255 = Math.round((Math.max(40, Math.min(100, cfg.opacity)) / 100f) * 255f);
        views.setInt(R.id.widget_bg_layer, "setImageAlpha", alpha255);

        // Reapply every segment on each update, including when restoring a standard palette.
        int[] ribbonViews = {R.id.widget_ribbon_segment_1, R.id.widget_ribbon_segment_2,
            R.id.widget_ribbon_segment_3, R.id.widget_ribbon_segment_4, R.id.widget_ribbon_segment_5, R.id.widget_ribbon_segment_6};
        int[] ribbonDefaults = {R.color.widget_ribbon_1, R.color.widget_ribbon_2, R.color.widget_ribbon_3,
            R.color.widget_ribbon_4, R.color.widget_ribbon_5, R.color.widget_ribbon_6};
        String[] ribbonRoles = {"background", "surface", "text", "primary", "accent", "soft"};
        boolean personalRibbon = FeedWidgetStore.hasPersonalRibbon(context);
        for (int i = 0; i < ribbonViews.length; i++) {
            int original = context.getColor(ribbonDefaults[i]);
            int color = personalRibbon ? FeedWidgetStore.paletteColor(context, theme, ribbonRoles[i], original) : original;
            views.setInt(ribbonViews[i], "setBackgroundColor", color);
        }

        // Transparent cat + RSS waves vector logo
        views.setImageViewResource(
            R.id.widget_logo,
            "light".equals(theme) ? R.drawable.ic_widget_logo_light : R.drawable.ic_widget_logo_dark
        );

        int colorTitle = FeedWidgetStore.paletteColor(context, theme, "text", getThemeTitleColor(theme));
        int colorAccent = FeedWidgetStore.paletteColor(context, theme, "primary", getThemeAccentColor(theme));
        int colorMuted = FeedWidgetStore.paletteColor(context, theme, "text", getThemeMutedColor(theme));
        int colorDivider = FeedWidgetStore.paletteColor(context, theme, "soft", getThemeDividerColor(theme));

        views.setTextColor(R.id.widget_title, colorTitle);
        views.setTextColor(R.id.widget_subtitle, colorMuted);
        views.setTextColor(R.id.widget_empty, colorMuted);
        views.setTextColor(R.id.widget_refresh_banner_text, colorAccent);
        views.setInt(R.id.widget_header_divider, "setBackgroundColor", colorDivider);
        views.setInt(R.id.widget_qa_divider, "setBackgroundColor", colorDivider);
        views.setInt(R.id.widget_config_btn, "setColorFilter", colorMuted);
        views.setInt(R.id.widget_refresh_btn, "setColorFilter", colorAccent);

        // Subtitle with real last sync timestamp & active filter hint
        List<FeedWidgetStore.ArticleItem> allArticles = FeedWidgetStore.loadArticles(context);
        List<FeedWidgetStore.ArticleItem> filtered = FeedWidgetStore.filterArticlesForWidget(context, allArticles, cfg);
        long updatedAt = FeedWidgetStore.loadUpdatedAt(context);

        if (refreshing) {
            views.setTextViewText(R.id.widget_subtitle, context.getString(R.string.widget_refreshing_label));
        } else if (updatedAt > 0L) {
            String syncClock = FeedWidgetStore.formatSyncClock(updatedAt);
            if (isCompact) {
                views.setTextViewText(R.id.widget_subtitle, "Agg. " + syncClock);
            } else {
                String countPart = filtered.size() == 1 ? "1 notizia" : filtered.size() + " notizie";
                String filterPart = cfg.unreadOnly ? " non lette" : "";
                views.setTextViewText(R.id.widget_subtitle, "Agg. " + syncClock + " · " + countPart + filterPart);
            }
        } else {
            views.setTextViewText(R.id.widget_subtitle, context.getString(R.string.widget_subtitle_default));
        }

        // Empty state copy differentiates between no articles vs unread-only all caught up
        views.setTextViewText(
            R.id.widget_empty,
            cfg.unreadOnly && !allArticles.isEmpty()
                ? context.getString(R.string.widget_empty_unread_text)
                : context.getString(R.string.widget_empty_text)
        );

        // Refresh spinner & compact header layout
        views.setViewVisibility(R.id.widget_refresh_btn, refreshing ? View.INVISIBLE : View.VISIBLE);
        views.setViewVisibility(R.id.widget_refresh_spinner, refreshing ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_refresh_banner, refreshing ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_config_btn, isCompact ? View.GONE : View.VISIBLE);

        // Bind scrollable ListView with unique URI per widgetId so Android caches separate factories per widget!
        Intent serviceIntent = new Intent(context, FeedWidgetService.class);
        serviceIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        serviceIntent.setData(Uri.parse("feedmiao://widget/" + appWidgetId + "/" + layout + "/" + theme));
        views.setRemoteAdapter(R.id.widget_list, serviceIntent);
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);

        int immutableFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        int mutableFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;

        // Per-row template PendingIntent (open / save / mark_read / load_more)
        Intent openTemplate = new Intent(context, FeedWidgetProvider.class);
        openTemplate.setAction(ACTION_OPEN_ARTICLE);
        openTemplate.putExtra(EXTRA_APPWIDGET_ID, appWidgetId);
        openTemplate.setData(Uri.parse("feedmiao://widget-item/" + appWidgetId));
        PendingIntent openPending = PendingIntent.getBroadcast(
            context,
            1000 + appWidgetId,
            openTemplate,
            mutableFlag
        );
        views.setPendingIntentTemplate(R.id.widget_list, openPending);

        // Header tap opens FeedMiao app (in 2x2 tapping title also lets user open app cleanly)
        Intent openAppIntent = new Intent(context, FeedWidgetProvider.class);
        openAppIntent.setAction(ACTION_QUICK_ACTION);
        openAppIntent.putExtra(EXTRA_QUICK_ACTION, "open_app");
        openAppIntent.putExtra(EXTRA_APPWIDGET_ID, appWidgetId);
        openAppIntent.setData(Uri.parse("feedmiao://widget-header/" + appWidgetId));
        PendingIntent openAppPending = PendingIntent.getBroadcast(
            context,
            2000 + appWidgetId,
            openAppIntent,
            immutableFlag
        );
        views.setOnClickPendingIntent(R.id.widget_logo, openAppPending);
        views.setOnClickPendingIntent(R.id.widget_header_text, openAppPending);
        views.setOnClickPendingIntent(R.id.widget_empty, openAppPending);

        // Per-widget Settings button launches FeedWidgetConfigActivity for THIS appWidgetId
        Intent configIntent = new Intent(context, FeedWidgetConfigActivity.class);
        configIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        configIntent.setData(Uri.parse("feedmiao://widget-config/" + appWidgetId));
        PendingIntent configPending = PendingIntent.getActivity(
            context,
            3000 + appWidgetId,
            configIntent,
            immutableFlag
        );
        views.setOnClickPendingIntent(R.id.widget_config_btn, configPending);

        // Refresh button
        Intent refreshIntent = new Intent(context, FeedWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH);
        refreshIntent.putExtra(EXTRA_APPWIDGET_ID, appWidgetId);
        refreshIntent.setData(Uri.parse("feedmiao://widget-refresh/" + appWidgetId));
        PendingIntent refreshPending = PendingIntent.getBroadcast(
            context,
            4000 + appWidgetId,
            refreshIntent,
            immutableFlag
        );
        views.setOnClickPendingIntent(R.id.widget_refresh_btn, refreshPending);

        // Adaptive Quick Actions Bar
        bindQuickActionsBar(
            context,
            views,
            appWidgetId,
            cfg,
            layout,
            isLarge,
            colorAccent,
            colorMuted,
            immutableFlag
        );

        manager.updateAppWidget(appWidgetId, views);
    }

    private static void bindQuickActionsBar(
        Context context,
        RemoteViews views,
        int appWidgetId,
        FeedWidgetStore.WidgetConfig cfg,
        String effectiveLayout,
        boolean showLabels,
        int colorAccent,
        int colorMuted,
        int immutableFlag
    ) {
        List<String> actions = cfg.quickActions;
        if (!cfg.showQuickActions || actions == null || actions.isEmpty()) {
            views.setViewVisibility(R.id.widget_qa_divider, View.GONE);
            views.setViewVisibility(R.id.widget_qa_bar, View.GONE);
            return;
        }

        int maxSlots = Math.min(QA_SLOT_IDS.length, getMaxQuickActions(effectiveLayout));
        int visibleCount = Math.min(maxSlots, actions.size());

        views.setViewVisibility(R.id.widget_qa_divider, View.VISIBLE);
        views.setViewVisibility(R.id.widget_qa_bar, View.VISIBLE);

        for (int i = 0; i < QA_SLOT_IDS.length; i++) {
            if (i < visibleCount) {
                String actionId = actions.get(i);
                views.setViewVisibility(QA_SLOT_IDS[i], View.VISIBLE);
                views.setImageViewResource(QA_ICON_IDS[i], getQuickActionIconRes(actionId));
                views.setInt(QA_ICON_IDS[i], "setColorFilter", colorAccent);

                if (showLabels) {
                    views.setTextViewText(QA_LABEL_IDS[i], getQuickActionShortLabel(actionId));
                    views.setTextColor(QA_LABEL_IDS[i], colorMuted);
                    views.setViewVisibility(QA_LABEL_IDS[i], View.VISIBLE);
                } else {
                    views.setViewVisibility(QA_LABEL_IDS[i], View.GONE);
                }

                Intent qaIntent = new Intent(context, FeedWidgetProvider.class);
                qaIntent.setAction(ACTION_QUICK_ACTION);
                qaIntent.putExtra(EXTRA_QUICK_ACTION, actionId);
                qaIntent.putExtra(EXTRA_APPWIDGET_ID, appWidgetId);
                qaIntent.setData(Uri.parse("feedmiao://widget-qa/" + appWidgetId + "/" + i + "/" + actionId));
                PendingIntent qaPending = PendingIntent.getBroadcast(
                    context,
                    5000 + (appWidgetId * 16) + i,
                    qaIntent,
                    immutableFlag
                );
                views.setOnClickPendingIntent(QA_SLOT_IDS[i], qaPending);
            } else {
                views.setViewVisibility(QA_SLOT_IDS[i], View.GONE);
            }
        }
    }
}
