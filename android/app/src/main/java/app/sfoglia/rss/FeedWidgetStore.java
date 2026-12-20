package app.sfoglia.rss;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.os.Build;
import android.text.Html;
import android.util.Xml;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.StringReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;

public final class FeedWidgetStore {
    private static final String PREFS_NAME = "feedmiao_widget_prefs";
    private static final String KEY_ARTICLES_JSON = "articles_json";
    private static final String KEY_FEEDS_JSON = "feeds_json";
    private static final String KEY_UPDATED_AT_MS = "updated_at_ms";
    private static final String KEY_TEXT_SIZE = "widget_text_size";
    private static final String KEY_VISIBLE_COUNT = "widget_visible_count";
    private static final String ARTICLES_FILE_NAME = "widget_articles.json";
    private static final String THUMB_CACHE_DIR = "widget_thumbs";
    public static final int PAGE_SIZE = 20;
    private static final int MAX_WIDGET_ARTICLES = 500;
    private static final int MAX_WIDGET_FEEDS = 50;
    private static final int MAX_ITEMS_PER_FEED = 40;
    private static final int MAX_PARSE_PER_FEED = 60;
    private static final int MAX_PREFETCH_THUMBS = 40;
    private static final int MAX_CACHED_THUMBS = 120;
    private static final int MAX_THUMB_FETCH_BYTES = 1536 * 1024;
    private static final long THUMB_TTL_MS = 24L * 60L * 60L * 1000L;

    private static final Pattern IMG_SRC_PATTERN = Pattern.compile(
        "<img[^>]+(?:src|data-src|data-lazy-src)\\s*=\\s*[\"'](https?://[^\"'\\s>]+)[\"']",
        Pattern.CASE_INSENSITIVE
    );

    public static final class WidgetArticle {
        public final String title;
        public final String link;
        public final String sourceName;
        public final String category;
        public final String imageUrl;
        public final String publishedAt;
        public final String excerpt;
        public final long publishedMs;

        public WidgetArticle(
            String title,
            String link,
            String sourceName,
            String category,
            String imageUrl,
            String publishedAt,
            String excerpt,
            long publishedMs
        ) {
            this.title = title;
            this.link = link;
            this.sourceName = sourceName;
            this.category = category;
            this.imageUrl = imageUrl;
            this.publishedAt = publishedAt;
            this.excerpt = excerpt;
            this.publishedMs = publishedMs;
        }
    }

    public static final class WidgetFeedSource {
        public final String name;
        public final String url;
        public final String category;

        public WidgetFeedSource(String name, String url, String category) {
            this.name = name;
            this.url = url;
            this.category = category;
        }
    }

    private FeedWidgetStore() {}

    public static boolean isSafeHttpUrl(String raw) {
        if (raw == null) return false;
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > 1000) return false;
        try {
            URI uri = URI.create(trimmed);
            String scheme = uri.getScheme();
            return scheme != null
                && (scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))
                && uri.getHost() != null
                && !uri.getHost().isEmpty();
        } catch (Exception ex) {
            return false;
        }
    }

    public static void saveFromWeb(Context context, String articlesJson, String feedsJson) {
        try {
            JSONArray cleanArticles = new JSONArray();
            if (articlesJson != null && !articlesJson.trim().isEmpty()) {
                JSONArray raw = new JSONArray(articlesJson);
                int limit = Math.min(raw.length(), MAX_WIDGET_ARTICLES);
                for (int i = 0; i < limit; i++) {
                    JSONObject obj = raw.optJSONObject(i);
                    if (obj == null) continue;
                    String title = cleanText(obj.optString("title", ""), 200);
                    String link = obj.optString("link", "").trim();
                    if (title.isEmpty() || !isSafeHttpUrl(link)) continue;

                    String imageUrl = obj.optString("imageUrl", "").trim();
                    if (!isSafeHttpUrl(imageUrl)) {
                        imageUrl = "";
                    }

                    JSONObject item = new JSONObject();
                    item.put("title", title);
                    item.put("link", link);
                    item.put("sourceName", cleanText(obj.optString("sourceName", "FeedMiao"), 80));
                    item.put("category", cleanText(obj.optString("category", ""), 40));
                    item.put("imageUrl", imageUrl);
                    item.put("publishedAt", cleanText(obj.optString("publishedAt", ""), 40));
                    item.put("excerpt", cleanText(obj.optString("excerpt", ""), 180));
                    cleanArticles.put(item);
                }
            }

            JSONArray cleanFeeds = new JSONArray();
            if (feedsJson != null && !feedsJson.trim().isEmpty()) {
                JSONArray rawFeeds = new JSONArray(feedsJson);
                int limit = Math.min(rawFeeds.length(), MAX_WIDGET_FEEDS);
                for (int i = 0; i < limit; i++) {
                    JSONObject obj = rawFeeds.optJSONObject(i);
                    if (obj == null) continue;
                    String url = obj.optString("url", "").trim();
                    if (!isSafeHttpUrl(url)) continue;
                    JSONObject f = new JSONObject();
                    f.put("name", cleanText(obj.optString("name", ""), 80));
                    f.put("url", url);
                    f.put("category", cleanText(obj.optString("category", ""), 40));
                    cleanFeeds.put(f);
                }
            }

            saveArticlesJson(context, cleanArticles.toString());

            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .remove(KEY_ARTICLES_JSON)
                .putString(KEY_FEEDS_JSON, cleanFeeds.toString())
                .putLong(KEY_UPDATED_AT_MS, System.currentTimeMillis())
                .apply();
        } catch (Exception ignored) {
            // Keep existing widget data on malformed payload
        }
    }

    private static synchronized void saveArticlesJson(Context context, String json) {
        File target = new File(context.getFilesDir(), ARTICLES_FILE_NAME);
        File tmp = new File(context.getFilesDir(), ARTICLES_FILE_NAME + ".tmp");
        try {
            byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
            try (FileOutputStream fos = new FileOutputStream(tmp)) {
                fos.write(bytes);
                fos.flush();
            }
            if (!tmp.renameTo(target)) {
                try (FileOutputStream fos = new FileOutputStream(target)) {
                    fos.write(bytes);
                    fos.flush();
                }
                tmp.delete();
            }
        } catch (Exception ignored) {
            if (tmp.exists()) {
                tmp.delete();
            }
        }
    }

    private static synchronized String readArticlesJson(Context context) {
        File target = new File(context.getFilesDir(), ARTICLES_FILE_NAME);
        if (target.isFile() && target.length() > 0) {
            try (
                FileInputStream fis = new FileInputStream(target);
                ByteArrayOutputStream bos = new ByteArrayOutputStream((int) Math.min(target.length(), 256 * 1024))
            ) {
                byte[] buf = new byte[8192];
                int read;
                while ((read = fis.read(buf)) != -1) {
                    bos.write(buf, 0, read);
                }
                return bos.toString(StandardCharsets.UTF_8.name());
            } catch (Exception ignored) {
                // Fall back to SharedPreferences below
            }
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getString(KEY_ARTICLES_JSON, "[]");
    }

    public static void saveTextSize(Context context, String sizeId) {
        String normalized = normalizeTextSize(sizeId);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_TEXT_SIZE, normalized).apply();
    }

    public static String loadTextSize(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return normalizeTextSize(prefs.getString(KEY_TEXT_SIZE, "md"));
    }

    public static int loadVisibleCount(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return Math.max(PAGE_SIZE, prefs.getInt(KEY_VISIBLE_COUNT, PAGE_SIZE));
    }

    public static synchronized int expandVisibleCount(Context context, int totalArticles) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        int current = Math.max(PAGE_SIZE, prefs.getInt(KEY_VISIBLE_COUNT, PAGE_SIZE));
        int cappedTotal = Math.max(PAGE_SIZE, Math.min(totalArticles, MAX_WIDGET_ARTICLES));
        int next = Math.min(current + PAGE_SIZE, cappedTotal);
        if (next != current) {
            prefs.edit().putInt(KEY_VISIBLE_COUNT, next).apply();
        }
        return next;
    }

    private static String normalizeTextSize(String raw) {
        if ("sm".equals(raw) || "md".equals(raw) || "lg".equals(raw) || "xl".equals(raw)) {
            return raw;
        }
        return "md";
    }

    public static List<WidgetArticle> loadArticles(Context context) {
        List<WidgetArticle> list = new ArrayList<>();
        String rawJson = readArticlesJson(context);
        try {
            JSONArray arr = new JSONArray(rawJson);
            int limit = Math.min(arr.length(), MAX_WIDGET_ARTICLES);
            for (int i = 0; i < limit; i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String title = obj.optString("title", "").trim();
                String link = obj.optString("link", "").trim();
                if (title.isEmpty() || !isSafeHttpUrl(link)) continue;
                String sourceName = obj.optString("sourceName", "FeedMiao").trim();
                String category = obj.optString("category", "").trim();
                String imageUrl = obj.optString("imageUrl", "").trim();
                if (!isSafeHttpUrl(imageUrl)) {
                    imageUrl = "";
                }
                String publishedAt = obj.optString("publishedAt", "").trim();
                String excerpt = obj.optString("excerpt", "").trim();
                long publishedMs = parseDateToMillis(publishedAt);
                list.add(
                    new WidgetArticle(
                        title,
                        link,
                        sourceName,
                        category,
                        imageUrl,
                        publishedAt,
                        excerpt,
                        publishedMs
                    )
                );
            }
        } catch (Exception ignored) {
            // Ignore corrupted payload
        }
        Collections.sort(list, (a, b) -> Long.compare(b.publishedMs, a.publishedMs));
        return list;
    }

    public static List<WidgetFeedSource> loadFeeds(Context context) {
        List<WidgetFeedSource> feeds = new ArrayList<>();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String rawJson = prefs.getString(KEY_FEEDS_JSON, "[]");
        try {
            JSONArray arr = new JSONArray(rawJson);
            int limit = Math.min(arr.length(), MAX_WIDGET_FEEDS);
            for (int i = 0; i < limit; i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String url = obj.optString("url", "").trim();
                if (!isSafeHttpUrl(url)) continue;
                feeds.add(
                    new WidgetFeedSource(
                        obj.optString("name", "").trim(),
                        url,
                        obj.optString("category", "").trim()
                    )
                );
            }
        } catch (Exception ignored) {
            // Ignore
        }
        return feeds;
    }

    public static long loadUpdatedAtMs(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getLong(KEY_UPDATED_AT_MS, 0L);
    }

    public static void refreshFeedsInBackground(Context context) {
        List<WidgetFeedSource> feeds = loadFeeds(context);
        if (feeds.isEmpty()) {
            return;
        }

        // Preserve previously archived articles so infinite scroll grows across refreshes
        Map<String, WidgetArticle> mergedByLink = new LinkedHashMap<>();
        List<WidgetArticle> existing = loadArticles(context);
        for (WidgetArticle art : existing) {
            mergedByLink.put(art.link.toLowerCase(Locale.ROOT), art);
        }

        int fetchedCount = 0;
        for (WidgetFeedSource feed : feeds) {
            try {
                JSONObject res = MainActivity.performSafeFetch(
                    feed.url,
                    "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5"
                );
                if (!res.optBoolean("ok", false)) continue;
                String xml = res.optString("text", "");
                if (xml.isEmpty()) continue;

                List<WidgetArticle> parsed = parseFeedXmlForWidget(xml, feed.name, feed.category);
                fetchedCount += parsed.size();
                for (WidgetArticle art : parsed) {
                    String dedupeKey = art.link.toLowerCase(Locale.ROOT);
                    WidgetArticle prev = mergedByLink.get(dedupeKey);
                    if (prev == null) {
                        mergedByLink.put(dedupeKey, art);
                    } else {
                        String bestImage = !art.imageUrl.isEmpty() ? art.imageUrl : prev.imageUrl;
                        String bestDate = art.publishedMs >= prev.publishedMs && !art.publishedAt.isEmpty()
                            ? art.publishedAt
                            : prev.publishedAt;
                        long bestMs = Math.max(art.publishedMs, prev.publishedMs);
                        String bestCat = !art.category.isEmpty() ? art.category : prev.category;
                        mergedByLink.put(
                            dedupeKey,
                            new WidgetArticle(
                                art.title,
                                art.link,
                                art.sourceName,
                                bestCat,
                                bestImage,
                                bestDate,
                                !art.excerpt.isEmpty() ? art.excerpt : prev.excerpt,
                                bestMs
                            )
                        );
                    }
                }
            } catch (Exception ignored) {
                // Skip failed feed and continue with remaining feeds
            }
        }

        if (fetchedCount == 0 && existing.isEmpty()) {
            return;
        }

        List<WidgetArticle> combined = new ArrayList<>(mergedByLink.values());
        Collections.sort(combined, (a, b) -> Long.compare(b.publishedMs, a.publishedMs));

        try {
            JSONArray arr = new JSONArray();
            int limit = Math.min(combined.size(), MAX_WIDGET_ARTICLES);
            for (int i = 0; i < limit; i++) {
                WidgetArticle art = combined.get(i);
                JSONObject obj = new JSONObject();
                obj.put("title", art.title);
                obj.put("link", art.link);
                obj.put("sourceName", art.sourceName);
                obj.put("category", art.category);
                obj.put("imageUrl", art.imageUrl);
                obj.put("publishedAt", art.publishedAt);
                obj.put("excerpt", art.excerpt);
                arr.put(obj);
            }
            saveArticlesJson(context, arr.toString());
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .remove(KEY_ARTICLES_JSON)
                .putLong(KEY_UPDATED_AT_MS, System.currentTimeMillis())
                .apply();
        } catch (Exception ignored) {
            // Ignore save error
        }

        prefetchThumbnails(context);
    }

    public static boolean prefetchThumbnails(Context context) {
        List<WidgetArticle> articles = loadArticles(context);
        if (articles.isEmpty()) {
            return false;
        }
        int limit = Math.min(articles.size(), MAX_PREFETCH_THUMBS);
        return prefetchThumbnailsRange(context, articles, 0, limit);
    }

    public static boolean prefetchThumbnailsRange(
        Context context,
        List<WidgetArticle> articles,
        int startIdx,
        int endIdx
    ) {
        if (articles == null || articles.isEmpty()) {
            return false;
        }
        File dir = getThumbCacheDir(context);
        if (dir == null) {
            return false;
        }
        int safeStart = Math.max(0, startIdx);
        int safeEnd = Math.min(articles.size(), endIdx);
        if (safeStart >= safeEnd) {
            return false;
        }

        boolean anyDownloaded = false;
        long now = System.currentTimeMillis();

        for (int i = safeStart; i < safeEnd; i++) {
            String url = articles.get(i).imageUrl;
            if (!isSafeHttpUrl(url)) continue;
            File cached = getThumbFileForUrl(dir, url);
            if (cached != null && cached.exists() && cached.length() > 0 && (now - cached.lastModified()) < THUMB_TTL_MS) {
                continue;
            }
            if (downloadAndCacheThumbnail(url, cached)) {
                anyDownloaded = true;
            }
        }

        pruneThumbCache(dir);
        return anyDownloaded;
    }

    public static Bitmap loadRoundedThumbnailBitmap(
        Context context,
        String imageUrl,
        int targetW,
        int targetH,
        float radiusPx
    ) {
        if (!isSafeHttpUrl(imageUrl) || targetW <= 0 || targetH <= 0) {
            return null;
        }
        try {
            File dir = getThumbCacheDir(context);
            File cached = getThumbFileForUrl(dir, imageUrl);
            if (cached == null || !cached.exists() || cached.length() <= 0) {
                return null;
            }

            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(cached.getAbsolutePath(), bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                return null;
            }

            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, targetW, targetH);
            decodeOpts.inPreferredConfig = Bitmap.Config.ARGB_8888;
            Bitmap decoded = BitmapFactory.decodeFile(cached.getAbsolutePath(), decodeOpts);
            if (decoded == null) {
                return null;
            }

            Bitmap rounded = centerCropAndRound(decoded, targetW, targetH, radiusPx);
            if (rounded != decoded) {
                decoded.recycle();
            }
            return rounded;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static File getThumbCacheDir(Context context) {
        try {
            File dir = new File(context.getCacheDir(), THUMB_CACHE_DIR);
            if (!dir.exists()) {
                dir.mkdirs();
            }
            return dir.isDirectory() ? dir : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static File getThumbFileForUrl(File dir, String url) {
        if (dir == null || url == null || url.isEmpty()) return null;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(url.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(28);
            for (int i = 0; i < 12; i++) {
                sb.append(String.format(Locale.US, "%02x", digest[i] & 0xFF));
            }
            sb.append(".jpg");
            return new File(dir, sb.toString());
        } catch (Exception ignored) {
            return null;
        }
    }

    private static boolean downloadAndCacheThumbnail(String imageUrl, File outFile) {
        if (outFile == null) return false;
        try {
            byte[] raw = MainActivity.performSafeFetchBytes(imageUrl, MAX_THUMB_FETCH_BYTES);
            if (raw == null || raw.length < 128) {
                return false;
            }
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(raw, 0, raw.length, bounds);
            if (bounds.outWidth < 48 || bounds.outHeight < 48) {
                return false;
            }

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 480, 320);
            Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length, opts);
            if (bmp == null) {
                return false;
            }

            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                bmp.compress(Bitmap.CompressFormat.JPEG, 82, fos);
                fos.flush();
            } finally {
                bmp.recycle();
            }
            return outFile.exists() && outFile.length() > 0;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static void pruneThumbCache(File dir) {
        try {
            File[] files = dir.listFiles();
            if (files == null || files.length <= MAX_CACHED_THUMBS) return;
            Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
            for (int i = MAX_CACHED_THUMBS; i < files.length; i++) {
                files[i].delete();
            }
        } catch (Exception ignored) {
            // Ignore cleanup failure
        }
    }

    private static int calculateInSampleSize(int width, int height, int reqWidth, int reqHeight) {
        int inSampleSize = 1;
        if (height > reqHeight || width > reqWidth) {
            int halfHeight = height / 2;
            int halfWidth = width / 2;
            while ((halfHeight / inSampleSize) >= reqHeight && (halfWidth / inSampleSize) >= reqWidth) {
                inSampleSize *= 2;
            }
        }
        return Math.max(1, inSampleSize);
    }

    private static Bitmap centerCropAndRound(Bitmap src, int targetW, int targetH, float radiusPx) {
        Bitmap output = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(output);

        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        RectF rectF = new RectF(0f, 0f, targetW, targetH);
        canvas.drawRoundRect(rectF, radiusPx, radiusPx, paint);

        paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));

        float srcW = src.getWidth();
        float srcH = src.getHeight();
        float scale = Math.max(targetW / srcW, targetH / srcH);
        float scaledW = srcW * scale;
        float scaledH = srcH * scale;
        float dx = (targetW - scaledW) / 2f;
        float dy = (targetH - scaledH) / 2f;

        Matrix matrix = new Matrix();
        matrix.setScale(scale, scale);
        matrix.postTranslate(dx, dy);
        canvas.drawBitmap(src, matrix, paint);

        return output;
    }

    private static String extractImageFromHtml(String html) {
        if (html == null || html.isEmpty()) return "";
        Matcher m = IMG_SRC_PATTERN.matcher(html);
        while (m.find()) {
            String candidate = m.group(1);
            if (candidate == null) continue;
            String lower = candidate.toLowerCase(Locale.ROOT);
            if (
                lower.contains("pixel")
                    || lower.contains("gravatar.com/avatar")
                    || lower.contains("feeds.feedburner.com/~r/")
            ) {
                continue;
            }
            if (isSafeHttpUrl(candidate)) {
                return candidate.trim();
            }
        }
        return "";
    }

    private static List<WidgetArticle> parseFeedXmlForWidget(
        String xmlText,
        String fallbackSourceName,
        String fallbackCategory
    ) {
        List<WidgetArticle> items = new ArrayList<>();
        try {
            XmlPullParser parser = Xml.newPullParser();
            parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false);
            parser.setInput(new StringReader(xmlText));

            boolean inEntry = false;
            String feedTitle = fallbackSourceName != null ? fallbackSourceName.trim() : "";
            String defaultCat = fallbackCategory != null ? cleanText(fallbackCategory, 40) : "";
            String title = "";
            String link = "";
            String category = "";
            String imageUrl = "";
            String pubDate = "";
            String description = "";
            String currentTag = "";

            int eventType = parser.getEventType();
            while (eventType != XmlPullParser.END_DOCUMENT && items.size() < MAX_PARSE_PER_FEED) {
                if (eventType == XmlPullParser.START_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    currentTag = tag;
                    if (tag.equals("item") || tag.equals("entry")) {
                        inEntry = true;
                        title = "";
                        link = "";
                        category = "";
                        imageUrl = "";
                        pubDate = "";
                        description = "";
                    } else if (inEntry && tag.equals("link")) {
                        String href = parser.getAttributeValue(null, "href");
                        String rel = parser.getAttributeValue(null, "rel");
                        if (href != null && isSafeHttpUrl(href) && (rel == null || rel.equalsIgnoreCase("alternate") || link.isEmpty())) {
                            link = href.trim();
                        }
                    } else if (inEntry && imageUrl.isEmpty()) {
                        if (tag.equals("media:content") || tag.equals("media:thumbnail")) {
                            String url = parser.getAttributeValue(null, "url");
                            String type = parser.getAttributeValue(null, "type");
                            String medium = parser.getAttributeValue(null, "medium");
                            boolean looksImage =
                                tag.equals("media:thumbnail")
                                    || type == null
                                    || type.toLowerCase(Locale.ROOT).startsWith("image/")
                                    || "image".equalsIgnoreCase(medium);
                            if (looksImage && isSafeHttpUrl(url)) {
                                imageUrl = url.trim();
                            }
                        } else if (tag.equals("enclosure")) {
                            String url = parser.getAttributeValue(null, "url");
                            String type = parser.getAttributeValue(null, "type");
                            boolean looksImage =
                                (type != null && type.toLowerCase(Locale.ROOT).startsWith("image/"))
                                    || (url != null && url.toLowerCase(Locale.ROOT).matches(".*\\.(jpe?g|png|webp|gif)(\\?.*)?$"));
                            if (looksImage && isSafeHttpUrl(url)) {
                                imageUrl = url.trim();
                            }
                        }
                    }
                } else if (eventType == XmlPullParser.TEXT) {
                    String text = parser.getText();
                    if (text != null && !text.trim().isEmpty()) {
                        if (!inEntry) {
                            if (currentTag.equals("title") && feedTitle.isEmpty()) {
                                feedTitle = cleanText(text, 80);
                            }
                        } else {
                            if (currentTag.equals("title") && title.isEmpty()) {
                                title = stripHtml(text, 200);
                            } else if ((currentTag.equals("link") || currentTag.equals("guid")) && link.isEmpty()) {
                                String cand = text.trim();
                                if (isSafeHttpUrl(cand)) {
                                    link = cand;
                                }
                            } else if (currentTag.equals("category") && category.isEmpty()) {
                                category = cleanText(text, 40);
                            } else if (
                                (currentTag.equals("pubdate")
                                    || currentTag.equals("published")
                                    || currentTag.equals("updated")
                                    || currentTag.equals("dc:date"))
                                    && pubDate.isEmpty()
                            ) {
                                pubDate = text.trim();
                            } else if (
                                currentTag.equals("description")
                                    || currentTag.equals("summary")
                                    || currentTag.equals("content")
                                    || currentTag.equals("content:encoded")
                            ) {
                                if (imageUrl.isEmpty()) {
                                    String htmlImg = extractImageFromHtml(text);
                                    if (!htmlImg.isEmpty()) {
                                        imageUrl = htmlImg;
                                    }
                                }
                                if (description.isEmpty()) {
                                    description = stripHtml(text, 180);
                                }
                            }
                        }
                    }
                } else if (eventType == XmlPullParser.END_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    if (tag.equals("item") || tag.equals("entry")) {
                        if (!title.isEmpty() && isSafeHttpUrl(link)) {
                            long ms = parseDateToMillis(pubDate);
                            String iso = ms > 0 ? formatIsoUtc(ms) : "";
                            String resolvedCat = !defaultCat.isEmpty() ? defaultCat : category;
                            items.add(
                                new WidgetArticle(
                                    title,
                                    link,
                                    feedTitle.isEmpty() ? "FeedMiao" : feedTitle,
                                    resolvedCat,
                                    imageUrl,
                                    iso,
                                    description,
                                    ms
                                )
                            );
                        }
                        inEntry = false;
                    }
                    currentTag = "";
                }
                eventType = parser.next();
            }
        } catch (Exception ignored) {
            // Return whatever valid items were parsed so far
        }
        Collections.sort(items, (a, b) -> Long.compare(b.publishedMs, a.publishedMs));
        if (items.size() > MAX_ITEMS_PER_FEED) {
            return new ArrayList<>(items.subList(0, MAX_ITEMS_PER_FEED));
        }
        return items;
    }

    private static String cleanText(String input, int maxLen) {
        if (input == null) return "";
        String normalized = input.replaceAll("\\s+", " ").trim();
        if (normalized.length() > maxLen) {
            return normalized.substring(0, maxLen - 1).trim() + "…";
        }
        return normalized;
    }

    @SuppressWarnings("deprecation")
    private static String stripHtml(String raw, int maxLen) {
        if (raw == null || raw.trim().isEmpty()) return "";
        try {
            CharSequence spanned = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                ? Html.fromHtml(raw, Html.FROM_HTML_MODE_COMPACT)
                : Html.fromHtml(raw);
            return cleanText(spanned.toString(), maxLen);
        } catch (Exception ex) {
            return cleanText(raw.replaceAll("<[^>]*>", " "), maxLen);
        }
    }

    private static long parseDateToMillis(String raw) {
        if (raw == null || raw.trim().isEmpty()) return 0L;
        String trimmed = raw.replaceAll("\\s+", " ").trim();
        trimmed = trimmed
            .replaceAll("(?i)\\bCEST$", "+0200")
            .replaceAll("(?i)\\bCET$", "+0100")
            .replaceAll("(?i)\\bEEST$", "+0300")
            .replaceAll("(?i)\\bEET$", "+0200")
            .replaceAll("(?i)\\bWEST$", "+0100")
            .replaceAll("(?i)\\bWET$", "+0000")
            .replaceAll("(?i)\\bBST$", "+0100")
            .replaceAll("(?i)\\b(UTC|GMT|UT)$", "+0000");
        String[] patterns = new String[] {
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ssXXX",
            "yyyy-MM-dd'T'HH:mm:ssZ",
            "yyyy-MM-dd HH:mm:ss Z",
            "yyyy-MM-dd HH:mm:ss",
            "EEE, dd MMM yyyy HH:mm:ss Z",
            "EEE, dd MMM yyyy HH:mm Z",
            "EEE, dd MMM yyyy HH:mm:ss zzz",
            "dd MMM yyyy HH:mm:ss Z",
            "dd MMM yyyy HH:mm Z"
        };
        for (String pattern : patterns) {
            try {
                SimpleDateFormat fmt = new SimpleDateFormat(pattern, Locale.US);
                if (pattern.endsWith("'Z'")) {
                    fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
                }
                Date dt = fmt.parse(trimmed);
                if (dt != null) {
                    return dt.getTime();
                }
            } catch (Exception ignored) {
                // Try next pattern
            }
        }
        return 0L;
    }

    private static String formatIsoUtc(long ms) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date(ms));
    }

    public static String formatRelativeTimeIt(long timestampMs) {
        if (timestampMs <= 0L) return "";
        Date dt = new Date(timestampMs);
        Date now = new Date();
        SimpleDateFormat dayKeyFmt = new SimpleDateFormat("yyyyMMdd", Locale.US);
        SimpleDateFormat timeFmt = new SimpleDateFormat("HH:mm", Locale.ITALIAN);
        if (dayKeyFmt.format(dt).equals(dayKeyFmt.format(now))) {
            return timeFmt.format(dt);
        }
        Date yesterday = new Date(now.getTime() - 24L * 60L * 60L * 1000L);
        if (dayKeyFmt.format(dt).equals(dayKeyFmt.format(yesterday))) {
            return "Ieri, " + timeFmt.format(dt);
        }
        SimpleDateFormat fmt = new SimpleDateFormat("d MMM, HH:mm", Locale.ITALIAN);
        return fmt.format(dt);
    }

    public static String formatHeaderSubtitle(long updatedAtMs, int articleCount) {
        if (articleCount <= 0) {
            return "I tuoi ultimi articoli";
        }
        String countLabel = articleCount == 1 ? "1 articolo" : articleCount + " articoli";
        if (updatedAtMs <= 0L) {
            return countLabel;
        }
        SimpleDateFormat timeFmt = new SimpleDateFormat("HH:mm", Locale.ITALIAN);
        return countLabel + " · " + timeFmt.format(new Date(updatedAtMs));
    }
}
