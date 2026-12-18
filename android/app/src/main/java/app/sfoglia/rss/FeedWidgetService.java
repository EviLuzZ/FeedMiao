package app.sfoglia.rss;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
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
        private static final int[] CARD_BACKGROUNDS = new int[] {
            R.drawable.widget_card_0_bg,
            R.drawable.widget_card_1_bg,
            R.drawable.widget_card_2_bg
        };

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
            boolean isLead = position == 0;
            RemoteViews views = new RemoteViews(
                context.getPackageName(),
                isLead ? R.layout.widget_feed_item_lead : R.layout.widget_feed_item
            );

            int cardBg = CARD_BACKGROUNDS[position % CARD_BACKGROUNDS.length];
            views.setInt(R.id.widget_item_root, "setBackgroundResource", cardBg);

            String source = (art.sourceName != null && !art.sourceName.isEmpty())
                ? art.sourceName
                : "FeedMiao";
            views.setTextViewText(R.id.widget_item_source, source);

            StringBuilder metaRest = new StringBuilder();
            if (art.category != null && !art.category.isEmpty()) {
                metaRest.append(" · ").append(art.category);
            }
            String relTime = FeedWidgetStore.formatRelativeTimeIt(art.publishedMs);
            if (!relTime.isEmpty()) {
                metaRest.append(" · ").append(relTime);
            }
            if (metaRest.length() > 0) {
                views.setTextViewText(R.id.widget_item_meta_rest, metaRest.toString());
                views.setViewVisibility(R.id.widget_item_meta_rest, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_item_meta_rest, View.GONE);
            }

            views.setTextViewText(R.id.widget_item_title, art.title);

            if (art.excerpt != null && !art.excerpt.isEmpty()) {
                views.setTextViewText(R.id.widget_item_excerpt, art.excerpt);
                views.setViewVisibility(R.id.widget_item_excerpt, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_item_excerpt, View.GONE);
            }

            if (isLead) {
                Bitmap leadBmp = FeedWidgetStore.loadRoundedThumbnailBitmap(
                    context,
                    art.imageUrl,
                    360,
                    190,
                    18f
                );
                if (leadBmp != null) {
                    views.setImageViewBitmap(R.id.widget_lead_image, leadBmp);
                    views.setViewVisibility(R.id.widget_lead_image, View.VISIBLE);
                } else {
                    views.setViewVisibility(R.id.widget_lead_image, View.GONE);
                }
            } else {
                Bitmap thumbBmp = FeedWidgetStore.loadRoundedThumbnailBitmap(
                    context,
                    art.imageUrl,
                    128,
                    128,
                    16f
                );
                if (thumbBmp != null) {
                    views.setImageViewBitmap(R.id.widget_item_thumb, thumbBmp);
                    views.setViewVisibility(R.id.widget_item_thumb, View.VISIBLE);
                } else {
                    views.setViewVisibility(R.id.widget_item_thumb, View.GONE);
                }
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
            return 2;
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
