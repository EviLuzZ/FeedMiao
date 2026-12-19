package app.sfoglia.rss;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.util.TypedValue;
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
        private String textSize = "md";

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
            textSize = FeedWidgetStore.loadTextSize(context);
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
            RemoteViews views = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_feed_item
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

            float titleSp = 17f;
            float sourceSp = 13.5f;
            float metaSp = 13f;
            if ("sm".equals(textSize)) {
                titleSp = 15f;
                sourceSp = 12f;
                metaSp = 11.5f;
            } else if ("lg".equals(textSize)) {
                titleSp = 19f;
                sourceSp = 14.5f;
                metaSp = 14f;
            } else if ("xl".equals(textSize)) {
                titleSp = 21f;
                sourceSp = 15.5f;
                metaSp = 15f;
            }
            views.setTextViewTextSize(R.id.widget_item_source, TypedValue.COMPLEX_UNIT_SP, sourceSp);
            views.setTextViewTextSize(R.id.widget_item_meta_rest, TypedValue.COMPLEX_UNIT_SP, metaSp);
            views.setTextViewTextSize(R.id.widget_item_title, TypedValue.COMPLEX_UNIT_SP, titleSp);

            views.setTextViewText(R.id.widget_item_title, art.title);

            Bitmap heroBmp = FeedWidgetStore.loadRoundedThumbnailBitmap(
                context,
                art.imageUrl,
                340,
                180,
                18f
            );
            if (heroBmp != null) {
                views.setImageViewBitmap(R.id.widget_item_image, heroBmp);
                views.setViewVisibility(R.id.widget_item_image, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_item_image, View.GONE);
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
