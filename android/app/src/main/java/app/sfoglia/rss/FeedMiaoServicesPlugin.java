package app.sfoglia.rss;

import android.content.Context;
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
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.HashSet;
import java.util.Set;

/** Google credentials are exchanged in the existing Firebase JS session; never persisted or logged here. */
@CapacitorPlugin(name = "FeedMiaoServices")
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

    @Override protected void handleOnDestroy() {
        if (signInCancellation != null) signInCancellation.cancel();
        super.handleOnDestroy();
    }
}
