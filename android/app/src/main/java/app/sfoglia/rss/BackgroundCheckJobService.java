package app.sfoglia.rss;

import android.app.ActivityManager;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.PowerManager;
import android.text.Html;
import android.util.Xml;
import java.io.StringReader;
import java.text.Normalizer;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Currency;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;

/**
 * Battery-optimized background checker for FeedMiao RSS, Telegram public channels,
 * and Amazon price drops. Runs natively via JobScheduler without launching the WebView.
 */
public class BackgroundCheckJobService extends JobService {
    public static final int JOB_ID = 4107;
    private static final String PREFS_NAME = "feedmiao_bg_sync_prefs";
    private static final String KEY_LAST_DIGEST_ATTEMPT_MS = "last_digest_attempt_ms";
    private static final String KEY_LAST_DIGEST_DATE = "last_digest_date";
    private static final String KEY_CONFIG_JSON = "config_json";
    private static final String KEY_SCHEDULE_SIG = "schedule_sig";
    private static final String KEY_NOTIFIED_KEYS = "notified_keys_json";
    private static final String KEY_ETAGS_JSON = "http_cache_headers_json";
    private static final String KEY_PENDING_NOTIFS = "pending_notifications_json";
    private static final String KEY_PENDING_AMAZON = "pending_amazon_updates_json";
    private static final String KEY_LAST_AMAZON_CHECK_MS = "last_amazon_check_ms";
    private static final String KEY_LAST_BG_RUN_MS = "last_bg_run_ms";
    private static final String KEY_LAST_BG_SUCCESS_MS = "last_bg_success_ms";
    private static final String KEY_LAST_BG_STATUS = "last_bg_status";
    private static final String KEY_LAST_BG_REASON = "last_bg_reason";
    private static final String KEY_LAST_BG_DURATION_MS = "last_bg_duration_ms";
    private static final String KEY_LAST_BG_SUCCESS_COUNT = "last_bg_success_count";
    private static final String KEY_LAST_BG_FAILURE_COUNT = "last_bg_failure_count";
    private static final String KEY_AMAZON_PRICES_JSON = "amazon_last_prices_json";

    private static final int MAX_RSS_FEEDS = 20;
    private static final int MAX_TG_CHANNELS = 15;
    private static final int MAX_AMAZON_PRODUCTS = 15;
    private static final int MAX_NOTIFIED_KEYS = 350;
    private static final int MAX_PENDING_EVENTS = 40;
    private static final int MAX_ALERTS_PER_RUN = 3;
    private static final int MAX_ITEMS_PER_SOURCE = 20;
    private static final int MAX_ETAG_ENTRIES = 60;
    private static final long AMAZON_MIN_COOLDOWN_MS = 3L * 60L * 60L * 1000L; // 3 hours
    private static final long MIN_RUN_GAP_MS = 4L * 60L * 1000L; // Guard against duplicate wake-ups
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final Pattern WHITESPACE_RE = Pattern.compile("\\s+");

    // Telegram public preview HTML extraction patterns (t.me/s/<username>)
    private static final Pattern TG_TITLE_RE = Pattern.compile(
        "class=\"tgme_channel_info_header_title\"[^>]*>.*?<span[^>]*>(.*?)</span>",
        Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );
    private static final Pattern TG_MESSAGE_SPLIT_RE = Pattern.compile(
        "data-post=\"([A-Za-z0-9_]+/\\d+)\"",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern TG_TEXT_RE = Pattern.compile(
        "class=\"tgme_widget_message_text[^\"]*\"[^>]*>(.*?)</div>",
        Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );
    private static final Pattern TG_PREVIEW_TITLE_RE = Pattern.compile(
        "class=\"link_preview_title\"[^>]*>(.*?)</div>",
        Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );
    private static final Pattern TG_DATETIME_RE = Pattern.compile(
        "<time[^>]+datetime=\"([^\"]+)\"",
        Pattern.CASE_INSENSITIVE
    );

    // Amazon mobile/desktop HTML price extraction patterns
    private static final Pattern AMZ_CORE_PRICE_BLOCK_RE = Pattern.compile(
        "id=\"(?:corePriceDisplay_desktop_feature_div|corePrice_feature_div|corePrice_mobile_feature_div|apex_offerDisplay_desktop)\"[^>]*>([\\s\\S]{0,18000})",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMZ_PRICE_PAY_OFFSCREEN_RE = Pattern.compile(
        "priceToPay[\\s\\S]{0,1800}?class=\"a-offscreen\"[^>]*>([^<]+)<",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMZ_PRICE_NON_STRIKE_OFFSCREEN_RE = Pattern.compile(
        "class=\"a-price(?!\\s+a-text-price)[^\"]*\"[^>]*>[\\s\\S]{0,400}?class=\"a-offscreen\"[^>]*>([^<]+)<",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMZ_PRICE_FALLBACK_RE = Pattern.compile(
        "id=\"(?:priceblock_dealprice|priceblock_ourprice|priceblock_saleprice|price_inside_buybox|newBuyBoxPrice)\"[^>]*>([^<]+)<",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMZ_TWISTER_PRICE_RE = Pattern.compile(
        "id=\"twister-plus-price-data-price\"[^>]*value=\"([0-9.,]+)\"",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMZ_PRICE_WHOLE_FRAC_RE = Pattern.compile(
        "class=\"a-price-whole\"[^>]*>([0-9.,]+)(?:<span[^>]*>[\\s\\S]{0,40}?</span>)?</span>\\s*<span class=\"a-price-fraction\"[^>]*>([0-9]{1,2})<",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMZ_TITLE_RE = Pattern.compile(
        "id=\"productTitle\"[^>]*>(.*?)</span>",
        Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );

    private static volatile boolean sForegroundActive = false;
    private static volatile long sDataGeneration = 0;
    private static final AtomicBoolean sJobRunning = new AtomicBoolean(false);
    private final AtomicBoolean mCancelled = new AtomicBoolean(false);
    private volatile int mStopReason = -1;

    public static void setForegroundActive(boolean active) {
        sForegroundActive = active;
    }

    public static synchronized void saveConfigAndSchedule(Context context, String configJson) {
        if (context == null || configJson == null || configJson.trim().isEmpty()) return;
        final Context appContext = context.getApplicationContext();
        try {
            JSONObject incoming = new JSONObject(configJson);
            SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

            // Merge notifiedKeys (union) so native background detections are never clobbered
            LinkedHashSet<String> mergedKeys = new LinkedHashSet<>();
            JSONArray existingArr = readJsonArray(prefs.getString(KEY_NOTIFIED_KEYS, "[]"));
            for (int i = 0; i < existingArr.length(); i++) {
                String k = existingArr.optString(i, "").trim();
                if (!k.isEmpty()) mergedKeys.add(k);
            }
            JSONArray incomingKeys = incoming.optJSONArray("notifiedKeys");
            if (incomingKeys != null) {
                for (int i = 0; i < incomingKeys.length(); i++) {
                    String k = incomingKeys.optString(i, "").trim();
                    if (!k.isEmpty()) mergedKeys.add(k);
                }
            }
            List<String> keyList = new ArrayList<>(mergedKeys);
            if (keyList.size() > MAX_NOTIFIED_KEYS) {
                keyList = keyList.subList(keyList.size() - MAX_NOTIFIED_KEYS, keyList.size());
            }
            JSONArray mergedKeysJson = new JSONArray();
            for (String k : keyList) mergedKeysJson.put(k);

            // Strip notifiedKeys from stored config to keep config compact
            incoming.remove("notifiedKeys");

            // Keep cached Amazon last prices pruned & aligned when there are no undrained background updates
            SharedPreferences.Editor cfgEditor = prefs.edit()
                .putString(KEY_CONFIG_JSON, incoming.toString())
                .putString(KEY_NOTIFIED_KEYS, mergedKeysJson.toString());

            JSONArray pendingAmazon = readJsonArray(prefs.getString(KEY_PENDING_AMAZON, "[]"));
            JSONArray cfgAmazon = incoming.optJSONArray("amazonProducts");
            if (cfgAmazon != null) {
                LinkedHashSet<String> activeIds = new LinkedHashSet<>();
                LinkedHashSet<String> pendingIds = new LinkedHashSet<>();
                for (int i = 0; i < pendingAmazon.length(); i++) {
                    JSONObject pu = pendingAmazon.optJSONObject(i);
                    if (pu != null) {
                        String pid = pu.optString("productId", "").trim();
                        if (!pid.isEmpty()) pendingIds.add(pid);
                    }
                }
                JSONObject lastPrices = readJsonObject(prefs.getString(KEY_AMAZON_PRICES_JSON, "{}"));
                JSONObject nextPrices = new JSONObject();
                for (int i = 0; i < cfgAmazon.length(); i++) {
                    JSONObject prod = cfgAmazon.optJSONObject(i);
                    if (prod == null) continue;
                    String pid = prod.optString("id", "").trim();
                    if (pid.isEmpty()) continue;
                    activeIds.add(pid);
                    double cfgPrice = prod.has("currentPrice") && !prod.isNull("currentPrice")
                        ? prod.optDouble("currentPrice", -1.0)
                        : -1.0;
                    if (pendingIds.contains(pid) && lastPrices.has(pid)) {
                        nextPrices.put(pid, lastPrices.optDouble(pid, cfgPrice));
                    } else if (cfgPrice > 0) {
                        nextPrices.put(pid, cfgPrice);
                    } else if (lastPrices.has(pid)) {
                        nextPrices.put(pid, lastPrices.optDouble(pid, -1.0));
                    }
                }
                if (activeIds.isEmpty() && lastPrices.length() > 0) {
                    cfgEditor.putString(KEY_AMAZON_PRICES_JSON, "{}");
                } else {
                    cfgEditor.putString(KEY_AMAZON_PRICES_JSON, nextPrices.toString());
                }
            }

            cfgEditor.apply();

            syncJobSchedule(appContext, incoming);
        } catch (Exception ignored) {
            // Ignore malformed sync config
        }
    }

    public static void syncJobSchedule(Context context) {
        if (context == null) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        try {
            JSONObject cfg = new JSONObject(prefs.getString(KEY_CONFIG_JSON, "{}"));
            syncJobSchedule(context.getApplicationContext(), cfg);
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private static void syncJobSchedule(Context context, JSONObject cfg) {
        JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler == null) return;

        boolean bgEnabled = cfg.optBoolean("backgroundEnabled", true);
        boolean hasRssWork =
            cfg.optBoolean("tagsEnabled", true)
                && hasNonEmptyArray(cfg, "tags")
                && hasNonEmptyArray(cfg, "feeds");
        boolean hasTgWork =
            cfg.optBoolean("telegramPushEnabled", true)
                && hasNonEmptyArray(cfg, "telegramChannels")
                && (hasNonEmptyArray(cfg, "telegramGlobalTags")
                    || (cfg.optBoolean("tagsEnabled", true) && hasNonEmptyArray(cfg, "tags"))
                    || anyTelegramChannelHasTags(cfg.optJSONArray("telegramChannels")));
        boolean hasAmazonWork = hasNonEmptyArray(cfg, "amazonProducts");
        JSONObject digest = cfg.optJSONObject("digest");
        boolean hasDigestWork = digest != null && digest.optBoolean("enabled", false)
            && (hasNonEmptyArray(cfg, "feeds") || hasNonEmptyArray(cfg, "telegramChannels"));
        boolean hasAnyWork = hasRssWork || hasTgWork || hasAmazonWork || hasDigestWork;

        if (!bgEnabled || !hasAnyWork) {
            scheduler.cancel(JOB_ID);
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_SCHEDULE_SIG, "off").apply();
            return;
        }

        int rawInterval = cfg.optInt("backgroundIntervalMinutes", 30);
        int intervalMin;
        if (rawInterval <= 15) intervalMin = 15;
        else if (rawInterval <= 30) intervalMin = 30;
        else intervalMin = 60;
        boolean wifiOnly = cfg.optBoolean("backgroundWifiOnly", false);

        String sig = "on|" + intervalMin + "|" + (wifiOnly ? "wifi" : "any");
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String prevSig = prefs.getString(KEY_SCHEDULE_SIG, "");

        boolean alreadyScheduled = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            alreadyScheduled = scheduler.getPendingJob(JOB_ID) != null;
        } else {
            for (JobInfo info : scheduler.getAllPendingJobs()) {
                if (info.getId() == JOB_ID) {
                    alreadyScheduled = true;
                    break;
                }
            }
        }

        if (sig.equals(prevSig) && alreadyScheduled) {
            return; // Avoid resetting periodic timer unnecessarily
        }

        long intervalMs = intervalMin * 60L * 1000L;
        long flexMs = Math.max(5L * 60L * 1000L, intervalMs / 3L);

        ComponentName component = new ComponentName(context, BackgroundCheckJobService.class);
        JobInfo.Builder builder = new JobInfo.Builder(JOB_ID, component)
            .setRequiredNetworkType(wifiOnly ? JobInfo.NETWORK_TYPE_UNMETERED : JobInfo.NETWORK_TYPE_ANY)
            .setPersisted(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setPeriodic(intervalMs, flexMs);
        } else {
            builder.setPeriodic(intervalMs);
        }

        // Extra battery hint on Android 9+ (API 28+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            builder.setPrefetch(false);
        }

        try {
            int result = scheduler.schedule(builder.build());
            if (result == JobScheduler.RESULT_SUCCESS) {
                prefs.edit().putString(KEY_SCHEDULE_SIG, sig).apply();
            }
        } catch (Exception ignored) {
            // Ignore scheduling restriction errors on heavily customized ROMs
        }
    }

    public static String drainPendingEventsJson(Context context) {
        JSONObject out = new JSONObject();
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray notifs = readJsonArray(prefs.getString(KEY_PENDING_NOTIFS, "[]"));
            JSONArray amazonUpdates = readJsonArray(prefs.getString(KEY_PENDING_AMAZON, "[]"));
            JSONArray notifiedKeys = readJsonArray(prefs.getString(KEY_NOTIFIED_KEYS, "[]"));
            long lastBgRunMs = prefs.getLong(KEY_LAST_BG_RUN_MS, 0L);

            if (notifs.length() > 0 || amazonUpdates.length() > 0) {
                prefs.edit()
                    .putString(KEY_PENDING_NOTIFS, "[]")
                    .putString(KEY_PENDING_AMAZON, "[]")
                    .apply();
            }

            out.put("notifications", notifs);
            out.put("amazonUpdates", amazonUpdates);
            out.put("notifiedKeys", notifiedKeys);
            out.put("lastBgRunMs", lastBgRunMs);
        } catch (Exception ignored) {
            // Return empty structure
        }
        return out.toString();
    }

    /** Invalidate workers started before account deletion. */
    public static synchronized void clearStoredData(Context context) {
        sDataGeneration++;
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
    }

    private static synchronized void recordStatus(SharedPreferences prefs, long generation, String status) {
        if (generation == sDataGeneration && prefs.contains(KEY_CONFIG_JSON)) {
            prefs.edit().putString(KEY_LAST_BG_STATUS, status)
                .remove(KEY_LAST_BG_REASON).remove(KEY_LAST_BG_DURATION_MS).remove(KEY_LAST_BG_SUCCESS_COUNT).remove(KEY_LAST_BG_FAILURE_COUNT).apply();
        }
    }

    public static void clearHttpCache(Context context) {
        if (context == null) return;
        try {
            SharedPreferences prefs = context.getApplicationContext()
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().remove(KEY_ETAGS_JSON).apply();
        } catch (Exception ignored) {
            // Ignore
        }
    }

    public static String getDiagnosticsJson(Context context) {
        JSONObject out = new JSONObject();
        if (context == null) return out.toString();
        Context appCtx = context.getApplicationContext();
        try {
            SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            boolean jobScheduled = false;
            JobScheduler scheduler = (JobScheduler) appCtx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    jobScheduled = scheduler.getPendingJob(JOB_ID) != null;
                } else {
                    for (JobInfo info : scheduler.getAllPendingJobs()) {
                        if (info.getId() == JOB_ID) {
                            jobScheduled = true;
                            break;
                        }
                    }
                }
            }

            PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
            boolean powerSaveMode = pm != null && pm.isPowerSaveMode();
            boolean ignoringBatteryOpt = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && pm != null) {
                ignoringBatteryOpt = pm.isIgnoringBatteryOptimizations(appCtx.getPackageName());
            }

            boolean backgroundRestricted = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                ActivityManager am = (ActivityManager) appCtx.getSystemService(Context.ACTIVITY_SERVICE);
                if (am != null) {
                    backgroundRestricted = am.isBackgroundRestricted();
                }
            }

            int standbyBucket = -1;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                try {
                    UsageStatsManager usm = (UsageStatsManager) appCtx.getSystemService(Context.USAGE_STATS_SERVICE);
                    if (usm != null) {
                        standbyBucket = usm.getAppStandbyBucket();
                    }
                } catch (Exception ignored) {
                    standbyBucket = -1;
                }
            }

            boolean metered = MainActivity.isNetworkMetered(appCtx);
            String transport = detectNetworkTransport(appCtx);
            String deviceLabel = (Build.MANUFACTURER != null ? Build.MANUFACTURER : "Android")
                + (Build.MODEL != null && !Build.MODEL.isEmpty() ? " " + Build.MODEL : "");

            out.put("androidSdkInt", Build.VERSION.SDK_INT);
            out.put("deviceLabel", deviceLabel.trim());
            out.put("jobScheduled", jobScheduled);
            out.put("scheduleSignature", prefs.getString(KEY_SCHEDULE_SIG, "off"));
            out.put("lastBgRunMs", prefs.getLong(KEY_LAST_BG_RUN_MS, 0L));
            out.put("lastBgSuccessMs", prefs.getLong(KEY_LAST_BG_SUCCESS_MS, 0L));
            String lastStatus = prefs.getString(KEY_LAST_BG_STATUS, "never");
            boolean abandoned = "running".equals(lastStatus) && !sJobRunning.get();
            out.put("lastBgStatus", abandoned ? "interrupted" : lastStatus);
            out.put("lastBgReason", abandoned ? "process_ended" : prefs.getString(KEY_LAST_BG_REASON, ""));
            out.put("lastBgDurationMs", prefs.getLong(KEY_LAST_BG_DURATION_MS, -1L));
            out.put("lastBgSuccessCount", prefs.getInt(KEY_LAST_BG_SUCCESS_COUNT, -1));
            out.put("lastBgFailureCount", prefs.getInt(KEY_LAST_BG_FAILURE_COUNT, -1));
            out.put("ignoringBatteryOptimizations", ignoringBatteryOpt);
            out.put("powerSaveMode", powerSaveMode);
            out.put("backgroundRestricted", backgroundRestricted);
            out.put("appStandbyBucket", standbyBucket);
            out.put("notificationsAllowed", MainActivity.hasNotificationPermission(appCtx));
            out.put("isMeteredNetwork", metered);
            out.put("networkTransport", transport);
        } catch (Exception ignored) {
            // Return best-effort JSON
        }
        return out.toString();
    }

    private static String detectNetworkTransport(Context context) {
        try {
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return "unknown";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network active = cm.getActiveNetwork();
                if (active == null) return "offline";
                NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                if (caps == null) return "unknown";
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return "wifi";
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "ethernet";
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "cellular";
                return "unknown";
            }
            return MainActivity.isNetworkMetered(context) ? "cellular" : "wifi";
        } catch (Exception ignored) {
            return "unknown";
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        if (sForegroundActive) {
            return false; // Foreground auto-refresh is already handling checks
        }
        if (!sJobRunning.compareAndSet(false, true)) {
            return false;
        }
        mCancelled.set(false);
        mStopReason = -1;
        final long started = android.os.SystemClock.elapsedRealtime();
        final Context appContext = getApplicationContext();
        final long generation = sDataGeneration;
        Thread worker = new Thread(() -> {
            try {
                runCheckCycle(appContext, mCancelled, generation);
            } catch (Exception ignored) {
                if (!mCancelled.get()) recordStatus(appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE), generation, "error");
                // Swallow unexpected errors cleanly to protect battery
            } finally {
                if (mCancelled.get()) {
                    SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    synchronized (BackgroundCheckJobService.class) {
                        if (generation == sDataGeneration && prefs.contains(KEY_CONFIG_JSON)
                            && "running".equals(prefs.getString(KEY_LAST_BG_STATUS, ""))) {
                            prefs.edit().putString(KEY_LAST_BG_STATUS, "interrupted")
                                .putString(KEY_LAST_BG_REASON, mStopReason >= 0 ? "android_stop_" + mStopReason : "android_stop")
                                .putLong(KEY_LAST_BG_DURATION_MS, android.os.SystemClock.elapsedRealtime() - started).apply();
                        }
                    }
                }
                try {
                    if (!mCancelled.get()) jobFinished(params, false);
                } catch (Exception ignored) {
                    // Ignore
                } finally {
                    sJobRunning.set(false);
                }
            }
        }, "feedmiao-bg-check");
        worker.setPriority(Thread.MIN_PRIORITY);
        worker.setDaemon(true);
        worker.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) mStopReason = params.getStopReason();
        mCancelled.set(true);
        return false; // Wait for next battery-friendly scheduled window
    }

    private static String localDateKey(long nowMs) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(nowMs));
    }

    private static boolean quietHoursActive(JSONObject cfg, long nowMs) {
        if (!cfg.optBoolean("quietHoursEnabled", false)) return false;
        Calendar now = Calendar.getInstance();
        now.setTimeInMillis(nowMs);
        return QuietHours.contains(cfg.optString("quietHoursStart", "22:30"),
            cfg.optString("quietHoursEnd", "07:30"),
            now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE));
    }

    private static boolean digestDue(JSONObject cfg, SharedPreferences prefs, long nowMs) {
        if (quietHoursActive(cfg, nowMs)) return false;
        JSONObject digest = cfg.optJSONObject("digest");
        if (digest == null || !digest.optBoolean("enabled", false)) return false;
        String today = localDateKey(nowMs);
        if (today.equals(prefs.getString(KEY_LAST_DIGEST_DATE, ""))
            || today.equals(digest.optString("lastSentDate", ""))) return false;
        Calendar now = Calendar.getInstance();
        now.setTimeInMillis(nowMs);
        int current = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        int hour = Math.max(0, Math.min(23, digest.optInt("hour", 8)));
        int minute = Math.max(0, Math.min(59, digest.optInt("minute", 30)));
        return current >= hour * 60 + minute;
    }

    // Shared by the WebView's foreground timer and the JobScheduler worker.
    // A preview never calls this method, and therefore never consumes the daily slot.
    public static synchronized boolean showScheduledDigest(Context context, String title, String body) {
        return showScheduledDigest(context, title, body, null);
    }

    public static synchronized boolean showScheduledDigest(Context context, String title, String body, String snapshotJson) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String today = localDateKey(System.currentTimeMillis());
        if (today.equals(prefs.getString(KEY_LAST_DIGEST_DATE, ""))) return true;
        JSONObject current = readJsonObject(prefs.getString(KEY_CONFIG_JSON, "{}"));
        if (quietHoursActive(current, System.currentTimeMillis())) return false;
        JSONObject digest = current.optJSONObject("digest");
        if (digest != null && today.equals(digest.optString("lastSentDate", ""))) return true;
        if (!MainActivity.postDigestNotification(context, title, body, snapshotJson, true)) return false;
        prefs.edit().putString(KEY_LAST_DIGEST_DATE, today).apply();
        return true;
    }

    private static boolean isDigestMuted(CandidateItem art, List<String> keywords) {
        String haystack = normalizeForMatch(art.title + " " + art.excerpt + " " + art.sourceName);
        for (String keyword : keywords) {
            String norm = normalizeForMatch(keyword);
            if (norm.isEmpty()) continue;
            if (norm.length() <= 3) {
                Pattern pattern = Pattern.compile("(?:^|[^a-z0-9])" + Pattern.quote(norm) + "(?:$|[^a-z0-9])");
                if (pattern.matcher(haystack).find()) return true;
            } else if (haystack.contains(norm)) return true;
        }
        return false;
    }

    private static void dispatchDigest(Context context, SharedPreferences prefs, List<CandidateItem> candidates, long nowMs) {
        // Settings may have changed during network requests. Recheck before posting.
        JSONObject current = readJsonObject(prefs.getString(KEY_CONFIG_JSON, "{}"));
        if (!current.optBoolean("backgroundEnabled", true) || !digestDue(current, prefs, System.currentTimeMillis())) return;
        if (current.optBoolean("backgroundWifiOnly", false) && MainActivity.isNetworkMetered(context)) return;
        List<String> excluded = readStringList(current.optJSONArray("mutedKeywords"), 60);
        Set<String> readKeys = new LinkedHashSet<>(readStringList(current.optJSONArray("digestReadKeys"), 2000));
        List<CandidateItem> selected = new ArrayList<>();
        Map<CandidateItem, Long> dates = new HashMap<>();
        long oldest = nowMs - 24L * 60L * 60L * 1000L;
        for (CandidateItem item : candidates) {
            long date = FeedWidgetStore.parseDateToMillis(item.publishedAt);
            if (date < oldest || date > nowMs + 5L * 60L * 1000L || readKeys.contains(item.articleKey)
                    || isDigestMuted(item, excluded) || item.link.length() > 4096
                    || !FeedWidgetStore.isSafeHttpUrl(item.link)) continue;
            selected.add(item);
            dates.put(item, date);
        }
        selected.sort((a, b) -> Long.compare(dates.get(b), dates.get(a)));
        int max = current.optJSONObject("digest").optInt("maxItems", 5);
        max = max == 3 || max == 8 || max == 10 ? max : 5;
        Set<String> seen = new LinkedHashSet<>();
        List<CandidateItem> unique = new ArrayList<>();
        for (CandidateItem item : selected) {
            String key = item.link.isEmpty() ? item.articleKey : item.link;
            if (!seen.add(key)) continue;
            unique.add(item);
            if (unique.size() >= max) break;
        }
        if (unique.isEmpty()) return;
        String title = "Riepilogo del giorno · " + unique.size() + (unique.size() == 1 ? " notizia" : " notizie");
        StringBuilder body = new StringBuilder();
        for (int i = 0; i < Math.min(3, unique.size()); i++) {
            if (i > 0) body.append(" ");
            String itemTitle = unique.get(i).title;
            body.append("• ").append(itemTitle.substring(0, Math.min(75, itemTitle.length())));
        }
        if (unique.size() > 3) body.append(" (+").append(unique.size() - 3).append(" altre)");
        try {
            JSONObject snapshot = new JSONObject();
            snapshot.put("createdAt", nowMs);
            snapshot.put("scheduled", true);
            JSONArray items = new JSONArray();
            for (CandidateItem item : unique) {
                JSONObject entry = new JSONObject();
                entry.put("articleKey", item.articleKey);
                entry.put("title", item.title.substring(0, Math.min(300, item.title.length())));
                entry.put("link", item.link);
                entry.put("sourceName", item.sourceName.substring(0, Math.min(120, item.sourceName.length())));
                entry.put("category", item.category.substring(0, Math.min(60, item.category.length())));
                entry.put("excerpt", item.excerpt.substring(0, Math.min(500, item.excerpt.length())));
                entry.put("publishedAt", formatIsoUtc(dates.get(item)));
                items.put(entry);
            }
            snapshot.put("items", items);
            showScheduledDigest(context, title, body.toString(), snapshot.toString());
        } catch (Exception ignored) {
            // Leave the daily slot available for the next eligible attempt.
        }
    }

    private static void runCheckCycle(Context context, AtomicBoolean cancelled, long generation) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (generation != sDataGeneration || !prefs.contains(KEY_CONFIG_JSON)) return;
        if (!MainActivity.hasNotificationPermission(context)) {
            recordStatus(prefs, generation, "skipped_notifications");
            return; // Zero network/battery use if user blocked OS notifications
        }
        if (isPowerSaveActive(context)) {
            recordStatus(prefs, generation, "skipped_battery_saver");
            return; // Respect Android Battery Saver mode automatically
        }

        long nowMs = System.currentTimeMillis();
        long lastRunMs = prefs.getLong(KEY_LAST_BG_RUN_MS, 0L);
        if (lastRunMs > 0L && (nowMs - lastRunMs) < MIN_RUN_GAP_MS) {
            return;
        }

        JSONObject cfg;
        try {
            cfg = new JSONObject(prefs.getString(KEY_CONFIG_JSON, "{}"));
        } catch (Exception ex) {
            return;
        }
        if (!cfg.optBoolean("backgroundEnabled", true)) {
            return;
        }
        if (cfg.optBoolean("backgroundWifiOnly", false) && MainActivity.isNetworkMetered(context)) {
            recordStatus(prefs, generation, "skipped_network");
            return;
        }

        boolean respectBatterySaver = cfg.optBoolean("respectBatterySaver", true);
        if (respectBatterySaver && isPowerSaveActive(context)) {
            recordStatus(prefs, generation, "skipped_battery_saver");
            return;
        }

        boolean tagsEnabled = cfg.optBoolean("tagsEnabled", true);
        boolean tgPushEnabled = cfg.optBoolean("telegramPushEnabled", true);
        List<String> globalTags = tagsEnabled ? readStringList(cfg.optJSONArray("tags"), 30) : Collections.emptyList();
        List<String> tgGlobalTags = tgPushEnabled ? readStringList(cfg.optJSONArray("telegramGlobalTags"), 30) : Collections.emptyList();

        JSONArray feeds = cfg.optJSONArray("feeds");
        JSONArray tgChannels = cfg.optJSONArray("telegramChannels");
        JSONArray amazonProducts = cfg.optJSONArray("amazonProducts");

        // Retry at most hourly after an empty or unsuccessful digest attempt.
        long lastDigestAttempt = prefs.getLong(KEY_LAST_DIGEST_ATTEMPT_MS, 0L);
        boolean collectDigest = digestDue(cfg, prefs, nowMs)
            && (lastDigestAttempt <= 0L || nowMs - lastDigestAttempt >= 60L * 60L * 1000L
                || !localDateKey(nowMs).equals(localDateKey(lastDigestAttempt)));
        boolean rssTagWork = !globalTags.isEmpty();
        boolean tgTagWork = tgPushEnabled && (!tgGlobalTags.isEmpty() || !globalTags.isEmpty()
            || anyTelegramChannelHasTags(tgChannels));
        boolean checkRss = feeds != null && feeds.length() > 0 && (rssTagWork || collectDigest);
        boolean checkTg = tgChannels != null && tgChannels.length() > 0 && (tgTagWork || collectDigest);
        List<CandidateItem> digestCandidates = new ArrayList<>();
        long lastAmazonMs = prefs.getLong(KEY_LAST_AMAZON_CHECK_MS, 0L);
        boolean checkAmazon =
            amazonProducts != null
                && amazonProducts.length() > 0
                && (nowMs - lastAmazonMs) >= AMAZON_MIN_COOLDOWN_MS;

        if (!checkRss && !checkTg && !checkAmazon) {
            recordStatus(prefs, generation, "no_work");
            return;
        }

        // Record run timestamp early.
        synchronized (BackgroundCheckJobService.class) {
            if (generation != sDataGeneration || cancelled.get()) return;
            SharedPreferences.Editor runEditor = prefs.edit().putLong(KEY_LAST_BG_RUN_MS, nowMs)
                .putString(KEY_LAST_BG_STATUS, "running").remove(KEY_LAST_BG_REASON)
                .remove(KEY_LAST_BG_DURATION_MS).remove(KEY_LAST_BG_SUCCESS_COUNT).remove(KEY_LAST_BG_FAILURE_COUNT);
            if (collectDigest) runEditor.putLong(KEY_LAST_DIGEST_ATTEMPT_MS, nowMs);
            runEditor.apply();
        }

        final long cycleStart = android.os.SystemClock.elapsedRealtime();
        int successfulChecks = 0;
        int failedChecks = 0;
        // Load seen keys & HTTP cache headers (ETag / Last-Modified)
        JSONArray seenArr = readJsonArray(prefs.getString(KEY_NOTIFIED_KEYS, "[]"));
        LinkedHashSet<String> seenSet = new LinkedHashSet<>();
        for (int i = 0; i < seenArr.length(); i++) {
            String k = seenArr.optString(i, "").trim();
            if (!k.isEmpty()) seenSet.add(k);
        }
        boolean wasSeeded = !seenSet.isEmpty();

        JSONObject cacheHeaders = readJsonObject(prefs.getString(KEY_ETAGS_JSON, "{}"));
        JSONArray pendingNotifs = readJsonArray(prefs.getString(KEY_PENDING_NOTIFS, "[]"));
        JSONArray pendingAmazon = readJsonArray(prefs.getString(KEY_PENDING_AMAZON, "[]"));
        JSONObject lastAmazonPrices = readJsonObject(prefs.getString(KEY_AMAZON_PRICES_JSON, "{}"));

        List<JSONObject> newAlerts = new ArrayList<>();
        String nowIso = formatIsoUtc(nowMs);
        boolean dirtySeen = false;
        boolean dirtyCache = false;
        boolean dirtyAmazonPrices = false;
        boolean dirtyPendingAmazon = false;

        // --- 1. RSS Feeds (with ETag / Last-Modified conditional GET) ---
        if (checkRss && !cancelled.get()) {
            int limit = Math.min(feeds.length(), MAX_RSS_FEEDS);
            for (int i = 0; i < limit && !cancelled.get() && !sForegroundActive; i++) {
                JSONObject feed = feeds.optJSONObject(i);
                if (feed == null) continue;
                String url = feed.optString("url", "").trim();
                String feedName = feed.optString("name", "").trim();
                String feedCat = feed.optString("category", "").trim();
                if (!FeedWidgetStore.isSafeHttpUrl(url)) continue;

                JSONObject cond = cacheHeaders.optJSONObject(url);
                String etag = !collectDigest && cond != null && cond.optBoolean("validatedRss", false) ? cond.optString("etag", "") : "";
                String lastMod = !collectDigest && cond != null && cond.optBoolean("validatedRss", false) ? cond.optString("lastModified", "") : "";

                JSONObject res = MainActivity.performConditionalFetch(
                    url,
                    "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
                    etag,
                    lastMod
                );
                if (res.optBoolean("notModified", false)) {
                    successfulChecks++;
                    continue; // 304 Not Modified -> 0 bytes downloaded, skip parsing!
                }
                if (!res.optBoolean("ok", false)) { failedChecks++; continue; }

                String xml = res.optString("text", "");
                // A 200 response may be an HTML error page or malformed feed.
                // Never cache validators or report success until the RSS root parses.
                List<CandidateItem> items = xml.isEmpty() ? null : parseRssXml(xml, feedName, feedCat);
                if (items == null) {
                    if (cacheHeaders.remove(url) != null) dirtyCache = true;
                    failedChecks++;
                    continue;
                }
                successfulChecks++;
                String newEtag = res.optString("etag", "");
                String newLastMod = res.optString("lastModified", "");
                if (url.equals(res.optString("finalUrl", "")) && (!newEtag.isEmpty() || !newLastMod.isEmpty())) {
                    putCacheHeader(cacheHeaders, url, newEtag, newLastMod);
                    try { cacheHeaders.getJSONObject(url).put("validatedRss", true); } catch (Exception ignored) {}
                    dirtyCache = true;
                } else if (cacheHeaders.remove(url) != null) dirtyCache = true;

                if (collectDigest) digestCandidates.addAll(items);
                if (!rssTagWork) continue;
                for (CandidateItem art : items) {
                    if (seenSet.contains(art.articleKey)) continue;
                    seenSet.add(art.articleKey);
                    dirtySeen = true;
                    if (!wasSeeded) continue; // Silent baseline seeding on first run

                    List<String> matched = matchTags(art, globalTags);
                    if (matched.isEmpty()) continue;

                    JSONObject notif = buildNotificationJson(art, matched, nowIso, "tag", "");
                    if (notif != null) {
                        newAlerts.add(notif);
                    }
                }
            }
        }

        // --- 2. Public Telegram Channels (t.me/s/<username> with conditional GET) ---
        if (checkTg && !cancelled.get()) {
            int limit = Math.min(tgChannels.length(), MAX_TG_CHANNELS);
            for (int i = 0; i < limit && !cancelled.get() && !sForegroundActive; i++) {
                JSONObject ch = tgChannels.optJSONObject(i);
                if (ch == null) continue;
                String username = ch.optString("username", "").trim().toLowerCase(Locale.ROOT);
                if (!username.matches("^[a-z][a-z0-9_]{3,31}$")) continue;
                String chName = ch.optString("name", "@" + username).trim();
                String chCat = ch.optString("category", "Telegram").trim();
                List<String> chTags = readStringList(ch.optJSONArray("tags"), 20);

                Set<String> effectiveSet = new LinkedHashSet<>();
                effectiveSet.addAll(tgGlobalTags);
                effectiveSet.addAll(globalTags);
                effectiveSet.addAll(chTags);
                if ((!tgTagWork || effectiveSet.isEmpty()) && !collectDigest) continue;
                List<String> effectiveTags = new ArrayList<>(effectiveSet);

                String url = "https://t.me/s/" + username;
                JSONObject cond = cacheHeaders.optJSONObject(url);
                String etag = !collectDigest && cond != null ? cond.optString("etag", "") : "";
                String lastMod = !collectDigest && cond != null ? cond.optString("lastModified", "") : "";

                JSONObject res = MainActivity.performConditionalFetch(
                    url,
                    "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
                    etag,
                    lastMod
                );
                if (res.optBoolean("notModified", false)) {
                    successfulChecks++;
                    continue;
                }
                if (!res.optBoolean("ok", false)) { failedChecks++; continue; }

                String newEtag = res.optString("etag", "");
                String newLastMod = res.optString("lastModified", "");
                if (!newEtag.isEmpty() || !newLastMod.isEmpty()) {
                    putCacheHeader(cacheHeaders, url, newEtag, newLastMod);
                    dirtyCache = true;
                }

                String html = res.optString("text", "");
                if (html.isEmpty()) { failedChecks++; continue; }
                successfulChecks++;

                List<CandidateItem> posts = parseTelegramHtml(html, username, chName, chCat);
                if (collectDigest) digestCandidates.addAll(posts);
                if (!tgTagWork || effectiveTags.isEmpty()) continue;
                for (CandidateItem post : posts) {
                    if (seenSet.contains(post.articleKey)) continue;
                    seenSet.add(post.articleKey);
                    dirtySeen = true;
                    if (!wasSeeded) continue;

                    List<String> matched = matchTags(post, effectiveTags);
                    if (matched.isEmpty()) continue;

                    JSONObject notif = buildNotificationJson(post, matched, nowIso, "tag", "");
                    if (notif != null) {
                        newAlerts.add(notif);
                    }
                }
            }
        }

        if (collectDigest && !cancelled.get() && !sForegroundActive) {
            synchronized (BackgroundCheckJobService.class) {
                if (generation == sDataGeneration && !cancelled.get()) {
                    dispatchDigest(context, prefs, digestCandidates, nowMs);
                }
            }
        }

        // --- 3. Amazon Price Drop Check (conservative 3h cooldown + stop on CAPTCHA) ---
        if (checkAmazon && !cancelled.get() && !sForegroundActive) {
            synchronized (BackgroundCheckJobService.class) {
                if (generation != sDataGeneration || cancelled.get()) return;
                prefs.edit().putLong(KEY_LAST_AMAZON_CHECK_MS, nowMs).apply();
            }
            int limit = Math.min(amazonProducts.length(), MAX_AMAZON_PRODUCTS);
            for (int i = 0; i < limit && !cancelled.get() && !sForegroundActive; i++) {
                JSONObject prod = amazonProducts.optJSONObject(i);
                if (prod == null) continue;
                String prodId = prod.optString("id", "").trim();
                String url = prod.optString("url", "").trim();
                String currency = prod.optString("currency", "EUR").trim();
                String title = prod.optString("title", "Prodotto Amazon").trim();
                boolean notifyAnyDrop = prod.optBoolean("notifyOnAnyDrop", true);
                double targetPrice = prod.has("targetPrice") && !prod.isNull("targetPrice")
                    ? prod.optDouble("targetPrice", -1.0)
                    : -1.0;
                double cfgPrevPrice = prod.has("currentPrice") && !prod.isNull("currentPrice")
                    ? prod.optDouble("currentPrice", -1.0)
                    : -1.0;
                double storedPrevPrice = lastAmazonPrices.has(prodId)
                    ? lastAmazonPrices.optDouble(prodId, -1.0)
                    : -1.0;
                double prevPrice = storedPrevPrice > 0 ? storedPrevPrice : cfgPrevPrice;

                if (prodId.isEmpty() || !FeedWidgetStore.isSafeHttpUrl(url)) continue;

                JSONObject res = MainActivity.performConditionalFetch(
                    url,
                    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "",
                    ""
                );
                if (!res.optBoolean("ok", false)) { failedChecks++; continue; }
                String html = res.optString("text", "");
                if (html.isEmpty()) { failedChecks++; continue; }

                String lowerHead = html.substring(0, Math.min(html.length(), 40000)).toLowerCase(Locale.ROOT);
                if (
                    (lowerHead.contains("validatecaptcha")
                        || lowerHead.contains("type the characters you see in this image")
                        || lowerHead.contains("digita i caratteri che vedi in questa immagine"))
                        && !html.contains("productTitle")
                        && !html.contains("corePrice")
                ) {
                    failedChecks++;
                    break; // Stop immediately on anti-bot challenge to avoid draining battery or escalating blocks
                }

                double newPrice = extractAmazonPrice(html);
                if (newPrice <= 0) { failedChecks++; continue; }
                successfulChecks++;

                String parsedTitle = extractAmazonTitle(html);
                String safeTitle = !parsedTitle.isEmpty() ? parsedTitle : title;

                boolean hitTarget = targetPrice > 0 && newPrice <= targetPrice && (prevPrice <= 0 || prevPrice > targetPrice);
                boolean dropped = prevPrice > 0 && newPrice < prevPrice - 0.009;
                boolean isDropAlert = hitTarget || (notifyAnyDrop && dropped);

                try {
                    lastAmazonPrices.put(prodId, newPrice);
                    dirtyAmazonPrices = true;
                } catch (Exception ignored) {
                    // Ignore
                }

                // Always enqueue valid readings so both currentPrice and priceHistory chart stay up to date
                try {
                    JSONObject update = new JSONObject();
                    update.put("productId", prodId);
                    update.put("price", newPrice);
                    update.put("recordedAt", nowIso);
                    update.put("isDrop", isDropAlert);
                    appendCapped(pendingAmazon, update, MAX_PENDING_EVENTS);
                    dirtyPendingAmazon = true;
                } catch (Exception ignored) {
                    // Ignore
                }

                if (isDropAlert) {
                    int pctDrop = prevPrice > 0
                        ? (int) Math.max(1, Math.round(((prevPrice - newPrice) / prevPrice) * 100.0))
                        : 0;
                    String formattedCurr = formatPrice(newPrice, currency);
                    String formattedPrev = prevPrice > 0 ? formatPrice(prevPrice, currency) : "—";
                    String tagLabel = hitTarget ? "Obiettivo raggiunto" : "Ribasso -" + pctDrop + "%";
                    String notifTitle = hitTarget
                        ? "Prezzo obiettivo raggiunto · " + formattedCurr
                        : "Prezzo in calo (-" + pctDrop + "%) · " + formattedCurr;
                    String notifBody = prevPrice > 0
                        ? safeTitle + " (prima " + formattedPrev + ")"
                        : safeTitle;

                    try {
                        JSONObject notif = new JSONObject();
                        notif.put("id", "notif_amz_" + prodId + "_" + Long.toString(nowMs, 36));
                        notif.put("articleKey", "amz_" + prodId + "_" + Double.toString(newPrice));
                        JSONArray tagsArr = new JSONArray();
                        tagsArr.put(tagLabel);
                        notif.put("matchedTags", tagsArr);
                        notif.put("title", notifTitle);
                        notif.put("sourceName", "Amazon");
                        notif.put("category", "Offerte");
                        notif.put("link", url);
                        notif.put("publishedAt", nowIso);
                        notif.put("receivedAt", nowIso);
                        notif.put("read", false);
                        notif.put("kind", "amazon_price");
                        notif.put("amazonProductId", prodId);
                        notif.put("_displayTitle", notifTitle);
                        notif.put("_displayBody", notifBody);
                        notif.put("_tagLabel", tagLabel);
                        newAlerts.add(notif);
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            }
        }

        synchronized (BackgroundCheckJobService.class) {
        if (generation != sDataGeneration || cancelled.get() || !prefs.contains(KEY_CONFIG_JSON)) return;

        // Persist updated seen keys & HTTP cache headers
        SharedPreferences.Editor editor = prefs.edit();
        if (dirtySeen || !wasSeeded) {
            List<String> keys = new ArrayList<>(seenSet);
            if (keys.size() > MAX_NOTIFIED_KEYS) {
                keys = keys.subList(keys.size() - MAX_NOTIFIED_KEYS, keys.size());
            }
            JSONArray outKeys = new JSONArray();
            for (String k : keys) outKeys.put(k);
            editor.putString(KEY_NOTIFIED_KEYS, outKeys.toString());
        }
        if (dirtyCache) {
            trimCacheHeaders(cacheHeaders);
            editor.putString(KEY_ETAGS_JSON, cacheHeaders.toString());
        }
        if (dirtyAmazonPrices) {
            editor.putString(KEY_AMAZON_PRICES_JSON, lastAmazonPrices.toString());
        }
        if (dirtyPendingAmazon) {
            editor.putString(KEY_PENDING_AMAZON, pendingAmazon.toString());
        }

        if (!newAlerts.isEmpty()) {
            // Queue all alerts for in-app bell history
            for (JSONObject alert : newAlerts) {
                JSONObject clean = copyCleanNotification(alert);
                appendCapped(pendingNotifs, clean, MAX_PENDING_EVENTS);
            }
            editor.putString(KEY_PENDING_NOTIFS, pendingNotifs.toString());
        }
        editor.putLong(KEY_LAST_BG_DURATION_MS, android.os.SystemClock.elapsedRealtime() - cycleStart);
        editor.putInt(KEY_LAST_BG_SUCCESS_COUNT, successfulChecks);
        editor.putInt(KEY_LAST_BG_FAILURE_COUNT, failedChecks);
        if (successfulChecks > 0) editor.putLong(KEY_LAST_BG_SUCCESS_MS, System.currentTimeMillis());
        editor.putString(KEY_LAST_BG_REASON, sForegroundActive ? "foreground_resumed" : "");
        editor.putString(KEY_LAST_BG_STATUS, sForegroundActive ? "interrupted"
            : failedChecks > 0 ? (successfulChecks > 0 ? "partial" : "error")
            : successfulChecks > 0 ? "ok" : "no_work");
        editor.apply();

        // Dispatch up to 3 watch-friendly notifications per cycle
        JSONObject latestConfig = readJsonObject(prefs.getString(KEY_CONFIG_JSON, "{}"));
        if (!newAlerts.isEmpty() && !sForegroundActive && !cancelled.get()
                && latestConfig.optBoolean("backgroundEnabled", false)
                && !quietHoursActive(latestConfig, System.currentTimeMillis())
                && MainActivity.hasNotificationPermission(context)) {
            int toNotify = Math.min(newAlerts.size(), MAX_ALERTS_PER_RUN);
            for (int i = 0; i < toNotify; i++) {
                JSONObject alert = newAlerts.get(i);
                String displayTitle = alert.optString("_displayTitle", alert.optString("title", "FeedMiao"));
                String displayBody = alert.optString("_displayBody", alert.optString("title", ""));
                String tagLabel = alert.optString("_tagLabel", "");
                String link = alert.optString("link", "");
                boolean isPromo = "amazon_price".equals(alert.optString("kind", ""));
                int notifId = 5000 + Math.abs((alert.optString("articleKey", "") + i).hashCode() % 40000);
                MainActivity.postWatchFriendlyNotification(
                    context,
                    notifId,
                    displayTitle,
                    displayBody,
                    tagLabel,
                    link,
                    isPromo,
                    toNotify > 1
                );
            }
            if (newAlerts.size() > 1) {
                String summaryText = newAlerts.size() == 1
                    ? "1 nuovo avviso"
                    : newAlerts.size() + " nuovi avvisi su FeedMiao";
                MainActivity.postGroupSummaryNotification(context, summaryText);
            }
        }
        }
    }

    private static boolean isPowerSaveActive(Context context) {
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isPowerSaveMode();
        } catch (Exception ex) {
            return false;
        }
    }

    private static boolean hasNonEmptyArray(JSONObject obj, String key) {
        JSONArray arr = obj.optJSONArray(key);
        return arr != null && arr.length() > 0;
    }

    private static boolean anyTelegramChannelHasTags(JSONArray channels) {
        if (channels == null) return false;
        for (int i = 0; i < channels.length(); i++) {
            JSONObject ch = channels.optJSONObject(i);
            if (ch != null && hasNonEmptyArray(ch, "tags")) {
                return true;
            }
        }
        return false;
    }

    private static List<String> readStringList(JSONArray arr, int maxItems) {
        if (arr == null || arr.length() == 0) return Collections.emptyList();
        List<String> out = new ArrayList<>();
        int limit = Math.min(arr.length(), maxItems);
        for (int i = 0; i < limit; i++) {
            String s = arr.optString(i, "").trim();
            if (!s.isEmpty()) out.add(s);
        }
        return out;
    }

    private static JSONArray readJsonArray(String raw) {
        try {
            return new JSONArray(raw != null ? raw : "[]");
        } catch (Exception ex) {
            return new JSONArray();
        }
    }

    private static JSONObject readJsonObject(String raw) {
        try {
            return new JSONObject(raw != null ? raw : "{}");
        } catch (Exception ex) {
            return new JSONObject();
        }
    }

    private static void appendCapped(JSONArray arr, JSONObject item, int max) {
        arr.put(item);
        while (arr.length() > max) {
            arr.remove(0);
        }
    }

    private static void putCacheHeader(JSONObject cache, String url, String etag, String lastMod) {
        try {
            JSONObject entry = new JSONObject();
            if (!etag.isEmpty()) entry.put("etag", etag.length() > 200 ? etag.substring(0, 200) : etag);
            if (!lastMod.isEmpty()) entry.put("lastModified", lastMod.length() > 120 ? lastMod.substring(0, 120) : lastMod);
            entry.put("ts", System.currentTimeMillis());
            cache.put(url, entry);
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private static void trimCacheHeaders(JSONObject cache) {
        if (cache.length() <= MAX_ETAG_ENTRIES) return;
        List<String> keys = new ArrayList<>();
        java.util.Iterator<String> it = cache.keys();
        while (it.hasNext()) keys.add(it.next());
        Collections.sort(keys, (a, b) -> {
            long ta = cache.optJSONObject(a) != null ? cache.optJSONObject(a).optLong("ts", 0L) : 0L;
            long tb = cache.optJSONObject(b) != null ? cache.optJSONObject(b).optLong("ts", 0L) : 0L;
            return Long.compare(ta, tb);
        });
        int toRemove = keys.size() - MAX_ETAG_ENTRIES;
        for (int i = 0; i < toRemove; i++) {
            cache.remove(keys.get(i));
        }
    }

    private static JSONObject copyCleanNotification(JSONObject src) {
        JSONObject out = new JSONObject();
        try {
            java.util.Iterator<String> it = src.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (k.startsWith("_")) continue;
                out.put(k, src.get(k));
            }
        } catch (Exception ignored) {
            // Ignore
        }
        return out;
    }

    private static JSONObject buildNotificationJson(
        CandidateItem art,
        List<String> matchedTags,
        String nowIso,
        String kind,
        String amazonProductId
    ) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("id", "notif_" + art.articleKey + "_" + Long.toString(System.currentTimeMillis(), 36));
            obj.put("articleKey", art.articleKey);
            JSONArray tagsArr = new JSONArray();
            for (int i = 0; i < Math.min(matchedTags.size(), 6); i++) {
                tagsArr.put(matchedTags.get(i));
            }
            obj.put("matchedTags", tagsArr);
            obj.put("title", art.title);
            obj.put("sourceName", art.sourceName);
            obj.put("category", art.category.isEmpty() ? "Generale" : art.category);
            obj.put("link", art.link);
            obj.put("publishedAt", art.publishedAt);
            obj.put("receivedAt", nowIso);
            obj.put("read", false);
            if ("amazon_price".equals(kind)) {
                obj.put("kind", kind);
                obj.put("amazonProductId", amazonProductId);
            }

            String tagLabel = matchedTags.size() >= 2
                ? matchedTags.get(0) + ", " + matchedTags.get(1)
                : matchedTags.get(0);
            obj.put("_displayTitle", "#" + tagLabel + " · " + art.sourceName);
            obj.put("_displayBody", art.title);
            obj.put("_tagLabel", tagLabel);
            return obj;
        } catch (Exception ex) {
            return null;
        }
    }

    /**
     * Exact Java port of hashKey() from src/lib/clientRss.ts so background and foreground
     * deduplicate identically without double-notifying the same article.
     */
    static String hashArticleKey(String link, String title) {
        String input = (link != null ? link.toLowerCase(Locale.ROOT) : "")
            + "::"
            + (title != null ? title.toLowerCase(Locale.ROOT) : "");
        int h1 = 0xdeadbeef;
        int h2 = 0x41c6ce57;
        for (int i = 0; i < input.length(); i++) {
            int ch = input.charAt(i);
            h1 = (h1 ^ ch) * 0x9e3779b1;
            h2 = (h2 ^ ch) * 0x5f356495;
        }
        h1 = ((h1 ^ (h1 >>> 16)) * 0x85ebca6b) ^ ((h2 ^ (h2 >>> 13)) * 0xc2b2ae35);
        h2 = ((h2 ^ (h2 >>> 16)) * 0x85ebca6b) ^ ((h1 ^ (h1 >>> 13)) * 0xc2b2ae35);
        return String.format(Locale.US, "a_%08x%08x", h2, h1);
    }

    private static String normalizeForMatch(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String lower = raw.toLowerCase(Locale.ROOT);
        String nfd = Normalizer.normalize(lower, Normalizer.Form.NFD);
        String stripped = COMBINING_MARKS.matcher(nfd).replaceAll("");
        return WHITESPACE_RE.matcher(stripped).replaceAll(" ").trim();
    }

    private static List<String> matchTags(CandidateItem art, List<String> tags) {
        List<String> matched = new ArrayList<>();
        if (tags == null || tags.isEmpty()) return matched;
        String haystack = normalizeForMatch(
            art.title + " " + art.excerpt + " " + art.category + " " + art.sourceName
        );
        if (haystack.isEmpty()) return matched;
        for (String tag : tags) {
            String norm = normalizeForMatch(tag);
            if (norm.isEmpty()) continue;
            if (norm.length() <= 3) {
                Pattern re = Pattern.compile(
                    "(?:^|[^a-z0-9])" + Pattern.quote(norm) + "(?:$|[^a-z0-9])",
                    Pattern.CASE_INSENSITIVE
                );
                if (re.matcher(haystack).find()) {
                    matched.add(tag);
                }
            } else if (haystack.contains(norm)) {
                matched.add(tag);
            }
        }
        return matched;
    }

    private static List<CandidateItem> parseRssXml(
        String xmlText,
        String fallbackSourceName,
        String fallbackCategory
    ) {
        List<CandidateItem> items = new ArrayList<>();
        try {
            XmlPullParser parser = Xml.newPullParser();
            parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false);
            parser.setInput(new StringReader(xmlText));

            boolean validRoot = false;
            boolean inEntry = false;
            String feedTitle = fallbackSourceName != null ? fallbackSourceName.trim() : "";
            String defaultCat = fallbackCategory != null ? cleanText(fallbackCategory, 40) : "";
            String title = "";
            String link = "";
            String category = "";
            String pubDate = "";
            String description = "";
            String currentTag = "";

            int eventType = parser.getEventType();
            while (eventType != XmlPullParser.END_DOCUMENT) {
                if (eventType == XmlPullParser.START_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    if (parser.getDepth() == 1) {
                        validRoot = tag.equals("rss") || tag.equals("feed") || tag.equals("rdf:rdf") || tag.equals("rdf");
                        if (!validRoot) return null;
                    }
                    currentTag = tag;
                    if (tag.equals("item") || tag.equals("entry")) {
                        inEntry = true;
                        title = "";
                        link = "";
                        category = "";
                        pubDate = "";
                        description = "";
                    } else if (inEntry && tag.equals("link")) {
                        String href = parser.getAttributeValue(null, "href");
                        String rel = parser.getAttributeValue(null, "rel");
                        if (href != null && FeedWidgetStore.isSafeHttpUrl(href)
                            && (rel == null || rel.equalsIgnoreCase("alternate") || link.isEmpty())) {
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
                                title = stripHtml(text, 220);
                            } else if ((currentTag.equals("link") || currentTag.equals("guid")) && link.isEmpty()) {
                                String cand = text.trim();
                                if (FeedWidgetStore.isSafeHttpUrl(cand)) link = cand;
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
                                (currentTag.equals("description")
                                    || currentTag.equals("summary")
                                    || currentTag.equals("content")
                                    || currentTag.equals("content:encoded"))
                                    && description.isEmpty()
                            ) {
                                description = stripHtml(text, 220);
                            }
                        }
                    }
                } else if (eventType == XmlPullParser.END_TAG) {
                    String tag = parser.getName() != null ? parser.getName().toLowerCase(Locale.ROOT) : "";
                    if (tag.equals("item") || tag.equals("entry")) {
                        if (items.size() < MAX_ITEMS_PER_SOURCE && !title.isEmpty() && FeedWidgetStore.isSafeHttpUrl(link)) {
                            String resolvedCat = !defaultCat.isEmpty() ? defaultCat : category;
                            String srcName = feedTitle.isEmpty() ? "FeedMiao" : feedTitle;
                            items.add(
                                new CandidateItem(
                                    hashArticleKey(link, title),
                                    title,
                                    link,
                                    srcName,
                                    resolvedCat,
                                    description,
                                    pubDate
                                )
                            );
                        }
                        inEntry = false;
                    }
                    currentTag = "";
                }
                eventType = parser.next();
            }
            return validRoot ? items : null;
        } catch (Exception ignored) {
            return null; // malformed XML is not a successful check
        }
    }

    private static List<CandidateItem> parseTelegramHtml(
        String html,
        String username,
        String fallbackName,
        String category
    ) {
        List<CandidateItem> items = new ArrayList<>();
        String channelTitle = fallbackName;
        Matcher titleMatcher = TG_TITLE_RE.matcher(html);
        if (titleMatcher.find()) {
            String extracted = stripHtml(titleMatcher.group(1), 80);
            if (!extracted.isEmpty()) channelTitle = extracted;
        }

        Matcher postMatcher = TG_MESSAGE_SPLIT_RE.matcher(html);
        List<int[]> spans = new ArrayList<>();
        List<String> postRefs = new ArrayList<>();
        while (postMatcher.find()) {
            spans.add(new int[] { postMatcher.start(), postMatcher.end() });
            postRefs.add(postMatcher.group(1));
        }

        int startIdx = Math.max(0, spans.size() - MAX_ITEMS_PER_SOURCE);
        for (int i = spans.size() - 1; i >= startIdx; i--) {
            String postRef = postRefs.get(i);
            String postId = postRef.contains("/")
                ? postRef.substring(postRef.indexOf('/') + 1)
                : "";
            if (postId.isEmpty()) continue;
            int chunkStart = spans.get(i)[0];
            int chunkEnd = (i + 1 < spans.size())
                ? spans.get(i + 1)[0]
                : Math.min(html.length(), chunkStart + 12000);
            String chunk = html.substring(chunkStart, Math.min(chunkEnd, chunkStart + 12000));

            String rawText = "";
            Matcher tm = TG_TEXT_RE.matcher(chunk);
            if (tm.find()) {
                rawText = stripHtml(tm.group(1), 240);
            }
            String previewTitle = "";
            Matcher pm = TG_PREVIEW_TITLE_RE.matcher(chunk);
            if (pm.find()) {
                previewTitle = stripHtml(pm.group(1), 150);
            }
            if (rawText.isEmpty() && previewTitle.isEmpty()) continue;

            String postTitle = !previewTitle.isEmpty() ? previewTitle : rawText;
            if (postTitle.length() > 150) {
                postTitle = postTitle.substring(0, 147).trim() + "…";
            }
            String dt = "";
            Matcher dm = TG_DATETIME_RE.matcher(chunk);
            if (dm.find()) {
                dt = dm.group(1).trim();
            }

            String postLink = "https://t.me/" + username + "/" + postId;
            String articleKey = "tg_" + username + "_" + postId;
            items.add(
                new CandidateItem(
                    articleKey,
                    postTitle,
                    postLink,
                    channelTitle.isEmpty() ? "@" + username : channelTitle,
                    category.isEmpty() ? "Telegram" : category,
                    rawText,
                    dt
                )
            );
        }
        return items;
    }

    private static double extractAmazonPrice(String html) {
        if (html == null || html.isEmpty()) return -1.0;

        // 1. Scoped core price block (prevents matching unrelated accessory/upsell prices elsewhere)
        Matcher blockMatcher = AMZ_CORE_PRICE_BLOCK_RE.matcher(html);
        if (blockMatcher.find()) {
            String block = blockMatcher.group(1);
            if (block != null && !block.isEmpty()) {
                Matcher payOff = AMZ_PRICE_PAY_OFFSCREEN_RE.matcher(block);
                if (payOff.find()) {
                    double p = parseLocalizedPrice(payOff.group(1));
                    if (p > 0) return p;
                }
                Matcher nonStrike = AMZ_PRICE_NON_STRIKE_OFFSCREEN_RE.matcher(block);
                if (nonStrike.find()) {
                    double p = parseLocalizedPrice(nonStrike.group(1));
                    if (p > 0) return p;
                }
                Matcher wf = AMZ_PRICE_WHOLE_FRAC_RE.matcher(block);
                if (wf.find()) {
                    String whole = wf.group(1).replaceAll("[^0-9]", "");
                    String frac = wf.group(2).replaceAll("[^0-9]", "");
                    if (!whole.isEmpty()) {
                        double p = parseLocalizedPrice(whole + "," + (frac.isEmpty() ? "00" : frac));
                        if (p > 0) return p;
                    }
                }
            }
        }

        // 2. Classic buybox price IDs
        Matcher m2 = AMZ_PRICE_FALLBACK_RE.matcher(html);
        if (m2.find()) {
            double p = parseLocalizedPrice(m2.group(1));
            if (p > 0) return p;
        }

        // 3. Hidden twister price field
        Matcher twister = AMZ_TWISTER_PRICE_RE.matcher(html);
        if (twister.find()) {
            double p = parseLocalizedPrice(twister.group(1));
            if (p > 0) return p;
        }

        // 4. Whole + fraction fallback anywhere near top buy box
        String head = html.length() > 160000 ? html.substring(0, 160000) : html;
        Matcher m3 = AMZ_PRICE_WHOLE_FRAC_RE.matcher(head);
        if (m3.find()) {
            String whole = m3.group(1).replaceAll("[^0-9]", "");
            String frac = m3.group(2).replaceAll("[^0-9]", "");
            if (!whole.isEmpty()) {
                double p = parseLocalizedPrice(whole + "," + (frac.isEmpty() ? "00" : frac));
                if (p > 0) return p;
            }
        }
        return -1.0;
    }

    private static String extractAmazonTitle(String html) {
        Matcher m = AMZ_TITLE_RE.matcher(html);
        if (m.find()) {
            return stripHtml(m.group(1), 160);
        }
        return "";
    }

    private static double parseLocalizedPrice(String raw) {
        if (raw == null) return -1.0;
        String cleaned = raw.replace('\u00a0', ' ').replaceAll("[^0-9.,]", "").trim();
        if (cleaned.isEmpty()) return -1.0;

        String normalized = cleaned;
        int lastComma = cleaned.lastIndexOf(',');
        int lastDot = cleaned.lastIndexOf('.');
        if (lastComma > -1 && lastDot > -1) {
            if (lastComma > lastDot) {
                normalized = cleaned.replace(".", "").replace(",", ".");
            } else {
                normalized = cleaned.replace(",", "");
            }
        } else if (lastComma > -1) {
            int after = cleaned.length() - lastComma - 1;
            if (after == 1 || after == 2) {
                normalized = cleaned.replace(",", ".");
            } else {
                normalized = cleaned.replace(",", "");
            }
        } else if (lastDot > -1) {
            int after = cleaned.length() - lastDot - 1;
            if (after == 3 && cleaned.length() >= 5) {
                normalized = cleaned.replace(".", "");
            }
        }
        try {
            double val = Double.parseDouble(normalized);
            if (Double.isNaN(val) || Double.isInfinite(val) || val <= 0 || val > 250000) return -1.0;
            return Math.round(val * 100.0) / 100.0;
        } catch (Exception ex) {
            return -1.0;
        }
    }

    private static String formatPrice(double value, String currencyCode) {
        try {
            NumberFormat fmt = NumberFormat.getCurrencyInstance(Locale.ITALY);
            if (currencyCode != null && currencyCode.matches("^[A-Z]{3}$")) {
                fmt.setCurrency(Currency.getInstance(currencyCode));
            }
            return fmt.format(value);
        } catch (Exception ex) {
            return String.format(Locale.ITALY, "%.2f €", value);
        }
    }

    private static String cleanText(String raw, int maxLen) {
        if (raw == null) return "";
        String norm = WHITESPACE_RE.matcher(raw).replaceAll(" ").trim();
        if (norm.length() > maxLen) {
            return norm.substring(0, maxLen - 1).trim() + "…";
        }
        return norm;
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

    private static String formatIsoUtc(long ms) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date(ms));
    }

    private static final class CandidateItem {
        final String articleKey;
        final String title;
        final String link;
        final String sourceName;
        final String category;
        final String excerpt;
        final String publishedAt;

        CandidateItem(
            String articleKey,
            String title,
            String link,
            String sourceName,
            String category,
            String excerpt,
            String publishedAt
        ) {
            this.articleKey = articleKey;
            this.title = title;
            this.link = link;
            this.sourceName = sourceName;
            this.category = category;
            this.excerpt = excerpt;
            this.publishedAt = publishedAt;
        }
    }
}
