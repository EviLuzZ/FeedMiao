package app.sfoglia.rss;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.text.Html;
import android.util.Xml;
import java.io.StringReader;
import java.net.URI;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;

public final class FeedWidgetStore {
    private static final String PREFS_NAME = "feedmiao_widget_prefs";
    private static final String KEY_ARTICLES_JSON = "articles_json";
    private static final String KEY_FEEDS_JSON = "feeds_json";
    private static final String KEY_UPDATED_AT_MS = "updated_at_ms";
    private static final int MAX_WIDGET_ARTICLES = 25;
    private static final int MAX_WIDGET_FEEDS = 20;

    public static final class WidgetArticle {
        public final String title;
        public final String link;
        public final String sourceName;
        public final String publishedAt;
        public final String excerpt;
        public final long publishedMs;

        public WidgetArticle(
            String title,
            String link,
            String sourceName,
            String publishedAt,
            String excerpt,
            long publishedMs
        ) {
            this.title = title;
            this.link = link;
            this.sourceName = sourceName;
            this.publishedAt = publishedAt;
            this.excerpt = excerpt;
            this.publishedMs = publishedMs;
        }
    }

    public static final class WidgetFeedSource {
        public final String name;
        public final String url;

        public WidgetFeedSource(String name, String url) {
            this.name = name;
            this.url = url;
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

                    JSONObject item = new JSONObject();
                    item.put("title", title);
                    item.put("link", link);
                    item.put("sourceName", cleanText(obj.optString("sourceName", "FeedMiao"), 80));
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
                    cleanFeeds.put(f);
                }
            }

            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .putString(KEY_ARTICLES_JSON, cleanArticles.toString())
                .putString(KEY_FEEDS_JSON, cleanFeeds.toString())
                .putLong(KEY_UPDATED_AT_MS, System.currentTimeMillis())
                .apply();
        } catch (Exception ignored) {
            // Keep existing widget data on malformed payload
        }
    }

    public static List<WidgetArticle> loadArticles(Context context) {
        List<WidgetArticle> list = new ArrayList<>();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String rawJson = prefs.getString(KEY_ARTICLES_JSON, "[]");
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
                String publishedAt = obj.optString("publishedAt", "").trim();
                String excerpt = obj.optString("excerpt", "").trim();
                long publishedMs = parseDateToMillis(publishedAt);
                list.add(new WidgetArticle(title, link, sourceName, publishedAt, excerpt, publishedMs));
            }
        } catch (Exception ignored) {
            // Ignore corrupted prefs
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
                feeds.add(new WidgetFeedSource(obj.optString("name", "").trim(), url));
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

        List<WidgetArticle> combined = new ArrayList<>();
        Set<String> seenLinks = new HashSet<>();

        for (WidgetFeedSource feed : feeds) {
            try {
                JSONObject res = MainActivity.performSafeFetch(
                    feed.url,
                    "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5"
                );
                if (!res.optBoolean("ok", false)) continue;
                String xml = res.optString("text", "");
                if (xml.isEmpty()) continue;

                List<WidgetArticle> parsed = parseFeedXmlForWidget(xml, feed.name);
                for (WidgetArticle art : parsed) {
                    String dedupeKey = art.link.toLowerCase(Locale.ROOT);
                    if (seenLinks.add(dedupeKey)) {
                        combined.add(art);
                    }
                }
            } catch (Exception ignored) {
                // Skip failed feed and continue with remaining feeds
            }
        }

        if (combined.isEmpty()) {
            return;
        }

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
                obj.put("publishedAt", art.publishedAt);
                obj.put("excerpt", art.excerpt);
                arr.put(obj);
            }
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .putString(KEY_ARTICLES_JSON, arr.toString())
                .putLong(KEY_UPDATED_AT_MS, System.currentTimeMillis())
                .apply();
        } catch (Exception ignored) {
            // Ignore save error
        }
    }

    private static List<WidgetArticle> parseFeedXmlForWidget(String xmlText, String fallbackSourceName) {
        List<WidgetArticle> items = new ArrayList<>();
        try {
            XmlPullParser parser = Xml.newPullParser();
            parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false);
            parser.setInput(new StringReader(xmlText));

            boolean inEntry = false;
            String feedTitle = fallbackSourceName != null ? fallbackSourceName.trim() : "";
            String title = "";
            String link = "";
            String pubDate = "";
            String description = "";
            String currentTag = "";

            int eventType = parser.getEventType();
            while (eventType != XmlPullParser.END_DOCUMENT && items.size() < 25) {
                if (eventType == XmlPullParser.START_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    currentTag = tag;
                    if (tag.equals("item") || tag.equals("entry")) {
                        inEntry = true;
                        title = "";
                        link = "";
                        pubDate = "";
                        description = "";
                    } else if (inEntry && tag.equals("link")) {
                        String href = parser.getAttributeValue(null, "href");
                        String rel = parser.getAttributeValue(null, "rel");
                        if (href != null && isSafeHttpUrl(href) && (rel == null || rel.equalsIgnoreCase("alternate") || link.isEmpty())) {
                            link = href.trim();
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
                            } else if (
                                (currentTag.equals("pubdate")
                                    || currentTag.equals("published")
                                    || currentTag.equals("updated")
                                    || currentTag.equals("dc:date"))
                                    && pubDate.isEmpty()
                            ) {
                                pubDate = text.trim();
                            } else if (
                                (currentTag.equals("description")
                                    || currentTag.equals("summary")
                                    || currentTag.equals("content")
                                    || currentTag.equals("content:encoded"))
                                    && description.isEmpty()
                            ) {
                                description = stripHtml(text, 180);
                            }
                        }
                    }
                } else if (eventType == XmlPullParser.END_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    if (tag.equals("item") || tag.equals("entry")) {
                        if (!title.isEmpty() && isSafeHttpUrl(link)) {
                            long ms = parseDateToMillis(pubDate);
                            String iso = ms > 0 ? formatIsoUtc(ms) : "";
                            items.add(new WidgetArticle(
                                title,
                                link,
                                feedTitle.isEmpty() ? "FeedMiao" : feedTitle,
                                iso,
                                description,
                                ms
                            ));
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
        if (items.size() > 8) {
            return new ArrayList<>(items.subList(0, 8));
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
