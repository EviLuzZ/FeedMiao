package app.sfoglia.rss;

import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdLoader;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.nativead.MediaView;
import com.google.android.gms.ads.nativead.NativeAd;
import com.google.android.gms.ads.nativead.NativeAdView;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;
import java.util.HashMap;
import java.util.Map;

/** Stable opt-in preview. Only Google demo units can be requested by this build. */
@CapacitorPlugin(name="FeedMiaoAds")
public class FeedMiaoAdsPlugin extends Plugin {
    private static final String DEMO_UNIT="ca-app-pub-3940256099942544/2247696110";
    private final Map<String,Entry> entries=new HashMap<>();
    private boolean allowed=false,preparing=false,initialized=false,paused=false;
    private static class Entry {
        NativeAd ad;
        NativeAdView view;
        boolean dark;
    }
    private boolean trusted(){
        if(!"app.sfoglia.rss".equals(getContext().getPackageName())||getBridge()==null||getBridge().getWebView()==null)return false;
        String url=getBridge().getWebView().getUrl();
        if(url==null)return false;
        Uri uri=Uri.parse(url);
        return "https".equals(uri.getScheme())&&"localhost".equals(uri.getHost())&&uri.getPort()==-1;
    }
    private void resolve(PluginCall c,String key,boolean value){JSObject out=new JSObject();out.put(key,value);c.resolve(out);}
    private void result(PluginCall call,String key,boolean value,String stage,int code){
        JSObject out=new JSObject();out.put(key,value);out.put("stage",stage);out.put("code",code);call.resolve(out);
    }
    private void completeConsent(PluginCall call,ConsentInformation info,int code){
        if(!trusted()||!info.canRequestAds()){
            preparing=false;allowed=false;result(call,"allowed",false,"consent",code);return;
        }
        // Previously obtained consent may remain usable after a temporary UMP error.
        allowed=true;
        if(initialized){preparing=false;result(call,"allowed",true,"ready",code);return;}
        try{
            MobileAds.initialize(getContext(),status->{initialized=true;preparing=false;result(call,"allowed",true,"ready",code);});
        }catch(Exception e){preparing=false;allowed=false;result(call,"allowed",false,"sdk",-1);}
    }
    @PluginMethod public void prepare(PluginCall call){
        getActivity().runOnUiThread(()->{
            if(!trusted()){result(call,"allowed",false,"origin",-1);return;}
            if(preparing){result(call,"allowed",false,"busy",0);return;}
            if(allowed&&initialized){result(call,"allowed",true,"ready",0);return;}
            preparing=true;
            ConsentInformation info=UserMessagingPlatform.getConsentInformation(getContext());
            try{
                info.requestConsentInfoUpdate(getActivity(),new ConsentRequestParameters.Builder().build(),
                    ()->UserMessagingPlatform.loadAndShowConsentFormIfRequired(getActivity(),error->completeConsent(call,info,error==null?0:error.getErrorCode())),
                    error->completeConsent(call,info,error.getErrorCode()));
            }catch(Exception e){completeConsent(call,info,-1);}
        });
    }
    @PluginMethod public void privacy(PluginCall call){
        getActivity().runOnUiThread(()->{
            if(!trusted()){call.reject("Non disponibile");return;}
            ConsentInformation info=UserMessagingPlatform.getConsentInformation(getContext());
            if(info.getPrivacyOptionsRequirementStatus()!=ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED){call.reject("Nessun modulo di preferenze richiesto al momento");return;}
            hideAll();allowed=false;destroyAll();
            UserMessagingPlatform.showPrivacyOptionsForm(getActivity(),error->{
                if(error!=null){call.reject("Preferenze non disponibili");return;}
                call.resolve();
            });
        });
    }
    @PluginMethod public void loadAd(PluginCall call){
        getActivity().runOnUiThread(()->{
            String id=call.getString("id",""),placement=call.getString("placement","");
            if(!trusted()){result(call,"loaded",false,"origin",-1);return;}
            if(!allowed||!initialized){result(call,"loaded",false,"consent",0);return;}
            if(paused||entries.size()>=6){result(call,"loaded",false,"busy",0);return;}
            if(!id.matches("ad-[0-9]{1,10}")||!placement.matches("feed|today|reader|quest|test")||entries.containsKey(id)){result(call,"loaded",false,"slot",-1);return;}
            Entry e=new Entry();entries.put(id,e);
            try{
                new AdLoader.Builder(getContext(),DEMO_UNIT).forNativeAd(ad->{
                    if(entries.get(id)!=e||!allowed||!trusted()){ad.destroy();if(entries.get(id)==e)entries.remove(id);result(call,"loaded",false,"slot",0);return;}
                    e.ad=ad;result(call,"loaded",true,"loaded",0);
                }).withAdListener(new AdListener(){
                    @Override public void onAdFailedToLoad(LoadAdError error){if(entries.get(id)==e)entries.remove(id);result(call,"loaded",false,"admob",error.getCode());}
                }).build().loadAd(new AdRequest.Builder().build());
            }catch(Exception ex){entries.remove(id);result(call,"loaded",false,"sdk",-1);}
        });
    }
    private int dp(float v){return Math.round(v*getContext().getResources().getDisplayMetrics().density);}
    private TextView text(String value,int size,int color,int lines){
        TextView t=new TextView(getContext());t.setText(value==null?"":value);t.setTextSize(size);t.setTextColor(color);t.setMaxLines(lines);t.setEllipsize(android.text.TextUtils.TruncateAt.END);return t;
    }
    private NativeAdView createView(Entry e,boolean dark){
        NativeAd ad=e.ad;int fg=dark?Color.rgb(240,232,248):Color.rgb(30,23,42),muted=dark?Color.rgb(207,187,226):Color.rgb(88,70,111);
        NativeAdView v=new NativeAdView(getContext());
        GradientDrawable bg=new GradientDrawable();bg.setColor(dark?Color.rgb(35,28,44):Color.WHITE);bg.setCornerRadius(dp(16));bg.setStroke(dp(1),dark?Color.rgb(69,57,79):Color.rgb(225,213,241));v.setBackground(bg);
        LinearLayout outer=new LinearLayout(getContext());outer.setOrientation(LinearLayout.VERTICAL);outer.setPadding(dp(9),dp(6),dp(9),dp(8));v.addView(outer,new FrameLayout.LayoutParams(-1,-1));
        TextView label=text("Annuncio di test · Sponsorizzato",11,muted,1);
        LinearLayout.LayoutParams labelParams=new LinearLayout.LayoutParams(-1,dp(22));labelParams.rightMargin=dp(30);outer.addView(label,labelParams);
        LinearLayout row=new LinearLayout(getContext());row.setOrientation(LinearLayout.HORIZONTAL);row.setGravity(Gravity.CENTER_VERTICAL);outer.addView(row,new LinearLayout.LayoutParams(-1,0,1));
        MediaView media=new MediaView(getContext());row.addView(media,new LinearLayout.LayoutParams(dp(120),dp(120)));v.setMediaView(media);
        if(ad.getMediaContent()!=null)media.setMediaContent(ad.getMediaContent());
        LinearLayout copy=new LinearLayout(getContext());copy.setOrientation(LinearLayout.VERTICAL);copy.setPadding(dp(8),0,0,0);row.addView(copy,new LinearLayout.LayoutParams(0,-1,1));
        TextView headline=text(ad.getHeadline(),14,fg,2);headline.setTypeface(null,android.graphics.Typeface.BOLD);copy.addView(headline,new LinearLayout.LayoutParams(-1,-2));v.setHeadlineView(headline);
        TextView body=text(ad.getBody(),12,muted,2);copy.addView(body,new LinearLayout.LayoutParams(-1,0,1));v.setBodyView(body);if(ad.getBody()==null)body.setVisibility(View.GONE);
        TextView cta=text(ad.getCallToAction(),13,dark?Color.rgb(32,18,45):Color.WHITE,1);cta.setGravity(Gravity.CENTER);GradientDrawable pill=new GradientDrawable();pill.setCornerRadius(dp(10));pill.setColor(dark?Color.rgb(210,179,249):Color.rgb(78,36,149));cta.setBackground(pill);copy.addView(cta,new LinearLayout.LayoutParams(-1,dp(44)));v.setCallToActionView(cta);if(ad.getCallToAction()==null)cta.setVisibility(View.GONE);
        v.setNativeAd(ad);return v;
    }
    @PluginMethod public void positionAd(PluginCall call){
        getActivity().runOnUiThread(()->{
            Entry e=entries.get(call.getString("id",""));
            if(!trusted()||!allowed||paused||e==null||e.ad==null){resolve(call,"shown",false);return;}
            WebView web=getBridge().getWebView();
            View content=getActivity().findViewById(android.R.id.content);
            if(!(content instanceof FrameLayout)){resolve(call,"shown",false);return;}
            FrameLayout root=(FrameLayout)content;
            int viewport=call.getInt("viewport",0);if(viewport<=0){resolve(call,"shown",false);return;}
            float scale=(float)web.getWidth()/viewport;
            int x=Math.round(call.getInt("x",0)*scale),y=Math.round(call.getInt("y",0)*scale),w=Math.round(call.getInt("width",0)*scale),h=Math.round(call.getInt("height",0)*scale);
            if(x<0||y<0||w<dp(280)||h<dp(140)||x+w>web.getWidth()||y+h>web.getHeight()){if(e.view!=null)e.view.setVisibility(View.GONE);resolve(call,"shown",false);return;}
            boolean dark=call.getBoolean("dark",false);
            if(e.view==null||e.dark!=dark){if(e.view!=null)detach(e);e.dark=dark;e.view=createView(e,dark);root.addView(e.view,new FrameLayout.LayoutParams(w,h));}
            int[] webPos=new int[2],rootPos=new int[2];web.getLocationOnScreen(webPos);root.getLocationOnScreen(rootPos);
            FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(w,h);lp.leftMargin=x+webPos[0]-rootPos[0];lp.topMargin=y+webPos[1]-rootPos[1];e.view.setLayoutParams(lp);e.view.setVisibility(View.VISIBLE);resolve(call,"shown",true);
        });
    }
    private void detach(Entry e){if(e.view!=null){if(e.view.getParent() instanceof ViewGroup)((ViewGroup)e.view.getParent()).removeView(e.view);e.view.destroy();e.view=null;}}
    private void destroy(Entry e){detach(e);if(e.ad!=null){e.ad.destroy();e.ad=null;}}
    private void hideAll(){for(Entry e:entries.values())if(e.view!=null)e.view.setVisibility(View.GONE);}
    private void destroyAll(){for(Entry e:entries.values())destroy(e);entries.clear();}
    @PluginMethod public void hideAd(PluginCall call){getActivity().runOnUiThread(()->{Entry e=entries.get(call.getString("id",""));if(e!=null&&e.view!=null)e.view.setVisibility(View.GONE);call.resolve();});}
    @PluginMethod public void releaseAd(PluginCall call){getActivity().runOnUiThread(()->{Entry e=entries.remove(call.getString("id",""));if(e!=null)destroy(e);call.resolve();});}
    @Override protected void handleOnPause(){paused=true;hideAll();super.handleOnPause();}
    @Override protected void handleOnResume(){paused=false;super.handleOnResume();}
    @Override protected void handleOnDestroy(){destroyAll();super.handleOnDestroy();}
}
