package app.sfoglia.rss;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Schedules and dispatches the daily digest notification while the app is closed,
 * using battery-friendly AlarmManager.setAndAllowWhileIdle (no SCHEDULE_EXACT_ALARM).
 * Only unread articles published within the last 24 hours and not matching muted
 * keywords are included.
 */
public class DailyDigestReceiver extends BroadcastReceiver {
    static final String ACTION_DAILY_DIGEST = "app.sfoglia.rss.ACTION_DAILY_DIGEST";

    private static final int ALARM_REQUEST_CODE = 8801;
    private static final int DIGEST_NOTIF_ID = 8801;
    private static final int MAX_DIGEST_FEEDS = 12;
    private static final int MAX_BODY_CHARS = 270;
    private static final long WINDOW_24H_MS = 24L * 60L * 60L * 1000L;
    private static final long FUTURE_SKEW_MS = 2L * 60L * 60L * 1000L;
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");

    private static final String[] RFC822_FORMATS = new String[] {
        "EEE, dd MMM yyyy HH:mm:ss Z",
        "EEE, d MMM yyyy HH:mm:ss Z",
        "EEE, dd MMM yyyy HH:mm:ss zzz",
        "EEE, d MMM yyyy HH:mm:ss zzz",
        "dd MMM yyyy HH:mm:ss Z",
        "d MMM yyyy HH:mm:ss Z",
        "dd MMM yyyy HH:mm:ss zzz",
        "EEE, dd MMM yyyy HH:mm Z",
    };

    private static final String[] ISO_FORMATS = new String[] {
        "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
        "yyyy-MM-dd'T'HH:mm:ssXXX",
        "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
        "yyyy-MM-dd'T'HH:mm:ss'Z'",
        "yyyy-MM-dd'T'HH:mm:ssZ",
        "yyyy-MM-dd'T'HH:mmXXX",
        "yyyy-MM-dd'T'HH:mm'Z'",
        "yyyy-MM-dd HH:mm:ss",
        "yyyy-MM-dd",
    };

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!ACTION_DAILY_DIGEST.equals(intent.getAction())) return;

        final Context appCtx = context.getApplicationContext();
        final PendingResult pendingResult = goAsync();
        Thread worker = new Thread(() -> {
            try {
                runDigestCheck(appCtx);
            } catch (Exception ignored) {
                // Keep alarm safe and never crash receiver process
            } finally {
                try {
                    pendingResult.finish();
                } catch (Exception ignored) {
                    // Ignore if already finished
                }
            }
        }, "FeedMiaoDigest");
        worker.setDaemon(true);
        worker.start();
    }

    static void syncAlarmFromConfig(Context context, JSONObject config) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        if (config == null) {
            cancelAlarm(appCtx);
            return;
        }
        JSONObject digest = config.optJSONObject("digest");
        if (digest == null || !digest.optBoolean("enabled", false)) {
            cancelAlarm(appCtx);
            return;
        }
        int hour = clampInt(digest.optInt("hour", 8), 0, 23);
        int minute = clampInt(digest.optInt("minute", 30), 0, 59);

        SharedPreferences prefs = appCtx.getSharedPreferences(
            BackgroundCheckJobService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        String todayKey = formatLocalDateKey(System.currentTimeMillis());
        String sentNative = prefs.getString(BackgroundCheckJobService.KEY_LAST_DIGEST_SENT, "");
        String sentCfg = digest.optString("lastSentDate", "");
        boolean alreadySentToday = todayKey.equals(sentNative) || todayKey.equals(sentCfg);

        scheduleNextAlarm(appCtx, hour, minute, alreadySentToday);
    }

    static void syncAlarmFromPrefs(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        try {
            SharedPreferences prefs = appCtx.getSharedPreferences(
                BackgroundCheckJobService.PREFS_NAME,
                Context.MODE_PRIVATE
            );
            JSONObject cfg = new JSONObject(
                prefs.getString(BackgroundCheckJobService.KEY_CONFIG_JSON, "{}")
            );
            syncAlarmFromConfig(appCtx, cfg);
        } catch (Exception ignored) {
            // Ignore malformed config
        }
    }

    static void cancelAlarm(Context context) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext();
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = buildPendingIntent(appCtx, PendingIntent.FLAG_NO_CREATE);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        } catch (Exception ignored) {
            // Ignore cancel errors
        }
    }

    private static void scheduleNextAlarm(
        Context appCtx,
        int hour,
        int minute,
        boolean forceTomorrow
    ) {
        try {
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;

            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, hour);
            cal.set(Calendar.MINUTE, minute);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);

            long nowMs = System.currentTimeMillis();
            if (forceTomorrow || cal.getTimeInMillis() <= nowMs + 60_000L) {
                cal.add(Calendar.DAY_OF_YEAR, 1);
            }

            PendingIntent pi = buildPendingIntent(appCtx, PendingIntent.FLAG_UPDATE_CURRENT);
            if (pi == null) return;

            long triggerMs = cal.getTimeInMillis();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerMs, pi);
            }
        } catch (Exception ignored) {
            // Ignore scheduling errors
        }
    }

    private static PendingIntent buildPendingIntent(Context appCtx, int baseFlags) {
        Intent intent = new Intent(appCtx, DailyDigestReceiver.class);
        intent.setAction(ACTION_DAILY_DIGEST);
        int flags = baseFlags;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(appCtx, ALARM_REQUEST_CODE, intent, flags);
    }

    private static void runDigestCheck(Context appCtx) {
        SharedPreferences prefs = appCtx.getSharedPreferences(
            BackgroundCheckJobService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        JSONObject cfg;
        try {
            cfg = new JSONObject(prefs.getString(BackgroundCheckJobService.KEY_CONFIG_JSON, "{}"));
        } catch (Exception ex) {
            return;
        }

        JSONObject digest = cfg.optJSONObject("digest");
        if (digest == null || !digest.optBoolean("enabled", false)) {
            cancelAlarm(appCtx);
            return;
        }

        int hour = clampInt(digest.optInt("hour", 8), 0, 23);
        int minute = clampInt(digest.optInt("minute", 30), 0, 59);
        int maxItems = clampInt(digest.optInt("maxItems", 5), 3, 10);

        // Always reschedule for the next day so future digests continue reliably.
        scheduleNextAlarm(appCtx, hour, minute, true);

        long nowMs = System.currentTimeMillis();
        String todayKey = formatLocalDateKey(nowMs);
        String sentNative = prefs.getString(BackgroundCheckJobService.KEY_LAST_DIGEST_SENT, "");
        String sentCfg = digest.optString("lastSentDate", "");
        if (todayKey.equals(sentNative) || todayKey.equals(sentCfg)) {
            return;
        }

        JSONArray feeds = cfg.optJSONArray("feeds");
        if (feeds == null || feeds.length() == 0) {
            return;
        }

        Set<String> readKeys = readStringSet(cfg.optJSONArray("readKeys"), 2000);
        List<String> mutedNorm = readNormalizedKeywords(cfg.optJSONArray("mutedKeywords"), 60);

        long cutoffMs = nowMs - WINDOW_24H_MS;
        long maxFutureMs = nowMs + FUTURE_SKEW_MS;

        Set<String> seenKeys = new HashSet<>();
        Set<String> seenLinks = new HashSet<>();
        List<DatedItem> candidates = new ArrayList<>();

        int feedLimit = Math.min(feeds.length(), MAX_DIGEST_FEEDS);
        for (int i = 0; i < feedLimit; i++) {
            JSONObject feed = feeds.optJSONObject(i);
            if (feed == null) continue;
            String url = feed.optString("url", "").trim();
            String feedName = feed.optString("name", "Feed").trim();
            String feedCat = feed.optString("category", "").trim();
            if (!FeedWidgetStore.isSafeHttpUrl(url)) continue;

            JSONObject res = MainActivity.performConditionalFetch(
                url,
                "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
                "",
                ""
            );
            if (!res.optBoolean("ok", false)) continue;
            String xml = res.optString("text", "");
            if (xml.isEmpty()) continue;

            List<BackgroundCheckJobService.CandidateItem> parsed =
                BackgroundCheckJobService.parseRssXml(xml, feedName, feedCat);
            for (BackgroundCheckJobService.CandidateItem art : parsed) {
                if (art == null || art.title == null || art.title.trim().isEmpty()) continue;
                if (readKeys.contains(art.articleKey)) continue;
                if (matchesMutedKeyword(art, mutedNorm)) continue;

                long pubMs = parseFeedDateMs(art.publishedAt);
                if (pubMs <= 0L || pubMs < cutoffMs || pubMs > maxFutureMs) continue;

                String linkKey = art.link != null ? art.link.toLowerCase(Locale.ROOT) : "";
                if (!seenKeys.add(art.articleKey)) continue;
                if (!linkKey.isEmpty() && !seenLinks.add(linkKey)) continue;

                candidates.add(new DatedItem(art, pubMs));
            }
        }

        if (candidates.isEmpty()) {
            return;
        }

        Collections.sort(candidates, new Comparator<DatedItem>() {
            @Override
            public int compare(DatedItem a, DatedItem b) {
                return Long.compare(b.publishedMs, a.publishedMs);
            }
        });

        int pickCount = Math.min(candidates.size(), maxItems);
        List<BackgroundCheckJobService.CandidateItem> picked = new ArrayList<>(pickCount);
        for (int i = 0; i < pickCount; i++) {
            picked.add(candidates.get(i).item);
        }

        String title = pickCount == 1
            ? "Riepilogo giornaliero · 1 nuova notizia"
            : "Riepilogo giornaliero · " + pickCount + " nuove notizie";

        StringBuilder bodyBuilder = new StringBuilder();
        int maxLineLen = pickCount <= 3 ? 82 : (pickCount <= 5 ? 52 : 34);
        for (int i = 0; i < picked.size(); i++) {
            if (i > 0) bodyBuilder.append("\n");
            String line = "• " + truncate(picked.get(i).title, maxLineLen);
            if (bodyBuilder.length() + line.length() > MAX_BODY_CHARS) {
                int remaining = picked.size() - i;
                if (remaining > 0 && bodyBuilder.length() + 18 <= MAX_BODY_CHARS) {
                    bodyBuilder.append("\n+").append(remaining).append(" altre notizie");
                }
                break;
            }
            bodyBuilder.append(line);
        }

        String firstLink = picked.get(0).link != null ? picked.get(0).link : "";
        boolean posted = MainActivity.postWatchFriendlyNotification(
            appCtx,
            DIGEST_NOTIF_ID,
            title,
            bodyBuilder.toString(),
            "Digest giornaliero",
            firstLink,
            false,
            false
        );
        if (posted) {
            prefs.edit()
                .putString(BackgroundCheckJobService.KEY_LAST_DIGEST_SENT, todayKey)
                .apply();
        }
    }

    private static boolean matchesMutedKeyword(
        BackgroundCheckJobService.CandidateItem art,
        List<String> mutedNorm
    ) {
        if (mutedNorm.isEmpty()) return false;
        String haystack = normalizeForMatch(
            (art.title != null ? art.title : "")
                + " "
                + (art.excerpt != null ? art.excerpt : "")
                + " "
                + (art.sourceName != null ? art.sourceName : "")
                + " "
                + (art.category != null ? art.category : "")
        );
        if (haystack.isEmpty()) return false;
        for (String kw : mutedNorm) {
            if (!kw.isEmpty() && haystack.contains(kw)) {
                return true;
            }
        }
        return false;
    }

    private static Set<String> readStringSet(JSONArray arr, int maxItems) {
        Set<String> set = new HashSet<>();
        if (arr == null) return set;
        int limit = Math.min(arr.length(), maxItems);
        for (int i = 0; i < limit; i++) {
            String val = arr.optString(i, "").trim();
            if (!val.isEmpty()) set.add(val);
        }
        return set;
    }

    private static List<String> readNormalizedKeywords(JSONArray arr, int maxItems) {
        List<String> list = new ArrayList<>();
        if (arr == null) return list;
        int limit = Math.min(arr.length(), maxItems);
        for (int i = 0; i < limit; i++) {
            String val = normalizeForMatch(arr.optString(i, ""));
            if (!val.isEmpty()) list.add(val);
        }
        return list;
    }

    private static String normalizeForMatch(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String lower = raw.toLowerCase(Locale.ROOT).trim();
        String nfd = Normalizer.normalize(lower, Normalizer.Form.NFD);
        return COMBINING_MARKS.matcher(nfd).replaceAll("");
    }

    private static String truncate(String raw, int maxLen) {
        if (raw == null) return "";
        String clean = raw.replace('\n', ' ').replace('\r', ' ').trim();
        if (clean.length() <= maxLen) return clean;
        return clean.substring(0, Math.max(1, maxLen - 1)).trim() + "…";
    }

    private static int clampInt(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }

    private static String formatLocalDateKey(long ms) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        return fmt.format(new Date(ms));
    }

    private static long parseFeedDateMs(String raw) {
        if (raw == null) return -1L;
        String text = raw.trim();
        if (text.isEmpty()) return -1L;

        for (String pattern : RFC822_FORMATS) {
            try {
                SimpleDateFormat fmt = new SimpleDateFormat(pattern, Locale.US);
                fmt.setLenient(true);
                Date d = fmt.parse(text);
                if (d != null) return d.getTime();
            } catch (Exception ignored) {
                // Try next pattern
            }
        }

        // Normalize fractional seconds longer than 3 digits for SimpleDateFormat
        String normalizedIso = text.replaceAll("(\\.\\d{3})\\d+", "$1");
        for (String pattern : ISO_FORMATS) {
            try {
                SimpleDateFormat fmt = new SimpleDateFormat(pattern, Locale.US);
                fmt.setLenient(false);
                if (pattern.endsWith("'Z'") || pattern.equals("yyyy-MM-dd HH:mm:ss")) {
                    fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
                }
                Date d = fmt.parse(normalizedIso);
                if (d != null) return d.getTime();
            } catch (Exception ignored) {
                // Try next pattern
            }
        }

        return -1L;
    }

    private static final class DatedItem {
        final BackgroundCheckJobService.CandidateItem item;
        final long publishedMs;

        DatedItem(BackgroundCheckJobService.CandidateItem item, long publishedMs) {
            this.item = item;
            this.publishedMs = publishedMs;
        }
    }

    /**
     * Re-arms the daily digest alarm after reboot, app update, or clock/timezone changes.
     */
    public static class BootReceiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (context == null || intent == null) return;
            String action = intent.getAction();
            if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
                DailyDigestReceiver.syncAlarmFromPrefs(context);
            }
        }
    }
}
