package app.sfoglia.rss;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.RectF;
import android.util.Xml;

import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.StringReader;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class FeedWidgetStore {
    private static final String PREFS_NAME = "feedmiao_widget_prefs";
    private static final String KEY_PERSONAL_PALETTE = "widget_personal_palette_v1";
    private static final String[] PALETTE_ROLES = {"background", "surface", "text", "primary", "accent", "soft"};

    public static boolean savePersonalPalette(Context context, String json) {
        if (json == null || json.length() > 2048) return false;
        try {
            JSONObject input = new JSONObject(json);
            JSONObject clean = new JSONObject();
            if (input.length() != 0) {
                for (String mode : new String[]{"light", "dark"}) {
                    JSONObject colors = input.getJSONObject(mode);
                    JSONObject validated = new JSONObject();
                    for (String role : PALETTE_ROLES) {
                        String value = colors.getString(role);
                        if (!value.matches("#[0-9a-fA-F]{6}")) return false;
                        validated.put(role, value.toUpperCase(Locale.ROOT));
                    }
                    clean.put(mode, validated);
                }
                clean.put("ribbon", input.optBoolean("ribbon", false));
            }
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String value = clean.toString();
            if (value.equals(prefs.getString(KEY_PERSONAL_PALETTE, "{}"))) return false;
            prefs.edit().putString(KEY_PERSONAL_PALETTE, value).apply();
            return true;
        } catch (Exception ignored) { return false; }
    }

    public static boolean hasPersonalPalette(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return new JSONObject(prefs.getString(KEY_PERSONAL_PALETTE, "{}")).has("light");
        } catch (Exception ignored) { return false; }
    }

    public static boolean hasPersonalRibbon(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return new JSONObject(prefs.getString(KEY_PERSONAL_PALETTE, "{}")).optBoolean("ribbon", false);
        } catch (Exception ignored) { return false; }
    }

    public static int blendColor(int fg, int bg, float fgWeight) {
        float w = Math.max(0f, Math.min(1f, fgWeight));
        int r = Math.round(android.graphics.Color.red(fg) * w + android.graphics.Color.red(bg) * (1f - w));
        int g = Math.round(android.graphics.Color.green(fg) * w + android.graphics.Color.green(bg) * (1f - w));
        int b = Math.round(android.graphics.Color.blue(fg) * w + android.graphics.Color.blue(bg) * (1f - w));
        return android.graphics.Color.rgb(r, g, b);
    }

    public static int readableInk(int bg) {
        double r = android.graphics.Color.red(bg) / 255.0;
        double g = android.graphics.Color.green(bg) / 255.0;
        double b = android.graphics.Color.blue(bg) / 255.0;
        r = r <= 0.04045 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
        g = g <= 0.04045 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
        b = b <= 0.04045 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);
        double lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return (1.05 / (lum + 0.05)) >= ((lum + 0.05) / 0.05)
            ? android.graphics.Color.WHITE
            : android.graphics.Color.BLACK;
    }

    public static int paletteColor(Context context, String theme, String role, int fallback) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject colors = new JSONObject(prefs.getString(KEY_PERSONAL_PALETTE, "{}"))
                .getJSONObject("light".equals(theme) ? "light" : "dark");
            return android.graphics.Color.parseColor(colors.getString(role));
        } catch (Exception ignored) { return fallback; }
    }

    public static int paletteMutedColor(Context context, String theme, int fallback) {
        if (!hasPersonalPalette(context)) return fallback;
        int text = paletteColor(context, theme, "text", fallback);
        int surface = "amoled".equals(theme)
            ? android.graphics.Color.BLACK
            : paletteColor(context, theme, "surface", "light".equals(theme) ? android.graphics.Color.WHITE : android.graphics.Color.BLACK);
        return blendColor(text, surface, 0.72f);
    }

    public static int paletteReadColor(Context context, String theme, int fallback) {
        if (!hasPersonalPalette(context)) return fallback;
        int text = paletteColor(context, theme, "text", fallback);
        int surface = "amoled".equals(theme)
            ? android.graphics.Color.BLACK
            : paletteColor(context, theme, "surface", "light".equals(theme) ? android.graphics.Color.WHITE : android.graphics.Color.BLACK);
        return blendColor(text, surface, 0.58f);
    }

    private static final String KEY_ARTICLES = "articles_json";
    private static final String KEY_FEEDS = "feeds_json";
    private static final String KEY_UPDATED_AT = "updated_at";
    private static final String KEY_TEXT_SIZE = "text_size";
    private static final String KEY_GLOBAL_CONFIG = "widget_global_config_v2";
    private static final String KEY_WIDGET_CONFIG_PREFIX = "widget_config_v2_";
    private static final String KEY_READ_LINKS = "widget_read_links_v2";
    private static final String KEY_SAVED_LINKS = "widget_saved_links_v2";
    private static final String KEY_PENDING_READ = "widget_pending_read_v2";
    private static final String KEY_PENDING_SAVED = "widget_pending_saved_v2";
    private static final String ARTICLES_FILE_NAME = "widget_articles.json";
    private static final String THUMB_DIR_NAME = "widget_thumbs";

    public static final int MAX_WIDGET_ARTICLES = 500;
    private static final int MAX_FEED_BYTES = 1024 * 1024;
    private static final int MAX_IMAGE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_REDIRECTS = 3;
    private static final int MAX_PREFETCH_THUMBS = 20;
    private static final int MAX_CACHED_THUMBS = 120;
    private static final long THUMB_TTL_MS = 24L * 60L * 60L * 1000L;
    private static final int MAX_STORED_LINKS = 1500;

    public static final List<String> ALL_QUICK_ACTIONS = Collections.unmodifiableList(Arrays.asList(
        "refresh",
        "search",
        "saved",
        "notifications",
        "amazon",
        "sources",
        "tts",
        "open_app"
    ));

    private static final Pattern IMG_SRC_PATTERN = Pattern.compile(
        "<img[^>]+src=[\"'](https?://[^\"']+)[\"']",
        Pattern.CASE_INSENSITIVE
    );

    private static final Object STATE_LOCK = new Object();
    private static long archiveGeneration = 0;

    public static final class ArticleItem {
        public final String title;
        public final String link;
        public final String sourceName;
        public final String category;
        public final String imageUrl;
        public final long publishedMs;

        public ArticleItem(
            String title,
            String link,
            String sourceName,
            String category,
            String imageUrl,
            long publishedMs
        ) {
            this.title = title;
            this.link = link;
            this.sourceName = sourceName;
            this.category = category;
            this.imageUrl = imageUrl;
            this.publishedMs = publishedMs;
        }
    }

    public static final class FeedItem {
        public final String name;
        public final String url;
        public final String category;

        public FeedItem(String name, String url, String category) {
            this.name = name;
            this.url = url;
            this.category = category;
        }
    }

    public static final class WidgetConfig {
        public String layout = "auto";      // auto | 2x2 | 4x2 | 4x4
        public String theme = "auto";       // auto | light | dark | amoled
        public int opacity = 100;           // 40..100
        public String textSize = "md";      // sm | md | lg | xl
        public int maxArticles = 10;        // 5 | 10 | 20 | 50
        public boolean unreadOnly = false;
        public List<String> selectedSources = new ArrayList<>();
        public boolean showThumbnails = true;
        public boolean showQuickActions = true;
        public List<String> quickActions = new ArrayList<>(ALL_QUICK_ACTIONS);

        public JSONObject toJson() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("layout", layout);
                obj.put("theme", theme);
                obj.put("opacity", opacity);
                obj.put("textSize", textSize);
                obj.put("maxArticles", maxArticles);
                obj.put("unreadOnly", unreadOnly);
                obj.put("showThumbnails", showThumbnails);
                obj.put("showQuickActions", showQuickActions);

                JSONArray sourcesArr = new JSONArray();
                for (String s : selectedSources) {
                    if (s != null && !s.trim().isEmpty()) {
                        sourcesArr.put(s.trim());
                    }
                }
                obj.put("selectedSources", sourcesArr);

                JSONArray qaArr = new JSONArray();
                for (String a : quickActions) {
                    if (ALL_QUICK_ACTIONS.contains(a)) {
                        qaArr.put(a);
                    }
                }
                obj.put("quickActions", qaArr);
            } catch (Exception ignored) {
                // Ignore
            }
            return obj;
        }

        public static WidgetConfig fromJson(String json, String fallbackTextSize) {
            WidgetConfig cfg = new WidgetConfig();
            cfg.textSize = normalizeTextSize(fallbackTextSize);
            if (json == null || json.trim().isEmpty()) {
                return cfg;
            }
            try {
                JSONObject obj = new JSONObject(json);
                String layout = obj.optString("layout", "auto").trim();
                if ("auto".equals(layout) || "2x2".equals(layout) || "4x2".equals(layout) || "4x4".equals(layout)) {
                    cfg.layout = layout;
                }
                String theme = obj.optString("theme", "auto").trim();
                if ("auto".equals(theme) || "light".equals(theme) || "dark".equals(theme) || "amoled".equals(theme)) {
                    cfg.theme = theme;
                }
                int opacity = obj.optInt("opacity", 100);
                cfg.opacity = Math.max(40, Math.min(100, opacity));
                cfg.textSize = normalizeTextSize(obj.optString("textSize", cfg.textSize));

                int max = obj.optInt("maxArticles", 10);
                if (max == 5 || max == 10 || max == 20 || max == 50) {
                    cfg.maxArticles = max;
                }
                cfg.unreadOnly = obj.optBoolean("unreadOnly", false);
                cfg.showThumbnails = obj.optBoolean("showThumbnails", true);
                cfg.showQuickActions = obj.optBoolean("showQuickActions", true);

                JSONArray sourcesArr = obj.optJSONArray("selectedSources");
                cfg.selectedSources = new ArrayList<>();
                if (sourcesArr != null) {
                    Set<String> seen = new LinkedHashSet<>();
                    for (int i = 0; i < sourcesArr.length(); i++) {
                        String s = sourcesArr.optString(i, "").trim();
                        if (!s.isEmpty() && seen.add(s)) {
                            cfg.selectedSources.add(s);
                        }
                    }
                }

                JSONArray qaArr = obj.optJSONArray("quickActions");
                if (qaArr != null) {
                    List<String> validQa = new ArrayList<>();
                    Set<String> seen = new LinkedHashSet<>();
                    for (int i = 0; i < qaArr.length(); i++) {
                        String id = qaArr.optString(i, "").trim();
                        if (ALL_QUICK_ACTIONS.contains(id) && seen.add(id)) {
                            validQa.add(id);
                        }
                    }
                    cfg.quickActions = validQa;
                }
            } catch (Exception ignored) {
                // Keep defaults on malformed JSON
            }
            return cfg;
        }
    }

    private FeedWidgetStore() {}

    public static String normalizeTextSize(String sizeId) {
        if ("sm".equals(sizeId) || "md".equals(sizeId) || "lg".equals(sizeId) || "xl".equals(sizeId)) {
            return sizeId;
        }
        return "md";
    }

    public static boolean saveTextSize(Context context, String sizeId) {
        if (context == null) return false;
        String safe = normalizeTextSize(sizeId);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        WidgetConfig global = loadGlobalConfig(context);
        global.textSize = safe;
        String config = global.toJson().toString();
        if (safe.equals(prefs.getString(KEY_TEXT_SIZE, "")) && config.equals(prefs.getString(KEY_GLOBAL_CONFIG, ""))) return false;
        prefs.edit()
            .putString(KEY_TEXT_SIZE, safe)
            .putString(KEY_GLOBAL_CONFIG, config)
            .apply();
        return true;
    }

    public static String loadTextSize(Context context) {
        if (context == null) return "md";
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return normalizeTextSize(prefs.getString(KEY_TEXT_SIZE, "md"));
    }

    public static boolean saveGlobalConfig(Context context, String configJson) {
        if (context == null || configJson == null) return false;
        WidgetConfig parsed = WidgetConfig.fromJson(configJson, loadTextSize(context));
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String config = parsed.toJson().toString();
        if (config.equals(prefs.getString(KEY_GLOBAL_CONFIG, "")) && parsed.textSize.equals(prefs.getString(KEY_TEXT_SIZE, ""))) return false;
        prefs.edit()
            .putString(KEY_GLOBAL_CONFIG, config)
            .putString(KEY_TEXT_SIZE, parsed.textSize)
            .apply();
        return true;
    }

    public static WidgetConfig loadGlobalConfig(Context context) {
        if (context == null) return new WidgetConfig();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String legacySize = normalizeTextSize(prefs.getString(KEY_TEXT_SIZE, "md"));
        String raw = prefs.getString(KEY_GLOBAL_CONFIG, "");
        return WidgetConfig.fromJson(raw, legacySize);
    }

    public static void saveWidgetConfig(Context context, int appWidgetId, WidgetConfig config) {
        if (context == null || config == null) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (appWidgetId <= 0) {
            prefs.edit()
                .putString(KEY_GLOBAL_CONFIG, config.toJson().toString())
                .putString(KEY_TEXT_SIZE, config.textSize)
                .apply();
            return;
        }
        prefs.edit()
            .putString(KEY_WIDGET_CONFIG_PREFIX + appWidgetId, config.toJson().toString())
            .apply();
    }

    public static WidgetConfig loadWidgetConfig(Context context, int appWidgetId) {
        if (context == null) return new WidgetConfig();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String legacySize = normalizeTextSize(prefs.getString(KEY_TEXT_SIZE, "md"));
        if (appWidgetId > 0) {
            String perWidgetRaw = prefs.getString(KEY_WIDGET_CONFIG_PREFIX + appWidgetId, "");
            if (perWidgetRaw != null && !perWidgetRaw.trim().isEmpty()) {
                return WidgetConfig.fromJson(perWidgetRaw, legacySize);
            }
        }
        return loadGlobalConfig(context);
    }

    public static void deleteWidgetConfig(Context context, int appWidgetId) {
        if (context == null || appWidgetId <= 0) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(KEY_WIDGET_CONFIG_PREFIX + appWidgetId).apply();
    }

    public static boolean saveArticleStateFromWeb(
        Context context,
        String readLinksJson,
        String savedLinksJson
    ) {
        if (context == null) return false;
        synchronized (STATE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();
            boolean changed = false;
            if (readLinksJson != null && !readLinksJson.trim().isEmpty()) {
                Set<String> readSet = parseLinkSet(readLinksJson);
                // Preserve any pending local widget read marks not yet drained by web
                readSet.addAll(parseLinkSet(prefs.getString(KEY_PENDING_READ, "[]")));
                String serialized = serializeLinkSet(readSet);
                if (!serialized.equals(prefs.getString(KEY_READ_LINKS, "[]"))) {
                    editor.putString(KEY_READ_LINKS, serialized);
                    changed = true;
                }
            }
            if (savedLinksJson != null && !savedLinksJson.trim().isEmpty()) {
                Set<String> savedSet = parseLinkSet(savedLinksJson);
                // Preserve any pending local widget save/unsave toggles not yet drained by web
                try {
                    JSONArray pendingSaved = new JSONArray(prefs.getString(KEY_PENDING_SAVED, "[]"));
                    for (int i = 0; i < pendingSaved.length(); i++) {
                        JSONObject mut = pendingSaved.optJSONObject(i);
                        if (mut == null) continue;
                        String link = mut.optString("link", "").trim();
                        if (link.isEmpty()) continue;
                        if (mut.optBoolean("saved", false)) {
                            savedSet.add(link);
                        } else {
                            savedSet.remove(link);
                        }
                    }
                } catch (Exception ignored) {
                    // Ignore malformed pending saved JSON
                }
                String serialized = serializeLinkSet(savedSet);
                if (!serialized.equals(prefs.getString(KEY_SAVED_LINKS, "[]"))) {
                    editor.putString(KEY_SAVED_LINKS, serialized);
                    changed = true;
                }
            }
            if (changed) editor.apply();
            return changed;
        }
    }

    public static Set<String> loadReadLinks(Context context) {
        if (context == null) return Collections.emptySet();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return parseLinkSet(prefs.getString(KEY_READ_LINKS, "[]"));
    }

    public static Set<String> loadSavedLinks(Context context) {
        if (context == null) return Collections.emptySet();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return parseLinkSet(prefs.getString(KEY_SAVED_LINKS, "[]"));
    }

    public static void markLinkReadFromWidget(Context context, String link) {
        if (context == null || !isSafeHttpUrl(link)) return;
        String clean = link.trim();
        synchronized (STATE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            Set<String> readSet = parseLinkSet(prefs.getString(KEY_READ_LINKS, "[]"));
            readSet.add(clean);

            Set<String> pendingRead = parseLinkSet(prefs.getString(KEY_PENDING_READ, "[]"));
            pendingRead.add(clean);

            prefs.edit()
                .putString(KEY_READ_LINKS, serializeLinkSet(readSet))
                .putString(KEY_PENDING_READ, serializeLinkSet(pendingRead))
                .apply();
        }
    }

    public static boolean toggleLinkSavedFromWidget(
        Context context,
        String link,
        String title,
        String sourceName,
        String imageUrl,
        long publishedMs
    ) {
        if (context == null || !isSafeHttpUrl(link)) return false;
        String clean = link.trim();
        synchronized (STATE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            Set<String> savedSet = parseLinkSet(prefs.getString(KEY_SAVED_LINKS, "[]"));
            boolean nowSaved;
            if (savedSet.contains(clean)) {
                savedSet.remove(clean);
                nowSaved = false;
            } else {
                savedSet.add(clean);
                nowSaved = true;
            }

            // Record pending mutation keyed by link so rapid toggles settle cleanly
            Map<String, JSONObject> pendingMap = new LinkedHashMap<>();
            try {
                JSONArray existing = new JSONArray(prefs.getString(KEY_PENDING_SAVED, "[]"));
                for (int i = 0; i < existing.length(); i++) {
                    JSONObject obj = existing.optJSONObject(i);
                    if (obj != null) {
                        String l = obj.optString("link", "").trim();
                        if (!l.isEmpty()) pendingMap.put(l, obj);
                    }
                }
            } catch (Exception ignored) {
                // Ignore
            }

            try {
                JSONObject mut = new JSONObject();
                mut.put("link", clean);
                mut.put("title", title != null ? title.trim() : "");
                mut.put("sourceName", sourceName != null ? sourceName.trim() : "");
                mut.put("imageUrl", imageUrl != null ? imageUrl.trim() : "");
                mut.put("publishedAt", publishedMs > 0 ? formatIsoUtc(publishedMs) : "");
                mut.put("saved", nowSaved);
                pendingMap.put(clean, mut);
            } catch (Exception ignored) {
                // Ignore
            }

            JSONArray pendingArr = new JSONArray();
            for (JSONObject obj : pendingMap.values()) {
                pendingArr.put(obj);
            }

            prefs.edit()
                .putString(KEY_SAVED_LINKS, serializeLinkSet(savedSet))
                .putString(KEY_PENDING_SAVED, pendingArr.toString())
                .apply();
            return nowSaved;
        }
    }

    public static String consumePendingMutationsJson(Context context) {
        if (context == null) return "";
        synchronized (STATE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String pendingReadRaw = prefs.getString(KEY_PENDING_READ, "[]");
            String pendingSavedRaw = prefs.getString(KEY_PENDING_SAVED, "[]");
            Set<String> readSet = parseLinkSet(pendingReadRaw);
            JSONArray savedArr;
            try {
                savedArr = new JSONArray(pendingSavedRaw);
            } catch (Exception ignored) {
                savedArr = new JSONArray();
            }
            if (readSet.isEmpty() && savedArr.length() == 0) {
                return "";
            }
            prefs.edit()
                .putString(KEY_PENDING_READ, "[]")
                .putString(KEY_PENDING_SAVED, "[]")
                .apply();
            try {
                JSONObject out = new JSONObject();
                JSONArray readArr = new JSONArray();
                for (String link : readSet) {
                    readArr.put(link);
                }
                out.put("readLinks", readArr);
                out.put("savedToggles", savedArr);
                return out.toString();
            } catch (Exception ignored) {
                return "";
            }
        }
    }

    public static List<ArticleItem> filterArticlesForWidget(
        Context context,
        List<ArticleItem> all,
        WidgetConfig cfg
    ) {
        if (all == null || all.isEmpty()) return Collections.emptyList();
        if (cfg == null) cfg = new WidgetConfig();

        Set<String> sourceFilter = null;
        if (cfg.selectedSources != null && !cfg.selectedSources.isEmpty()) {
            sourceFilter = new HashSet<>();
            for (String s : cfg.selectedSources) {
                if (s != null && !s.trim().isEmpty()) {
                    sourceFilter.add(s.trim().toLowerCase(Locale.ROOT));
                }
            }
        }
        Set<String> readLinks = cfg.unreadOnly ? loadReadLinks(context) : Collections.emptySet();
        int maxCount = Math.max(1, Math.min(cfg.maxArticles, MAX_WIDGET_ARTICLES));

        List<ArticleItem> out = new ArrayList<>();
        for (ArticleItem item : all) {
            if (sourceFilter != null) {
                String src = item.sourceName != null ? item.sourceName.trim().toLowerCase(Locale.ROOT) : "";
                if (!sourceFilter.contains(src)) {
                    continue;
                }
            }
            if (cfg.unreadOnly && item.link != null && readLinks.contains(item.link.trim())) {
                continue;
            }
            out.add(item);
            if (out.size() >= maxCount) {
                break;
            }
        }
        return out;
    }

    public static void saveFromWeb(Context context, String articlesJson, String feedsJson) {
        if (context == null) return;
        List<ArticleItem> sanitizedArticles = sanitizeArticles(articlesJson);
        List<FeedItem> sanitizedFeeds = sanitizeFeeds(feedsJson);

        synchronized (STATE_LOCK) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        if (!sanitizedArticles.isEmpty() || sanitizedFeeds.isEmpty()) {
            writeArticlesFile(context, serializeArticles(sanitizedArticles));
            editor.remove(KEY_ARTICLES);
            editor.putLong(KEY_UPDATED_AT, System.currentTimeMillis());
        }
        if (feedsJson != null) {
            editor.putString(KEY_FEEDS, serializeFeeds(sanitizedFeeds));
        }
        editor.apply();
        }
    }

    // Explicit deletion must work even when feeds remain enabled.
    public static boolean clearArchive(Context context, boolean clearAll) {
        synchronized (STATE_LOCK) {
            archiveGeneration++;
            SharedPreferences.Editor editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit();
            if (clearAll) editor.clear();
            else editor.remove(KEY_ARTICLES).remove(KEY_UPDATED_AT);
            editor.apply();
            boolean ok = true;
            File file = new File(context.getFilesDir(), ARTICLES_FILE_NAME);
            File tmp = new File(context.getFilesDir(), ARTICLES_FILE_NAME + ".tmp");
            if (file.exists() && !file.delete()) ok = false;
            if (tmp.exists() && !tmp.delete()) ok = false;
            File dir = getThumbDir(context);
            File[] files = dir.listFiles();
            if (files != null) {
                for (File child : files) if (!child.delete()) ok = false;
            }
            if (dir.exists() && !dir.delete()) ok = false;
            return ok;
        }
    }

    public static List<ArticleItem> loadArticles(Context context) {
        if (context == null) return Collections.emptyList();
        String raw = readArticlesFile(context);
        if (raw == null || raw.isEmpty()) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            raw = prefs.getString(KEY_ARTICLES, "[]");
        }
        return sanitizeArticles(raw);
    }

    public static List<FeedItem> loadFeeds(Context context) {
        if (context == null) return Collections.emptyList();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return sanitizeFeeds(prefs.getString(KEY_FEEDS, "[]"));
    }

    public static long loadUpdatedAt(Context context) {
        if (context == null) return 0L;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getLong(KEY_UPDATED_AT, 0L);
    }

    public static boolean isSafeHttpUrl(String raw) {
        if (raw == null) return false;
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > 2048) return false;
        try {
            URL url = new URL(trimmed);
            String protocol = url.getProtocol();
            if (!"http".equalsIgnoreCase(protocol) && !"https".equalsIgnoreCase(protocol)) {
                return false;
            }
            String host = url.getHost();
            return host != null && !host.trim().isEmpty();
        } catch (Exception ex) {
            return false;
        }
    }

    public static boolean refreshFromFeeds(Context context) {
        final List<FeedItem> feeds;
        final long generation;
        synchronized (STATE_LOCK) {
            feeds = loadFeeds(context);
            generation = archiveGeneration;
        }
        if (feeds.isEmpty()) {
            return false;
        }

        List<ArticleItem> collected = new ArrayList<>();
        int maxFeeds = Math.min(feeds.size(), 25);
        for (int i = 0; i < maxFeeds; i++) {
            FeedItem feed = feeds.get(i);
            if (!isSafeHttpUrl(feed.url)) continue;
            try {
                String xml = fetchUrlText(feed.url);
                if (xml != null && !xml.isEmpty()) {
                    collected.addAll(parseFeedXml(xml, feed));
                }
            } catch (Exception ignored) {
                // Skip individual broken feeds without aborting the refresh
            }
        }

        if (collected.isEmpty()) {
            return false;
        }

        Collections.sort(collected, new Comparator<ArticleItem>() {
            @Override
            public int compare(ArticleItem a, ArticleItem b) {
                return Long.compare(b.publishedMs, a.publishedMs);
            }
        });

        List<ArticleItem> deduped = new ArrayList<>();
        Set<String> seenLinks = new HashSet<>();
        for (ArticleItem item : collected) {
            String key = item.link.toLowerCase(Locale.ROOT);
            if (seenLinks.add(key)) {
                deduped.add(item);
                if (deduped.size() >= MAX_WIDGET_ARTICLES) break;
            }
        }

        synchronized (STATE_LOCK) {
            if (generation != archiveGeneration) return false;
            writeArticlesFile(context, serializeArticles(deduped));
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .remove(KEY_ARTICLES)
                .putLong(KEY_UPDATED_AT, System.currentTimeMillis())
                .apply();
        }

        prefetchThumbnails(context);
        return true;
    }

    public static boolean prefetchThumbnails(Context context) {
        return prefetchThumbnailsForRange(context, 0, MAX_PREFETCH_THUMBS);
    }

    public static boolean prefetchThumbnailsForRange(Context context, int startIndex, int count) {
        if (context == null || count <= 0) return false;
        final List<ArticleItem> articles;
        final long generation;
        final File dir;
        synchronized (STATE_LOCK) {
            articles = loadArticles(context);
            generation = archiveGeneration;
            if (articles.isEmpty() || startIndex >= articles.size()) return false;
            dir = getThumbDir(context);
            if (!dir.exists() && !dir.mkdirs()) return false;
        }

        int endIndex = Math.min(articles.size(), Math.max(0, startIndex) + count);
        boolean downloadedAny = false;
        for (int i = Math.max(0, startIndex); i < endIndex; i++) {
            ArticleItem item = articles.get(i);
            if (!isSafeHttpUrl(item.imageUrl)) continue;
            File target = getThumbFile(dir, item.imageUrl);
            if (target.exists() && target.length() > 0) {
                long age = System.currentTimeMillis() - target.lastModified();
                if (age < THUMB_TTL_MS) {
                    continue;
                }
            }
            if (downloadAndCacheThumbnail(item.imageUrl, target, generation)) {
                downloadedAny = true;
            }
        }

        pruneOldThumbnails(dir);
        return downloadedAny;
    }

    public static Bitmap loadThumbnailBitmap(Context context, String imageUrl) {
        return loadThumbnailBitmap(context, imageUrl, 160, 160, 14f);
    }

    public static Bitmap loadThumbnailBitmap(
        Context context,
        String imageUrl,
        int targetW,
        int targetH,
        float radiusPx
    ) {
        if (context == null || !isSafeHttpUrl(imageUrl)) return null;
        File dir = getThumbDir(context);
        File file = getThumbFile(dir, imageUrl);
        if (!file.exists() || file.length() <= 0) return null;

        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, targetW, targetH);
            opts.inPreferredConfig = Bitmap.Config.RGB_565;
            Bitmap decoded = BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
            if (decoded == null) return null;

            Bitmap cropped = centerCropRounded(decoded, targetW, targetH, radiusPx);
            if (cropped != decoded) {
                decoded.recycle();
            }
            return cropped;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static Bitmap centerCropRounded(Bitmap src, int targetW, int targetH, float radiusPx) {
        int srcW = src.getWidth();
        int srcH = src.getHeight();
        if (srcW <= 0 || srcH <= 0) return src;

        float targetRatio = (float) targetW / (float) targetH;
        float srcRatio = (float) srcW / (float) srcH;

        Rect srcRect;
        if (srcRatio > targetRatio) {
            int newW = Math.max(1, Math.round(srcH * targetRatio));
            int left = Math.max(0, (srcW - newW) / 2);
            srcRect = new Rect(left, 0, left + newW, srcH);
        } else {
            int newH = Math.max(1, Math.round(srcW / targetRatio));
            int top = Math.max(0, (srcH - newH) / 2);
            srcRect = new Rect(0, top, srcW, top + newH);
        }

        Bitmap out = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        RectF dstRect = new RectF(0f, 0f, targetW, targetH);

        canvas.drawRoundRect(dstRect, radiusPx, radiusPx, paint);
        paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
        canvas.drawBitmap(src, srcRect, dstRect, paint);
        return out;
    }

    private static boolean downloadAndCacheThumbnail(String imageUrl, File targetFile, long generation) {
        try {
            byte[] bytes = fetchUrlBytes(imageUrl, "image/*,*/*;q=0.8", MAX_IMAGE_BYTES);
            if (bytes == null || bytes.length < 256) return false;

            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth < 40 || bounds.outHeight < 40) return false;

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 240, 240);
            Bitmap decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (decoded == null) return false;

            synchronized (STATE_LOCK) {
            if (generation != archiveGeneration) {
                decoded.recycle();
                return false;
            }
            File tmp = new File(targetFile.getParentFile(), targetFile.getName() + ".tmp");
            try (FileOutputStream fos = new FileOutputStream(tmp)) {
                decoded.compress(Bitmap.CompressFormat.JPEG, 82, fos);
                fos.flush();
            } finally {
                decoded.recycle();
            }
            if (targetFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                targetFile.delete();
            }
            return tmp.renameTo(targetFile);
            }
        } catch (Exception ignored) {
            return false;
        }
    }

    private static int calculateInSampleSize(int rawW, int rawH, int reqW, int reqH) {
        int inSampleSize = 1;
        if (rawH > reqH || rawW > reqW) {
            int halfH = rawH / 2;
            int halfW = rawW / 2;
            while ((halfH / inSampleSize) >= reqH && (halfW / inSampleSize) >= reqW) {
                inSampleSize *= 2;
            }
        }
        return Math.max(1, inSampleSize);
    }

    private static File getThumbDir(Context context) {
        return new File(context.getCacheDir(), THUMB_DIR_NAME);
    }

    private static File getThumbFile(File dir, String url) {
        return new File(dir, sha256Short(url) + ".jpg");
    }

    private static void pruneOldThumbnails(File dir) {
        File[] files = dir.listFiles();
        if (files == null || files.length <= MAX_CACHED_THUMBS) return;
        Arrays.sort(files, new Comparator<File>() {
            @Override
            public int compare(File a, File b) {
                return Long.compare(b.lastModified(), a.lastModified());
            }
        });
        for (int i = MAX_CACHED_THUMBS; i < files.length; i++) {
            //noinspection ResultOfMethodCallIgnored
            files[i].delete();
        }
    }

    private static String sha256Short(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 12 && i < digest.length; i++) {
                sb.append(String.format(Locale.ROOT, "%02x", digest[i] & 0xff));
            }
            return sb.toString();
        } catch (Exception ex) {
            return Integer.toHexString(input.hashCode());
        }
    }

    private static void writeArticlesFile(Context context, String json) {
        File file = new File(context.getFilesDir(), ARTICLES_FILE_NAME);
        File tmp = new File(context.getFilesDir(), ARTICLES_FILE_NAME + ".tmp");
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            fos.write(json.getBytes(StandardCharsets.UTF_8));
            fos.flush();
        } catch (Exception ignored) {
            return;
        }
        if (file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
        //noinspection ResultOfMethodCallIgnored
        tmp.renameTo(file);
    }

    private static String readArticlesFile(Context context) {
        File file = new File(context.getFilesDir(), ARTICLES_FILE_NAME);
        if (!file.exists() || file.length() <= 0 || file.length() > 4L * 1024L * 1024L) {
            return null;
        }
        try (InputStream is = new BufferedInputStream(new FileInputStream(file));
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toString("UTF-8");
        } catch (Exception ignored) {
            return null;
        }
    }

    private static Set<String> parseLinkSet(String json) {
        Set<String> set = new LinkedHashSet<>();
        if (json == null || json.trim().isEmpty()) return set;
        try {
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                String link = arr.optString(i, "").trim();
                if (!link.isEmpty()) {
                    set.add(link);
                }
            }
        } catch (Exception ignored) {
            // Ignore malformed JSON
        }
        return set;
    }

    private static String serializeLinkSet(Set<String> set) {
        JSONArray arr = new JSONArray();
        List<String> list = new ArrayList<>(set);
        int start = Math.max(0, list.size() - MAX_STORED_LINKS);
        for (int i = start; i < list.size(); i++) {
            arr.put(list.get(i));
        }
        return arr.toString();
    }

    private static String formatIsoUtc(long epochMs) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date(epochMs));
    }

    private static boolean isPublicUrl(URL url) {
        String protocol = url.getProtocol();
        if (!"http".equalsIgnoreCase(protocol) && !"https".equalsIgnoreCase(protocol)) {
            return false;
        }
        String host = url.getHost();
        if (host == null || host.trim().isEmpty()) return false;
        String lower = host.toLowerCase(Locale.ROOT);
        if ("localhost".equals(lower) || lower.endsWith(".local") || lower.endsWith(".internal")) {
            return false;
        }
        try {
            InetAddress[] addresses = InetAddress.getAllByName(host);
            if (addresses == null || addresses.length == 0) return false;
            for (InetAddress addr : addresses) {
                if (addr.isAnyLocalAddress()
                    || addr.isLoopbackAddress()
                    || addr.isLinkLocalAddress()
                    || addr.isSiteLocalAddress()
                    || addr.isMulticastAddress()) {
                    return false;
                }
            }
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    private static String fetchUrlText(String rawUrl) throws Exception {
        byte[] bytes = fetchUrlBytes(
            rawUrl,
            "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
            MAX_FEED_BYTES
        );
        return bytes != null ? new String(bytes, StandardCharsets.UTF_8) : null;
    }

    private static byte[] fetchUrlBytes(String rawUrl, String acceptHeader, int maxBytes) throws Exception {
        String currentUrl = rawUrl;
        for (int redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
            URL url = new URL(currentUrl);
            if (!isPublicUrl(url)) {
                return null;
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(9000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) FeedMiaoWidget/2.0"
            );
            conn.setRequestProperty("Accept", acceptHeader);
            conn.setRequestProperty("Accept-Encoding", "identity");

            try {
                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    if (loc == null || loc.trim().isEmpty()) return null;
                    currentUrl = new URL(url, loc).toString();
                    continue;
                }
                if (code < 200 || code >= 300) {
                    return null;
                }

                try (InputStream is = new BufferedInputStream(conn.getInputStream());
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    int total = 0;
                    int n;
                    while ((n = is.read(buffer)) != -1) {
                        total += n;
                        if (total > maxBytes) {
                            break;
                        }
                        out.write(buffer, 0, n);
                    }
                    return out.toByteArray();
                }
            } finally {
                conn.disconnect();
            }
        }
        return null;
    }

    private static List<ArticleItem> parseFeedXml(String xml, FeedItem feed) {
        List<ArticleItem> results = new ArrayList<>();
        try {
            XmlPullParser parser = Xml.newPullParser();
            parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false);
            parser.setInput(new StringReader(xml));

            boolean inEntry = false;
            String title = "";
            String link = "";
            String dateStr = "";
            String imageUrl = "";
            String currentTag = "";

            int eventType = parser.getEventType();
            while (eventType != XmlPullParser.END_DOCUMENT) {
                if (eventType == XmlPullParser.START_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    currentTag = tag;
                    if ("item".equals(tag) || "entry".equals(tag)) {
                        inEntry = true;
                        title = "";
                        link = "";
                        dateStr = "";
                        imageUrl = "";
                    } else if (inEntry) {
                        if ("link".equals(tag)) {
                            String href = parser.getAttributeValue(null, "href");
                            String rel = parser.getAttributeValue(null, "rel");
                            if (href != null && !href.trim().isEmpty()
                                && (rel == null || "alternate".equalsIgnoreCase(rel))) {
                                link = href.trim();
                            }
                        } else if ("enclosure".equals(tag)
                            || "media:content".equals(tag)
                            || "media:thumbnail".equals(tag)) {
                            if (imageUrl.isEmpty()) {
                                String urlAttr = parser.getAttributeValue(null, "url");
                                String typeAttr = parser.getAttributeValue(null, "type");
                                boolean looksImage = typeAttr == null
                                    || typeAttr.toLowerCase(Locale.ROOT).startsWith("image/")
                                    || "media:thumbnail".equals(tag);
                                if (looksImage && isSafeHttpUrl(urlAttr)) {
                                    imageUrl = urlAttr.trim();
                                }
                            }
                        }
                    }
                } else if (eventType == XmlPullParser.TEXT) {
                    if (inEntry) {
                        String text = parser.getText();
                        if (text != null) {
                            String trimmed = text.trim();
                            if (!trimmed.isEmpty()) {
                                if ("title".equals(currentTag) && title.isEmpty()) {
                                    title = cleanPlainText(trimmed);
                                } else if ("link".equals(currentTag) && link.isEmpty()) {
                                    link = trimmed;
                                } else if (("pubdate".equals(currentTag)
                                    || "published".equals(currentTag)
                                    || "updated".equals(currentTag)
                                    || "dc:date".equals(currentTag)) && dateStr.isEmpty()) {
                                    dateStr = trimmed;
                                } else if (("description".equals(currentTag)
                                    || "content:encoded".equals(currentTag)
                                    || "summary".equals(currentTag)
                                    || "content".equals(currentTag)) && imageUrl.isEmpty()) {
                                    String extracted = extractImageFromHtml(trimmed);
                                    if (!extracted.isEmpty()) {
                                        imageUrl = extracted;
                                    }
                                }
                            }
                        }
                    }
                } else if (eventType == XmlPullParser.END_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    if (("item".equals(tag) || "entry".equals(tag)) && inEntry) {
                        inEntry = false;
                        if (!title.isEmpty() && isSafeHttpUrl(link)) {
                            long publishedMs = parseDateMs(dateStr);
                            results.add(new ArticleItem(
                                title,
                                link,
                                feed.name,
                                feed.category,
                                isSafeHttpUrl(imageUrl) ? imageUrl : "",
                                publishedMs
                            ));
                            if (results.size() >= 25) break;
                        }
                    }
                    currentTag = "";
                }
                eventType = parser.next();
            }
        } catch (Exception ignored) {
            // Best-effort RSS/Atom parsing
        }
        return results;
    }

    private static String extractImageFromHtml(String html) {
        if (html == null || html.isEmpty()) return "";
        Matcher matcher = IMG_SRC_PATTERN.matcher(html);
        if (matcher.find()) {
            String candidate = matcher.group(1);
            if (isSafeHttpUrl(candidate)) {
                return candidate.trim();
            }
        }
        return "";
    }

    private static String cleanPlainText(String raw) {
        return raw
            .replaceAll("<[^>]+>", " ")
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&apos;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&nbsp;", " ")
            .replaceAll("\\s+", " ")
            .trim();
    }

    private static long parseDateMs(String raw) {
        long parsed = parseDateToMillis(raw);
        return parsed > 0L ? parsed : System.currentTimeMillis();
    }

    /** Strict parser for the digest: unknown or malformed publication dates are not recent news. */
    static long parseDateToMillis(String raw) {
        if (raw == null || raw.trim().isEmpty()) return 0L;
        String s = raw.trim().replaceAll("(\\.\\d{3})\\d+", "$1");
        String[] patterns = {
            "EEE, dd MMM yyyy HH:mm:ss Z",
            "EEE, dd MMM yyyy HH:mm:ss z",
            "dd MMM yyyy HH:mm:ss Z",
            "EEE, dd MMM yyyy HH:mm Z",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
            "yyyy-MM-dd'T'HH:mm:ssXXX",
            "yyyy-MM-dd'T'HH:mm:ssZ",
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd HH:mm:ss",
            "yyyy-MM-dd"
        };
        for (String pattern : patterns) {
            try {
                SimpleDateFormat fmt = new SimpleDateFormat(pattern, Locale.US);
                fmt.setLenient(false);
                fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
                java.text.ParsePosition pos = new java.text.ParsePosition(0);
                Date parsed = fmt.parse(s, pos);
                if (parsed != null && pos.getIndex() == s.length()) return parsed.getTime();
            } catch (Exception ignored) {
                // Try next pattern.
            }
        }
        return 0L;
    }

    private static List<ArticleItem> sanitizeArticles(String json) {
        List<ArticleItem> list = new ArrayList<>();
        if (json == null || json.trim().isEmpty()) return list;
        try {
            JSONArray arr = new JSONArray(json);
            int limit = Math.min(arr.length(), MAX_WIDGET_ARTICLES);
            for (int i = 0; i < limit; i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String title = obj.optString("title", "").trim();
                String link = obj.optString("link", "").trim();
                String sourceName = obj.optString("sourceName", "").trim();
                String category = obj.optString("category", "").trim();
                String imageUrl = obj.optString("imageUrl", "").trim();
                long publishedMs = obj.optLong("publishedMs", 0L);
                if (publishedMs <= 0L) {
                    String publishedAt = obj.optString("publishedAt", "");
                    publishedMs = parseDateMs(publishedAt);
                }
                if (!title.isEmpty() && isSafeHttpUrl(link)) {
                    list.add(new ArticleItem(
                        title,
                        link,
                        sourceName.isEmpty() ? "FeedMiao" : sourceName,
                        category,
                        isSafeHttpUrl(imageUrl) ? imageUrl : "",
                        publishedMs
                    ));
                }
            }
        } catch (Exception ignored) {
            // Ignore malformed JSON
        }
        return list;
    }

    private static List<FeedItem> sanitizeFeeds(String json) {
        List<FeedItem> list = new ArrayList<>();
        if (json == null || json.trim().isEmpty()) return list;
        try {
            JSONArray arr = new JSONArray(json);
            int limit = Math.min(arr.length(), 50);
            for (int i = 0; i < limit; i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String name = obj.optString("name", "").trim();
                String url = obj.optString("url", "").trim();
                String category = obj.optString("category", "").trim();
                if (!name.isEmpty() && isSafeHttpUrl(url)) {
                    list.add(new FeedItem(name, url, category));
                }
            }
        } catch (Exception ignored) {
            // Ignore malformed JSON
        }
        return list;
    }

    private static String serializeArticles(List<ArticleItem> items) {
        JSONArray arr = new JSONArray();
        for (ArticleItem item : items) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("title", item.title);
                obj.put("link", item.link);
                obj.put("sourceName", item.sourceName);
                obj.put("category", item.category);
                obj.put("imageUrl", item.imageUrl);
                obj.put("publishedMs", item.publishedMs);
                arr.put(obj);
            } catch (Exception ignored) {
                // Skip invalid entry
            }
        }
        return arr.toString();
    }

    private static String serializeFeeds(List<FeedItem> feeds) {
        JSONArray arr = new JSONArray();
        for (FeedItem feed : feeds) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("name", feed.name);
                obj.put("url", feed.url);
                obj.put("category", feed.category);
                arr.put(obj);
            } catch (Exception ignored) {
                // Skip invalid entry
            }
        }
        return arr.toString();
    }

    public static String formatRelativeTime(long publishedMs) {
        if (publishedMs <= 0L) return "";
        long diffSec = (System.currentTimeMillis() - publishedMs) / 1000L;
        if (diffSec < 60L) return "ora";
        long diffMin = diffSec / 60L;
        if (diffMin < 60L) return diffMin + " min fa";
        long diffHours = diffMin / 60L;
        if (diffHours < 24L) return diffHours + " h fa";
        long diffDays = diffHours / 24L;
        if (diffDays == 1L) return "ieri";
        if (diffDays < 7L) return diffDays + " g fa";
        SimpleDateFormat fmt = new SimpleDateFormat("d MMM", Locale.ITALIAN);
        return fmt.format(new Date(publishedMs));
    }

    public static String formatSyncClock(long updatedAtMs) {
        if (updatedAtMs <= 0L) return "";
        SimpleDateFormat fmt = new SimpleDateFormat("HH:mm", Locale.ITALIAN);
        return fmt.format(new Date(updatedAtMs));
    }
}
