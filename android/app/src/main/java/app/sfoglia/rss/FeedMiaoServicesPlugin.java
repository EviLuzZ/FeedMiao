package app.sfoglia.rss;

import android.content.Context;
import android.Manifest;
import android.location.Location;
import android.location.LocationManager;
import android.location.LocationListener;
import android.location.Geocoder;
import android.os.Handler;
import android.os.Looper;
import java.util.Locale;
import android.content.SharedPreferences;
import android.os.CancellationSignal;
import android.net.Uri;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.core.content.ContextCompat;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.firebase.FirebaseApp;
import com.google.firebase.crashlytics.FirebaseCrashlytics;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.HashSet;
import java.util.Set;

/** Google credentials are exchanged in the existing Firebase JS session; never persisted or logged here. */
@CapacitorPlugin(name = "FeedMiaoServices", permissions = {
    @Permission(alias = "weatherLocation", strings = {Manifest.permission.ACCESS_COARSE_LOCATION})
})
public class FeedMiaoServicesPlugin extends Plugin {
    private static final String CONSENT = "crash_reporting_opt_in";
    private final AtomicBoolean googleBusy = new AtomicBoolean(false);
    private final Set<String> sentCategories = new HashSet<>();
    private CancellationSignal signInCancellation;

    private boolean production() {
        return "app.sfoglia.rss".equals(getContext().getPackageName()) && !FirebaseApp.getApps(getContext()).isEmpty();
    }
    private boolean trustedPage() {
        if (!production() || getBridge() == null || getBridge().getWebView() == null) return false;
        String url = getBridge().getWebView().getUrl();
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equals(uri.getScheme()) && "localhost".equals(uri.getHost()) && uri.getPort() == -1;
    }
    private SharedPreferences prefs() { return getContext().getSharedPreferences("feedmiao_reporting", Context.MODE_PRIVATE); }
    private boolean consent() { return prefs().getBoolean(CONSENT, false); }

    private boolean checkedQueue = false;

    @PluginMethod public void googleCredential(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!trustedPage()) { call.reject("Accesso Google non disponibile in questa build", "auth/native-unavailable"); return; }
            if (!googleBusy.compareAndSet(false, true)) { call.reject("Accesso già in corso", "auth/cancelled-popup-request"); return; }
            try {
                int res = getContext().getResources().getIdentifier("default_web_client_id", "string", getContext().getPackageName());
                if (res == 0) throw new IllegalStateException("OAuth configuration absent");
                String webClient = getContext().getString(res);
                GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(webClient).build();
                GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
                signInCancellation = new CancellationSignal();
                CredentialManager.create(getContext()).getCredentialAsync(getActivity(), request, signInCancellation,
                    ContextCompat.getMainExecutor(getContext()), new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override public void onResult(GetCredentialResponse result) {
                        googleBusy.set(false); signInCancellation = null;
                        try {
                            if (!trustedPage() || !(result.getCredential() instanceof CustomCredential credential)
                                || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                call.reject("Credenziale non valida", "auth/native-unavailable"); return;
                            }
                            String token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                            if (token == null || token.isEmpty()) { call.reject("Credenziale non valida", "auth/native-unavailable"); return; }
                            JSObject response = new JSObject(); response.put("idToken", token); call.resolve(response);
                        } catch (Exception ignored) { call.reject("Accesso Google non riuscito", "auth/native-unavailable"); }
                    }
                    @Override public void onError(GetCredentialException error) {
                        googleBusy.set(false); signInCancellation = null;
                        call.reject("Accesso Google non completato", error instanceof GetCredentialCancellationException
                            ? "auth/popup-closed-by-user" : "auth/native-unavailable");
                    }
                });
            } catch (Exception ignored) {
                googleBusy.set(false); signInCancellation = null;
                call.reject("Accesso Google non disponibile", "auth/native-unavailable");
            }
        });
    }

    @PluginMethod public void setCrashConsent(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!trustedPage()) { call.reject("Diagnostica nativa non disponibile"); return; }
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            try {
                boolean previous = consent();
                if (previous != enabled) {
                    // Do not upload crashes which occurred before consent or after revocation.
                    FirebaseCrashlytics.getInstance().deleteUnsentReports();
                    if (!prefs().edit().putBoolean(CONSENT, enabled).commit()) throw new IllegalStateException("Consent not stored");
                }
                if (!enabled) { sentCategories.clear(); FirebaseCrashlytics.getInstance().deleteUnsentReports(); }
                else if (previous && !checkedQueue) {
                    checkedQueue = true;
                    FirebaseCrashlytics crash = FirebaseCrashlytics.getInstance();
                    crash.checkForUnsentReports().addOnSuccessListener(pending -> {
                        if (pending && consent()) crash.sendUnsentReports();
                        else if (pending) crash.deleteUnsentReports();
                    });
                }
                call.resolve();
            } catch (Exception ignored) { call.reject("Impossibile salvare il consenso"); }
        });
    }

    @PluginMethod public void recordTechnicalError(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String category = call.getString("category", "");
            if (!trustedPage() || !consent() || !category.matches("(runtime|promise|ui):(illegal_invocation|type_error|reference_error|syntax_error|range_error|timeout|other)") || sentCategories.size() >= 12 || !sentCategories.add(category)) { call.resolve(); return; }
            try {
                FirebaseCrashlytics.getInstance().recordException(new IllegalStateException("FeedMiao WebView: " + category));
                call.resolve();
            } catch (Exception ignored) { call.reject("Impossibile registrare l’errore tecnico"); }
        });
    }

    private final AtomicBoolean weatherBusy = new AtomicBoolean(false);
    private final Handler weatherHandler = new Handler(Looper.getMainLooper());
    private LocationListener weatherListener;
    private Runnable weatherTimeout;

    @PluginMethod public void weatherLocation(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!trustedPage()) { call.reject("Posizione non disponibile"); return; }
            if (getPermissionState("weatherLocation") != PermissionState.GRANTED) {
                requestPermissionForAlias("weatherLocation", call, "weatherLocationPermission");
            } else resolveWeatherLocation(call);
        });
    }

    @PermissionCallback private void weatherLocationPermission(PluginCall call) {
        if (getPermissionState("weatherLocation") != PermissionState.GRANTED) {
            call.reject("Permesso posizione non concesso"); return;
        }
        getActivity().runOnUiThread(() -> resolveWeatherLocation(call));
    }

    private void stopWeatherLocation() {
        if (weatherTimeout != null) weatherHandler.removeCallbacks(weatherTimeout);
        weatherTimeout = null;
        if (weatherListener != null) {
            try { ((LocationManager)getContext().getSystemService(Context.LOCATION_SERVICE)).removeUpdates(weatherListener); }
            catch (Exception ignored) {}
            weatherListener = null;
        }
    }

    @android.annotation.SuppressLint("MissingPermission")
    private void resolveWeatherLocation(PluginCall call) {
        if (!trustedPage() || !weatherBusy.compareAndSet(false, true)) { call.reject("Posizione non disponibile"); return; }
        try {
            LocationManager manager = (LocationManager)getContext().getSystemService(Context.LOCATION_SERVICE);
            if (manager == null || !manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) throw new IllegalStateException();
            Location cached = manager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if (cached != null && System.currentTimeMillis() - cached.getTime() < 30 * 60 * 1000L) {
                finishWeatherLocation(call, cached); return;
            }
            weatherListener = new LocationListener() {
                @Override public void onLocationChanged(Location location) { finishWeatherLocation(call, location); }
                @Override public void onProviderEnabled(String provider) {}
                @Override public void onProviderDisabled(String provider) { failWeatherLocation(call); }
                @Override public void onStatusChanged(String provider, int status, android.os.Bundle extras) {}
            };
            weatherTimeout = () -> failWeatherLocation(call);
            weatherHandler.postDelayed(weatherTimeout, 10000);
            manager.requestSingleUpdate(LocationManager.NETWORK_PROVIDER, weatherListener, Looper.getMainLooper());
        } catch (Exception ignored) { failWeatherLocation(call); }
    }

    private void failWeatherLocation(PluginCall call) {
        stopWeatherLocation();
        if (weatherBusy.getAndSet(false)) call.reject("Posizione non disponibile");
    }

    private void finishWeatherLocation(PluginCall call, Location location) {
        stopWeatherLocation();
        if (!weatherBusy.getAndSet(false)) return;
        final double lat = Math.round(location.getLatitude()*10.0)/10.0;
        final double lon = Math.round(location.getLongitude()*10.0)/10.0;
        // Only approximate coordinates leave this method. No background tracking.
        final AtomicBoolean delivered = new AtomicBoolean(false);
        Runnable fallback = () -> {
            if (delivered.compareAndSet(false, true)) {
                JSObject result = new JSObject();
                result.put("latitude", lat); result.put("longitude", lon); result.put("city", "Posizione attuale");
                call.resolve(result);
            }
        };
        weatherHandler.postDelayed(fallback, 4000);
        new Thread(() -> {
            String name = "Posizione attuale";
            try {
                if (Geocoder.isPresent()) {
                    java.util.List<android.location.Address> addresses = new Geocoder(getContext(), Locale.ITALIAN).getFromLocation(lat, lon, 1);
                    if (addresses != null && !addresses.isEmpty()) {
                        String locality = addresses.get(0).getLocality();
                        if (locality == null) locality = addresses.get(0).getSubAdminArea();
                        if (locality != null && !locality.isEmpty()) name = locality;
                    }
                }
            } catch (Exception ignored) {}
            JSObject response = new JSObject();
            response.put("latitude", lat); response.put("longitude", lon); response.put("city", name);
            if (delivered.compareAndSet(false, true)) {
                weatherHandler.removeCallbacks(fallback);
                call.resolve(response);
            }
        }, "feedmiao-weather-city").start();
    }

    @Override protected void handleOnDestroy() {
        stopWeatherLocation();
        weatherBusy.set(false);
        if (signInCancellation != null) signInCancellation.cancel();
        super.handleOnDestroy();
    }
}
