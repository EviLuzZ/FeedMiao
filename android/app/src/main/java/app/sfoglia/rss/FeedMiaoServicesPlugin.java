package app.sfoglia.rss;

import android.content.Context;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsClient;
import com.getcapacitor.JSArray;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.ConcurrentHashMap;
import java.util.ArrayDeque;
import java.util.UUID;
import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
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
import com.google.firebase.appcheck.FirebaseAppCheck;
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory;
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

    private static boolean appCheckInstalled = false;
    @PluginMethod public void getAppCheckToken(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!trustedPage()) { call.reject("App Check non disponibile"); return; }
            try {
                FirebaseAppCheck appCheck = FirebaseAppCheck.getInstance();
                if (!appCheckInstalled) {
                    appCheck.installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance());
                    appCheckInstalled = true;
                }
                appCheck.getAppCheckToken(false).addOnCompleteListener(task -> {
                    if (!task.isSuccessful() || task.getResult() == null) {
                        call.reject("Verifica applicazione non disponibile"); return;
                    }
                    JSObject result = new JSObject();
                    result.put("token", task.getResult().getToken());
                    result.put("expireTimeMillis", task.getResult().getExpireTimeMillis());
                    call.resolve(result);
                });
            } catch (Exception e) { call.reject("App Check non disponibile"); }
        });
    }


    // Publisher pages run in a browser-owned Custom Tab, not the privileged FeedMiao WebView.
    @PluginMethod public void openPublisherPage(PluginCall call) {
        if (!trustedLocalPage()) { call.reject("Fonte non disponibile"); return; }
        String raw=call.getString("url","");
        Uri uri=Uri.parse(raw);
        if (raw.length()>4096 || uri.getHost()==null || uri.getUserInfo()!=null ||
            !("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))) {
            call.reject("Indirizzo non valido"); return;
        }
        final boolean inAppOnly = Boolean.TRUE.equals(call.getBoolean("inAppOnly",false));
        getActivity().runOnUiThread(() -> {
            try {
                String provider=CustomTabsClient.getPackageName(getContext(),null);
                if(provider==null)throw new IllegalStateException("Custom Tabs unavailable");
                CustomTabsIntent tab=new CustomTabsIntent.Builder().setShowTitle(true).build();
                tab.intent.setPackage(provider);
                tab.launchUrl(getActivity(),uri);
                call.resolve();
            } catch(Exception e) {
                if(inAppOnly){call.reject("Lettura integrata non disponibile");return;}
                try { Intent browser=new Intent(Intent.ACTION_VIEW,uri); browser.addCategory(Intent.CATEGORY_BROWSABLE);getActivity().startActivity(browser);call.resolve(); }
                catch(Exception ignored) { call.reject("Browser non disponibile"); }
            }
        });
    }

    private static final String BOOK_FOLDER="book_folder";
    private static final int BOOK_MAX=20*1024*1024;
    private final AtomicBoolean bookPickerBusy=new AtomicBoolean(false);
    private final AtomicBoolean bookScanBusy=new AtomicBoolean(false);
    private final ConcurrentHashMap<String,Uri> bookScanFiles=new ConcurrentHashMap<>();
    private SharedPreferences bookFolderPrefs(){return getContext().getSharedPreferences("feedmiao_miaobooks_folder",Context.MODE_PRIVATE);}
    private Uri bookTree(){String raw=bookFolderPrefs().getString(BOOK_FOLDER,""); return raw.isEmpty()?null:Uri.parse(raw);}
    private void releaseBookTree(Uri uri){if(uri!=null)try{getContext().getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(Exception ignored){}}
    @PluginMethod public void pickBooksFolder(PluginCall call){
        if(!trustedLocalPage()||!bookPickerBusy.compareAndSet(false,true)){call.reject("Selettore cartella non disponibile");return;}
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        try{startActivityForResult(call,intent,"onBooksFolderResult");}catch(Exception e){bookPickerBusy.set(false);call.reject("Selettore cartella non disponibile");}
    }
    @ActivityCallback private void onBooksFolderResult(PluginCall call,ActivityResult result){
        bookPickerBusy.set(false);if(call==null)return;
        Uri uri=result.getData()==null?null:result.getData().getData();JSObject out=new JSObject();
        if(result.getResultCode()!=Activity.RESULT_OK||uri==null){out.put("selected",false);call.resolve(out);return;}
        if(!"content".equals(uri.getScheme())||!DocumentsContract.isTreeUri(uri)){call.reject("Cartella non valida");return;}
        try{getContext().getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Uri old=bookTree();bookFolderPrefs().edit().putString(BOOK_FOLDER,uri.toString()).apply();bookScanFiles.clear();if(old!=null&&!old.equals(uri))releaseBookTree(old);
            out.put("selected",true);out.put("changed",!uri.equals(old));call.resolve(out);
        }catch(Exception e){call.reject("Non è stato possibile conservare l'autorizzazione alla cartella");}
    }
    @PluginMethod public void forgetBooksFolder(PluginCall call){
        if(!trustedLocalPage()||bookScanBusy.get()){call.reject("Cartella occupata");return;}
        Uri old=bookTree();bookFolderPrefs().edit().remove(BOOK_FOLDER).apply();bookScanFiles.clear();releaseBookTree(old);call.resolve();
    }
    private static class BookDirectory { final String id,collection;final int depth;BookDirectory(String id,String collection,int depth){this.id=id;this.collection=collection;this.depth=depth;} }
    @PluginMethod public void listBooksFolder(PluginCall call){
        if(!trustedLocalPage()||!bookScanBusy.compareAndSet(false,true)){call.reject("Scansione non disponibile");return;}
        new Thread(()->{
            try{
                Uri tree=bookTree();JSObject out=new JSObject();JSArray files=new JSArray();out.put("configured",tree!=null);out.put("files",files);
                if(tree==null){out.put("truncated",false);call.resolve(out);return;}
                ConcurrentHashMap<String,Uri> next=new ConcurrentHashMap<>();ArrayDeque<BookDirectory> dirs=new ArrayDeque<>();
                dirs.add(new BookDirectory(DocumentsContract.getTreeDocumentId(tree),"Importati",0));Set<String> visited=new HashSet<>();int examined=0;boolean limited=false;
                String[] columns={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_SIZE,DocumentsContract.Document.COLUMN_LAST_MODIFIED};
                while(!dirs.isEmpty()&&files.length()<600&&examined<4000){
                    BookDirectory dir=dirs.removeFirst();if(!visited.add(dir.id))continue;
                    Uri child=DocumentsContract.buildChildDocumentsUriUsingTree(tree,dir.id);
                    try(Cursor c=getContext().getContentResolver().query(child,columns,null,null,null)){
                        if(c==null)continue;
                        while(c.moveToNext()&&examined++<4000&&files.length()<600){
                            String id=c.getString(0),name=c.getString(1),mime=c.getString(2);if(id==null||name==null)continue;
                            if(DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)){
                                if(dir.depth<10)dirs.add(new BookDirectory(id,name.substring(0,Math.min(60,name.length())),dir.depth+1));else limited=true;continue;
                            }
                            if(!name.toLowerCase(Locale.ROOT).matches(".*\\.(pdf|epub|txt)$"))continue;
                            long size=c.isNull(3)?-1:c.getLong(3); // Include rejected candidates in the anonymous import summary.
                            String key=UUID.nameUUIDFromBytes((tree.toString()+"\\n"+id).getBytes(StandardCharsets.UTF_8)).toString();
                            Uri doc=DocumentsContract.buildDocumentUriUsingTree(tree,id);next.put(key,doc);
                            JSObject item=new JSObject();item.put("id",key);item.put("name",name.substring(0,Math.min(300,name.length())));item.put("collection",dir.collection);item.put("size",size);item.put("modified",c.isNull(4)?0:c.getLong(4));files.put(item);
                        }
                    }
                }
                if(!tree.equals(bookTree())){call.reject("Cartella cambiata");return;}
                bookScanFiles.clear();bookScanFiles.putAll(next);out.put("truncated",limited||!dirs.isEmpty()||examined>=4000||files.length()>=600);call.resolve(out);
            }catch(Exception e){call.reject("Cartella non accessibile: selezionala di nuovo");}
            finally{bookScanBusy.set(false);}
        }).start();
    }
    @PluginMethod public void readBooksFolderFile(PluginCall call){
        if(!trustedLocalPage()){call.reject("File non disponibile");return;}
        Uri uri=bookScanFiles.get(call.getString("id",""));if(uri==null){call.reject("File non più disponibile");return;}
        new Thread(()->{
            try(InputStream in=getContext().getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                if(in==null){call.reject("File non disponibile");return;}byte[] buffer=new byte[32768];int n,total=0;
                while((n=in.read(buffer))!=-1){total+=n;if(total>BOOK_MAX){call.reject("File troppo grande");return;}out.write(buffer,0,n);}
                if(total==0){call.reject("File vuoto");return;}
                JSObject data=new JSObject();data.put("base64",Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP));call.resolve(data);
            }catch(Exception e){call.reject("File non disponibile o troppo grande");}
        }).start();
    }

    private boolean production() {
        return "app.sfoglia.rss".equals(getContext().getPackageName()) && !FirebaseApp.getApps(getContext()).isEmpty();
    }
    private boolean trustedPage() {
        return production() && trustedLocalPage();
    }
    private boolean trustedLocalPage() {
        // Capacitor plugin methods may run on its worker thread; all WebView
        // access must run on the UI looper. A stalled or destroyed view is
        // rejected without bypassing the origin check or blocking the UI.
        final Handler main = new Handler(Looper.getMainLooper());
        return WebViewThreadGate.check(Looper.myLooper() == Looper.getMainLooper(),
            command -> { if (!main.post(command)) throw new IllegalStateException("UI unavailable"); },
            this::trustedLocalPageOnUi, 2000);
    }
    private boolean trustedLocalPageOnUi() {
        if (Looper.myLooper() != Looper.getMainLooper()) return false;
        if (getBridge() == null || getBridge().getWebView() == null) return false;
        String url = getBridge().getWebView().getUrl();
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equals(uri.getScheme()) && "localhost".equals(uri.getHost()) && uri.getPort() == -1;
    }
    private SharedPreferences prefs() { return getContext().getSharedPreferences("feedmiao_reporting", Context.MODE_PRIVATE); }
    private boolean consent() { return prefs().getBoolean(CONSENT, false); }

    private boolean checkedQueue = false;

    private final AtomicBoolean exportBusy = new AtomicBoolean(false);
    @PluginMethod public void saveExport(PluginCall call) {
        if (!trustedPage()) { call.reject("Export non disponibile"); return; }
        String filename = call.getString("filename", "");
        String content = call.getString("content", "");
        String mime = call.getString("mime", "");
        if (!filename.matches("[a-zA-Z0-9._-]{1,120}") || content.length() > 24 * 1024 * 1024 ||
            !("application/json".equals(mime) || "text/xml".equals(mime) || "text/plain".equals(mime))) {
            call.reject("File non valido"); return;
        }
        if (!exportBusy.compareAndSet(false, true)) { call.reject("Salvataggio in corso"); return; }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        try { startActivityForResult(call, intent, "onExportResult"); }
        catch (Exception e) { exportBusy.set(false); call.reject("Selettore file non disponibile"); }
    }

    @ActivityCallback private void onExportResult(PluginCall call, ActivityResult result) {
        if (call == null) { exportBusy.set(false); return; }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            exportBusy.set(false);
            JSObject response = new JSObject(); response.put("saved", false); call.resolve(response); return;
        }
        if (!"content".equals(uri.getScheme())) { exportBusy.set(false); call.reject("Destinazione non valida"); return; }
        new Thread(() -> {
            try {
                byte[] bytes = call.getString("content", "").getBytes(StandardCharsets.UTF_8);
                if (bytes.length > 24 * 1024 * 1024) throw new java.io.IOException("File troppo grande");
                try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new java.io.IOException("Destinazione non disponibile");
                    out.write(bytes); out.flush();
                }
                JSObject response = new JSObject(); response.put("saved", true); call.resolve(response);
            } catch (Exception e) { call.reject("Impossibile scrivere il file"); }
            finally { exportBusy.set(false); }
        }, "feedmiao-export").start();
    }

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

    @PluginMethod public void openYouTube(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!trustedLocalPage()) { call.reject("Pagina non autorizzata"); return; }
            try {
                java.net.URI url=java.net.URI.create(call.getString("url",""));
                String host=url.getHost();
                if(!"https".equalsIgnoreCase(url.getScheme())||url.getUserInfo()!=null||url.getPort()!=-1||host==null||
                    !java.util.Arrays.asList("youtube.com","www.youtube.com","m.youtube.com","youtu.be","music.youtube.com").contains(host.toLowerCase(java.util.Locale.ROOT))) {
                    call.reject("Link YouTube non valido"); return;
                }
                Intent intent=new Intent(Intent.ACTION_VIEW,Uri.parse(url.toString()));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                try { getActivity().startActivity(new Intent(intent).setPackage("com.google.android.youtube")); }
                catch(android.content.ActivityNotFoundException e) { getActivity().startActivity(intent); }
                call.resolve();
            } catch(Exception e) { call.reject("Impossibile aprire YouTube"); }
        });
    }

    @PluginMethod public void getLocalCrashLog(PluginCall call) {
        if (!trustedLocalPage()) { call.reject("Log non disponibile"); return; }
        new Thread(() -> {
            try {
                JSObject result = new JSObject();
                result.put("entries", LocalCrashHistory.read(getContext().getApplicationContext()));
                call.resolve(result);
            } catch (Exception e) { call.reject("Log non disponibile"); }
        }).start();
    }
    @PluginMethod public void clearLocalCrashLog(PluginCall call) {
        if (!trustedLocalPage()) { call.reject("Log non disponibile"); return; }
        new Thread(() -> {
            try { LocalCrashHistory.clear(getContext().getApplicationContext()); call.resolve(); }
            catch (Exception e) { call.reject("Log non disponibile"); }
        }).start();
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

    private final AtomicBoolean weatherSearchBusy = new AtomicBoolean(false);
    /** Explicit city lookup via the device's geocoder; no continuous location permission. */
    @PluginMethod public void weatherSearch(PluginCall call) {
      getActivity().runOnUiThread(() -> {
        String query = call.getString("query", "").trim();
        if (!trustedPage() || query.length() < 2 || query.length() > 80 || !Geocoder.isPresent()
            || !weatherSearchBusy.compareAndSet(false, true)) {
            call.reject("Ricerca città non disponibile"); return;
        }
        AtomicBoolean delivered = new AtomicBoolean(false);
        Runnable timeout = () -> {
            if (delivered.compareAndSet(false, true)) call.reject("Ricerca città non disponibile");
        };
        weatherHandler.postDelayed(timeout, 10000);
        new Thread(() -> {
            try {
                com.getcapacitor.JSArray places = new com.getcapacitor.JSArray();
                java.util.List<android.location.Address> addresses =
                    new Geocoder(getContext(), Locale.ITALIAN).getFromLocationName(query, 6);
                if (addresses != null) for (android.location.Address address : addresses) {
                    if (!address.hasLatitude() || !address.hasLongitude()) continue;
                    String city = address.getLocality();
                    if (city == null) city = address.getSubAdminArea();
                    if (city == null) city = query;
                    String country = address.getCountryName();
                    JSObject item = new JSObject();
                    item.put("name", country == null ? city : city + ", " + country);
                    item.put("latitude", Math.round(address.getLatitude()*10.0)/10.0);
                    item.put("longitude", Math.round(address.getLongitude()*10.0)/10.0);
                    places.put(item);
                }
                JSObject result = new JSObject(); result.put("places", places);
                if (delivered.compareAndSet(false, true)) call.resolve(result);
            } catch (Exception ex) {
                if (delivered.compareAndSet(false, true)) call.reject("Ricerca città non disponibile");
            } finally {
                weatherHandler.removeCallbacks(timeout);
                weatherSearchBusy.set(false);
            }
        }, "feedmiao-weather-search").start();
      });
    }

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
