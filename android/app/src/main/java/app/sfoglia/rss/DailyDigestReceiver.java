package app.sfoglia.rss;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Compatibility receiver for any digest alarm scheduled by a previous build.
 * The persistent background JobScheduler worker is the single native digest
 * delivery path, sharing its daily deduplication marker with the WebView.
 * Re-arm that worker after reboot or app updates; never fetch from a receiver.
 */
public class DailyDigestReceiver extends BroadcastReceiver {
    static final String ACTION_DAILY_DIGEST = "app.sfoglia.rss.ACTION_DAILY_DIGEST";
    private static final int ALARM_REQUEST_CODE = 8801;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || !ACTION_DAILY_DIGEST.equals(intent.getAction())) return;
        cancelAlarm(context);
        BackgroundCheckJobService.syncJobSchedule(context);
    }

    static void cancelAlarm(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        Intent intent = new Intent(appCtx, DailyDigestReceiver.class).setAction(ACTION_DAILY_DIGEST);
        PendingIntent existing = PendingIntent.getBroadcast(appCtx, ALARM_REQUEST_CODE, intent,
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (existing == null) return;
        AlarmManager manager = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
        if (manager != null) manager.cancel(existing);
        existing.cancel();
    }

    public static class BootReceiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (context == null || intent == null) return;
            String action = intent.getAction();
            if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
                cancelAlarm(context);
                BackgroundCheckJobService.syncJobSchedule(context);
            }
        }
    }
}
