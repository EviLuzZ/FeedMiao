package app.sfoglia.rss;

import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.ArrayList;
import java.util.List;

public class FeedWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new FeedRemoteViewsFactory(getApplicationContext());
    }

    private static final class FeedRemoteViewsFactory implements RemoteViewsFactory {
        private final Context context;
        private final List<FeedWidgetStore.WidgetArticle> articles = new ArrayList<>();

        FeedRemoteViewsFactory(Context context) {
            this.context = context;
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
            articles.clear();
            articles.addAll(FeedWidgetStore.loadArticles(context));
        }

        @Override
        public void onDestroy() {
            articles.clear();
        }

        @Override
        public int getCount() {
            return articles.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= articles.size()) {
                return null;
            }
            FeedWidgetStore.WidgetArticle art = articles.get(position);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_feed_item);

            String relTime = FeedWidgetStore.formatRelativeTimeIt(art.publishedMs);
            String meta = relTime.isEmpty() ? art.sourceName : art.sourceName + " · " + relTime;
            views.setTextViewText(R.id.widget_item_meta, meta);
            views.setTextViewText(R.id.widget_item_title, art.title);

            if (art.excerpt != null && !art.excerpt.isEmpty()) {
                views.setTextViewText(R.id.widget_item_excerpt, art.excerpt);
                views.setViewVisibility(R.id.widget_item_excerpt, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_item_excerpt, View.GONE);
            }

            Intent fillInIntent = new Intent();
            fillInIntent.putExtra(FeedWidgetProvider.EXTRA_ARTICLE_INDEX, position);
            views.setOnClickFillInIntent(R.id.widget_item_root, fillInIntent);

            return views;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
