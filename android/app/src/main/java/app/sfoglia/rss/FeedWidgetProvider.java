package app.sfoglia.rss;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import java.util.List;

public class FeedWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_REFRESH = "app.sfoglia.rss.ACTION_WIDGET_REFRESH";
    public static final String ACTION_OPEN_ARTICLE = "app.sfoglia.rss.ACTION_WIDGET_OPEN_ARTICLE";
    public static final String EXTRA_ARTICLE_INDEX = "extra_article_index";
    public static final String EXTRA_ARTICLE_URL = "extra_article_url";
    public static final String EXTRA_LOAD_MORE = "extra_load_more";

    private static final long REFRESH_LOCK_TIMEOUT_MS = 30_000L;
    private static final long LOAD_MORE_DEBOUNCE_MS = 650L;
    private static final Object LOAD_MORE_LOCK = new Object();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());

    private static volatile long sRefreshingStartedMs = 0L;
    private static volatile long sLastLoadMoreMs = 0L;

    private static boolean isCurrentlyRefreshing() {
        long started = sRefreshingStartedMs;
        return started > 0L && (System.currentTimeMillis() - started) < REFRESH_LOCK_TIMEOUT_MS;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        boolean refreshing = isCurrentlyRefreshing();
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId, refreshing);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;

        String action = intent.getAction();
        if (ACTION_OPEN_ARTICLE.equals(action)) {
            if (intent.getBooleanExtra(EXTRA_LOAD_MORE, false)) {
                List<FeedWidgetStore.WidgetArticle> all = FeedWidgetStore.loadArticles(context);
                requestLoadMore(context.getApplicationContext(), all.size(), true);
                return;
            }

            String directUrl = intent.getStringExtra(EXTRA_ARTICLE_URL);
            if (FeedWidgetStore.isSafeHttpUrl(directUrl)) {
                if (openUrlInBrowser(context, directUrl)) {
                    return;
                }
            }

            int idx = intent.getIntExtra(EXTRA_ARTICLE_INDEX, -1);
            List<FeedWidgetStore.WidgetArticle> articles = FeedWidgetStore.loadArticles(context);
            if (idx >= 0 && idx < articles.size()) {
                String url = articles.get(idx).link;
                if (FeedWidgetStore.isSafeHttpUrl(url) && openUrlInBrowser(context, url)) {
                    return;
                }
            }
            openMainApp(context);
        } else if (ACTION_REFRESH.equals(action)) {
            if (isCurrentlyRefreshing()) {
                return;
            }
            sRefreshingStartedMs = System.currentTimeMillis();
            final Context appContext = context.getApplicationContext();
            updateAllWidgetsWithState(appContext, true, false);
            final PendingResult pendingResult = goAsync();
            Thread worker = new Thread(() -> {
                try {
                    FeedWidgetStore.refreshFeedsInBackground(appContext);
                } finally {
                    sRefreshingStartedMs = 0L;
                    updateAllWidgetsWithState(appContext, false, true);
                    pendingResult.finish();
                }
            });
            worker.setDaemon(true);
            worker.start();
        }
    }

    public static void updateAllWidgets(Context context) {
        updateAllWidgetsWithState(context, isCurrentlyRefreshing(), true);
    }

    public static void notifyWidgetListChanged(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, FeedWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids == null || ids.length == 0) return;
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    public static void requestLoadMore(Context context, int totalArticles, boolean force) {
        if (totalArticles <= 0) return;
        long now = System.currentTimeMillis();
        synchronized (LOAD_MORE_LOCK) {
            if (!force && (now - sLastLoadMoreMs) < LOAD_MORE_DEBOUNCE_MS) {
                return;
            }
            int current = FeedWidgetStore.loadVisibleCount(context);
            if (current >= totalArticles) {
                return;
            }
            sLastLoadMoreMs = now;
        }
        final Context appContext = context.getApplicationContext();
        Thread worker = new Thread(() -> {
            int oldCount = FeedWidgetStore.loadVisibleCount(appContext);
            int newCount = FeedWidgetStore.expandVisibleCount(appContext, totalArticles);
            if (newCount > oldCount) {
                MAIN_HANDLER.post(() -> notifyWidgetListChanged(appContext));
                List<FeedWidgetStore.WidgetArticle> all = FeedWidgetStore.loadArticles(appContext);
                boolean downloaded = FeedWidgetStore.prefetchThumbnailsRange(appContext, all, oldCount, newCount);
                if (downloaded) {
                    MAIN_HANDLER.post(() -> notifyWidgetListChanged(appContext));
                }
            }
        });
        worker.setDaemon(true);
        worker.start();
    }

    private static void updateAllWidgetsWithState(
        Context context,
        boolean isRefreshing,
        boolean notifyListData
    ) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, FeedWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids == null || ids.length == 0) return;

        for (int id : ids) {
            updateSingleWidget(context, manager, id, isRefreshing);
        }
        if (notifyListData) {
            manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
        }
    }

    private static void updateSingleWidget(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        boolean isRefreshing
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_feed);

        List<FeedWidgetStore.WidgetArticle> articles = FeedWidgetStore.loadArticles(context);
        String subtitle = isRefreshing
            ? context.getString(R.string.widget_refreshing_label)
            : FeedWidgetStore.formatHeaderSubtitle(FeedWidgetStore.loadUpdatedAtMs(context), articles.size());
        views.setTextViewText(R.id.widget_subtitle, subtitle);

        // Match feed pull-to-refresh style: pill banner + spinning loader inside refresh button
        views.setViewVisibility(R.id.widget_refresh_banner, isRefreshing ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_refresh_btn, isRefreshing ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.widget_refresh_spinner, isRefreshing ? View.VISIBLE : View.GONE);

        // Header tap opens FeedMiao
        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent openAppPending = PendingIntent.getActivity(context, 100, openAppIntent, immutableFlags);
        views.setOnClickPendingIntent(R.id.widget_header, openAppPending);
        views.setOnClickPendingIntent(R.id.widget_empty, openAppPending);

        // Refresh button triggers background RSS refresh
        Intent refreshIntent = new Intent(context, FeedWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH);
        PendingIntent refreshPending = PendingIntent.getBroadcast(context, 101, refreshIntent, immutableFlags);
        views.setOnClickPendingIntent(R.id.widget_refresh_btn, refreshPending);

        // Scrollable articles ListView adapter
        Intent serviceIntent = new Intent(context, FeedWidgetService.class);
        serviceIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        serviceIntent.setData(Uri.parse(serviceIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_list, serviceIntent);
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);

        // Explicit PendingIntent template for list item clicks (compliant with Android 14/15)
        Intent openArticleTemplate = new Intent(context, FeedWidgetProvider.class);
        openArticleTemplate.setAction(ACTION_OPEN_ARTICLE);
        int templateFlags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent openArticlePending = PendingIntent.getBroadcast(
            context,
            102,
            openArticleTemplate,
            templateFlags
        );
        views.setPendingIntentTemplate(R.id.widget_list, openArticlePending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    private static boolean openUrlInBrowser(Context context, String url) {
        try {
            Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(browserIntent);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static void openMainApp(Context context) {
        try {
            Intent launch = new Intent(context, MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            context.startActivity(launch);
        } catch (Exception ignored) {
            // Ignore
        }
    }
}
