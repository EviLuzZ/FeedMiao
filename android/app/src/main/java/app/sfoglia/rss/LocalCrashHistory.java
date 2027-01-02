package app.sfoglia.rss;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Bounded, local-only crash diagnostics. No exception messages, paths, or OS trace payloads. */
final class LocalCrashHistory {
    private static final String PREFS = "feedmiao_local_crash_v1";
    private static final long RETENTION_MS = 14L * 24 * 60 * 60 * 1000;
    private static boolean installed;
    private LocalCrashHistory() {}
    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
    static synchronized void install(Context context) {
        if (installed) return;
        Context app = context.getApplicationContext();
        Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        if (previous == null) return;
        String version = "";
        try { version = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName; } catch (Exception ignored) {}
        final String appVersion = version;
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try { record(app, error, appVersion); } catch (Throwable ignored) {
                // A failed local record must never interfere with Android/Crashlytics.
            } finally { previous.uncaughtException(thread, error); }
        });
        installed = true;
    }
    private static boolean safeClass(String name) {
        return name != null && name.matches("(?:app\\.sfoglia\\.rss\\.|android\\.|androidx\\.|com\\.getcapacitor\\.|java\\.|javax\\.|kotlin\\.)[A-Za-z0-9_.$]{1,160}");
    }
    private static boolean safeFrame(String name) {
        return name != null && name.matches("(?:app\\.sfoglia\\.rss\\.|android\\.webkit\\.|com\\.getcapacitor\\.)[A-Za-z0-9_.$]{1,130}");
    }
    private static void record(Context app, Throwable error, String version) throws Exception {
        long now = System.currentTimeMillis();
        JSONObject event = new JSONObject().put("at", now).put("kind", "java_exception");
        if (version != null && version.matches("[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,4}(?:-[a-zA-Z0-9.-]{1,30})?")) event.put("version", version);
        String type = error.getClass().getName();
        if (safeClass(type)) event.put("exception", type);
        JSONArray frames = new JSONArray();
        for (StackTraceElement frame : error.getStackTrace()) {
            if (frames.length() >= 12) break;
            String symbol = frame.getClassName() + "." + frame.getMethodName();
            if (safeFrame(symbol)) frames.put(symbol + ":" + frame.getLineNumber());
        }
        event.put("frames", frames);
        SharedPreferences store = prefs(app);
        JSONArray previous = new JSONArray(store.getString("events", "[]"));
        JSONArray next = new JSONArray().put(event);
        for (int i = 0; i < previous.length() && next.length() < 5; i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old != null && old.optLong("at") >= now - RETENTION_MS && old.optLong("at") > store.getLong("clearedAt", 0)) next.put(old);
        }
        // Commit locally before delegating the fatal exception; no network work.
        store.edit().putString("events", next.toString()).commit();
    }
    static JSONArray read(Context app) {
        SharedPreferences store=prefs(app);
        long cutoff=Math.max(System.currentTimeMillis()-RETENTION_MS,store.getLong("clearedAt",0));
        JSONArray result=new JSONArray();
        try {
            JSONArray old=new JSONArray(store.getString("events","[]"));
            for(int i=0;i<old.length()&&result.length()<5;i++){
                JSONObject event=old.optJSONObject(i);
                if(event!=null&&event.optLong("at")>cutoff)result.put(event);
            }
            // Prune expired records when the diagnostics view is opened.
            store.edit().putString("events",result.toString()).apply();
        } catch(Exception ignored){}
        if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.R)try{
            ActivityManager manager=(ActivityManager)app.getSystemService(Context.ACTIVITY_SERVICE);
            if(manager!=null)for(ApplicationExitInfo info:manager.getHistoricalProcessExitReasons(app.getPackageName(),0,15)){
                if(result.length()>=20)break;
                if(info.getTimestamp()<=cutoff)continue;
                String kind;
                switch(info.getReason()){
                    case ApplicationExitInfo.REASON_CRASH:kind="crash";break;
                    case ApplicationExitInfo.REASON_CRASH_NATIVE:kind="native_crash";break;
                    case ApplicationExitInfo.REASON_ANR:kind="anr";break;
                    case ApplicationExitInfo.REASON_LOW_MEMORY:kind="low_memory";break;
                    default:continue;
                }
                // Never read the OS description, UID, process name, trace or other apps' history.
                result.put(new JSONObject().put("at",info.getTimestamp()).put("kind",kind).put("status",info.getStatus()));
            }
        }catch(Exception ignored){}
        return result;
    }
    static void clear(Context app) {
        // Android owns the historical exit records; hide entries older than this cutoff.
        prefs(app).edit().remove("events").putLong("clearedAt",System.currentTimeMillis()).commit();
    }
}
