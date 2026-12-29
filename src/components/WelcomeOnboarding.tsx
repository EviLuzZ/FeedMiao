import {Send,ShoppingBag} from 'lucide-react';
import {AppIcon} from './FeedMiaoLogo';
import {APP_NAME} from '../lib/appInfo';
import {StarterFeedPicker} from './StarterFeedPicker';
import type {StarterFeedInput} from '../lib/starterFeeds';
export type {StarterFeedInput} from '../lib/starterFeeds';

interface WelcomeOnboardingProps{
  onAddStarterFeeds:(feeds:StarterFeedInput[])=>void;
  onOpenSites:()=>void;
  onOpenTelegram:()=>void;
  onOpenAmazon:()=>void;
}
export function WelcomeOnboarding({onAddStarterFeeds,onOpenSites,onOpenTelegram,onOpenAmazon}:WelcomeOnboardingProps){
  return <section aria-label={'Benvenuto su '+APP_NAME} className="rounded-3xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/25 shadow-sm overflow-hidden">
    <div aria-hidden className="h-1.5 w-full pastel-ribbon"/>
    <div className="p-5 sm:p-7 space-y-5">
      <div className="flex items-center gap-3"><AppIcon width={56} height={56} className="w-14 h-14"/><div><h2 className="font-editorial text-2xl font-semibold">Benvenuto su {APP_NAME}</h2><p className="text-sm text-pal-muted dark:text-pal-lilac">Tutte le tue fonti, in un’unica app.</p></div></div>
      <StarterFeedPicker onAdd={onAddStarterFeeds}/>
      <button type="button" onClick={onOpenSites} className="w-full min-h-11 rounded-xl border border-pal-lilac/60 text-sm font-medium">Aggiungi un sito a mano</button>
      <div className="flex flex-wrap gap-3 justify-center border-t border-pal-lilac/60 pt-3">
        <button type="button" onClick={onOpenTelegram} className="min-h-11 inline-flex items-center gap-1.5 text-xs font-medium text-pal-royal dark:text-pal-amethyst"><Send className="w-4 h-4"/> Collega Telegram</button>
        <button type="button" onClick={onOpenAmazon} className="min-h-11 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"><ShoppingBag className="w-4 h-4"/> Segui un prezzo Amazon</button>
      </div>
    </div>
  </section>;
}
