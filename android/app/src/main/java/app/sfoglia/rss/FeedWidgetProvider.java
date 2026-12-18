package app.sfoglia.rss;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;
import java.util.List;

public class FeedWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_REFRESH = "app.sfoglia.rss.ACTION_WIDGET_REFRESH";
    public static final String ACTION_OPEN_ARTICLE = "app.sfoglia.rss.ACTION_WIDGET_OPEN_ARTICLE";
    public static final String EXTRA_ARTICLE_INDEX = "extra_article_index";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId, null);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;

        String action = intent.getAction();
        if (ACTION_OPEN_ARTICLE.equals(action)) {
            int idx = intent.getIntExtra(EXTRA_ARTICLE_INDEX, -1);
            List<FeedWidgetStore.WidgetArticle> articles = FeedWidgetStore.loadArticles(context);
            if (idx >= 0 && idx < articles.size()) {
                String url = articles.get(idx).link;
                if (FeedWidgetStore.isSafeHttpUrl(url)) {
                    try {
                        Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(browserIntent);
                        return;
                    } catch (Exception ignored) {
                        // Fall back to opening the main app
                    }
                }
            }
            openMainApp(context);
        } else if (ACTION_REFRESH.equals(action)) {
            final Context appContext = context.getApplicationContext();
            updateAllWidgetsWithSubtitle(appContext, "Aggiornamento…");
            final PendingResult pendingResult = goAsync();
            Thread worker = new Thread(() -> {
                try {
                    FeedWidgetStore.refreshFeedsInBackground(appContext);
                    updateAllWidgets(appContext);
                } finally {
                    pendingResult.finish();
                }
            });
            worker.setDaemon(true);
            worker.start();
        }
    }

    public static void updateAllWidgets(Context context) {
        updateAllWidgetsWithSubtitle(context, null);
    }

    private static void updateAllWidgetsWithSubtitle(Context context, String overrideSubtitle) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, FeedWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids == null || ids.length == 0) return;

        for (int id : ids) {
            updateSingleWidget(context, manager, id, overrideSubtitle);
        }
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    private static void updateSingleWidget(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        String overrideSubtitle
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_feed);

        List<FeedWidgetStore.WidgetArticle> articles = FeedWidgetStore.loadArticles(context);
        String subtitle = overrideSubtitle != null
            ? overrideSubtitle
            : FeedWidgetStore.formatHeaderSubtitle(FeedWidgetStore.loadUpdatedAtMs(context), articles.size());
        views.setTextViewText(R.id.widget_subtitle, subtitle);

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
