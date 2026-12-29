package app.sfoglia.rss;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import org.json.JSONObject;

/** Bounded background cooldown, persisted separately from verified cache validators. */
final class SourceRetryPolicy {
    private static final long HOUR = 3600000L;
    static String key(String url) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(url.getBytes(StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder(64);
            for (byte b : digest) out.append(String.format(Locale.ROOT, "%02x", b & 255));
            return out.toString();
        } catch (java.security.NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }
    static long delay(int status, int attempts, String header, long now) {
        long base = status == 401 || status == 403 || status == 404 || status == 410 || status == 422 ? 300000L : 60000L;
        long exponential = Math.min(1800000L, base * (1L << Math.min(7, Math.max(0, attempts - 1))));
        long retry = 0L;
        try {
            String h = header.trim();
            if (h.matches("[0-9]+")) retry = Math.min(86400L, Long.parseLong(h)) * 1000L;
            else if (!h.isEmpty()) {
                SimpleDateFormat parser = new SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US);
                parser.setLenient(false);
                Date date = parser.parse(h);
                if (date != null) retry = Math.max(0L, Math.min(24 * HOUR, date.getTime() - now));
            }
        } catch (Exception ignored) {}
        return Math.max(exponential, retry);
    }
    static boolean blocked(JSONObject state, String key, long now) {
        JSONObject entry = state.optJSONObject(key);
        return entry != null && entry.optLong("until") > now;
    }
    static void failure(JSONObject state, String key, int status, String header, long now) {
        JSONObject old = state.optJSONObject(key);
        int attempts = old != null && old.optLong("until") + HOUR > now ? Math.min(8, old.optInt("attempts") + 1) : 1;
        try {
            state.put(key, new JSONObject().put("attempts", attempts).put("until", now + delay(status, attempts, header, now)));
        } catch (Exception ignored) {}
        trim(state, now);
    }
    static void trim(JSONObject state, long now) {
        ArrayList<String> keys = new ArrayList<>();
        Iterator<String> iterator = state.keys();
        while (iterator.hasNext()) keys.add(iterator.next());
        for (String key : keys) {
            JSONObject value = state.optJSONObject(key);
            if (value == null || value.optLong("until") + HOUR <= now) state.remove(key);
        }
        while (state.length() > 100) {
            String oldest = null;
            long time = Long.MAX_VALUE;
            Iterator<String> remaining = state.keys();
            while (remaining.hasNext()) {
                String key = remaining.next();
                JSONObject value = state.optJSONObject(key);
                if (value != null && value.optLong("until") < time) { oldest = key; time = value.optLong("until"); }
            }
            if (oldest == null) break;
            state.remove(oldest);
        }
    }
}
