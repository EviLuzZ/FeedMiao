package app.sfoglia.rss;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.TextUtils;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdLoader;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.nativead.MediaView;
import com.google.android.gms.ads.nativead.NativeAd;
import com.google.android.gms.ads.nativead.NativeAdView;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Stable opt-in preview. Only Google demo units can be requested by this build. */
@CapacitorPlugin(name = "FeedMiaoAds")
public class FeedMiaoAdsPlugin extends Plugin {
    private static final String TAG = "FeedMiaoAds";
    private static final String DEMO_REWARDED_UNIT = "ca-app-pub-3940256099942544/5224354917";
    private boolean rewardedBusy = false;
    private static final String DEMO_UNIT = "ca-app-pub-3940256099942544/2247696110";
    private final Map<String, Entry> entries = new HashMap<>();
    private final List<PluginCall> pendingPrepare = new ArrayList<>();
    private boolean allowed = false, preparing = false, initialized = false, paused = false;

    private static class Entry {
        NativeAd ad;
        NativeAdView view;
        boolean dark;
    }

    private boolean trusted() {
        String pkg = getContext() != null ? getContext().getPackageName() : null;
        boolean validPkg = "app.sfoglia.rss".equals(pkg) || "app.sfoglia.rss.validation".equals(pkg);
        if (!validPkg || getBridge() == null || getBridge().getWebView() == null) return false;
        String url = getBridge().getWebView().getUrl();
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equals(uri.getScheme()) && "localhost".equals(uri.getHost()) && uri.getPort() == -1;
    }

    private void resolveBool(PluginCall c, String key, boolean value, String reason) {
        JSObject out = new JSObject();
        out.put(key, value);
        if (reason != null && !reason.isEmpty()) out.put("reason", reason);
        c.resolve(out);
    }

    private void finishPrepare(boolean ok, String reason) {
        preparing = false;
        allowed = ok;
        List<PluginCall> calls = new ArrayList<>(pendingPrepare);
        pendingPrepare.clear();
        for (PluginCall c : calls) {
            resolveBool(c, "allowed", ok, ok ? null : reason);
        }
    }

    private void initMobileAds() {
        if (initialized) {
            finishPrepare(true, null);
            return;
        }
        try {
            MobileAds.initialize(getContext(), status -> {
                Activity current = getActivity();
                Runnable done = () -> {
                    initialized = true;
                    finishPrepare(true, null);
                };
                if (current != null && !current.isDestroyed()) current.runOnUiThread(done);
                else done.run();
            });
        } catch (Exception e) {
            Log.w(TAG, "MobileAds initialize failed", e);
            finishPrepare(false, "Errore inizializzazione AdMob");
        }
    }

    @PluginMethod public void prepare(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            resolveBool(call, "allowed", false, "Schermata non pronta");
            return;
        }
        activity.runOnUiThread(() -> {
            if (!trusted()) {
                Log.w(TAG, "prepare blocked: untrusted package or origin");
                resolveBool(call, "allowed", false, "Build o origine non autorizzata");
                return;
            }
            if (allowed && initialized) {
                resolveBool(call, "allowed", true, null);
                return;
            }
            pendingPrepare.add(call);
            if (preparing) return;
            preparing = true;
            ConsentInformation info = UserMessagingPlatform.getConsentInformation(getContext());
            try {
                info.requestConsentInfoUpdate(
                    activity,
                    new ConsentRequestParameters.Builder().build(),
                    () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> {
                        if (error != null) {
                            Log.w(TAG, "UMP form error " + error.getErrorCode() + ": " + error.getMessage());
                        }
                        if (!info.canRequestAds()) {
                            String reason = error != null
                                ? "Consenso UMP non completato (codice " + error.getErrorCode() + ")"
                                : "Consenso pubblicitario non concesso";
                            finishPrepare(false, reason);
                            return;
                        }
                        initMobileAds();
                    }),
                    error -> {
                        Log.w(TAG, "UMP update error " + error.getErrorCode() + ": " + error.getMessage());
                        if (info.canRequestAds()) {
                            initMobileAds();
                            return;
                        }
                        finishPrepare(false, "Verifica consenso UMP non riuscita (codice " + error.getErrorCode() + ")");
                    }
                );
            } catch (Exception e) {
                Log.w(TAG, "UMP prepare exception", e);
                finishPrepare(false, "Errore verifica consenso");
            }
        });
    }

    @PluginMethod public void privacy(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            call.reject("Non disponibile");
            return;
        }
        activity.runOnUiThread(() -> {
            if (!trusted()) { call.reject("Non disponibile"); return; }
            ConsentInformation info = UserMessagingPlatform.getConsentInformation(getContext());
            if (info.getPrivacyOptionsRequirementStatus() != ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED) {
                call.reject("Nessun modulo di preferenze richiesto al momento");
                return;
            }
            hideAll(); allowed = false; destroyAll();
            UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
                if (error != null) { call.reject("Preferenze non disponibili"); return; }
                call.resolve();
            });
        });
    }

    /** Voluntary, test-only reward. Resolve once, after dismissal; never grant for a click. */
    @PluginMethod public void showRewarded(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            resolveBool(call, "earned", false, "Schermata non pronta"); return;
        }
        activity.runOnUiThread(() -> {
            if (!trusted() || !allowed || !initialized || paused || rewardedBusy
                    || !UserMessagingPlatform.getConsentInformation(getContext()).canRequestAds()) {
                resolveBool(call, "earned", false, "Video non disponibile"); return;
            }
            rewardedBusy = true;
            final boolean[] earned = {false};
            final boolean[] done = {false};
            Runnable finish = () -> {
                if (done[0]) return;
                done[0] = true; rewardedBusy = false;
                resolveBool(call, "earned", earned[0], earned[0] ? null : "Video non completato");
            };
            try {
                RewardedAd.load(getContext(), DEMO_REWARDED_UNIT, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
                    @Override public void onAdFailedToLoad(LoadAdError error) { finish.run(); }
                    @Override public void onAdLoaded(RewardedAd ad) {
                        if (activity.isFinishing() || activity.isDestroyed() || !trusted() || !allowed || paused) { finish.run(); return; }
                        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                            @Override public void onAdDismissedFullScreenContent() { finish.run(); }
                            @Override public void onAdFailedToShowFullScreenContent(AdError error) { finish.run(); }
                        });
                        try { hideAll(); ad.show(activity, reward -> earned[0] = true); }
                        catch (Exception ex) { finish.run(); }
                    }
                });
            } catch (Exception ex) { finish.run(); }
        });
    }

    @PluginMethod public void loadAd(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            resolveBool(call, "loaded", false, "Schermata non pronta");
            return;
        }
        activity.runOnUiThread(() -> {
            String id = call.getString("id", ""), placement = call.getString("placement", "");
            if (!trusted() || !allowed || !initialized || paused || !id.matches("ad-[0-9]{1,10}") || !placement.matches("feed|today|quest|cards") || entries.size() >= 8) {
                resolveBool(call, "loaded", false, paused ? "paused" : "not_ready");
                return;
            }
            Entry existing = entries.get(id);
            if (existing != null) {
                if (existing.ad != null) { resolveBool(call, "loaded", true, null); return; }
                resolveBool(call, "loaded", false, "loading");
                return;
            }
            Entry e = new Entry();
            entries.put(id, e);
            try {
                new AdLoader.Builder(getContext(), DEMO_UNIT).forNativeAd(ad -> {
                    if (entries.get(id) != e || !allowed || !trusted()) {
                        ad.destroy();
                        resolveBool(call, "loaded", false, "cancelled");
                        return;
                    }
                    e.ad = ad;
                    resolveBool(call, "loaded", true, null);
                }).withAdListener(new AdListener() {
                    @Override public void onAdFailedToLoad(LoadAdError error) {
                        Log.w(TAG, "loadAd failed [" + placement + "] code=" + error.getCode() + ": " + error.getMessage());
                        if (entries.get(id) == e) entries.remove(id);
                        JSObject out = new JSObject();
                        out.put("loaded", false);
                        out.put("code", error.getCode());
                        out.put("reason", "Errore AdMob " + error.getCode());
                        call.resolve(out);
                    }
                }).build().loadAd(new AdRequest.Builder().build());
            } catch (Exception ex) {
                Log.w(TAG, "loadAd exception", ex);
                entries.remove(id);
                resolveBool(call, "loaded", false, "exception");
            }
        });
    }

    private int dp(float v) { return Math.round(v * getContext().getResources().getDisplayMetrics().density); }

    private TextView text(String value, int size, int color, int lines) {
        TextView t = new TextView(getContext());
        t.setText(value == null ? "" : value);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setMaxLines(lines);
        t.setEllipsize(TextUtils.TruncateAt.END);
        return t;
    }

    private NativeAdView createView(Entry e, boolean dark) {
        NativeAd ad = e.ad;
        int fg = dark ? Color.rgb(240, 232, 248) : Color.rgb(30, 23, 42);
        int muted = dark ? Color.rgb(185, 168, 204) : Color.rgb(104, 88, 126);
        NativeAdView v = new NativeAdView(getContext());
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(dark ? Color.rgb(29, 23, 38) : Color.WHITE);
        bg.setCornerRadius(dp(16));
        bg.setStroke(dp(1), dark ? Color.argb(26, 255, 255, 255) : Color.rgb(232, 224, 244));
        v.setBackground(bg);
        LinearLayout outer = new LinearLayout(getContext());
        outer.setOrientation(LinearLayout.VERTICAL);
        outer.setPadding(dp(10), dp(6), dp(10), dp(6));
        v.addView(outer, new FrameLayout.LayoutParams(-1, -1));
        TextView label = text("Sponsorizzato", 10, muted, 1);
        LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(-1, dp(18));
        labelParams.rightMargin = dp(28);
        outer.addView(label, labelParams);
        LinearLayout row = new LinearLayout(getContext());
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        outer.addView(row, new LinearLayout.LayoutParams(-1, 0, 1));
        MediaView media = new MediaView(getContext());
        media.setImageScaleType(ImageView.ScaleType.CENTER_CROP);
        row.addView(media, new LinearLayout.LayoutParams(dp(120), dp(120)));
        v.setMediaView(media);
        if (ad.getMediaContent() != null) media.setMediaContent(ad.getMediaContent());
        LinearLayout copy = new LinearLayout(getContext());
        copy.setOrientation(LinearLayout.VERTICAL);
        copy.setPadding(dp(10), 0, 0, 0);
        row.addView(copy, new LinearLayout.LayoutParams(0, -1, 1));
        TextView headline = text(ad.getHeadline(), 13, fg, 2);
        headline.setTypeface(null, Typeface.BOLD);
        copy.addView(headline, new LinearLayout.LayoutParams(-1, -2));
        v.setHeadlineView(headline);
        TextView body = text(ad.getBody(), 11, muted, 2);
        copy.addView(body, new LinearLayout.LayoutParams(-1, 0, 1));
        v.setBodyView(body);
        if (ad.getBody() == null) body.setVisibility(View.GONE);
        TextView cta = text(ad.getCallToAction(), 12, dark ? Color.rgb(220, 198, 249) : Color.rgb(78, 36, 149), 1);
        cta.setTypeface(null, Typeface.BOLD);
        cta.setGravity(Gravity.CENTER);
        GradientDrawable pill = new GradientDrawable();
        pill.setCornerRadius(dp(10));
        pill.setColor(dark ? Color.argb(36, 207, 175, 246) : Color.rgb(241, 234, 252));
        pill.setStroke(dp(1), dark ? Color.argb(72, 207, 175, 246) : Color.rgb(214, 197, 242));
        cta.setBackground(pill);
        copy.addView(cta, new LinearLayout.LayoutParams(-1, dp(36)));
        v.setCallToActionView(cta);
        if (ad.getCallToAction() == null) cta.setVisibility(View.GONE);
        v.setNativeAd(ad);
        return v;
    }

    @PluginMethod public void positionAd(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            resolveBool(call, "shown", false, null);
            return;
        }
        activity.runOnUiThread(() -> {
            Entry e = entries.get(call.getString("id", ""));
            if (!trusted() || !allowed || paused || e == null || e.ad == null) {
                resolveBool(call, "shown", false, null);
                return;
            }
            WebView web = getBridge().getWebView();
            View content = activity.findViewById(android.R.id.content);
            if (!(content instanceof FrameLayout)) {
                resolveBool(call, "shown", false, null);
                return;
            }
            FrameLayout root = (FrameLayout) content;
            int viewport = call.getInt("viewport", 0);
            int webW = web.getWidth(), webH = web.getHeight();
            if (viewport <= 0 || webW <= 0 || webH <= 0) {
                resolveBool(call, "shown", false, null);
                return;
            }
            float scale = (float) webW / viewport;
            int x = Math.round(call.getInt("x", 0) * scale);
            int y = Math.round(call.getInt("y", 0) * scale);
            int w = Math.round(call.getInt("width", 0) * scale);
            int h = Math.round(call.getInt("height", 0) * scale);
            int tol = Math.max(4, dp(2));
            if (x < -tol || y < -tol || x + w > webW + tol || y + h > webH + tol) {
                hideView(e);
                resolveBool(call, "shown", false, null);
                return;
            }
            x = Math.max(0, x);
            y = Math.max(0, y);
            w = Math.min(w, webW - x);
            h = Math.min(h, webH - y);
            if (w < dp(240) || h < dp(140)) {
                hideView(e);
                resolveBool(call, "shown", false, null);
                return;
            }
            int[] webPos = new int[2], rootPos = new int[2];
            web.getLocationOnScreen(webPos);
            root.getLocationOnScreen(rootPos);
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, h);
            lp.gravity = Gravity.TOP | Gravity.LEFT;
            lp.leftMargin = x + webPos[0] - rootPos[0];
            lp.topMargin = y + webPos[1] - rootPos[1];
            boolean dark = call.getBoolean("dark", false);
            boolean newlyCreated = false;
            if (e.view == null || e.dark != dark) {
                if (e.view != null) detach(e);
                e.dark = dark;
                e.view = createView(e, dark);
                e.view.setVisibility(View.GONE);
                root.addView(e.view, lp);
                newlyCreated = true;
            } else {
                e.view.setLayoutParams(lp);
            }
            boolean wasHidden = newlyCreated || e.view.getVisibility() != View.VISIBLE;
            e.view.bringToFront();
            if (wasHidden) {
                e.view.animate().cancel();
                e.view.setAlpha(0f);
                e.view.setVisibility(View.VISIBLE);
                e.view.animate().alpha(1f).setDuration(180).start();
            }
            resolveBool(call, "shown", true, null);
        });
    }

    private void hideView(Entry e) {
        if (e != null && e.view != null) {
            e.view.animate().cancel();
            e.view.setVisibility(View.GONE);
        }
    }

    private void detach(Entry e) {
        if (e.view != null) {
            e.view.animate().cancel();
            if (e.view.getParent() instanceof ViewGroup) ((ViewGroup) e.view.getParent()).removeView(e.view);
            e.view.destroy();
            e.view = null;
        }
    }

    private void destroy(Entry e) {
        detach(e);
        if (e.ad != null) { e.ad.destroy(); e.ad = null; }
    }

    private void hideAll() {
        for (Entry e : entries.values()) hideView(e);
    }

    private void destroyAll() {
        for (Entry e : entries.values()) destroy(e);
        entries.clear();
    }

    @PluginMethod public void hideAd(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) { call.resolve(); return; }
        activity.runOnUiThread(() -> {
            hideView(entries.get(call.getString("id", "")));
            call.resolve();
        });
    }

    @PluginMethod public void releaseAd(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) { call.resolve(); return; }
        activity.runOnUiThread(() -> {
            Entry e = entries.remove(call.getString("id", ""));
            if (e != null) destroy(e);
            call.resolve();
        });
    }

    @Override protected void handleOnPause() { paused = true; hideAll(); super.handleOnPause(); }
    @Override protected void handleOnResume() { paused = false; super.handleOnResume(); }
    @Override protected void handleOnDestroy() {
        finishPrepare(false, "Activity chiusa");
        destroyAll();
        super.handleOnDestroy();
    }
}
