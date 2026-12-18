package app.sfoglia.rss;

import android.appwidget.AppWidgetManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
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
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int FETCH_TIMEOUT_MS = 8000;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_REDIRECTS = 3;
    private static final String USER_AGENT =
        "SfogliaRSSReader/1.0 (+https://sfoglia.app; RSS/Atom Feed Fetcher)";
    private static final Pattern REQ_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{1,64}$");
    private static final Pattern CHARSET_PATTERN = Pattern.compile("charset\\s*=\\s*\"?([A-Za-z0-9._-]+)\"?", Pattern.CASE_INSENSITIVE);
    private static final Pattern XML_ENCODING_PATTERN = Pattern.compile("<\\?xml[^>]*encoding=[\"']([A-Za-z0-9._-]+)[\"']", Pattern.CASE_INSENSITIVE);

    private boolean hasJsBarStyle = false;
    private ExecutorService fetchExecutor;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        fetchExecutor = Executors.newFixedThreadPool(4);

        boolean isNightMode = isSystemNightMode(getResources().getConfiguration());
        applySystemBarsStyle(isNightMode ? "#190D2B" : "#F5F0FB", isNightMode);
        applySystemBarInsets();

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new SfogliaNativeBridge(), "SfogliaNative");
        }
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
    }
}
