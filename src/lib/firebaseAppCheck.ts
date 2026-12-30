import type {FirebaseApp} from 'firebase/app';
import {CustomProvider, ReCaptchaEnterpriseProvider, initializeAppCheck} from 'firebase/app-check';
import {isNativeAndroid,nativeServices} from './nativeServices';
const initialized=new WeakSet<FirebaseApp>();
/** Opt-in during telemetry rollout. Never block older installations before monitoring. */
export function prepareAppCheck(app:FirebaseApp):void {
  if(import.meta.env.VITE_FIREBASE_APP_CHECK_ENABLED!=='true'||initialized.has(app)||typeof window==='undefined')return;
  try {
    const native=isNativeAndroid()?nativeServices():undefined;
    const siteKey=import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY;
    if(isNativeAndroid()&&!native)return;
    const provider=native?new CustomProvider({getToken:()=>native.getAppCheckToken()}):siteKey?new ReCaptchaEnterpriseProvider(siteKey):null;
    if(!provider)return;
    initializeAppCheck(app,{provider,isTokenAutoRefreshEnabled:true});
    initialized.add(app);
  }catch{/* Monitoring rollout: do not prevent app startup. */}
}
