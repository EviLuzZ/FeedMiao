export type LaunchExperience='setup'|'changelog'|null;
const KEY='feedmiao-last-seen-version-v1';
const SETUP='feedmiao-setup-complete-v1';
const LEGACY_KEYS=['sfoglia_theme_v2','sfoglia_local_feeds_v1','feedmiao_gesture_tutorial_seen_v1','feedmiao-contribution-v1'];
export function initialLaunchExperience(version:string,storage:Pick<Storage,'getItem'>=localStorage):LaunchExperience{
  try {
    const seen=storage.getItem(KEY);
    if(seen===version)return null;
    if(storage.getItem(SETUP)==='pending')return 'setup';
    if(seen||storage.getItem(SETUP)||LEGACY_KEYS.some(key=>storage.getItem(key)!==null))return 'changelog';
    return 'setup';
  }catch{return null;}
}
export function markSetupPending(storage:Pick<Storage,'getItem'|'setItem'>=localStorage){
  try{if(!storage.getItem(SETUP))storage.setItem(SETUP,'pending');}catch{/* optional */}
}
export function completeLaunchExperience(version:string,storage:Pick<Storage,'setItem'>=localStorage){
  try{storage.setItem(SETUP,'1');storage.setItem(KEY,version);}catch{/* app remains usable */}
}

const NOTIFICATION_CHOICE='feedmiao-notification-setup-v1';
export function needsNotificationSetup(storage:Pick<Storage,'getItem'>=localStorage){try{return storage.getItem(NOTIFICATION_CHOICE)===null;}catch{return false;}}
export function markNotificationSetup(storage:Pick<Storage,'setItem'>=localStorage){try{storage.setItem(NOTIFICATION_CHOICE,'1');}catch{/* optional */}}
