package app.sfoglia.rss;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

public class FeedWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int appWidgetId = intent != null
            ? intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            : AppWidgetManager.INVALID_APPWIDGET_ID;
        return new FeedRemoteViewsFactory(getApplicationContext(), appWidgetId);
    }

    private static final class FeedRemoteViewsFactory implements RemoteViewsFactory {
        private final Context context;
        private final int appWidgetId;
        private List<FeedWidgetStore.ArticleItem> articles = Collections.emptyList();
        private FeedWidgetStore.WidgetConfig config = new FeedWidgetStore.WidgetConfig();
        private Set<String> readLinks = Collections.emptySet();
        private Set<String> savedLinks = Collections.emptySet();
        private String effectiveLayout = "4x2";
        private String effectiveTheme = "light";
        private boolean loadingMore = false;
        private boolean hasMore = false;

        FeedRemoteViewsFactory(Context context, int appWidgetId) {
            this.context = context;
            this.appWidgetId = appWidgetId;
        }

        @Override
        public void onCreate() {
            reload();
        }

        @Override
        public void onDataSetChanged() {
            reload();
        }

        private void reload() {
            config = FeedWidgetStore.loadWidgetConfig(context, appWidgetId);
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            effectiveLayout = FeedWidgetProvider.resolveEffectiveLayout(context, manager, appWidgetId, config);
            effectiveTheme = FeedWidgetProvider.resolveEffectiveTheme(context, config);
            readLinks = FeedWidgetStore.loadReadLinks(context);
            savedLinks = FeedWidgetStore.loadSavedLinks(context);

            List<FeedWidgetStore.ArticleItem> all = FeedWidgetStore.loadArticles(context);
            List<FeedWidgetStore.ArticleItem> filtered = FeedWidgetStore.filterArticlesForWidget(context, all, config);

            int pageLimit = FeedWidgetProvider.getLoadedArticleLimit();
            loadingMore = FeedWidgetProvider.isLoadingMore();
            hasMore = filtered.size() > pageLimit;

            if (filtered.size() > pageLimit) {
                articles = new ArrayList<>(filtered.subList(0, pageLimit));
            } else {
                articles = filtered;
            }
        }

        @Override
        public void onDestroy() {
            articles = Collections.emptyList();
        }

        @Override
        public int getCount() {
            return articles.isEmpty() ? 0 : articles.size() + 1;
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0) return null;

            int colorTitle = FeedWidgetStore.paletteColor(context, effectiveTheme, "text", FeedWidgetProvider.getThemeTitleColor(effectiveTheme));
            int colorTitleRead = FeedWidgetStore.paletteColor(context, effectiveTheme, "primary", FeedWidgetProvider.getThemeTitleReadColor(effectiveTheme));
            int colorAccent = FeedWidgetStore.paletteColor(context, effectiveTheme, "primary", FeedWidgetProvider.getThemeAccentColor(effectiveTheme));
            int colorMuted = FeedWidgetStore.paletteColor(context, effectiveTheme, "text", FeedWidgetProvider.getThemeMutedColor(effectiveTheme));
            int colorDivider = FeedWidgetStore.paletteColor(context, effectiveTheme, "soft", FeedWidgetProvider.getThemeDividerColor(effectiveTheme));

            if (position == articles.size()) {
                return buildFooterView(colorMuted, colorAccent);
            }
            if (position >= articles.size()) return null;

            FeedWidgetStore.ArticleItem item = articles.get(position);
            boolean isCompact = "2x2".equals(effectiveLayout);
            boolean isLarge = "4x4".equals(effectiveLayout);
            boolean isRead = item.link != null && readLinks.contains(item.link.trim());
            boolean isSaved = item.link != null && savedLinks.contains(item.link.trim());

            RemoteViews views = new RemoteViews(
                context.getPackageName(),
                isCompact ? R.layout.widget_feed_item_compact : R.layout.widget_feed_item
            );

            float titleSp;
            float metaSp;
            switch (config.textSize) {
                case "sm":
                    titleSp = isCompact ? 11.5f : 13f;
                    metaSp = 10.5f;
                    break;
                case "lg":
                    titleSp = isCompact ? 14f : 16f;
                    metaSp = 12f;
                    break;
                case "xl":
                    titleSp = isCompact ? 15f : 17.5f;
                    metaSp = 13f;
                    break;
                case "md":
                default:
                    titleSp = isCompact ? 12.5f : 14.5f;
                    metaSp = 11f;
                    break;
            }

            String relTime = FeedWidgetStore.formatRelativeTime(item.publishedMs);
            String metaRest = relTime.isEmpty() ? "" : " · " + relTime;

            views.setTextViewText(R.id.widget_item_source, item.sourceName);
            views.setTextViewText(R.id.widget_item_meta_rest, metaRest);
            views.setTextViewText(R.id.widget_item_title, item.title);

            views.setTextColor(R.id.widget_item_source, colorAccent);
            views.setTextColor(R.id.widget_item_meta_rest, colorMuted);
            views.setTextColor(R.id.widget_item_title, isRead ? colorTitleRead : colorTitle);
            views.setInt(R.id.widget_item_divider, "setBackgroundColor", colorDivider);

            views.setTextViewTextSize(R.id.widget_item_source, TypedValue.COMPLEX_UNIT_SP, metaSp);
            views.setTextViewTextSize(R.id.widget_item_meta_rest, TypedValue.COMPLEX_UNIT_SP, metaSp);
            views.setTextViewTextSize(R.id.widget_item_title, TypedValue.COMPLEX_UNIT_SP, titleSp);

            if (!isCompact) {
                views.setInt(R.id.widget_item_title, "setMaxLines", isLarge ? 3 : 2);

                // Compact side thumbnail (reuses existing disk cache, 160x160 rounded)
                Bitmap thumb = config.showThumbnails
                    ? FeedWidgetStore.loadThumbnailBitmap(context, item.imageUrl, 160, 160, 16f)
                    : null;
                if (thumb != null) {
                    views.setImageViewBitmap(R.id.widget_item_image, thumb);
                    views.setViewVisibility(R.id.widget_item_image, View.VISIBLE);
                } else {
                    views.setViewVisibility(R.id.widget_item_image, View.GONE);
                }

                // Inline Save / Mark Read actions on 4x2 and 4x4 rows
                views.setImageViewResource(
                    R.id.widget_item_save_btn,
                    isSaved ? R.drawable.ic_wa_saved_filled : R.drawable.ic_wa_saved
                );
                views.setInt(
                    R.id.widget_item_save_btn,
                    "setColorFilter",
                    isSaved ? colorAccent : colorMuted
                );
                views.setInt(
                    R.id.widget_item_read_btn,
                    "setColorFilter",
                    isRead ? colorAccent : colorMuted
                );

                views.setOnClickFillInIntent(
                    R.id.widget_item_save_btn,
                    buildRowIntent(item, "save")
                );
                views.setOnClickFillInIntent(
                    R.id.widget_item_read_btn,
                    buildRowIntent(item, "mark_read")
                );
            }

            // Hide trailing divider on last article
            views.setViewVisibility(
                R.id.widget_item_divider,
                position == articles.size() - 1 ? View.INVISIBLE : View.VISIBLE
            );

            // Row tap opens the article directly
            views.setOnClickFillInIntent(R.id.widget_item_root, buildRowIntent(item, "open"));
            return views;
        }

        private Intent buildRowIntent(FeedWidgetStore.ArticleItem item, String itemAction) {
            Intent fillIn = new Intent();
            fillIn.putExtra(FeedWidgetProvider.EXTRA_ITEM_ACTION, itemAction);
            fillIn.putExtra(FeedWidgetProvider.EXTRA_ARTICLE_URL, item.link);
            fillIn.putExtra(FeedWidgetProvider.EXTRA_ARTICLE_TITLE, item.title);
            fillIn.putExtra(FeedWidgetProvider.EXTRA_ARTICLE_SOURCE, item.sourceName);
            fillIn.putExtra(FeedWidgetProvider.EXTRA_ARTICLE_IMAGE, item.imageUrl);
            fillIn.putExtra(FeedWidgetProvider.EXTRA_ARTICLE_PUBLISHED, item.publishedMs);
            fillIn.putExtra(FeedWidgetProvider.EXTRA_APPWIDGET_ID, appWidgetId);
            return fillIn;
        }

        private RemoteViews buildFooterView(int colorMuted, int colorAccent) {
            RemoteViews footer = new RemoteViews(context.getPackageName(), R.layout.widget_feed_footer);
            if (hasMore) {
                footer.setViewVisibility(R.id.widget_footer_spinner, loadingMore ? View.VISIBLE : View.GONE);
                footer.setTextViewText(
                    R.id.widget_footer_text,
                    loadingMore ? "Caricamento…" : "Carica altri articoli"
                );
                footer.setTextColor(R.id.widget_footer_text, colorAccent);

                Intent loadMoreFillIn = new Intent();
                loadMoreFillIn.putExtra(FeedWidgetProvider.EXTRA_LOAD_MORE, true);
                loadMoreFillIn.putExtra(FeedWidgetProvider.EXTRA_APPWIDGET_ID, appWidgetId);
                footer.setOnClickFillInIntent(R.id.widget_footer_root, loadMoreFillIn);
            } else {
                footer.setViewVisibility(R.id.widget_footer_spinner, View.GONE);
                footer.setTextViewText(
                    R.id.widget_footer_text,
                    articles.size() + (articles.size() == 1 ? " articolo" : " articoli")
                );
                footer.setTextColor(R.id.widget_footer_text, colorMuted);

                Intent noop = new Intent();
                footer.setOnClickFillInIntent(R.id.widget_footer_root, noop);
            }
            return footer;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 3;
        }

        @Override
        public long getItemId(int position) {
            if (position == articles.size()) {
                return Long.MAX_VALUE - 1L;
            }
            if (position < 0 || position >= articles.size()) return position;
            return (articles.get(position).link + "#" + appWidgetId).hashCode();
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
