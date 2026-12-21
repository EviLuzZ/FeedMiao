package app.sfoglia.rss;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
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
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int FETCH_TIMEOUT_MS = 8000;
    private static final int UPDATE_CONNECT_TIMEOUT_MS = 12000;
    private static final int UPDATE_READ_TIMEOUT_MS = 30000;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    private static final long MAX_APK_BYTES = 120L * 1024L * 1024L;
    private static final long MIN_APK_BYTES = 100L * 1024L;
    private static final int MAX_REDIRECTS = 3;
    private static final int MAX_UPDATE_REDIRECTS = 5;
    private static final String USER_AGENT =
        "SfogliaRSSReader/1.0 (+https://sfoglia.app; RSS/Atom Feed Fetcher)";
    private static final String NOTIFICATION_CHANNEL_ID = "feedmiao_tag_alerts";
    private static final int REQUEST_POST_NOTIFICATIONS_CODE = 2041;
    private static final Pattern REQ_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{1,64}$");
    private static final Pattern SAFE_APK_NAME_PATTERN = Pattern.compile("^[a-zA-Z0-9._-]{1,80}\\.apk$");
    private static final Pattern CHARSET_PATTERN = Pattern.compile("charset\\s*=\\s*\"?([A-Za-z0-9._-]+)\"?", Pattern.CASE_INSENSITIVE);
    private static final Pattern XML_ENCODING_PATTERN = Pattern.compile("<\\?xml[^>]*encoding=[\"']([A-Za-z0-9._-]+)[\"']", Pattern.CASE_INSENSITIVE);

    private boolean hasJsBarStyle = false;
    private ExecutorService fetchExecutor;
    private OnBackPressedCallback backPressedCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        fetchExecutor = Executors.newFixedThreadPool(4);
        ensureNotificationChannel();

        boolean isNightMode = isSystemNightMode(getResources().getConfiguration());
        applySystemBarsStyle(isNightMode ? "#190D2B" : "#F5F0FB", isNightMode);
        applySystemBarInsets();

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new SfogliaNativeBridge(), "SfogliaNative");
        }

        setupBackGestureHandler();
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
        if (backPressedCallback != null) {
            backPressedCallback.setEnabled(true);
        }
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        try {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager == null) return;
            NotificationChannel existing = manager.getNotificationChannel(NOTIFICATION_CHANNEL_ID);
            if (existing != null) return;
            NotificationChannel channel = new NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "Notifiche per argomenti",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Avvisi quando esce un nuovo articolo che corrisponde ai tuoi tag su FeedMiao.");
            manager.createNotificationChannel(channel);
        } catch (Exception ignored) {
            // Ignore notification channel setup errors
        }
    }

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED
            ) {
                return false;
            }
        }
        return NotificationManagerCompat.from(this).areNotificationsEnabled();
    }

    @Override
    public void onDestroy() {
        if (fetchExecutor != null) {
            fetchExecutor.shutdownNow();
            fetchExecutor = null;
        }
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (!hasJsBarStyle) {
            boolean isNightMode = isSystemNightMode(newConfig);
            applySystemBarsStyle(isNightMode ? "#190D2B" : "#F5F0FB", isNightMode);
        }
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    private boolean isSystemNightMode(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applySystemBarInsets() {
        View contentView = findViewById(android.R.id.content);
        if (contentView == null) {
            return;
        }
        ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(contentView);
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
                    conn.setConnectTimeout(FETCH_TIMEOUT_MS);
                    conn.setReadTimeout(FETCH_TIMEOUT_MS);
                    conn.setRequestProperty("User-Agent", USER_AGENT);
                    conn.setRequestProperty("Accept", safeAccept);
                    conn.setRequestProperty("Accept-Language", "it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7");

                    int status = conn.getResponseCode();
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
                        return result;
                    }

                    String contentType = conn.getContentType() != null ? conn.getContentType() : "";
                    byte[] bytes;
                    try (InputStream in = conn.getInputStream()) {
                        bytes = readBoundedBytes(in, MAX_RESPONSE_BYTES);
                    }
                    Charset charset = detectCharset(contentType, bytes);
                    String text = new String(bytes, charset);

                    result.put("ok", true);
                    result.put("status", status);
                    result.put("finalUrl", currentUrl.toString());
                    result.put("contentType", contentType);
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
                String msg = ex.getMessage();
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
            || lower.equals("release-assets.githubusercontent.com")
            || lower.endsWith(".githubusercontent.com");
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

    private boolean canInstallUnknownApps() {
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
        final boolean matches;
        final String installedSig;
        final String archiveSig;

        SignatureCheckResult(boolean matches, String installedSig, String archiveSig) {
            this.matches = matches;
            this.installedSig = installedSig;
            this.archiveSig = archiveSig;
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
            return new SignatureCheckResult(true, "", "");
        }
        try {
            PackageManager pm = getPackageManager();
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;

            PackageInfo installedInfo = pm.getPackageInfo(getPackageName(), flags);
            PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);

            if (installedInfo == null || archiveInfo == null) {
                return new SignatureCheckResult(true, "", "");
            }
            if (archiveInfo.packageName != null && !getPackageName().equals(archiveInfo.packageName)) {
                return new SignatureCheckResult(true, "", "");
            }

            Signature[] installedSigs = extractPackageSignatures(installedInfo);
            Signature[] archiveSigs = extractPackageSignatures(archiveInfo);

            if (installedSigs == null || installedSigs.length == 0 || archiveSigs == null || archiveSigs.length == 0) {
                return new SignatureCheckResult(true, "", "");
            }

            String installedFp = shortCertFingerprint(installedSigs);
            String archiveFp = shortCertFingerprint(archiveSigs);

            if (installedSigs.length != archiveSigs.length) {
                return new SignatureCheckResult(false, installedFp, archiveFp);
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
                    return new SignatureCheckResult(false, installedFp, archiveFp);
                }
            }
            return new SignatureCheckResult(true, installedFp, archiveFp);
        } catch (Exception ex) {
            return new SignatureCheckResult(true, "", "");
        }
    }

    private boolean launchApkInstaller(File apkFile) {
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
        JSONObject result = new JSONObject();
        File partFile = null;
        try {
            URL currentUrl = validateGitHubDownloadUrl(initialUrl);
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
                    if (!sigCheck.matches) {
                        result.put("ok", true);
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
        public void syncWidgetData(String articlesJson, String feedsJson) {
            android.content.Context appCtx = getApplicationContext();
            FeedWidgetStore.saveFromWeb(appCtx, articlesJson, feedsJson);
            FeedWidgetProvider.updateAllWidgets(appCtx);

            ExecutorService exec = fetchExecutor;
            if (exec != null && !exec.isShutdown()) {
                exec.execute(() -> {
                    boolean downloaded = FeedWidgetStore.prefetchThumbnails(appCtx);
                    if (downloaded) {
                        FeedWidgetProvider.updateAllWidgets(appCtx);
                    }
                });
            }
        }

        @JavascriptInterface
        public void setWidgetTextSize(String sizeId) {
            android.content.Context appCtx = getApplicationContext();
            FeedWidgetStore.saveTextSize(appCtx, sizeId);
            FeedWidgetProvider.updateAllWidgets(appCtx);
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
            if (jsonContent == null || jsonContent.isEmpty() || jsonContent.length() > 2 * 1024 * 1024) {
                return false;
            }
            String safeName = (filename != null && filename.matches("^[a-zA-Z0-9._-]{1,64}$"))
                ? filename
                : "feedmiao-backup.json";
            try {
                File cacheDir = getCacheDir();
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
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, "Backup FeedMiao");
                shareIntent.setClipData(ClipData.newRawUri("Backup FeedMiao", contentUri));
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Intent chooser = Intent.createChooser(shareIntent, "Esporta backup FeedMiao");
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
            exec.execute(() -> {
                JSONObject res = performSafeApkDownload(reqId, apkUrl, fileName);
                deliverUpdateResult(reqId, res);
            });
        }

        @JavascriptInterface
        public String installCachedApk(String fileName) {
            JSONObject res = new JSONObject();
            try {
                File apkFile = resolveConfinedApkFile(fileName);
                if (!hasValidApkHeader(apkFile)) {
                    res.put("ok", false);
                    res.put("error", "Pacchetto di aggiornamento non trovato. Riprova il download.");
                    return res.toString();
                }
                SignatureCheckResult sigCheck = checkApkSignature(apkFile);
                if (!sigCheck.matches) {
                    res.put("ok", true);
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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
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
            if (!hasNotificationPermission()) {
                return false;
            }
            String safeTitle = (title != null && !title.trim().isEmpty())
                ? title.trim().substring(0, Math.min(title.trim().length(), 140))
                : "FeedMiao";
            String safeBody = (body != null && !body.trim().isEmpty())
                ? body.trim().substring(0, Math.min(body.trim().length(), 280))
                : "Nuovo articolo per i tuoi tag.";

            try {
                ensureNotificationChannel();
                Intent openIntent = new Intent(getApplicationContext(), MainActivity.class);
                openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
                PendingIntent contentPending = PendingIntent.getActivity(
                    getApplicationContext(),
                    Math.abs(notifId) + 3000,
                    openIntent,
                    pendingFlags
                );

                NotificationCompat.Builder builder = new NotificationCompat.Builder(
                    getApplicationContext(),
                    NOTIFICATION_CHANNEL_ID
                )
                    .setSmallIcon(R.drawable.ic_stat_notification)
                    .setContentTitle(safeTitle)
                    .setContentText(safeBody)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .setAutoCancel(true)
                    .setContentIntent(contentPending);

                if (tagLabel != null && !tagLabel.trim().isEmpty()) {
                    builder.setSubText(tagLabel.trim().substring(0, Math.min(tagLabel.trim().length(), 32)));
                }

                NotificationManagerCompat.from(getApplicationContext())
                    .notify(Math.abs(notifId), builder.build());
                return true;
            } catch (Exception ex) {
                return false;
            }
        }
    }
}
