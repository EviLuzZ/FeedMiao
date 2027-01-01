package app.sfoglia.rss;

import android.annotation.SuppressLint;
import android.app.Dialog;
import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int FETCH_TIMEOUT_MS = 8000;
    private static final int UPDATE_CONNECT_TIMEOUT_MS = 12000;
    private static final int UPDATE_READ_TIMEOUT_MS = 30000;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_AMAZON_RESPONSE_BYTES = 5 * 1024 * 1024;
    private static final long MAX_APK_BYTES = 120L * 1024L * 1024L;
    private static final long MIN_APK_BYTES = 100L * 1024L;
    private static final int MAX_REDIRECTS = 3;
    private static final int MAX_UPDATE_REDIRECTS = 5;
    private final AtomicBoolean updateInProgress = new AtomicBoolean(false);
    private static final Pattern RELEASE_APK_PATH = Pattern.compile("^/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/releases/download/v?[0-9]+\\.[0-9]+\\.[0-9]+/[A-Za-z0-9_.-]+\\.apk$");
    private static final String USER_AGENT =
        "SfogliaRSSReader/1.0 (+https://sfoglia.app; RSS/Atom Feed Fetcher)";
    static final String NOTIFICATION_CHANNEL_ID = "feedmiao_tag_alerts";
    static final String NOTIFICATION_GROUP_KEY = "feedmiao_alerts_group";
    private static final int GROUP_SUMMARY_ID = 4999;
    private static final int REQUEST_POST_NOTIFICATIONS_CODE = 2041;
    private static final Pattern REQ_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{1,64}$");
    private static final Pattern SAFE_APK_NAME_PATTERN = Pattern.compile("^[a-zA-Z0-9._-]{1,80}\\.apk$");
    private static final Pattern CHARSET_PATTERN = Pattern.compile("charset\\s*=\\s*\"?([A-Za-z0-9._-]+)\"?", Pattern.CASE_INSENSITIVE);
    private static final Pattern XML_ENCODING_PATTERN = Pattern.compile("<\\?xml[^>]*encoding=[\"']([A-Za-z0-9._-]+)[\"']", Pattern.CASE_INSENSITIVE);

    private static final Pattern AMAZON_HOST_PATTERN = Pattern.compile(
        "^(?:www\\.|smile\\.|m\\.)?amazon\\.(?:it|com|de|fr|es|co\\.uk|nl|be|se|pl|com\\.br|ca|com\\.mx|co\\.jp|in|com\\.au)$",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMAZON_SHORT_HOST_PATTERN = Pattern.compile(
        "^(?:www\\.)?(?:amzn\\.eu|amzn\\.to|a\\.co)$",
        Pattern.CASE_INSENSITIVE
    );
    private static final String AMAZON_MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private boolean hasJsBarStyle = false;
    private ExecutorService fetchExecutor;
    private final java.util.concurrent.atomic.AtomicBoolean widgetThumbsRunning = new java.util.concurrent.atomic.AtomicBoolean(false);
    private OnBackPressedCallback backPressedCallback;
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private boolean ttsInitializing = false;
    private volatile String activeTtsUtteranceId = null;
    private final List<Runnable> pendingTtsActions = new ArrayList<>();
    private Dialog activeAmazonVerifyDialog = null;
    private volatile String pendingSharedPayloadJson = null;
    private volatile String pendingWidgetActionJson = null;
    static final String ACTION_OPEN_DIGEST = "app.sfoglia.rss.ACTION_OPEN_DIGEST";
    private static final String EXTRA_DIGEST_PAYLOAD = "app.sfoglia.rss.extra.DIGEST_PAYLOAD";
    private static final int MAX_DIGEST_PAYLOAD_LENGTH = 100_000;
    private static final String DIGEST_HISTORY_PREFS = "feedmiao_digest_history";
    private static final String LAST_DIGEST_KEY = "latest";
    private final AtomicReference<String> pendingDigestJson = new AtomicReference<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FeedMiaoServicesPlugin.class);
        registerPlugin(FeedMiaoAdsPlugin.class);
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        fetchExecutor = Executors.newFixedThreadPool(4);
        ensureNotificationChannel();

        boolean isNightMode = isSystemNightMode(getResources().getConfiguration());
        applySystemBarsStyle(String.format(Locale.ROOT, "#%06X", ContextCompat.getColor(this, R.color.splash_background) & 0xFFFFFF), isNightMode);
        // Capacitor 8 SystemBars owns IME and system-bar insets on the decor view.
        // Padding the content view too would subtract the keyboard height twice.

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            // Native canvas remains visible until the web document paints.
            webView.setBackgroundColor(Color.TRANSPARENT);
            WebSettings appSettings = webView.getSettings();
            // The application layout follows the device-width viewport, not manual page magnification.
            // Keep accessibility font scaling, native keyboard insets and all scroll gestures intact.
            appSettings.setSupportZoom(false);
            appSettings.setBuiltInZoomControls(false);
            appSettings.setDisplayZoomControls(false);
            appSettings.setUseWideViewPort(true);
            appSettings.setLoadWithOverviewMode(false);
            appSettings.setAllowFileAccess(false);
            appSettings.setAllowContentAccess(false);
            appSettings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) appSettings.setSafeBrowsingEnabled(true);
            if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) {
                WebView.setWebContentsDebuggingEnabled(false);
            }
            webView.addJavascriptInterface(new SfogliaNativeBridge(), "SfogliaNative");
        }

        captureSharedIntent(getIntent(), false);
        captureWidgetIntent(getIntent(), false);
        captureDigestIntent(getIntent(), false);
        setupBackGestureHandler();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureSharedIntent(intent, true);
        captureWidgetIntent(intent, true);
        captureDigestIntent(intent, true);
    }

    private void captureSharedIntent(Intent intent, boolean dispatchEvent) {
        if (intent == null) return;
        String action = intent.getAction();
        String type = intent.getType();
        if (!Intent.ACTION_SEND.equals(action) || type == null || !type.startsWith("text/")) {
            return;
        }
        String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
        String sharedTitle = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (sharedText == null || sharedText.trim().isEmpty()) {
            return;
        }
        try {
            JSONObject obj = new JSONObject();
            obj.put("text", sharedText.trim().substring(0, Math.min(sharedText.trim().length(), 2000)));
            obj.put("title", sharedTitle != null ? sharedTitle.trim().substring(0, Math.min(sharedTitle.trim().length(), 200)) : "");
            pendingSharedPayloadJson = obj.toString();
            // Clear extras so configuration changes do not re-trigger the modal
            intent.removeExtra(Intent.EXTRA_TEXT);
            intent.removeExtra(Intent.EXTRA_SUBJECT);
            intent.setAction(Intent.ACTION_MAIN);
            if (dispatchEvent && getBridge() != null && getBridge().getWebView() != null) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed() && getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('sfoglia-shared-url'));",
                            null
                        );
                    }
                });
            }
        } catch (Exception ignored) {
            // Ignore malformed share payloads
        }
    }

    private void captureWidgetIntent(Intent intent, boolean dispatchEvent) {
        if (intent == null) return;
        String widgetAction = intent.getStringExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_ACTION);
        if (widgetAction == null || widgetAction.trim().isEmpty()) {
            return;
        }
        try {
            JSONObject obj = new JSONObject();
            obj.put("action", widgetAction.trim());
            String url = intent.getStringExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_URL);
            String title = intent.getStringExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_TITLE);
            String source = intent.getStringExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_SOURCE);
            int widgetId = intent.getIntExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_ID, -1);
            if (url != null && !url.trim().isEmpty()) {
                obj.put("url", url.trim());
            }
            if (title != null && !title.trim().isEmpty()) {
                obj.put("title", title.trim());
            }
            if (source != null && !source.trim().isEmpty()) {
                obj.put("sourceName", source.trim());
            }
            if (widgetId > 0) {
                obj.put("widgetId", widgetId);
            }
            pendingWidgetActionJson = obj.toString();

            intent.removeExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_ACTION);
            intent.removeExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_URL);
            intent.removeExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_TITLE);
            intent.removeExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_SOURCE);
            intent.removeExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_ID);

            if (dispatchEvent && getBridge() != null && getBridge().getWebView() != null) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed() && getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('sfoglia-widget-action'));",
                            null
                        );
                    }
                });
            }
        } catch (Exception ignored) {
            // Ignore malformed widget action payloads
        }
    }

    private void captureDigestIntent(Intent intent, boolean dispatchEvent) {
        if (intent == null || !ACTION_OPEN_DIGEST.equals(intent.getAction())) return;
        try {
            String payload = intent.getStringExtra(EXTRA_DIGEST_PAYLOAD);
            intent.removeExtra(EXTRA_DIGEST_PAYLOAD);
            intent.setAction(Intent.ACTION_MAIN);
            if (payload == null || payload.length() > MAX_DIGEST_PAYLOAD_LENGTH) return;
            JSONObject parsed = new JSONObject(payload);
            if (parsed.optJSONArray("items") == null || parsed.optLong("createdAt", 0) <= 0) return;
            pendingDigestJson.set(payload);
            // The payload remains available if JS is not yet running (cold start).
            if (dispatchEvent && getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('sfoglia-digest-action'));", null);
            }
        } catch (Exception ignored) {
            // Invalid external intent: do not open arbitrary content.
        }
    }

    private void setupBackGestureHandler() {
        backPressedCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    return;
                }
                WebView webView = getBridge().getWebView();
                webView.evaluateJavascript(
                    "(function(){try{return !!(window.__sfogliaHandleBack&&window.__sfogliaHandleBack());}catch(e){return false;}})()",
                    value -> {
                        if (isFinishing() || isDestroyed()) {
                            return;
                        }
                        if (!"true".equals(value)) {
                            runOnUiThread(() -> {
                                if (backPressedCallback != null) {
                                    backPressedCallback.setEnabled(false);
                                }
                                getOnBackPressedDispatcher().onBackPressed();
                            });
                        }
                    }
                );
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backPressedCallback);
    }

    @Override
    public void onResume() {
        super.onResume();
        BackgroundCheckJobService.setForegroundActive(true);
        if (backPressedCallback != null) {
            backPressedCallback.setEnabled(true);
        }
    }

    @Override
    public void onPause() {
        BackgroundCheckJobService.setForegroundActive(false);
        super.onPause();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
            && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "window.dispatchEvent(new Event('feedmiao-memory-pressure'));", null);
        }
    }

    private void ensureNotificationChannel() {
        ensureNotificationChannel(this);
    }

    static void ensureNotificationChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        try {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager == null) return;
            NotificationChannel existing = manager.getNotificationChannel(NOTIFICATION_CHANNEL_ID);
            if (existing != null) return;
            NotificationChannel channel = new NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "Notifiche per argomenti",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Avvisi quando esce un nuovo articolo che corrisponde ai tuoi tag o un ribasso Amazon su FeedMiao.");
            channel.enableVibration(true);
            manager.createNotificationChannel(channel);
        } catch (Exception ignored) {
            // Ignore notification channel setup errors
        }
    }

    private boolean hasNotificationPermission() {
        return hasNotificationPermission(this);
    }

    static boolean hasNotificationPermission(Context context) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED
            ) {
                return false;
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    static boolean isNetworkMetered(Context context) {
        if (context == null) return false;
        try {
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            return cm != null && cm.isActiveNetworkMetered();
        } catch (Exception ex) {
            return false;
        }
    }

    static boolean postWatchFriendlyNotification(
        Context context,
        int notifId,
        String title,
        String body,
        String tagLabel,
        String linkUrl,
        boolean isPromo,
        boolean grouped
    ) {
        return postWatchFriendlyNotification(context, notifId, title, body, tagLabel, linkUrl, isPromo, grouped, null);
    }

    static boolean postDigestNotification(Context context, String title, String body,
            String snapshotJson, boolean scheduled) {
        try {
            // Keep the entire sent item list in the notification's explicit PendingIntent.
            // Legacy callers may provide only the notification summary.
            JSONObject payload;
            if (snapshotJson == null || snapshotJson.isEmpty()) {
                payload = new JSONObject();
                payload.put("createdAt", System.currentTimeMillis());
                payload.put("items", new JSONArray());
                payload.put("summary", body != null ? body.substring(0, Math.min(body.length(), 400)) : "");
            } else {
                if (snapshotJson.length() > MAX_DIGEST_PAYLOAD_LENGTH) return false;
                payload = new JSONObject(snapshotJson);
                JSONArray items = payload.optJSONArray("items");
                if (items == null || items.length() > 10 || payload.optLong("createdAt", 0) <= 0) return false;
            }
            payload.put("scheduled", scheduled);
            boolean sent = postWatchFriendlyNotification(context, scheduled ? 8801 : 8802, title, body,
                "Digest giornaliero", "", false, false, payload.toString());
            if (sent) {
                try {
                    // persist independently of the notification shade / WebView lifetime
                    synchronized (MainActivity.class) {
                        android.content.SharedPreferences prefs = context.getApplicationContext()
                            .getSharedPreferences(DIGEST_HISTORY_PREFS, Context.MODE_PRIVATE);
                        long previous = 0;
                        try { previous = new JSONObject(prefs.getString(LAST_DIGEST_KEY, "{}")).optLong("createdAt", 0); }
                        catch (Exception ignored) {}
                        if (payload.optLong("createdAt", 0) >= previous) {
                            prefs.edit().putString(LAST_DIGEST_KEY, payload.toString()).commit();
                        }
                    }
                } catch (Exception ignored) {}
            }
            return sent;
        } catch (Exception ignored) {
            return false;
        }
    }

    // Persist the actual delivered article URL independently of the rotating feed seen cache.
    static String articleAlertKey(String link) {
        if (!FeedWidgetStore.isSafeHttpUrl(link)) return "";
        try {
            Uri url=Uri.parse(link.trim());
            String host=url.getHost().toLowerCase(Locale.ROOT);
            String path=url.getEncodedPath();
            if(path==null||path.isEmpty())path="/";
            if(path.length()>1)path=path.replaceAll("/+$","");
            String key=host+(url.getPort()<0?"":":"+url.getPort())+path;
            List<String> names=new ArrayList<>(url.getQueryParameterNames());
            Collections.sort(names);
            Uri.Builder query=new Uri.Builder();
            for(String name:names){
                String lower=name.toLowerCase(Locale.ROOT);
                if(lower.startsWith("utm_")||lower.equals("fbclid")||lower.equals("gclid")||lower.equals("igshid"))continue;
                for(String value:url.getQueryParameters(name))query.appendQueryParameter(name,value);
            }
            String q=query.build().getEncodedQuery();
            if(q!=null&&!q.isEmpty())key+="?"+q;
            byte[] hash=MessageDigest.getInstance("SHA-256").digest(key.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder out=new StringBuilder();for(byte b:hash)out.append(String.format(Locale.ROOT,"%02x",b&255));
            return out.toString();
        }catch(Exception e){return "";}
    }

    private static synchronized boolean postWatchFriendlyNotification(
        Context context,
        int notifId,
        String title,
        String body,
        String tagLabel,
        String linkUrl,
        boolean isPromo,
        boolean grouped,
        String digestPayload
    ) {
        if (!hasNotificationPermission(context)) {
            return false;
        }
        String safeTitle = (title != null && !title.trim().isEmpty())
            ? title.trim().substring(0, Math.min(title.trim().length(), 140))
            : "FeedMiao";
        String safeBody = (body != null && !body.trim().isEmpty())
            ? body.trim().substring(0, Math.min(body.trim().length(), 280))
            : "Nuovo articolo per i tuoi tag.";

        android.content.SharedPreferences delivered=null;
        String deliveredKey="";
        try {
            Context appCtx = context.getApplicationContext();
            if(!isPromo&&digestPayload==null){
                deliveredKey=articleAlertKey(linkUrl);
                if(!deliveredKey.isEmpty()){
                    delivered=appCtx.getSharedPreferences("feedmiao_delivered_article_alerts",Context.MODE_PRIVATE);
                    if(delivered.getBoolean(deliveredKey,false))return false;
                }
            }
            ensureNotificationChannel(appCtx);
            int safeId = Math.abs(notifId);
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

            Intent openIntent = new Intent(appCtx, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (digestPayload != null) {
                openIntent.setAction(ACTION_OPEN_DIGEST);
                openIntent.putExtra(EXTRA_DIGEST_PAYLOAD, digestPayload);
            } else if(!isPromo&&FeedWidgetStore.isSafeHttpUrl(linkUrl)){
                openIntent.setAction("app.sfoglia.rss.OPEN_NOTIFICATION_ARTICLE");
                openIntent.setData(Uri.parse(linkUrl.trim()));
                openIntent.putExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_ACTION,"open_article");
                openIntent.putExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_URL,linkUrl.trim());
                openIntent.putExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_TITLE,safeBody);
                openIntent.putExtra(FeedWidgetProvider.EXTRA_MAIN_WIDGET_SOURCE,safeTitle);
            }
            PendingIntent contentPending = PendingIntent.getActivity(
                appCtx,
                safeId + 3000,
                openIntent,
                pendingFlags
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(
                appCtx,
                NOTIFICATION_CHANNEL_ID
            )
                .setSmallIcon(R.drawable.ic_stat_notification)
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setCategory(isPromo ? NotificationCompat.CATEGORY_PROMO : NotificationCompat.CATEGORY_RECOMMENDATION)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(contentPending);

            if (grouped) {
                builder.setGroup(NOTIFICATION_GROUP_KEY);
            }

            if (tagLabel != null && !tagLabel.trim().isEmpty()) {
                builder.setSubText(tagLabel.trim().substring(0, Math.min(tagLabel.trim().length(), 32)));
            }

            // Explicit action also exposes the same destination on expanded notifications.
            if (digestPayload != null) {
                builder.addAction(R.drawable.ic_stat_notification, "Apri riepilogo", contentPending);
            }

            // Quick action button visible on phone shade & Samsung Galaxy Watch 7 (Wear OS)
            if (FeedWidgetStore.isSafeHttpUrl(linkUrl)) {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(linkUrl.trim()));
                viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                PendingIntent openLinkPending = PendingIntent.getActivity(
                    appCtx,
                    safeId + 70000,
                    viewIntent,
                    pendingFlags
                );
                builder.addAction(
                    R.drawable.ic_stat_notification,
                    isPromo ? "Apri offerta" : "Apri articolo",
                    isPromo ? openLinkPending : contentPending
                );
            }

            if(delivered!=null&&!delivered.edit().putBoolean(deliveredKey,true).commit())return false;
            NotificationManagerCompat.from(appCtx).notify(safeId, builder.build());
            return true;
        } catch (Exception ex) {
            if(delivered!=null)delivered.edit().remove(deliveredKey).apply();
            return false;
        }
    }

    static void postGroupSummaryNotification(Context context, String summaryText) {
        if (!hasNotificationPermission(context)) return;
        try {
            Context appCtx = context.getApplicationContext();
            ensureNotificationChannel(appCtx);
            Intent openIntent = new Intent(appCtx, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent contentPending = PendingIntent.getActivity(
                appCtx,
                GROUP_SUMMARY_ID,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            NotificationCompat.Builder summary = new NotificationCompat.Builder(
                appCtx,
                NOTIFICATION_CHANNEL_ID
            )
                .setSmallIcon(R.drawable.ic_stat_notification)
                .setContentTitle("FeedMiao")
                .setContentText(summaryText)
                .setGroup(NOTIFICATION_GROUP_KEY)
                .setGroupSummary(true)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(contentPending);
            NotificationManagerCompat.from(appCtx).notify(GROUP_SUMMARY_ID, summary.build());
        } catch (Exception ignored) {
            // Ignore summary notification errors
        }
    }

    @Override
    public void onDestroy() {
        BackgroundCheckJobService.setForegroundActive(false);
        dismissAmazonVerifyDialog();
        shutdownTextToSpeech();
        if (fetchExecutor != null) {
            fetchExecutor.shutdownNow();
            fetchExecutor = null;
        }
        super.onDestroy();
    }

    private static boolean isAllowedAmazonHost(String host) {
        if (host == null || host.isEmpty()) {
            return false;
        }
        String lower = host.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".")) {
            lower = lower.substring(0, lower.length() - 1);
        }
        return AMAZON_HOST_PATTERN.matcher(lower).matches()
            || AMAZON_SHORT_HOST_PATTERN.matcher(lower).matches();
    }

    private void dismissAmazonVerifyDialog() {
        runOnUiThread(() -> {
            if (activeAmazonVerifyDialog != null) {
                try {
                    if (activeAmazonVerifyDialog.isShowing()) {
                        activeAmazonVerifyDialog.dismiss();
                    }
                } catch (Exception ignored) {
                    // Ignore dismiss error
                }
                activeAmazonVerifyDialog = null;
            }
        });
    }

    private boolean launchExternalAmazonBrowser(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            return false;
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (
                scheme == null ||
                (!scheme.equalsIgnoreCase("https") && !scheme.equalsIgnoreCase("http")) ||
                !isAllowedAmazonHost(host)
            ) {
                return false;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uri.toString()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    startActivity(intent);
                }
            });
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    private void deliverAmazonVerifyResult(String reqId, JSONObject payload) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        String quotedId = JSONObject.quote(reqId);
        String quotedPayload = JSONObject.quote(payload.toString())
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029");
        String js = "window.__sfogliaAmazonVerifyCallback && window.__sfogliaAmazonVerifyCallback("
            + quotedId + ", " + quotedPayload + ");";
        runOnUiThread(() -> {
            if (!isFinishing() && !isDestroyed() && getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showAmazonVerificationDialog(String reqId, String rawUrl) {
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            if (rawUrl == null || rawUrl.trim().isEmpty()) {
                JSONObject err = new JSONObject();
                try {
                    err.put("ok", false);
                    err.put("error", "Indirizzo Amazon non valido.");
                } catch (Exception ignored) {
                    // Ignore
                }
                deliverAmazonVerifyResult(reqId, err);
                return;
            }
            String safeUrl;
            try {
                URI uri = URI.create(rawUrl.trim());
                String scheme = uri.getScheme();
                if (
                    scheme == null ||
                    !scheme.equalsIgnoreCase("https") || uri.getRawUserInfo() != null ||
                    (uri.getPort() != -1 && uri.getPort() != 443) ||
                    !isAllowedAmazonHost(uri.getHost())
                ) {
                    JSONObject err = new JSONObject();
                    err.put("ok", false);
                    err.put("error", "Indirizzo Amazon non valido.");
                    deliverAmazonVerifyResult(reqId, err);
                    return;
                }
                safeUrl = uri.toString();
            } catch (Exception ex) {
                JSONObject err = new JSONObject();
                try {
                    err.put("ok", false);
                    err.put("error", "Indirizzo Amazon non valido.");
                } catch (Exception ignored) {
                    // Ignore
                }
                deliverAmazonVerifyResult(reqId, err);
                return;
            }

            if (activeAmazonVerifyDialog != null && activeAmazonVerifyDialog.isShowing()) {
                try {
                    activeAmazonVerifyDialog.dismiss();
                } catch (Exception ignored) {
                    // Ignore
                }
                activeAmazonVerifyDialog = null;
            }

            final boolean[] resolved = { false };
            final Dialog dialog = new Dialog(MainActivity.this, android.R.style.Theme_DeviceDefault_Light_NoActionBar);
            activeAmazonVerifyDialog = dialog;

            LinearLayout root = new LinearLayout(MainActivity.this);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(Color.WHITE);

            LinearLayout topBar = new LinearLayout(MainActivity.this);
            topBar.setOrientation(LinearLayout.HORIZONTAL);
            topBar.setGravity(Gravity.CENTER_VERTICAL);
            topBar.setBackgroundColor(Color.parseColor("#3B1F6E"));
            int padH = (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 12, getResources().getDisplayMetrics());
            int padV = (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 10, getResources().getDisplayMetrics());
            topBar.setPadding(padH, padV, padH, padV);

            TextView titleView = new TextView(MainActivity.this);
            titleView.setText("Verifica Amazon");
            titleView.setTextColor(Color.WHITE);
            titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            titleView.setTypeface(titleView.getTypeface(), Typeface.BOLD);
            LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            topBar.addView(titleView, titleLp);

            final String[] currentLoadedUrl = { safeUrl };

            Button extBtn = new Button(MainActivity.this);
            extBtn.setText("Browser");
            extBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            extBtn.setAllCaps(false);
            extBtn.setTextColor(Color.WHITE);
            extBtn.setBackgroundColor(Color.TRANSPARENT);
            topBar.addView(extBtn);

            Button closeBtn = new Button(MainActivity.this);
            closeBtn.setText("Chiudi");
            closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            closeBtn.setAllCaps(false);
            closeBtn.setTextColor(Color.WHITE);
            closeBtn.setBackgroundColor(Color.TRANSPARENT);
            topBar.addView(closeBtn);

            ProgressBar progress = new ProgressBar(MainActivity.this, null, android.R.attr.progressBarStyleHorizontal);
            progress.setIndeterminate(true);
            LinearLayout.LayoutParams progLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 3, getResources().getDisplayMetrics())
            );

            final WebView webView = new WebView(MainActivity.this);
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) settings.setSafeBrowsingEnabled(true);
            settings.setUserAgentString(AMAZON_MOBILE_UA);
            CookieManager.getInstance().setAcceptCookie(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
            }

            final Runnable finishExternal = () -> {
                if (resolved[0]) return;
                resolved[0] = true;
                String target = currentLoadedUrl[0];
                try {
                    dialog.dismiss();
                } catch (Exception ignored) {
                    // Ignore
                }
                activeAmazonVerifyDialog = null;
                boolean opened = launchExternalAmazonBrowser(target);
                JSONObject res = new JSONObject();
                try {
                    res.put("ok", false);
                    res.put("openedExternal", opened);
                    res.put("url", target);
                } catch (Exception ignored) {
                    // Ignore
                }
                deliverAmazonVerifyResult(reqId, res);
            };

            extBtn.setOnClickListener(v -> finishExternal.run());
            closeBtn.setOnClickListener(v -> {
                if (resolved[0]) return;
                resolved[0] = true;
                try {
                    dialog.dismiss();
                } catch (Exception ignored) {
                    // Ignore
                }
                activeAmazonVerifyDialog = null;
                JSONObject res = new JSONObject();
                try {
                    res.put("ok", false);
                    res.put("cancelled", true);
                } catch (Exception ignored) {
                    // Ignore
                }
                deliverAmazonVerifyResult(reqId, res);
            });

            dialog.setOnCancelListener(d -> {
                if (resolved[0]) return;
                resolved[0] = true;
                activeAmazonVerifyDialog = null;
                JSONObject res = new JSONObject();
                try {
                    res.put("ok", false);
                    res.put("cancelled", true);
                } catch (Exception ignored) {
                    // Ignore
                }
                deliverAmazonVerifyResult(reqId, res);
            });

            final boolean[] dialogClosed = { false };
            final Runnable[] pollHolder = new Runnable[1];
            final int[] waitChecks = { 0 };
            final String[] lastWaitUrl = { "" };
            final int maxWaitChecks = 15;

            dialog.setOnDismissListener(d -> {
                dialogClosed[0] = true;
                if (pollHolder[0] != null) {
                    webView.removeCallbacks(pollHolder[0]);
                }
                try {
                    webView.stopLoading();
                    webView.destroy();
                } catch (Exception ignored) {
                    // Ignore
                }
            });

            webView.setWebViewClient(new WebViewClient() {
                @SuppressWarnings("deprecation")
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    if (url == null || url.trim().isEmpty()) return true;
                    try {
                        Uri target = Uri.parse(url);
                        String scheme = target.getScheme();
                        if (
                            scheme != null &&
                            scheme.equalsIgnoreCase("https") &&
                            target.getUserInfo() == null &&
                            (target.getPort() == -1 || target.getPort() == 443) &&
                            isAllowedAmazonHost(target.getHost())
                        ) {
                            return false;
                        }
                    } catch (Exception ignored) {
                        // Block malformed URLs inside verification dialog
                    }
                    return true;
                }

                @Override
                public void onPageFinished(WebView view, String loadedUrl) {
                    if (resolved[0] || dialogClosed[0] || loadedUrl == null) return;
                    Uri loaded = Uri.parse(loadedUrl);
                    if (!"https".equalsIgnoreCase(loaded.getScheme()) || loaded.getUserInfo() != null ||
                        (loaded.getPort() != -1 && loaded.getPort() != 443) || !isAllowedAmazonHost(loaded.getHost())) {
                        view.stopLoading();
                        resolved[0] = true;
                        dialog.dismiss();
                        activeAmazonVerifyDialog = null;
                        JSONObject blocked = new JSONObject();
                        try {
                            blocked.put("ok", false);
                            blocked.put("error", "Pagina di verifica Amazon non consentita.");
                        } catch (Exception ignored) {}
                        deliverAmazonVerifyResult(reqId, blocked);
                        return;
                    }
                    progress.setVisibility(View.GONE);
                    currentLoadedUrl[0] = loadedUrl;
                    try {
                        CookieManager.getInstance().flush();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                    if (!loadedUrl.equals(lastWaitUrl[0])) {
                        lastWaitUrl[0] = loadedUrl;
                        waitChecks[0] = 0;
                    }
                    if (pollHolder[0] != null) {
                        view.removeCallbacks(pollHolder[0]);
                    }
                    final String probeJs =
                        "(function(){try{" +
                        "var lh=(document.body?document.body.textContent:'').slice(0,60000).toLowerCase();" +
                        "var hasCaptcha=!!document.querySelector('form[action*=\"validateCaptcha\"],img[src*=\"captcha\"]')||lh.indexOf('digita i caratteri')>=0||lh.indexOf('type the characters')>=0;" +
                        "if(hasCaptcha){return JSON.stringify({state:'captcha'});}" +
                        "var hasProduct=!!(document.querySelector('#productTitle, #title, #titleSection, #corePriceDisplay_desktop_feature_div, #corePriceDisplay_mobile_feature_div, #corePrice_mobile_feature_div'));" +
                        "if(!hasProduct){return JSON.stringify({state:'other'});}" +
                        "var BAD_RE=/carousel|sponsored|sp_detail|similarities|sims[-_]|recommend|also[-_]?(?:bought|viewed|consider)|comparison|compare|fbt|bundle|accessory|accessories|upsell|cross[-_]?sell|warranty|protection|insurance|trade[-_]?in|installment|financing|credit[-_]?card|reviews?|qna|dp[-_]ads|ape_detail/i;" +
                        "var BAD_CLOSEST='.basisPrice,.a-text-price,.a-text-strike,s,del,strike,[data-a-strike=\"true\"],.pricePerUnit,.a-price-unit,.basisPriceLegalMessage,#basisPriceLegalMessage,.apex-savings-percentage,.savingsPercentage,.a-price-savings,.savingPriceOverride,#installmentCalculator_feature_div,#payLater_feature_div,#creditCardUpsell_feature_div,#promotionalPrice_feature_div,#dynamic-aod-ingress-box,#olp_feature_div,#moreBuyingChoices_feature_div,#tmmSwatches,#twister,.swatchElement,.a-button-group,#snsAccordionRow,#usedAccordionRow,#buyBackAccordionRow,#tradeInAccordionRow,#installmentAccordionRow,#sp_detail,#sp_detail2,#sims-consolidated-1_feature_div,#sims-consolidated-2_feature_div,#sims-fbt,#aplus,#aplus_feature_div,#HLCXComparisonWidget_feature_div,#comparison_widget,#recommendations,#rhf,.a-carousel-container,.a-carousel,[data-component-type*=\"carousel\"],#nav-belt,#navbar,header,footer';" +
                        "var UNIT_RE=/(\\/\\s*(?:kg|g|gr|hg|mg|l|lt|ml|cl|m|cm|mm|mq|m2|m\\u00b2|unit\\u00e0|unita|unit|pz|pezzo|pezzi|ct|count|oz|lb|fl\\.?\\s*oz|conf|capsule|capsula|compresse|compressa|dosi|dose|fogli|foglio|lavaggi|lavaggio|rotoli|rotolo|buste|busta|paia|paio|set|kit|pack|ea|each)\\b|\\b(?:al|per)\\s+(?:kg|chilo|litro|metro|pezzo|unit\\u00e0|unita|dose|capsula|lavaggio|foglio|100\\s*(?:g|ml|gr|cl|pz))\\b)/i;" +
                        "var MONTHLY_RE=/(?:\\/\\s*(?:mese|mesi|month|mo)\\b|\\bal\\s+mese\\b|\\bper\\s+mese\\b|\\bmensil[ei]\\b|\\brate?\\b|\\bin\\s+\\d+\\s*(?:rate|mesi|pagamenti)\\b|\\b\\d+\\s*x\\s*[\\d.,]+|\\bpaga\\s+in\\s+\\d+\\b|\\btaeg\\b|\\btan\\b|\\bklarna\\b|\\bcofidis\\b|\\bpagodil\\b|\\bmonthly\\b|\\bper\\s+month\\b|\\binstallments?\\b|\\bapr\\b|\\binterest\\b|\\bmensualit)/i;" +
                        "var RANGE_RE=/[\\d.,]+\\s*[\\u20ac$\\u00a3]?\\s*[\\u2013\\u2014-]\\s*[\\u20ac$\\u00a3]?\\s*\\d+[.,]\\d{2}/;" +
                        "var CUR_RE=/(\\u20ac|\\bEUR\\b|\\$|\\u00a3|\\bGBP\\b|\\bUSD\\b|\\bCHF\\b|\\bkr\\b|z\\u0142)/i;" +
                        "var BAD_LABEL_RE=/(?:risparmi|sconto|you\\s+save|\\blist\\s+price\\b|\\brrp\\b|\\bwas:\\b|prezzo\\s+(?:consigliato|di\\s+listino|mediano|precedente|pi\\u00f9\\s+basso))/i;" +
                        "function parseNum(raw){if(!raw)return null;var c=String(raw).replace(/\\u00a0/g,' ').replace(/[^\\d.,]/g,'').trim();if(!c)return null;var n=c,lc=c.lastIndexOf(','),ld=c.lastIndexOf('.');if(lc>-1&&ld>-1){n=lc>ld?c.replace(/\\./g,'').replace(',','.'):c.replace(/,/g,'');}else if(lc>-1){var ac=c.slice(lc+1);n=(ac.length===2||ac.length===1)?c.replace(',','.'):c.replace(/,/g,'');}else if(ld>-1){var ad=c.slice(ld+1);if(ad.length===3&&c.length>=5)n=c.replace(/\\./g,'');}var v=parseFloat(n);return (isFinite(v)&&v>0&&v<=250000)?v:null;}" +
                        "function isHiddenOrStrike(el){var cur=el;var steps=0;while(cur&&cur!==document.body&&steps<10){steps++;if(cur.classList&&cur.classList.contains('aok-hidden'))return true;var cs=window.getComputedStyle?window.getComputedStyle(cur):null;if(cs){if(cs.display==='none'||cs.visibility==='hidden'||cs.opacity==='0')return true;var td=(cs.textDecorationLine||cs.textDecoration||'').toLowerCase();if(td.indexOf('line-through')>=0)return true;}cur=cur.parentElement;}return false;}" +
                        "function hasBadAncestor(el){if(el.closest&&el.closest(BAD_CLOSEST))return true;var cur=el;while(cur&&cur!==document.body&&cur!==document.documentElement){var id=cur.id||'';var cls=typeof cur.className==='string'?cur.className:'';if((id&&BAD_RE.test(id))||(cls&&BAD_RE.test(cls)))return true;if(id==='ppd'||id==='dp'||id==='dp-container'||id==='centerCol'||id==='buybox'||id==='mobile_qualifiedBuyBox'||id==='qualifiedBuyBox'||id==='corePriceDisplay_mobile_feature_div'||id==='corePriceDisplay_desktop_feature_div'||id==='corePrice_mobile_feature_div'||id==='corePrice_feature_div')break;cur=cur.parentElement;}return false;}" +
                        "function readCandidate(el){" +
                        "var txt='';" +
                        "var off=el.querySelector?el.querySelector('.a-offscreen'):null;" +
                        "if(off&&off.textContent){txt=off.textContent.replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();}" +
                        "if(!txt||!parseNum(txt)){" +
                        "var wEl=el.querySelector?el.querySelector('.a-price-whole'):null;" +
                        "if(wEl){var w=(wEl.textContent||'').replace(/[^\\d]/g,'');" +
                        "var fEl=el.querySelector('.a-price-fraction');" +
                        "var f=fEl?(fEl.textContent||'').replace(/[^\\d]/g,''):'';" +
                        "var sEl=el.querySelector('.a-price-symbol');" +
                        "var sym=sEl?(sEl.textContent||'').trim():'';" +
                        "if(w){txt=(sym?sym+' ':'')+w+(f?','+f.slice(0,2):',00');}}" +
                        "}" +
                        "if(!txt&&el.textContent){txt=el.textContent.replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();}" +
                        "if(!txt||txt.length>40)return null;" +
                        "if(!CUR_RE.test(txt))return null;" +
                        "if(RANGE_RE.test(txt)||UNIT_RE.test(txt)||MONTHLY_RE.test(txt)||BAD_LABEL_RE.test(txt))return null;" +
                        "var own=(el.textContent||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();" +
                        "if(own.length<=90&&(RANGE_RE.test(own)||UNIT_RE.test(own)||MONTHLY_RE.test(own)||BAD_LABEL_RE.test(own)))return null;" +
                        "var nextTxt='';if(el.nextSibling&&el.nextSibling.textContent){nextTxt=el.nextSibling.textContent.replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim().slice(0,28);}" +
                        "if(nextTxt&&(UNIT_RE.test(nextTxt)||MONTHLY_RE.test(nextTxt)))return null;" +
                        "var p=el.parentElement;" +
                        "if(p&&p!==document.body&&(!p.id||p.id.indexOf('corePrice')<0)){" +
                        "var pPrices=p.querySelectorAll?p.querySelectorAll('.a-price').length:0;" +
                        "var pTxt=(p.textContent||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();" +
                        "if(pPrices<=1&&pTxt.length<=120&&(UNIT_RE.test(pTxt)||MONTHLY_RE.test(pTxt)))return null;" +
                        "}" +
                        "var num=parseNum(txt);" +
                        "if(num===null)return null;" +
                        "return txt;" +
                        "}" +
                        "var SELS=[" +
                        "'#corePriceDisplay_mobile_feature_div .priceToPay'," +
                        "'#corePriceDisplay_desktop_feature_div .priceToPay'," +
                        "'#corePrice_mobile_feature_div .priceToPay'," +
                        "'#corePrice_feature_div .priceToPay'," +
                        "'#apex_offerDisplay_mobile .priceToPay'," +
                        "'#apex_offerDisplay_desktop .priceToPay'," +
                        "'#mobile_qualifiedBuyBox .priceToPay'," +
                        "'#qualifiedBuyBox .priceToPay'," +
                        "'#newAccordionRow_0 .priceToPay'," +
                        "'#corePriceDisplay_mobile_feature_div .reinventPricePriceToPayMargin'," +
                        "'#corePriceDisplay_desktop_feature_div .reinventPricePriceToPayMargin'," +
                        "'#corePriceDisplay_mobile_feature_div .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#corePrice_mobile_feature_div .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#corePrice_feature_div .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#apex_offerDisplay_mobile .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#apex_offerDisplay_desktop .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#priceblock_dealprice'," +
                        "'#priceblock_ourprice'," +
                        "'#priceblock_saleprice'," +
                        "'#price_inside_buybox'," +
                        "'#newBuyBoxPrice'," +
                        "'#tp_price_block_total_price_ww .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#mobile_qualifiedBuyBox .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'#newAccordionRow_0 .a-price:not(.a-text-price):not(.pricePerUnit)'," +
                        "'.reinventPricePriceToPayMargin'" +
                        "];" +
                        "var matchedPrice=null;" +
                        "for(var i=0;i<SELS.length&&!matchedPrice;i++){" +
                        "var nodes=document.querySelectorAll(SELS[i]);" +
                        "for(var j=0;j<nodes.length;j++){" +
                        "var node=nodes[j];" +
                        "if(hasBadAncestor(node)||isHiddenOrStrike(node))continue;" +
                        "var cand=readCandidate(node);" +
                        "if(cand){matchedPrice=cand;break;}" +
                        "}" +
                        "}" +
                        "if(matchedPrice){" +
                        "function escHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;');}" +
                        "function cleanText(s){return String(s||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();}" +
                        "function isGoodImg(u){if(!u||typeof u!=='string')return false;u=u.trim();if(!/^https?:\\/\\//i.test(u))return false;if(u.indexOf('data:')===0||u.indexOf('transparent-pixel')>=0||u.indexOf('grey-pixel')>=0)return false;return true;}" +
                        "var tEl=document.querySelector('#productTitle')||document.querySelector('#title')||document.querySelector('#titleSection h1')||document.querySelector('#titleSection');" +
                        "var matchedTitle=tEl?cleanText(tEl.textContent):'';" +
                        "if(!matchedTitle){var ogT=document.querySelector('meta[property=\"og:title\"]');matchedTitle=ogT?cleanText(ogT.getAttribute('content')):cleanText(document.title);}" +
                        "matchedTitle=matchedTitle.replace(/\\s*[:|-]\\s*Amazon\\.\\S+.*$/i,'').slice(0,260);" +
                        "var matchedImg='';" +
                        "var imgSels=['#landingImage','#imgBlkFront','#ebooksImgBlkFront','#main-image','#imgTagWrapperId img','#image-block-row img','.imgTagWrapper img'];" +
                        "for(var k=0;k<imgSels.length&&!matchedImg;k++){" +
                        "var ie=document.querySelector(imgSels[k]);if(!ie)continue;" +
                        "var hi=ie.getAttribute('data-old-hires')||ie.getAttribute('data-zoom-hires')||'';" +
                        "if(isGoodImg(hi)){matchedImg=hi.trim();break;}" +
                        "var dj=ie.getAttribute('data-a-dynamic-image')||'';" +
                        "if(dj){try{var dp=JSON.parse(dj);var best='',bw=-1;for(var key in dp){if(isGoodImg(key)){var wv=(dp[key]&&dp[key][0])||0;if(wv>bw){bw=wv;best=key;}}}if(best){matchedImg=best;break;}}catch(e){}}" +
                        "var sr=ie.getAttribute('src')||'';" +
                        "if(isGoodImg(sr)){matchedImg=sr.trim();break;}" +
                        "}" +
                        "if(!matchedImg){var mSels=['meta[property=\"og:image:secure_url\"]','meta[property=\"og:image\"]','meta[name=\"twitter:image\"]'];for(var mk=0;mk<mSels.length&&!matchedImg;mk++){var me=document.querySelector(mSels[mk]);var mc=me?me.getAttribute('content'):'';if(isGoodImg(mc)){matchedImg=mc.trim();break;}}}" +
                        "if(!matchedImg){var sm=h.match(/\"(?:hiRes|large|mainUrl)\"\\s*:\\s*\"(https:\\/\\/(?:m\\.media-amazon\\.com|images-[a-z]+\\.ssl-images-amazon\\.com)\\/images\\/I\\/[^\"\\\\]+)\"/i);if(sm&&isGoodImg(sm[1])){matchedImg=sm[1];}}" +
                        "var matchedNum=parseNum(matchedPrice);" +
                        "var matchedList='';" +
                        "var lSels=['#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen','#corePriceDisplay_mobile_feature_div .basisPrice .a-offscreen','#corePrice_mobile_feature_div .basisPrice .a-offscreen','#corePriceDisplay_desktop_feature_div .a-text-price .a-offscreen','#corePriceDisplay_mobile_feature_div .a-text-price .a-offscreen'];" +
                        "for(var li=0;li<lSels.length&&!matchedList;li++){var lNodes=document.querySelectorAll(lSels[li]);for(var lj=0;lj<lNodes.length;lj++){var ln=lNodes[lj];if(ln.closest&&ln.closest('#sp_detail,#sp_detail2,#sims-fbt,.a-carousel-container,.a-carousel,#recommendations,#rhf'))continue;var lt=cleanText(ln.textContent);var lv=parseNum(lt);if(lv!==null&&matchedNum!==null&&lv>matchedNum&&CUR_RE.test(lt)){matchedList=lt;break;}}}" +
                        "var avEl=document.querySelector('#availability');" +
                        "var matchedAvail=avEl?cleanText(avEl.textContent).slice(0,200):'';" +
                        "var headMeta='<meta charset=\"utf-8\">'+(matchedTitle?'<meta property=\"og:title\" content=\"'+escHtml(matchedTitle)+'\">':'')+(matchedImg?'<meta property=\"og:image\" content=\"'+escHtml(matchedImg)+'\">':'');" +
                        "var bodyParts='';" +
                        "if(matchedTitle){bodyParts+='<span id=\"productTitle\">'+escHtml(matchedTitle)+'</span>';}" +
                        "if(matchedImg){bodyParts+='<img id=\"landingImage\" data-old-hires=\"'+escHtml(matchedImg)+'\" src=\"'+escHtml(matchedImg)+'\">';}" +
                        "bodyParts+='<div id=\"corePriceDisplay_desktop_feature_div\" data-fm-verified=\"1\"><span class=\"priceToPay\"><span class=\"a-offscreen\">'+escHtml(matchedPrice)+'</span></span>'+(matchedList?'<span class=\"basisPrice\"><span class=\"a-offscreen\">'+escHtml(matchedList)+'</span></span>':'')+'</div>';" +
                        "if(matchedAvail){bodyParts+='<div id=\"availability\">'+escHtml(matchedAvail)+'</div>';}" +
                        "var compactHtml='<!DOCTYPE html><html><head>'+headMeta+'</head><body>'+bodyParts+'</body></html>';" +
                        // Missing title/image are handled by the product parser; never return the entire page.
                        "return JSON.stringify({state:'solved',html:compactHtml});" +
                        "}" +
                        "return JSON.stringify({state:'other'});" +
                        "}catch(e){return JSON.stringify({state:'error'});}})()";
                    pollHolder[0] = () -> {
                        if (resolved[0] || dialogClosed[0] || isFinishing() || isDestroyed() || !dialog.isShowing()) {
                            return;
                        }
                        if (!loadedUrl.equals(view.getUrl())) return;
                        view.evaluateJavascript(probeJs, raw -> {
                            if (resolved[0] || dialogClosed[0] || raw == null || !loadedUrl.equals(view.getUrl())) return;
                            try {
                                String decoded = new JSONObject("{\"v\":" + raw + "}").getString("v");
                                JSONObject stateObj = new JSONObject(decoded);
                                String state = stateObj.optString("state", "other");
                                if ("solved".equals(state)) {
                                    resolved[0] = true;
                                    if (pollHolder[0] != null) {
                                        view.removeCallbacks(pollHolder[0]);
                                    }
                                    String html = stateObj.optString("html", "");
                                    try {
                                        dialog.dismiss();
                                    } catch (Exception ignored) {
                                        // Ignore
                                    }
                                    activeAmazonVerifyDialog = null;
                                    JSONObject okRes = new JSONObject();
                                    okRes.put("ok", true);
                                    okRes.put("finalUrl", loadedUrl);
                                    okRes.put("html", html);
                                    deliverAmazonVerifyResult(reqId, okRes);
                                } else if ("captcha".equals(state)) {
                                    waitChecks[0] = 0;
                                    if (!resolved[0] && !dialogClosed[0] && dialog.isShowing()) {
                                        view.removeCallbacks(pollHolder[0]);
                                        view.postDelayed(pollHolder[0], 1000);
                                    }
                                } else if ("other".equals(state) && !loadedUrl.toLowerCase(Locale.ROOT).contains("amazon.")) {
                                    finishExternal.run();
                                } else if ("other".equals(state) && !resolved[0] && !dialogClosed[0] && dialog.isShowing()) {
                                    if (waitChecks[0] >= maxWaitChecks) {
                                        resolved[0] = true;
                                        if (pollHolder[0] != null) {
                                            view.removeCallbacks(pollHolder[0]);
                                        }
                                        try {
                                            dialog.dismiss();
                                        } catch (Exception ignored) {
                                            // Ignore
                                        }
                                        activeAmazonVerifyDialog = null;
                                        JSONObject noPriceRes = new JSONObject();
                                        noPriceRes.put("ok", false);
                                        noPriceRes.put("error", "Prezzo non rilevato automaticamente. Puoi inserirlo manualmente.");
                                        deliverAmazonVerifyResult(reqId, noPriceRes);
                                    } else {
                                        waitChecks[0]++;
                                        view.removeCallbacks(pollHolder[0]);
                                        view.postDelayed(pollHolder[0], 1000);
                                    }
                                }
                            } catch (Exception ignored) {
                                // Keep dialog open so user can interact or tap Browser
                            }
                        });
                    };
                    pollHolder[0].run();
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request != null && request.isForMainFrame() && !resolved[0]) {
                        finishExternal.run();
                    }
                }
            });

            root.addView(topBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            root.addView(progress, progLp);
            root.addView(webView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
            dialog.setContentView(root);
            Window dialogWindow = dialog.getWindow();
            if (dialogWindow != null) {
                WindowCompat.setDecorFitsSystemWindows(dialogWindow, false);
                View dialogDecor = dialogWindow.getDecorView();
                WindowInsetsControllerCompat dialogCtrl = WindowCompat.getInsetsController(dialogWindow, dialogDecor);
                if (dialogCtrl != null) {
                    dialogCtrl.setAppearanceLightStatusBars(false);
                    dialogCtrl.setAppearanceLightNavigationBars(true);
                }
            }
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
                Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                topBar.setPadding(padH, padV + insets.top, padH, padV);
                v.setPadding(insets.left, 0, insets.right, insets.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            dialog.show();
            ViewCompat.requestApplyInsets(root);
            webView.loadUrl(safeUrl);
        });
    }

    private void shutdownTextToSpeech() {
        activeTtsUtteranceId = null;
        pendingTtsActions.clear();
        ttsReady = false;
        ttsInitializing = false;
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Exception ignored) {
                // Ignore TTS shutdown error
            }
            textToSpeech = null;
        }
    }

    private void ensureTextToSpeech(Runnable onReady, Runnable onError) {
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            if (ttsReady && textToSpeech != null) {
                onReady.run();
                return;
            }
            pendingTtsActions.add(onReady);
            if (ttsInitializing) {
                return;
            }
            ttsInitializing = true;
            try {
                textToSpeech = new TextToSpeech(getApplicationContext(), status -> runOnUiThread(() -> {
                    ttsInitializing = false;
                    if (isFinishing() || isDestroyed()) {
                        shutdownTextToSpeech();
                        return;
                    }
                    if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                        ttsReady = true;
                        try {
                            textToSpeech.setLanguage(Locale.ITALY);
                        } catch (Exception ignored) {
                            // Keep default engine language if Italian locale setup fails
                        }
                        textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                            @Override
                            public void onStart(String utteranceId) {
                                if (utteranceId == null || !utteranceId.equals(activeTtsUtteranceId)) {
                                    return;
                                }
                                deliverTtsEvent(utteranceId, "start", null);
                            }

                            @Override
                            public void onDone(String utteranceId) {
                                if (utteranceId == null || !utteranceId.equals(activeTtsUtteranceId)) {
                                    return;
                                }
                                deliverTtsEvent(utteranceId, "done", null);
                            }

                            @Override
                            @Deprecated
                            public void onError(String utteranceId) {
                                if (utteranceId == null || !utteranceId.equals(activeTtsUtteranceId)) {
                                    return;
                                }
                                deliverTtsEvent(utteranceId, "error", "Errore durante la lettura vocale.");
                            }

                            @Override
                            public void onError(String utteranceId, int errorCode) {
                                if (utteranceId == null || !utteranceId.equals(activeTtsUtteranceId)) {
                                    return;
                                }
                                deliverTtsEvent(utteranceId, "error", "Errore durante la lettura vocale.");
                            }
                        });
                        List<Runnable> actions = new ArrayList<>(pendingTtsActions);
                        pendingTtsActions.clear();
                        for (Runnable action : actions) {
                            action.run();
                        }
                    } else {
                        ttsReady = false;
                        pendingTtsActions.clear();
                        if (textToSpeech != null) {
                            try {
                                textToSpeech.shutdown();
                            } catch (Exception ignored) {
                                // Ignore
                            }
                            textToSpeech = null;
                        }
                        if (onError != null) {
                            onError.run();
                        }
                    }
                }));
            } catch (Exception ex) {
                ttsInitializing = false;
                ttsReady = false;
                pendingTtsActions.clear();
                if (onError != null) {
                    onError.run();
                }
            }
        });
    }

    private String formatFriendlyVoiceName(Voice voice, int index) {
        String rawName = voice.getName() != null ? voice.getName() : "";
        String lower = rawName.toLowerCase(Locale.ROOT);
        boolean isNetwork = voice.isNetworkConnectionRequired();
        String regionLabel = "Italiano";
        if (voice.getLocale() != null) {
            String country = voice.getLocale().getCountry();
            if ("CH".equalsIgnoreCase(country)) {
                regionLabel = "Italiano (Svizzera)";
            } else if ("IT".equalsIgnoreCase(country)) {
                regionLabel = "Italiano (Italia)";
            }
        }
        String suffix = isNetwork ? " · online" : " · offline";
        if (lower.contains("it-it-x-")) {
            String code = rawName.substring(lower.indexOf("it-it-x-") + 8);
            int dashIdx = code.indexOf('-');
            if (dashIdx > 0) {
                code = code.substring(0, dashIdx);
            }
            if (!code.isEmpty()) {
                return regionLabel + " " + code.toUpperCase(Locale.ROOT) + suffix;
            }
        }
        if (index >= 0) {
            return regionLabel + " " + (index + 1) + suffix;
        }
        return regionLabel + suffix;
    }

    private JSONArray buildNativeTtsVoicesJson() {
        JSONArray arr = new JSONArray();
        if (textToSpeech == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
            return arr;
        }
        try {
            Set<Voice> allVoices = textToSpeech.getVoices();
            if (allVoices == null || allVoices.isEmpty()) {
                return arr;
            }
            List<Voice> italianVoices = new ArrayList<>();
            for (Voice v : allVoices) {
                if (v == null || v.getLocale() == null) continue;
                String lang = v.getLocale().getLanguage();
                if (!"it".equalsIgnoreCase(lang)) continue;
                italianVoices.add(v);
            }
            Collections.sort(italianVoices, new Comparator<Voice>() {
                @Override
                public int compare(Voice a, Voice b) {
                    int netCmp = Boolean.compare(a.isNetworkConnectionRequired(), b.isNetworkConnectionRequired());
                    if (netCmp != 0) return netCmp;
                    return String.valueOf(a.getName()).compareToIgnoreCase(String.valueOf(b.getName()));
                }
            });
            Set<String> seenNames = new HashSet<>();
            int idx = 0;
            for (Voice v : italianVoices) {
                String uri = v.getName() != null ? v.getName() : "";
                if (uri.isEmpty() || !seenNames.add(uri.toLowerCase(Locale.ROOT))) continue;
                JSONObject item = new JSONObject();
                item.put("uri", uri);
                item.put("name", formatFriendlyVoiceName(v, idx));
                item.put("lang", v.getLocale().toLanguageTag());
                item.put("network", v.isNetworkConnectionRequired());
                arr.put(item);
                idx++;
                if (idx >= 24) break;
            }
        } catch (Exception ignored) {
            // Return whatever voices were gathered
        }
        return arr;
    }

    private void deliverTtsVoicesResult(String reqId, JSONArray voices, String error) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        JSONObject payload = new JSONObject();
        try {
            payload.put("ok", error == null);
            payload.put("voices", voices != null ? voices : new JSONArray());
            if (error != null) {
                payload.put("error", error);
            }
        } catch (Exception ignored) {
            // Ignore JSON error
        }
        String quotedId = JSONObject.quote(reqId);
        String quotedPayload = JSONObject.quote(payload.toString())
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029");
        String js = "window.__sfogliaTtsVoicesCallback && window.__sfogliaTtsVoicesCallback("
            + quotedId + ", " + quotedPayload + ");";
        runOnUiThread(() -> {
            if (!isFinishing() && !isDestroyed() && getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void deliverTtsEvent(String utteranceId, String type, String errorMessage) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        JSONObject payload = new JSONObject();
        try {
            payload.put("utteranceId", utteranceId);
            payload.put("type", type);
            if (errorMessage != null) {
                payload.put("error", errorMessage);
            }
        } catch (Exception ignored) {
            // Ignore JSON error
        }
        String quotedPayload = JSONObject.quote(payload.toString())
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029");
        String js = "window.__sfogliaTtsCallback && window.__sfogliaTtsCallback(" + quotedPayload + ");";
        runOnUiThread(() -> {
            if (!isFinishing() && !isDestroyed() && getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (!hasJsBarStyle) {
            boolean isNightMode = isSystemNightMode(newConfig);
            applySystemBarsStyle(String.format(Locale.ROOT, "#%06X", ContextCompat.getColor(this, R.color.splash_background) & 0xFFFFFF), isNightMode);
        }
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    private boolean isSystemNightMode(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    // Draw an opaque protection only under the three-button Android navigation bar.
    // Read root insets without consuming them: Capacitor still owns layout and IME padding.
    private final View[] navProtections = new View[3];
    private int navProtectionColor = Color.WHITE;
    private boolean navProtectionInstalled = false;
    private void updateNavProtection() {
        View decor = getWindow().getDecorView();
        if (!(decor instanceof android.widget.FrameLayout)) return;
        android.widget.FrameLayout host = (android.widget.FrameLayout) decor;
        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(decor);
        if (insets == null) return;
        Insets buttons = insets.getInsets(WindowInsetsCompat.Type.tappableElement());
        Insets bars = insets.getInsets(WindowInsetsCompat.Type.navigationBars());
        boolean keyboard = insets.isVisible(WindowInsetsCompat.Type.ime());
        int[] sizes = {keyboard || buttons.bottom == 0 ? 0 : bars.bottom,
                       keyboard || buttons.left == 0 ? 0 : bars.left,
                       keyboard || buttons.right == 0 ? 0 : bars.right};
        int[] gravity = {Gravity.BOTTOM, Gravity.LEFT, Gravity.RIGHT};
        for (int i = 0; i < sizes.length; i++) {
            View strip = navProtections[i];
            if (sizes[i] <= 0) { if (strip != null) strip.setVisibility(View.GONE); continue; }
            if (strip == null) {
                strip = new View(this); strip.setClickable(false); strip.setFocusable(false);
                strip.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                navProtections[i] = strip;
                host.addView(strip);
            }
            int width = i == 0 ? -1 : sizes[i], height = i == 0 ? sizes[i] : -1;
            android.widget.FrameLayout.LayoutParams lp =
                strip.getLayoutParams() instanceof android.widget.FrameLayout.LayoutParams
                ? (android.widget.FrameLayout.LayoutParams) strip.getLayoutParams() : null;
            if (lp == null || lp.width != width || lp.height != height || lp.gravity != gravity[i]) {
                strip.setLayoutParams(new android.widget.FrameLayout.LayoutParams(width, height, gravity[i]));
            }
            strip.setBackgroundColor(navProtectionColor);
            strip.setVisibility(View.VISIBLE);
        }
    }

    private void applySystemBarsStyle(String hexColor, boolean isDark) {
        if (hexColor == null || !hexColor.matches("^#[0-9A-Fa-f]{6}$")) {
            return;
        }
        int parsedColor = Color.parseColor(hexColor);
        Window window = getWindow();
        if (window == null) {
            return;
        }
        View decorView = window.getDecorView();
        decorView.setBackgroundColor(parsedColor);
        navProtectionColor = parsedColor;
        window.setNavigationBarColor(parsedColor);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.setNavigationBarContrastEnforced(true);
        if (!navProtectionInstalled) {
            navProtectionInstalled = true;
            decorView.getViewTreeObserver().addOnGlobalLayoutListener(this::updateNavProtection);
        }
        decorView.post(this::updateNavProtection);

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(parsedColor);
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }
    }

    private static boolean isBlockedHostOrIp(String host) throws IOException {
        if (host == null || host.isEmpty()) {
            return true;
        }
        String lower = host.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".")) {
            lower = lower.substring(0, lower.length() - 1);
        }
        if (
            lower.equals("localhost")
                || lower.endsWith(".localhost")
                || lower.endsWith(".local")
                || lower.endsWith(".internal")
                || lower.equals("metadata.google.internal")
                || lower.equals("metadata")
        ) {
            return true;
        }

        InetAddress[] addresses = InetAddress.getAllByName(host);
        if (addresses == null || addresses.length == 0) {
            return true;
        }
        for (InetAddress addr : addresses) {
            if (
                addr.isAnyLocalAddress()
                    || addr.isLoopbackAddress()
                    || addr.isLinkLocalAddress()
                    || addr.isSiteLocalAddress()
                    || addr.isMulticastAddress()
            ) {
                return true;
            }
            if (addr instanceof Inet4Address) {
                byte[] b = addr.getAddress();
                int a = b[0] & 0xFF;
                int second = b[1] & 0xFF;
                if (a == 0 || a == 10 || a == 127 || a >= 224) {
                    return true;
                }
                if (a == 100 && second >= 64 && second <= 127) {
                    return true;
                }
                if (a == 169 && second == 254) {
                    return true;
                }
                if (a == 172 && second >= 16 && second <= 31) {
                    return true;
                }
                if (a == 192 && second == 168) {
                    return true;
                }
                if (a == 198 && (second == 18 || second == 19)) {
                    return true;
                }
            } else if (addr instanceof Inet6Address) {
                byte[] b = addr.getAddress();
                int first = b[0] & 0xFF;
                // Unique Local Addresses fc00::/7
                if ((first & 0xFE) == 0xFC) {
                    return true;
                }
            }
        }
        return false;
    }

    private static URL validateExternalUrl(String rawUrl) throws IOException {
        if (rawUrl == null || rawUrl.trim().isEmpty() || rawUrl.length() > 1000) {
            throw new IOException("URL non valido.");
        }
        String candidate = rawUrl.trim();
        if (!candidate.matches("(?i)^https?://.*")) {
            candidate = "https://" + candidate;
        }
        URI uri;
        try {
            uri = URI.create(candidate);
        } catch (IllegalArgumentException ex) {
            throw new IOException("Formato URL non valido.");
        }

        String scheme = uri.getScheme();
        if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))) {
            throw new IOException("Sono consentiti solo indirizzi HTTP e HTTPS.");
        }
        if (uri.getUserInfo() != null && !uri.getUserInfo().isEmpty()) {
            throw new IOException("URL con credenziali non consentito.");
        }
        int port = uri.getPort();
        if (port != -1 && port != 80 && port != 443) {
            throw new IOException("Porta non standard non consentita.");
        }
        String host = uri.getHost();
        if (isBlockedHostOrIp(host)) {
            throw new IOException("Indirizzo host non consentito.");
        }
        return uri.toURL();
    }

    private static Charset detectCharset(String contentType, byte[] data) {
        if (contentType != null) {
            Matcher m = CHARSET_PATTERN.matcher(contentType);
            if (m.find()) {
                try {
                    return Charset.forName(m.group(1).trim());
                } catch (Exception ignored) {
                    // Fall back below
                }
            }
        }
        int headLen = Math.min(data.length, 300);
        if (headLen > 0) {
            String asciiHead = new String(data, 0, headLen, StandardCharsets.ISO_8859_1);
            Matcher xmlMatcher = XML_ENCODING_PATTERN.matcher(asciiHead);
            if (xmlMatcher.find()) {
                try {
                    return Charset.forName(xmlMatcher.group(1).trim());
                } catch (Exception ignored) {
                    // Fall back to UTF-8
                }
            }
        }
        return StandardCharsets.UTF_8;
    }

    private static byte[] readBoundedBytes(InputStream in, int maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(8192);
        byte[] buffer = new byte[8192];
        int total = 0;
        int read;
        while ((read = in.read(buffer)) != -1) {
            total += read;
            if (total > maxBytes) {
                throw new IOException("Risposta troppo grande.");
            }
            out.write(buffer, 0, read);
        }
        return out.toByteArray();
    }

    private static byte[] readBoundedBytesTruncate(InputStream in, int maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(16384);
        byte[] buffer = new byte[8192];
        int total = 0;
        int read;
        while ((read = in.read(buffer)) != -1) {
            int remaining = maxBytes - total;
            if (remaining <= 0) {
                break;
            }
            if (read > remaining) {
                out.write(buffer, 0, remaining);
                break;
            }
            out.write(buffer, 0, read);
            total += read;
        }
        return out.toByteArray();
    }

    static byte[] performSafeFetchBytes(String initialUrl, int maxBytes) {
        int safeMax = Math.max(16 * 1024, Math.min(maxBytes, MAX_RESPONSE_BYTES));
        try {
            URL currentUrl = validateExternalUrl(initialUrl);
            for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) currentUrl.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(5000);
                    conn.setReadTimeout(5000);
                    conn.setRequestProperty("User-Agent", USER_AGENT);
                    conn.setRequestProperty("Accept", "image/webp, image/jpeg, image/png, image/*;q=0.8");

                    int status = conn.getResponseCode();
                    if (status >= 300 && status < 400) {
                        String location = conn.getHeaderField("Location");
                        if (location == null || location.trim().isEmpty() || hop == MAX_REDIRECTS) {
                            return null;
                        }
                        URL resolvedNext = new URL(currentUrl, location.trim());
                        currentUrl = validateExternalUrl(resolvedNext.toString());
                        continue;
                    }
                    if (status < 200 || status >= 300) {
                        return null;
                    }
                    try (InputStream in = conn.getInputStream()) {
                        return readBoundedBytes(in, safeMax);
                    }
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            }
        } catch (Exception ignored) {
            return null;
        }
        return null;
    }

    static JSONObject performSafeFetch(String initialUrl, String acceptHeader) {
        return performConditionalFetch(initialUrl, acceptHeader, null, null);
    }

    static JSONObject performConditionalFetch(
        String initialUrl,
        String acceptHeader,
        String ifNoneMatch,
        String ifModifiedSince
    ) {
        JSONObject result = new JSONObject();
        try {
            URL currentUrl = validateExternalUrl(initialUrl);
            String safeAccept =
                (acceptHeader != null && !acceptHeader.trim().isEmpty() && acceptHeader.length() <= 200)
                    ? acceptHeader.trim()
                    : "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5";

            for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) currentUrl.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setInstanceFollowRedirects(false);
                    boolean isCond =
                        (ifNoneMatch != null && !ifNoneMatch.isEmpty())
                            || (ifModifiedSince != null && !ifModifiedSince.isEmpty());
                    conn.setConnectTimeout(isCond ? 6000 : FETCH_TIMEOUT_MS);
                    conn.setReadTimeout(isCond ? 7000 : FETCH_TIMEOUT_MS);
                    if (isAllowedAmazonHost(currentUrl.getHost())) {
                        conn.setRequestProperty("User-Agent", AMAZON_MOBILE_UA);
                        try {
                            // Do not attach WebView session cookies to plaintext requests.
                            String amzCookies = "https".equalsIgnoreCase(currentUrl.getProtocol())
                                ? CookieManager.getInstance().getCookie(currentUrl.toString()) : null;
                            if (amzCookies != null && !amzCookies.isEmpty()) {
                                conn.setRequestProperty("Cookie", amzCookies);
                            }
                        } catch (Exception ignored) {
                            // Ignore cookie read errors
                        }
                    } else {
                        conn.setRequestProperty("User-Agent", USER_AGENT);
                    }
                    conn.setRequestProperty("Accept", safeAccept);
                    conn.setRequestProperty("Accept-Language", "it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7");
                    if (hop == 0) {
                        if (ifNoneMatch != null && !ifNoneMatch.isEmpty()) {
                            conn.setRequestProperty("If-None-Match", ifNoneMatch);
                        }
                        if (ifModifiedSince != null && !ifModifiedSince.isEmpty()) {
                            conn.setRequestProperty("If-Modified-Since", ifModifiedSince);
                        }
                    }

                    int status = conn.getResponseCode();
                    if (status == HttpURLConnection.HTTP_NOT_MODIFIED) {
                        result.put("ok", true);
                        result.put("notModified", true);
                        result.put("status", status);
                        return result;
                    }
                    if (status >= 300 && status < 400) {
                        String location = conn.getHeaderField("Location");
                        if (location == null || location.trim().isEmpty()) {
                            throw new IOException("Reindirizzamento non valido.");
                        }
                        if (hop == MAX_REDIRECTS) {
                            throw new IOException("Troppi reindirizzamenti.");
                        }
                        URL resolvedNext = new URL(currentUrl, location.trim());
                        currentUrl = validateExternalUrl(resolvedNext.toString());
                        continue;
                    }

                    if (status < 200 || status >= 300) {
                        result.put("ok", false);
                        result.put("status", status);
                        result.put("error", "Il sito ha risposto con stato HTTP " + status + ".");
                        String retryAfter = conn.getHeaderField("Retry-After");
                        if (retryAfter != null && retryAfter.length() <= 100) result.put("retryAfter", retryAfter);
                        return result;
                    }

                    String contentType = conn.getContentType() != null ? conn.getContentType() : "";
                    String etag = conn.getHeaderField("ETag");
                    String lastModified = conn.getHeaderField("Last-Modified");
                    byte[] bytes;
                    try (InputStream in = conn.getInputStream()) {
                        if (isAllowedAmazonHost(currentUrl.getHost())) {
                            bytes = readBoundedBytesTruncate(in, MAX_AMAZON_RESPONSE_BYTES);
                        } else {
                            bytes = readBoundedBytes(in, MAX_RESPONSE_BYTES);
                        }
                    }
                    Charset charset = detectCharset(contentType, bytes);
                    String text = new String(bytes, charset);

                    result.put("ok", true);
                    result.put("status", status);
                    result.put("finalUrl", currentUrl.toString());
                    result.put("contentType", contentType);
                    if (etag != null && !etag.trim().isEmpty()) {
                        result.put("etag", etag.trim());
                    }
                    if (lastModified != null && !lastModified.trim().isEmpty()) {
                        result.put("lastModified", lastModified.trim());
                    }
                    result.put("text", text);
                    return result;
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            }
            result.put("ok", false);
            result.put("error", "Troppi reindirizzamenti.");
        } catch (Exception ex) {
            try {
                result.put("ok", false);
                String msg = ex instanceof java.net.SocketTimeoutException ? "Tempo scaduto durante il caricamento del sito." : ex.getMessage();
                result.put(
                    "error",
                    (msg != null && !msg.trim().isEmpty())
                        ? msg
                        : "Errore di connessione durante il caricamento del sito."
                );
            } catch (Exception ignored) {
                // Ignore JSON error
            }
        }
        return result;
    }

    private void deliverFetchResult(String reqId, JSONObject payload) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        String quotedId = JSONObject.quote(reqId);
        String quotedPayload = JSONObject.quote(payload.toString())
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029");
        String js = "window.__sfogliaNativeCallback && window.__sfogliaNativeCallback("
            + quotedId + ", " + quotedPayload + ");";

        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void deliverUpdateProgress(String reqId, int percent, long downloadedBytes, long totalBytes) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        String quotedId = JSONObject.quote(reqId);
        int clampedPct = Math.max(0, Math.min(100, percent));
        String js = "window.__sfogliaUpdateProgress && window.__sfogliaUpdateProgress("
            + quotedId + ", " + clampedPct + ", " + downloadedBytes + ", " + totalBytes + ");";

        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void deliverUpdateResult(String reqId, JSONObject payload) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        String quotedId = JSONObject.quote(reqId);
        String quotedPayload = JSONObject.quote(payload.toString())
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029");
        String js = "window.__sfogliaUpdateCallback && window.__sfogliaUpdateCallback("
            + quotedId + ", " + quotedPayload + ");";

        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private static boolean isAllowedGitHubDownloadHost(String host) {
        if (host == null || host.isEmpty()) {
            return false;
        }
        String lower = host.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".")) {
            lower = lower.substring(0, lower.length() - 1);
        }
        return lower.equals("github.com")
            || lower.equals("api.github.com")
            || lower.equals("objects.githubusercontent.com")
            || lower.equals("release-assets.githubusercontent.com");
    }

    private static URL validateGitHubDownloadUrl(String rawUrl) throws IOException {
        if (rawUrl == null || rawUrl.trim().isEmpty() || rawUrl.length() > 2048) {
            throw new IOException("Indirizzo aggiornamento non valido.");
        }
        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new IOException("Formato indirizzo aggiornamento non valido.");
        }
        String scheme = uri.getScheme();
        if (scheme == null || !scheme.equalsIgnoreCase("https")) {
            throw new IOException("Gli aggiornamenti possono essere scaricati solo tramite HTTPS.");
        }
        if (uri.getUserInfo() != null && !uri.getUserInfo().isEmpty()) {
            throw new IOException("Indirizzo non consentito.");
        }
        int port = uri.getPort();
        if (port != -1 && port != 443) {
            throw new IOException("Porta non consentita per il download.");
        }
        String host = uri.getHost();
        if (!isAllowedGitHubDownloadHost(host) || isBlockedHostOrIp(host)) {
            throw new IOException("Dominio di download non consentito (solo GitHub ufficiale).");
        }
        return uri.toURL();
    }

    private File getUpdatesCacheDir() throws IOException {
        File dir = new File(getCacheDir(), "updates");
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Impossibile preparare la cartella temporanea per l'aggiornamento.");
        }
        if (!dir.isDirectory()) {
            throw new IOException("Cartella aggiornamenti non valida.");
        }
        return dir;
    }

    private File resolveConfinedApkFile(String requestedFileName) throws IOException {
        String safeName = (requestedFileName != null && SAFE_APK_NAME_PATTERN.matcher(requestedFileName).matches())
            ? requestedFileName
            : "FeedMiao-update.apk";
        File updatesDir = getUpdatesCacheDir();
        File target = new File(updatesDir, safeName);
        String canonicalDir = updatesDir.getCanonicalPath() + File.separator;
        if (!target.getCanonicalPath().startsWith(canonicalDir)) {
            throw new IOException("Percorso file non valido.");
        }
        return target;
    }

    private static boolean hasValidApkHeader(File file) {
        if (file == null || !file.isFile() || file.length() < MIN_APK_BYTES) {
            return false;
        }
        byte[] header = new byte[4];
        try (FileInputStream fis = new FileInputStream(file)) {
            int n = fis.read(header);
            return n == 4
                && header[0] == 0x50
                && header[1] == 0x4B
                && header[2] == 0x03
                && header[3] == 0x04;
        } catch (IOException ex) {
            return false;
        }
    }

    private boolean isInAppInstallerEnabled() {
        // Non-production builds must never invoke the package installer.
        return "app.sfoglia.rss".equals(getPackageName())
            && (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0;
    }

    private JSONObject installerDisabledResult() {
        JSONObject res = new JSONObject();
        try {
            res.put("ok", false);
            res.put("error", "Installazione aggiornamenti non disponibile in questa build.");
        } catch (Exception ignored) {}
        return res;
    }

    private boolean canInstallUnknownApps() {
        if (!isInAppInstallerEnabled()) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        try {
            return getPackageManager().canRequestPackageInstalls();
        } catch (Exception ex) {
            return false;
        }
    }

    private boolean openUnknownSourcesSettingsScreen() {
        if (!isInAppInstallerEnabled()) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    startActivity(intent);
                }
            });
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private Signature[] extractPackageSignatures(PackageInfo pkgInfo) {
        if (pkgInfo == null) {
            return null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo signingInfo = pkgInfo.signingInfo;
            if (signingInfo == null) {
                return null;
            }
            return signingInfo.getApkContentsSigners();
        }
        return pkgInfo.signatures;
    }

    private static final class SignatureCheckResult {
        final boolean verified;
        final boolean matches;
        final String installedSig;
        final String archiveSig;
        final String errorMessage;

        SignatureCheckResult(
            boolean verified,
            boolean matches,
            String installedSig,
            String archiveSig,
            String errorMessage
        ) {
            this.verified = verified;
            this.matches = matches;
            this.installedSig = installedSig;
            this.archiveSig = archiveSig;
            this.errorMessage = errorMessage;
        }
    }

    private static String shortCertFingerprint(Signature[] sigs) {
        if (sigs == null || sigs.length == 0) {
            return "";
        }
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder(8);
            for (int i = 0; i < 4 && i < digest.length; i++) {
                sb.append(String.format(Locale.US, "%02X", digest[i] & 0xFF));
            }
            return sb.toString();
        } catch (Exception ex) {
            return "";
        }
    }

    @SuppressWarnings("deprecation")
    private SignatureCheckResult checkApkSignature(File apkFile) {
        if (apkFile == null || !apkFile.isFile()) {
            return new SignatureCheckResult(
                false,
                false,
                "",
                "",
                "Impossibile verificare la firma digitale: file APK non trovato."
            );
        }
        try {
            PackageManager pm = getPackageManager();
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;

            PackageInfo installedInfo = pm.getPackageInfo(getPackageName(), flags);
            PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);

            if (installedInfo == null || archiveInfo == null) {
                return new SignatureCheckResult(
                    false,
                    false,
                    "",
                    "",
                    "Impossibile leggere i metadati di firma del pacchetto scaricato."
                );
            }
            if (archiveInfo.packageName == null || !getPackageName().equals(archiveInfo.packageName)) {
                return new SignatureCheckResult(
                    false,
                    false,
                    "",
                    "",
                    "Il pacchetto scaricato non corrisponde a FeedMiao."
                );
            }

            long installedVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? installedInfo.getLongVersionCode() : installedInfo.versionCode;
            long archiveVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? archiveInfo.getLongVersionCode() : archiveInfo.versionCode;
            if (archiveVersion <= installedVersion || archiveInfo.applicationInfo == null
                || (archiveInfo.applicationInfo.flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                return new SignatureCheckResult(false, false, "", "", "APK non valido: versione non più recente o build Debug.");
            }

            Signature[] installedSigs = extractPackageSignatures(installedInfo);
            Signature[] archiveSigs = extractPackageSignatures(archiveInfo);

            if (installedSigs == null || installedSigs.length == 0 || archiveSigs == null || archiveSigs.length == 0) {
                return new SignatureCheckResult(
                    false,
                    false,
                    "",
                    "",
                    "Impossibile verificare i certificati di firma dell'APK scaricato."
                );
            }

            String installedFp = shortCertFingerprint(installedSigs);
            String archiveFp = shortCertFingerprint(archiveSigs);

            if (installedSigs.length != archiveSigs.length) {
                return new SignatureCheckResult(true, false, installedFp, archiveFp, "");
            }

            for (Signature inst : installedSigs) {
                byte[] instBytes = inst.toByteArray();
                boolean found = false;
                for (Signature arch : archiveSigs) {
                    if (Arrays.equals(instBytes, arch.toByteArray())) {
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    return new SignatureCheckResult(true, false, installedFp, archiveFp, "");
                }
            }
            return new SignatureCheckResult(true, true, installedFp, archiveFp, "");
        } catch (Exception ex) {
            return new SignatureCheckResult(
                false,
                false,
                "",
                "",
                "Errore durante la verifica della firma digitale del pacchetto scaricato."
            );
        }
    }

    private JSONObject updateBusyResult() {
        JSONObject res = new JSONObject();
        try {
            res.put("ok", false);
            res.put("error", "Un aggiornamento è già in corso o il servizio non è disponibile.");
        } catch (Exception ignored) {}
        return res;
    }

    private boolean launchApkInstaller(File apkFile) {
        if (!isInAppInstallerEnabled()) return false;
        if (!hasValidApkHeader(apkFile)) {
            return false;
        }
        try {
            Uri contentUri = FileProvider.getUriForFile(
                getApplicationContext(),
                getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    startActivity(installIntent);
                }
            });
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    private JSONObject performSafeApkDownload(String reqId, String initialUrl, String requestedFileName) {
        if (!isInAppInstallerEnabled()) return installerDisabledResult();
        JSONObject result = new JSONObject();
        File partFile = null;
        try {
            URL currentUrl = validateGitHubDownloadUrl(initialUrl);
            if (!"github.com".equalsIgnoreCase(currentUrl.getHost())
                || !RELEASE_APK_PATH.matcher(currentUrl.getPath()).matches()
                || currentUrl.getQuery() != null || currentUrl.getRef() != null) {
                throw new IOException("Il download deve partire da un asset APK ufficiale Stabile o Beta di GitHub.");
            }
            File finalFile = resolveConfinedApkFile(requestedFileName);
            File updatesDir = finalFile.getParentFile();
            partFile = new File(updatesDir, finalFile.getName() + ".part");
            String canonicalDir = updatesDir.getCanonicalPath() + File.separator;
            if (!partFile.getCanonicalPath().startsWith(canonicalDir)) {
                throw new IOException("Percorso file temporaneo non valido.");
            }
            if (partFile.exists()) {
                partFile.delete();
            }

            for (int hop = 0; hop <= MAX_UPDATE_REDIRECTS; hop++) {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) currentUrl.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(UPDATE_CONNECT_TIMEOUT_MS);
                    conn.setReadTimeout(UPDATE_READ_TIMEOUT_MS);
                    conn.setRequestProperty("User-Agent", USER_AGENT);
                    conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*;q=0.5");

                    int status = conn.getResponseCode();
                    if (status >= 300 && status < 400) {
                        String location = conn.getHeaderField("Location");
                        if (location == null || location.trim().isEmpty()) {
                            throw new IOException("Reindirizzamento GitHub non valido.");
                        }
                        if (hop == MAX_UPDATE_REDIRECTS) {
                            throw new IOException("Troppi reindirizzamenti durante il download.");
                        }
                        URL resolvedNext = new URL(currentUrl, location.trim());
                        currentUrl = validateGitHubDownloadUrl(resolvedNext.toString());
                        continue;
                    }

                    if (status < 200 || status >= 300) {
                        result.put("ok", false);
                        result.put("status", status);
                        result.put("error", "GitHub ha risposto con stato HTTP " + status + ".");
                        return result;
                    }

                    long contentLength = conn.getContentLengthLong();
                    if (contentLength > MAX_APK_BYTES) {
                        throw new IOException("Il file APK supera la dimensione massima consentita.");
                    }

                    long totalRead = 0L;
                    long lastEmitMs = 0L;
                    deliverUpdateProgress(reqId, 0, 0L, Math.max(0L, contentLength));

                    try (
                        InputStream in = conn.getInputStream();
                        FileOutputStream fos = new FileOutputStream(partFile)
                    ) {
                        byte[] buffer = new byte[16384];
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            totalRead += read;
                            if (totalRead > MAX_APK_BYTES) {
                                throw new IOException("Download interrotto: file APK troppo grande.");
                            }
                            fos.write(buffer, 0, read);

                            long now = System.currentTimeMillis();
                            if (now - lastEmitMs >= 120L) {
                                lastEmitMs = now;
                                int pct = contentLength > 0
                                    ? (int) Math.min(99L, (totalRead * 100L) / contentLength)
                                    : 0;
                                deliverUpdateProgress(reqId, pct, totalRead, Math.max(0L, contentLength));
                            }
                        }
                        fos.flush();
                    }

                    if (!hasValidApkHeader(partFile)) {
                        partFile.delete();
                        throw new IOException("Il file scaricato non sembra un pacchetto APK valido.");
                    }

                    // Clean up previous cached APKs before moving the new one into place
                    File[] existingFiles = updatesDir.listFiles();
                    if (existingFiles != null) {
                        for (File f : existingFiles) {
                            if (f.isFile() && f.getName().endsWith(".apk") && !f.equals(partFile)) {
                                f.delete();
                            }
                        }
                    }

                    if (finalFile.exists()) {
                        finalFile.delete();
                    }
                    if (!partFile.renameTo(finalFile)) {
                        throw new IOException("Impossibile salvare il pacchetto di aggiornamento.");
                    }
                    partFile = null;

                    deliverUpdateProgress(reqId, 100, totalRead, Math.max(totalRead, contentLength));

                    SignatureCheckResult sigCheck = checkApkSignature(finalFile);
                    if (!sigCheck.verified) {
                        result.put("ok", false);
                        result.put("needsPermission", false);
                        result.put("launched", false);
                        finalFile.delete();
                        result.put("signatureCheckFailed", true);
                        result.put("error", sigCheck.errorMessage);
                        return result;
                    }
                    if (!sigCheck.matches) {
                        finalFile.delete();
                        result.put("ok", false);
                        result.put("error", "Firma APK diversa da quella installata. Aggiornamento bloccato.");
                        result.put("needsPermission", false);
                        result.put("launched", false);
                        result.put("signatureMismatch", true);
                        result.put("installedSig", sigCheck.installedSig);
                        result.put("archiveSig", sigCheck.archiveSig);
                        result.put("fileName", finalFile.getName());
                        result.put("bytes", totalRead);
                        return result;
                    }

                    if (!canInstallUnknownApps()) {
                        openUnknownSourcesSettingsScreen();
                        result.put("ok", true);
                        result.put("needsPermission", true);
                        result.put("launched", false);
                        result.put("fileName", finalFile.getName());
                        result.put("bytes", totalRead);
                        return result;
                    }

                    boolean launched = launchApkInstaller(finalFile);
                    result.put("ok", launched);
                    result.put("needsPermission", false);
                    result.put("launched", launched);
                    result.put("fileName", finalFile.getName());
                    result.put("bytes", totalRead);
                    if (!launched) {
                        result.put("error", "Impossibile avviare il programma di installazione Android.");
                    }
                    return result;
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            }

            result.put("ok", false);
            result.put("error", "Troppi reindirizzamenti durante il download.");
        } catch (Exception ex) {
            if (partFile != null && partFile.exists()) {
                partFile.delete();
            }
            try {
                result.put("ok", false);
                String msg = ex.getMessage();
                result.put(
                    "error",
                    (msg != null && !msg.trim().isEmpty())
                        ? msg
                        : "Errore durante il download dell'aggiornamento."
                );
            } catch (Exception ignored) {
                // Ignore JSON error
            }
        }
        return result;
    }

    public final class SfogliaNativeBridge {
        @JavascriptInterface
        public void syncSystemBars(String hexColor, boolean isDark) {
            if (hexColor == null || !hexColor.matches("^#[0-9A-Fa-f]{6}$")) {
                return;
            }
            hasJsBarStyle = true;
            runOnUiThread(() -> applySystemBarsStyle(hexColor, isDark));
        }

        @JavascriptInterface
        public boolean openEditorialBrowser(String url) {
            try {
                java.net.URI parsed = new java.net.URI(url);
                if (!("http".equalsIgnoreCase(parsed.getScheme()) || "https".equalsIgnoreCase(parsed.getScheme()))
                        || parsed.getHost() == null || parsed.getUserInfo() != null) return false;
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                runOnUiThread(() -> {
                    try { startActivity(intent); }
                    catch (Exception ex) { android.widget.Toast.makeText(MainActivity.this, "Browser non disponibile", android.widget.Toast.LENGTH_SHORT).show(); }
                });
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void fetchUrl(String reqId, String url, String acceptHeader) {
            if (reqId == null || !REQ_ID_PATTERN.matcher(reqId).matches()) {
                return;
            }
            ExecutorService exec = fetchExecutor;
            if (exec == null || exec.isShutdown()) {
                JSONObject err = new JSONObject();
                try {
                    err.put("ok", false);
                    err.put("error", "Servizio di rete non disponibile.");
                } catch (Exception ignored) {
                    // Ignore
                }
                deliverFetchResult(reqId, err);
                return;
            }
            exec.execute(() -> {
                JSONObject res = performSafeFetch(url, acceptHeader);
                deliverFetchResult(reqId, res);
            });
        }

        @JavascriptInterface
        public void fetchUrlConditional(String reqId, String url, String acceptHeader, String etag, String lastModified) {
            if (reqId == null || !REQ_ID_PATTERN.matcher(reqId).matches()) return;
            ExecutorService exec = fetchExecutor;
            if (exec == null || exec.isShutdown()) {
                JSONObject err = new JSONObject();
                try { err.put("ok", false); err.put("error", "Servizio di rete non disponibile."); } catch (Exception ignored) {}
                deliverFetchResult(reqId, err);
                return;
            }
            String safeEtag = safeValidator(etag);
            String safeModified = safeValidator(lastModified);
            exec.execute(() -> deliverFetchResult(reqId, performConditionalFetch(url, acceptHeader, safeEtag, safeModified)));
        }

        private String safeValidator(String value) {
            return value != null && value.length() <= 512 && !value.contains("\r") && !value.contains("\n") ? value : null;
        }

        @JavascriptInterface
        public void syncWidgetData(String articlesJson, String feedsJson) {
            android.content.Context appCtx = getApplicationContext();
            FeedWidgetStore.saveFromWeb(appCtx, articlesJson, feedsJson);
            AppWidgetManager manager = AppWidgetManager.getInstance(appCtx);
            if (manager == null || manager.getAppWidgetIds(new ComponentName(appCtx, FeedWidgetProvider.class)).length == 0) return;
            FeedWidgetProvider.updateAllWidgets(appCtx);
            ExecutorService exec = fetchExecutor;
            if (exec != null && !exec.isShutdown() && widgetThumbsRunning.compareAndSet(false, true)) {
                try {
                    exec.execute(() -> {
                        try {
                            if (FeedWidgetStore.prefetchThumbnails(appCtx)) FeedWidgetProvider.updateAllWidgets(appCtx);
                        } finally {
                            widgetThumbsRunning.set(false);
                        }
                    });
                } catch (java.util.concurrent.RejectedExecutionException ignored) {
                    widgetThumbsRunning.set(false);
                }
            }
        }

        @JavascriptInterface
        public void setWidgetTextSize(String sizeId) {
            android.content.Context appCtx = getApplicationContext();
            if (FeedWidgetStore.saveTextSize(appCtx, sizeId)) {
                FeedWidgetProvider.updateAllWidgets(appCtx);
            }
        }

        @JavascriptInterface
        public void syncWidgetPalette(String paletteJson) {
            android.content.Context appCtx = getApplicationContext();
            if (FeedWidgetStore.savePersonalPalette(appCtx, paletteJson)) {
                FeedWidgetProvider.updateAllWidgets(appCtx);
            }
        }

        @JavascriptInterface
        public void syncWidgetConfig(String configJson) {
            android.content.Context appCtx = getApplicationContext();
            if (FeedWidgetStore.saveGlobalConfig(appCtx, configJson)) {
                FeedWidgetProvider.updateAllWidgets(appCtx);
            }
        }

        @JavascriptInterface
        public void syncWidgetArticleState(String readLinksJson, String savedLinksJson) {
            android.content.Context appCtx = getApplicationContext();
            if (FeedWidgetStore.saveArticleStateFromWeb(appCtx, readLinksJson, savedLinksJson)) {
                FeedWidgetProvider.updateAllWidgets(appCtx);
            }
        }

        @JavascriptInterface
        public String consumePendingWidgetAction() {
            String payload = pendingWidgetActionJson;
            pendingWidgetActionJson = null;
            return payload != null ? payload : "";
        }

        @JavascriptInterface
        public String consumePendingWidgetMutations() {
            return FeedWidgetStore.consumePendingMutationsJson(getApplicationContext());
        }

        @JavascriptInterface
        public boolean requestPinWidget() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                return false;
            }
            try {
                AppWidgetManager manager = AppWidgetManager.getInstance(getApplicationContext());
                if (manager == null || !manager.isRequestPinAppWidgetSupported()) {
                    return false;
                }
                ComponentName provider = new ComponentName(getApplicationContext(), FeedWidgetProvider.class);
                return manager.requestPinAppWidget(provider, null, null);
            } catch (Exception ex) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean shareBackupFile(String filename, String jsonContent) {
            if (jsonContent == null || jsonContent.isEmpty() || jsonContent.length() > 8 * 1024 * 1024) {
                return false;
            }
            String safeName = (filename != null && filename.matches("^[a-zA-Z0-9._-]{1,64}$"))
                ? filename
                : "feedmiao-backup.json";
            try {
                File cacheDir = new File(getCacheDir(), "exports");
                if (!cacheDir.isDirectory() && !cacheDir.mkdirs()) return false;
                File outFile = new File(cacheDir, safeName);
                String canonicalDir = cacheDir.getCanonicalPath() + File.separator;
                if (!outFile.getCanonicalPath().startsWith(canonicalDir)) {
                    return false;
                }
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(jsonContent.getBytes(StandardCharsets.UTF_8));
                    fos.flush();
                }

                Uri contentUri = FileProvider.getUriForFile(
                    getApplicationContext(),
                    getPackageName() + ".fileprovider",
                    outFile
                );

                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("application/json");
                shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                String exportTitle = safeName.startsWith("feedmiao-diagnostica-") ? "Diagnostica FeedMiao" : "Backup FeedMiao";
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, exportTitle);
                shareIntent.setClipData(ClipData.newRawUri(exportTitle, contentUri));
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Intent chooser = Intent.createChooser(shareIntent, "Esporta " + exportTitle);
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        startActivity(chooser);
                    }
                });
                return true;
            } catch (Exception ex) {
                return false;
            }
        }

        /** Low-cardinality device information, read only when the tester opens the preview. */
        @JavascriptInterface
        public String getTesterDeviceInfo() {
            JSONObject info = new JSONObject();
            try {
                info.put("manufacturer", Build.MANUFACTURER);
                info.put("model", Build.MODEL);
                info.put("androidVersion", Build.VERSION.RELEASE);
            } catch (Exception ignored) {}
            return info.toString();
        }

        /** Compose a draft using Android's chooser. No SMTP, upload, or silent sending. */
        @JavascriptInterface
        public boolean composeDiagnosticEmail(String filename, String content, String recipient, String subject, String body) {
            if (!"feedmiao@gmail.com".equalsIgnoreCase(recipient) || subject == null || subject.length() > 200
                || subject.contains("\r") || subject.contains("\n") || body == null || body.length() > 4000) return false;
            if (content == null || content.length() > 256 * 1024) return false;
            try {
                Intent draft;
                if (content.isEmpty()) {
                    draft = new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + recipient
                        + "?subject=" + Uri.encode(subject) + "&body=" + Uri.encode(body)));
                    if (draft.resolveActivity(getPackageManager()) == null) return false;
                } else {
                    draft = new Intent(Intent.ACTION_SEND);
                    draft.setType("application/json");
                }
                draft.putExtra(Intent.EXTRA_EMAIL, new String[]{recipient});
                draft.putExtra(Intent.EXTRA_SUBJECT, subject);
                draft.putExtra(Intent.EXTRA_TEXT, body);
                if (!content.isEmpty()) {
                    if (filename == null || !filename.matches("^feedmiao-diagnostica-[0-9]{4}-[0-9]{2}-[0-9]{2}\\.json$")) return false;
                    // Accept only a diagnostic JSON object, never arbitrary file paths or backup archives.
                    JSONObject report = new JSONObject(content);
                    if (report.optInt("schema", 0) != 3 || !report.has("counters") || !report.has("appVersion")) return false;
                    File cacheDir = new File(getCacheDir(), "exports");
                    if (!cacheDir.isDirectory() && !cacheDir.mkdirs()) return false;
                    File outFile = File.createTempFile("feedmiao-diagnostica-", ".json", cacheDir);
                    if (!outFile.getCanonicalPath().startsWith(cacheDir.getCanonicalPath() + File.separator)) return false;
                    // Bound old preview files while retaining newly composed drafts.
                    File[] expiredFiles = cacheDir.listFiles((dir, name) -> name.startsWith("feedmiao-diagnostica-") && name.endsWith(".json"));
                    if (expiredFiles != null) for (File old : expiredFiles) {
                        if (!old.equals(outFile) && System.currentTimeMillis() - old.lastModified() > 7L * 24L * 60L * 60L * 1000L) old.delete();
                    }
                    try (FileOutputStream stream = new FileOutputStream(outFile)) {
                        stream.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                    Uri uri = FileProvider.getUriForFile(getApplicationContext(), getPackageName() + ".fileprovider", outFile);
                    draft.putExtra(Intent.EXTRA_STREAM, uri);
                    draft.setClipData(ClipData.newRawUri("Diagnostica FeedMiao", uri));
                    draft.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                }
                Intent chooser = Intent.createChooser(draft, "Scegli l’app email");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        try { startActivity(chooser); } catch (Exception ignored) {}
                    }
                });
                return true;
            } catch (Exception ex) { return false; }
        }

        @JavascriptInterface
        public boolean shareArticle(String title, String url) {
            if (!FeedWidgetStore.isSafeHttpUrl(url)) {
                return false;
            }
            String safeUrl = url.trim();
            String safeTitle = title != null ? title.trim() : "";
            if (safeTitle.length() > 240) {
                safeTitle = safeTitle.substring(0, 239).trim() + "…";
            }
            String shareText = safeTitle.isEmpty() ? safeUrl : safeTitle + "\n" + safeUrl;
            try {
                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("text/plain");
                if (!safeTitle.isEmpty()) {
                    shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeTitle);
                }
                shareIntent.putExtra(Intent.EXTRA_TEXT, shareText);

                Intent chooser = Intent.createChooser(shareIntent, "Condividi articolo");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        startActivity(chooser);
                    }
                });
                return true;
            } catch (Exception ex) {
                return false;
            }
        }

        @JavascriptInterface
        public String getInstalledAppVersion() {
            JSONObject info = new JSONObject();
            try {
                PackageInfo pkgInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pkgInfo.getLongVersionCode()
                    : pkgInfo.versionCode;
                info.put("versionName", pkgInfo.versionName != null ? pkgInfo.versionName : "");
                info.put("versionCode", code);
            } catch (Exception ignored) {
                try {
                    info.put("versionName", "");
                    info.put("versionCode", 0);
                } catch (Exception ignored2) {
                    // Ignore
                }
            }
            return info.toString();
        }

        @JavascriptInterface
        public boolean canInstallApks() {
            return canInstallUnknownApps();
        }

        @JavascriptInterface
        public boolean openInstallPermissionSettings() {
            return openUnknownSourcesSettingsScreen();
        }

        @JavascriptInterface
        public void downloadAndInstallApk(String reqId, String apkUrl, String fileName) {
            if (reqId == null || !REQ_ID_PATTERN.matcher(reqId).matches()) {
                return;
            }
            if (!isInAppInstallerEnabled()) {
                deliverUpdateResult(reqId, installerDisabledResult());
                return;
            }
            ExecutorService exec = fetchExecutor;
            if (exec == null || exec.isShutdown()) {
                JSONObject err = new JSONObject();
                try {
                    err.put("ok", false);
                    err.put("error", "Servizio di download non disponibile.");
                } catch (Exception ignored) {
                    // Ignore
                }
                deliverUpdateResult(reqId, err);
                return;
            }
            if (!updateInProgress.compareAndSet(false, true)) {
                deliverUpdateResult(reqId, updateBusyResult());
                return;
            }
            try {
                exec.execute(() -> {
                    try {
                        deliverUpdateResult(reqId, performSafeApkDownload(reqId, apkUrl, fileName));
                    } finally {
                        updateInProgress.set(false);
                    }
                });
            } catch (RuntimeException ex) {
                updateInProgress.set(false);
                deliverUpdateResult(reqId, updateBusyResult());
            }
        }

        @JavascriptInterface
        public String installCachedApk(String fileName) {
            if (!isInAppInstallerEnabled()) return installerDisabledResult().toString();
            if (!updateInProgress.compareAndSet(false, true)) return updateBusyResult().toString();
            JSONObject res = new JSONObject();
            try {
                File apkFile = resolveConfinedApkFile(fileName);
                if (!hasValidApkHeader(apkFile)) {
                    res.put("ok", false);
                    res.put("error", "Pacchetto di aggiornamento non trovato. Riprova il download.");
                    return res.toString();
                }
                SignatureCheckResult sigCheck = checkApkSignature(apkFile);
                if (!sigCheck.verified) {
                    res.put("ok", false);
                    res.put("needsPermission", false);
                    res.put("launched", false);
                    apkFile.delete();
                    res.put("signatureCheckFailed", true);
                    res.put("error", sigCheck.errorMessage);
                    return res.toString();
                }
                if (!sigCheck.matches) {
                    apkFile.delete();
                    res.put("ok", false);
                    res.put("error", "Firma APK diversa da quella installata. Aggiornamento bloccato.");
                    res.put("needsPermission", false);
                    res.put("launched", false);
                    res.put("signatureMismatch", true);
                    res.put("installedSig", sigCheck.installedSig);
                    res.put("archiveSig", sigCheck.archiveSig);
                    res.put("fileName", apkFile.getName());
                    return res.toString();
                }
                if (!canInstallUnknownApps()) {
                    openUnknownSourcesSettingsScreen();
                    res.put("ok", true);
                    res.put("needsPermission", true);
                    res.put("launched", false);
                    return res.toString();
                }
                boolean launched = launchApkInstaller(apkFile);
                res.put("ok", launched);
                res.put("needsPermission", false);
                res.put("launched", launched);
                if (!launched) {
                    res.put("error", "Impossibile avviare il programma di installazione Android.");
                }
            } catch (Exception ex) {
                try {
                    res.put("ok", false);
                    res.put("error", "Errore durante l'avvio dell'installazione.");
                } catch (Exception ignored) {
                    // Ignore
                }
            } finally {
                updateInProgress.set(false);
            }
            return res.toString();
        }

        @JavascriptInterface
        public boolean canShowNotifications() {
            return hasNotificationPermission();
        }

        @JavascriptInterface
        public boolean requestNotificationPermission() {
            if (hasNotificationPermission()) {
                return true;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[] { Manifest.permission.POST_NOTIFICATIONS },
                            REQUEST_POST_NOTIFICATIONS_CODE
                        );
                    }
                });
                return false;
            }
            try {
                Intent settingsIntent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        startActivity(settingsIntent);
                    }
                });
            } catch (Exception ignored) {
                // Ignore
            }
            return false;
        }

        @JavascriptInterface
        public boolean showTagNotification(int notifId, String title, String body, String tagLabel) {
            return postWatchFriendlyNotification(
                getApplicationContext(),
                notifId,
                title,
                body,
                tagLabel,
                "",
                false,
                false
            );
        }

        @JavascriptInterface
        public boolean showTagNotificationWithUrl(
            int notifId,
            String title,
            String body,
            String tagLabel,
            String linkUrl,
            boolean isPromo
        ) {
            return postWatchFriendlyNotification(
                getApplicationContext(),
                notifId,
                title,
                body,
                tagLabel,
                linkUrl,
                isPromo,
                false
            );
        }

        @JavascriptInterface
        public void confirmArticleGesture() {
            runOnUiThread(() -> {
                try {
                    // Let Android honor the user's system haptic feedback preferences.
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public String readLatestDigest() {
            try {
                return getApplicationContext().getSharedPreferences(DIGEST_HISTORY_PREFS, Context.MODE_PRIVATE)
                    .getString(LAST_DIGEST_KEY, "");
            } catch (Exception ignored) { return ""; }
        }

        @JavascriptInterface
        public String consumePendingDigest() {
            String payload = pendingDigestJson.getAndSet(null);
            return payload != null ? payload : "";
        }

        @JavascriptInterface
        public boolean showDigestNotification(String title, String body, String snapshotJson, boolean scheduled) {
            if (scheduled) {
                return BackgroundCheckJobService.showScheduledDigest(getApplicationContext(), title, body, snapshotJson);
            }
            return postDigestNotification(getApplicationContext(), title, body, snapshotJson, false);
        }

        @JavascriptInterface
        public boolean showScheduledDigest(String title, String body) {
            return BackgroundCheckJobService.showScheduledDigest(getApplicationContext(), title, body);
        }

        @JavascriptInterface
        public void syncBackgroundConfig(String configJson) {
            BackgroundCheckJobService.saveConfigAndSchedule(getApplicationContext(), configJson);
        }

        @JavascriptInterface
        public String drainBackgroundEvents() {
            return BackgroundCheckJobService.drainPendingEventsJson(getApplicationContext());
        }

        @JavascriptInterface
        public boolean openBatterySettings() {
            try {
                Intent intent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                } else {
                    intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.fromParts("package", getPackageName(), null));
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        try {
                            startActivity(intent);
                        } catch (Exception fallbackEx) {
                            try {
                                Intent appDetails = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                                appDetails.setData(Uri.fromParts("package", getPackageName(), null));
                                appDetails.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(appDetails);
                            } catch (Exception ignored) {
                                // Ignore
                            }
                        }
                    }
                });
                return true;
            } catch (Exception ex) {
                return false;
            }
        }

        @JavascriptInterface
        public String getPowerDiagnostics() {
            return BackgroundCheckJobService.getDiagnosticsJson(getApplicationContext());
        }

        /** Only called on demand by the diagnostics screen; excludes WebView renderer and other processes. */
        @JavascriptInterface
        public String getAppMemoryDiagnostics() {
            JSONObject result = new JSONObject();
            try {
                android.os.Debug.MemoryInfo info = new android.os.Debug.MemoryInfo();
                android.os.Debug.getMemoryInfo(info);
                Runtime runtime = Runtime.getRuntime();
                result.put("appProcessPssBytes", ((long) info.getTotalPss()) * 1024L);
                result.put("javaHeapUsedBytes", Math.max(0L, runtime.totalMemory() - runtime.freeMemory()));
                result.put("nativeHeapAllocatedBytes", android.os.Debug.getNativeHeapAllocatedSize());
            } catch (Exception ignored) {
                // Best-effort system estimate.
            }
            return result.toString();
        }

        @JavascriptInterface
        public boolean openAppDetailsSettings() {
            try {
                Intent appDetails = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                appDetails.setData(Uri.fromParts("package", getPackageName(), null));
                appDetails.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        try {
                            startActivity(appDetails);
                        } catch (Exception ignored) {
                            // Ignore
                        }
                    }
                });
                return true;
            } catch (Exception ex) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean clearWebCache() {
            try {
                BackgroundCheckJobService.clearHttpCache(getApplicationContext());
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed() && getBridge() != null
                            && getBridge().getWebView() != null) {
                        try {
                            getBridge().getWebView().clearCache(true);
                        } catch (Exception ignored) {
                            // Ignore lifecycle/cache errors; do not clear local storage.
                        }
                    }
                });
                return true;
            } catch (Exception ex) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean hasNativeTts() {
            return true;
        }

        @JavascriptInterface
        public void listTtsVoices(String reqId) {
            if (reqId == null || !REQ_ID_PATTERN.matcher(reqId).matches()) {
                return;
            }
            ensureTextToSpeech(
                () -> deliverTtsVoicesResult(reqId, buildNativeTtsVoicesJson(), null),
                () -> deliverTtsVoicesResult(reqId, new JSONArray(), "Sintesi vocale Android non disponibile.")
            );
        }

        @JavascriptInterface
        public void speakNativeTts(String utteranceId, String text, String voiceName, float rate) {
            if (utteranceId == null || !REQ_ID_PATTERN.matcher(utteranceId).matches()) {
                return;
            }
            String cleanText = text != null ? text.replaceAll("\\s+", " ").trim() : "";
            if (cleanText.isEmpty()) {
                deliverTtsEvent(utteranceId, "error", "Testo vuoto.");
                return;
            }
            final String safeText = cleanText.length() > 3500 ? cleanText.substring(0, 3500) : cleanText;
            final float clampedRate = Float.isFinite(rate) ? Math.max(0.5f, Math.min(2.0f, rate)) : 1.0f;
            activeTtsUtteranceId = utteranceId;

            ensureTextToSpeech(
                () -> {
                    if (!utteranceId.equals(activeTtsUtteranceId) || textToSpeech == null) {
                        return;
                    }
                    try {
                        textToSpeech.setSpeechRate(clampedRate);
                        boolean voiceApplied = false;
                        if (
                            Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP &&
                            voiceName != null &&
                            !voiceName.trim().isEmpty()
                        ) {
                            Set<Voice> voices = textToSpeech.getVoices();
                            if (voices != null) {
                                for (Voice v : voices) {
                                    if (v != null && voiceName.equals(v.getName())) {
                                        textToSpeech.setVoice(v);
                                        voiceApplied = true;
                                        break;
                                    }
                                }
                            }
                        }
                        if (!voiceApplied) {
                            textToSpeech.setLanguage(Locale.ITALY);
                        }
                        int result = textToSpeech.speak(
                            safeText,
                            TextToSpeech.QUEUE_FLUSH,
                            null,
                            utteranceId
                        );
                        if (result == TextToSpeech.ERROR) {
                            deliverTtsEvent(utteranceId, "error", "Impossibile avviare la voce del telefono.");
                        }
                    } catch (Exception ex) {
                        deliverTtsEvent(utteranceId, "error", "Errore durante l'avvio della voce del telefono.");
                    }
                },
                () -> {
                    if (utteranceId.equals(activeTtsUtteranceId)) {
                        deliverTtsEvent(utteranceId, "error", "Sintesi vocale Android non disponibile su questo dispositivo.");
                    }
                }
            );
        }

        @JavascriptInterface
        public void stopNativeTts() {
            activeTtsUtteranceId = null;
            runOnUiThread(() -> {
                pendingTtsActions.clear();
                if (textToSpeech != null) {
                    try {
                        textToSpeech.stop();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            });
        }

        @JavascriptInterface
        public boolean openTtsSettings() {
            try {
                Intent intent = new Intent("com.android.settings.TTS_SETTINGS");
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        startActivity(intent);
                    }
                });
                return true;
            } catch (Exception ex) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean hasNativeAmazonVerify() {
            return true;
        }

        @JavascriptInterface
        public void openAmazonVerification(String reqId, String url) {
            if (reqId == null || !REQ_ID_PATTERN.matcher(reqId).matches()) {
                return;
            }
            showAmazonVerificationDialog(reqId, url);
        }

        @JavascriptInterface
        public boolean openExternalAmazonUrl(String url) {
            return launchExternalAmazonBrowser(url);
        }

        @JavascriptInterface
        public String drainPendingSharedPayload() {
            String value = pendingSharedPayloadJson;
            pendingSharedPayloadJson = null;
            return value != null ? value : "";
        }

        @JavascriptInterface
        public boolean clearWidgetArchive() {
            Context appCtx = getApplicationContext();
            boolean ok = FeedWidgetStore.clearArchive(appCtx, false);
            FeedWidgetProvider.updateAllWidgets(appCtx);
            return ok;
        }

        @JavascriptInterface
        public boolean clearLocalNativeData() {
            try {
                Context appCtx = getApplicationContext();
                boolean widgetCleared = FeedWidgetStore.clearArchive(appCtx, true);
                NotificationManagerCompat.from(appCtx).cancelAll();
                pendingDigestJson.set(null);
                appCtx.getSharedPreferences(DIGEST_HISTORY_PREFS, Context.MODE_PRIVATE).edit().clear().commit();
                BackgroundCheckJobService.clearStoredData(appCtx);
                // Only remove temporary copies produced by the app, not user-exported files.
                // Include exports from prior versions and the new confined directory.
                File[] exportDirs = { appCtx.getCacheDir(), new File(appCtx.getCacheDir(), "exports") };
                for (File exportDir : exportDirs) {
                    File[] copies = exportDir.listFiles((dir, name) ->
                        name.endsWith(".json") && (name.startsWith("feedmiao-backup")
                            || name.startsWith("feedmiao-diagnostica")));
                    if (copies != null) {
                        for (File copy : copies) if (!copy.delete()) widgetCleared = false;
                    }
                }
                android.app.job.JobScheduler scheduler =
                    (android.app.job.JobScheduler) appCtx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
                if (scheduler != null) {
                    scheduler.cancel(BackgroundCheckJobService.JOB_ID);
                }
                DailyDigestReceiver.cancelAlarm(appCtx);
                FeedWidgetProvider.updateAllWidgets(appCtx);
                return widgetCleared;
            } catch (Exception ex) {
                return false;
            }
        }
    }
}
