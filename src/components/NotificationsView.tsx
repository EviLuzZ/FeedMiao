import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Rss, Send, ShoppingBag, LayoutGrid,
  Bell,
  Calendar,
  CheckCheck,
  ChevronRight,
  Clock,
  ExternalLink,
  Moon,
  Plus,
  SlidersHorizontal,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation';
import {
  alertCategory, type AlertCategory,
  getNotificationPermissionState,
  hasNativeBackgroundDigest,
  hasNativeNotifications,
  normalizeTagLabel,
  openNativeNotificationSettings,
  requestNotificationPermission,
  SUGGESTED_NOTIFICATION_TAGS,
  type NotificationSettings,
  type TagNotificationItem,
} from '../lib/notifications';
import { formatDigestTime, type DigestSettings } from '../lib/readerTools';
import type { NotificationSubSection } from '../lib/settingsPrefs';
import {sectionTabsClass,sectionTabClass} from './SectionControls';
import type {DigestSnapshot} from '../lib/digestNotification';
import { MainSectionHeader } from './MainSectionHeader';
import { formatRelativeTimeIt } from '../types/feed';

interface NotificationsViewProps {
  onBack?: () => void;
  initialSection?: NotificationSubSection;
  alertsOnly?: boolean;
  onOpenNotificationSettings?: () => void;
  onOpenTagControl?:()=>void;
  onOpenSearch?: () => void;
  settings: NotificationSettings;
  onUpdateSettings: (next: NotificationSettings) => void;
  history: TagNotificationItem[];
  latestDigest?:DigestSnapshot|null;
  onOpenDigest?:(digest:DigestSnapshot)=>void;
  onMarkAllRead: () => void;
  onClearHistory: () => void;
  onOpenNotification: (item: TagNotificationItem) => void;
  availableCategories: string[];
  showAppIcon?: boolean;
  digestSettings?: DigestSettings;
  onUpdateDigestSettings?: (next: DigestSettings) => void;
  onSendDigestNow?: () => boolean;
}

function SubPageHeader({
  title,
  backLabel,
  onBack,
}: {
  title: string;
  backLabel: string;
  onBack?: () => void;
}) {
  return (
    <header className="flex items-center gap-1.5 min-w-0">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={2} />
        </button>
      )}
      <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
        {title}
      </h1>
    </header>
  );
}

function ToggleSwitch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
        checked
          ? 'bg-pal-royal dark:bg-pal-amethyst'
          : 'bg-pal-lilac/80 dark:bg-white/[0.18]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg shadow-xs transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function NotificationsView({
  onBack,
  initialSection = 'menu',
  alertsOnly = false,
  onOpenNotificationSettings,
  onOpenTagControl,
  onOpenSearch,
  settings,
  onUpdateSettings,
  history, latestDigest, onOpenDigest,
  onMarkAllRead,
  onClearHistory,
  onOpenNotification,
  availableCategories,
  showAppIcon = true,
  digestSettings,
  onUpdateDigestSettings,
  onSendDigestNow,
}: NotificationsViewProps) {
  const [section, setSection] = useState<NotificationSubSection>(initialSection);
  const [tagInput, setTagInput] = useState('');
  const [tagFeedback, setTagFeedback] = useState<string | null>(null);
  const [digestTestNotice, setDigestTestNotice] = useState<string | null>(null);
  const [permNotice, setPermNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [permState, setPermState] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >(() => getNotificationPermissionState());
  const nativeAttemptedRef = useRef(false);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  useBackHandler(!alertsOnly && section !== 'menu', 70, () => {
    setSection('menu');
    return true;
  });

  useEffect(() => {
    const syncPerm = () => {
      const next = getNotificationPermissionState();
      setPermState(next);
      if (next === 'granted') {
        setPermNotice(null);
      }
    };
    const permissionPoll=window.setInterval(()=>{if(document.visibilityState==='visible')syncPerm();},1500);
    window.addEventListener('focus', syncPerm);
    document.addEventListener('visibilitychange', syncPerm);
    return () => {
      window.clearInterval(permissionPoll);
      window.removeEventListener('focus', syncPerm);
      document.removeEventListener('visibilitychange', syncPerm);
    };
  }, []);

  const [alertFilter,setAlertFilter]=useState<AlertCategory|'all'>('all');
  const visibleHistory=useMemo(()=>history.filter(n=>alertFilter==='all'||alertCategory(n)===alertFilter),[history,alertFilter]);
  const unreadCount = useMemo(
    () => history.filter((item) => !item.read).length,
    [history]
  );

  const suggestions = useMemo(() => {
    const lowerTags = new Set(settings.tags.map((t) => t.toLowerCase()));
    const pool = [...availableCategories, ...SUGGESTED_NOTIFICATION_TAGS];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of pool) {
      const clean = normalizeTagLabel(raw);
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (lowerTags.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      out.push(clean);
      if (out.length >= 12) break;
    }
    return out;
  }, [availableCategories, settings.tags]);

  const addTag = (raw: string) => {
    const clean = normalizeTagLabel(raw);
    if (!clean) return;
    if (settings.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagFeedback(`Il tag «${clean}» è già attivo.`);
      return;
    }
    if (settings.tags.length >= 30) {
      setTagFeedback('Puoi seguire fino a 30 tag contemporaneamente.');
      return;
    }
    onUpdateSettings({
      ...settings,
      enabled: true,
      tags: [...settings.tags, clean],
    });
    setTagInput('');
    setTagFeedback(null);
  };

  const handleSubmitTag = (event: FormEvent) => {
    event.preventDefault();
    addTag(tagInput);
  };

  const removeTag = (target: string) => {
    onUpdateSettings({
      ...settings,
      tags: settings.tags.filter((t) => t !== target),
    });
  };

  const handleToggleEnabled = async () => {
    const nextEnabled = !settings.enabled;
    onUpdateSettings({
      ...settings,
      enabled: nextEnabled,
    });
    if (nextEnabled && permState === 'default') {
      const result = await requestNotificationPermission();
      setPermState(result);
    }
  };

  const handleEnableSystemNotifications = async () => {
    setPermNotice(null);

    if (hasNativeNotifications()) {
      if (nativeAttemptedRef.current) {
        openNativeNotificationSettings();
        return;
      }
      nativeAttemptedRef.current = true;
      const result = await requestNotificationPermission();
      setPermState(result);
      if (result !== 'granted') setPermNotice('Se non compare la richiesta Android, tocca di nuovo per aprire le impostazioni del dispositivo.');
      return;
    }

    if (permState === 'denied') {
      setPermNotice(
        'Le notifiche sono bloccate nel browser. Abilitale dalle impostazioni del sito o dall’icona nella barra degli indirizzi.'
      );
      return;
    }

    const result = await requestNotificationPermission();
    setPermState(result);
    if (result === 'denied') {
      setPermNotice(
        'Permesso negato. Puoi riabilitare le notifiche dalle impostazioni del browser.'
      );
    }
  };

  const systemStatusLabel =
    permState === 'granted'
      ? 'Attive'
      : permState === 'denied'
        ? 'Bloccate'
        : permState === 'unsupported'
          ? 'Non supportate'
          : hasNativeNotifications()
            ? 'Bloccate'
            : 'Non attive';

  const needsPermissionAction = permState === 'denied' || permState === 'default';
  const backgroundEnabled = settings.backgroundEnabled !== false;
  const quietHoursSummary = settings.quietHoursEnabled
    ? `${settings.quietHoursStart || '22:30'}–${settings.quietHoursEnd || '07:30'}`
    : 'Disattivo';

  /* -------------------------------------------------------------------------- */
  /* ALERTS TAB (alertsOnly === true)                                           */
  /* -------------------------------------------------------------------------- */

  if (alertsOnly) {
    return (
      <section className="max-w-3xl mx-auto space-y-3 pb-6">
        <MainSectionHeader title="Avvisi" showIcon={showAppIcon} actions={<>
          {onOpenSearch && <button type="button" onClick={onOpenSearch} aria-label="Cerca in FeedMiao" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-pal-royal dark:text-pal-lilac"><Search className="w-5 h-5" /></button>}
          {onOpenNotificationSettings && (
            <button
              type="button"
              onClick={onOpenNotificationSettings}
              aria-label="Gestisci tag e notifiche in Opzioni"
              title="Gestisci tag e notifiche"
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-semibold text-pal-royal dark:text-pal-amethyst hover:bg-pal-mist dark:hover:bg-white/[0.06] shrink-0 transition-colors"
            >
              <SlidersHorizontal className="w-5 h-5" />
            </button>
          )}
        </>} />

        <div className={sectionTabsClass}>{([{id:'all',label:'Tutti',Icon:LayoutGrid},{id:'feed',label:'Feed',Icon:Rss},{id:'telegram',label:'Telegram',Icon:Send},{id:'amazon',label:'Amazon',Icon:ShoppingBag}] as const).map(({id,label,Icon})=>{const count=history.filter(n=>!n.read&&(id==='all'||alertCategory(n)===id)).length;return <button key={id} type="button" aria-pressed={alertFilter===id} className={sectionTabClass(alertFilter===id)} onClick={()=>setAlertFilter(id)}><Icon className="w-4 h-4 shrink-0"/><span>{label}</span>{count>0&&<span className="rounded-full bg-pal-royal text-white px-1 text-[9px]">{count>99?'99+':count}</span>}</button>})}</div>
        {latestDigest&&onOpenDigest&&(alertFilter==='all'||alertFilter==='feed')&&<button type="button" onClick={()=>onOpenDigest(latestDigest)} className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 text-left"><Calendar className="w-5 h-5 text-pal-royal dark:text-pal-amethyst"/><span className="flex-1 min-w-0"><strong className="block text-sm">Ultimo digest</strong><span className="text-xs text-pal-muted dark:text-pal-lilac">{formatRelativeTimeIt(new Date(latestDigest.createdAt).toISOString())}</span></span><ChevronRight className="w-4 h-4"/></button>}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
              Avvisi recenti
              {unreadCount > 0 && (
                <span className="ml-2 font-mono text-xs font-semibold text-pal-royal dark:text-pal-amethyst">
                  ({unreadCount} {unreadCount === 1 ? 'nuovo' : 'nuovi'})
                </span>
              )}
            </h2>

            {history.length > 0 && (
              <div className="flex items-center gap-3">
                {unreadCount > 0 && !confirmClear && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 min-h-[36px] text-xs font-semibold text-pal-royal dark:text-pal-amethyst hover:underline"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Leggi tutti</span>
                  </button>
                )}
                {confirmClear ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearHistory();
                        setConfirmClear(false);
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                    >
                      Conferma
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="min-h-[36px] px-3 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-white/[0.12] text-xs font-medium text-pal-muted dark:text-pal-lilac"
                    >
                      Annulla
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1 min-h-[36px] text-xs font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Svuota tutto</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {visibleHistory.length > 0 ? (
            <div className="divide-y divide-pal-lilac/45 dark:divide-white/[0.07]">
              {visibleHistory.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenNotification(item)}
                  className="w-full py-3 min-h-[52px] text-left flex items-start gap-3 hover:opacity-85 transition-opacity"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                      item.read
                        ? 'bg-pal-lilac/60 dark:bg-white/20'
                        : 'bg-pal-royal dark:bg-pal-amethyst'
                    }`}
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-[11px] font-semibold text-pal-royal dark:text-pal-amethyst truncate">
                      {item.matchedTags.map((t) => item.kind==='amazon_price'?t:`#${t}`).join(' · ')}
                      <span className="font-normal text-pal-muted dark:text-pal-lilac">
                        {' '}
                        · {item.sourceName} · {formatRelativeTimeIt(item.receivedAt)}
                      </span>
                    </p>
                    <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                      {item.title}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                {alertFilter!=='all' ? 'Nessun avviso in questa categoria.' : settings.tags.length === 0 && (settings.feedTags?.length ?? 0) === 0 && (settings.telegramGlobalTags?.length ?? 0) === 0
                  ? 'Non hai ancora impostato nessun tag. Aggiungili nelle opzioni per ricevere gli avvisi qui.'
                  : 'Quando usciranno nuovi articoli che corrispondono ai tuoi tag, li troverai elencati anche qui.'}
              </p>
              {alertFilter==='all' && onOpenNotificationSettings &&
                settings.tags.length === 0 && (settings.feedTags?.length ?? 0) === 0 &&
                (settings.telegramGlobalTags?.length ?? 0) === 0 && (
                  <button
                    type="button"
                    onClick={onOpenNotificationSettings}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Imposta tag in Opzioni</span>
                  </button>
                )}
            </div>
          )}
        </div>
      </section>
    );
  }

  /* -------------------------------------------------------------------------- */
  /* SUB-SCREEN: ARGOMENTI SEGUITI                                              */
  /* -------------------------------------------------------------------------- */

  if (section === 'tags') {
    return (
      <section className="max-w-2xl mx-auto space-y-3 pb-6">
        <SubPageHeader
          title="Centro tag e notifiche"
          backLabel="Torna a Notifiche"
          onBack={() => {
            setTagFeedback(null);
            setSection('menu');
          }}
        />

        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Aggiungi parola chiave
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-3.5 space-y-2.5">
            <form onSubmit={handleSubmitTag} className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => {
                  setTagInput(e.target.value);
                  if (tagFeedback) setTagFeedback(null);
                }}
                placeholder="Es. Formula 1, AI, Cinema, Apple…"
                maxLength={36}
                aria-label="Nuova parola chiave per le notifiche"
                className="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-xl bg-pal-mist/70 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:border-pal-royal dark:focus:border-pal-amethyst"
              />
              <button
                type="submit"
                disabled={!tagInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-white dark:text-pal-dark-bg text-sm font-semibold disabled:opacity-45 shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Aggiungi</span>
              </button>
            </form>

            {tagFeedback && (
              <p role="status" className="px-0.5 text-xs font-medium text-pal-royal dark:text-pal-amethyst">
                {tagFeedback}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="px-1 flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Tag configurati ({settings.tags.length})
            </h2>
            {!settings.enabled && settings.tags.length > 0 && (
              <span className="text-[11px] font-medium text-pal-royal dark:text-pal-amethyst">
                Notifiche per tag spente
              </span>
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
            {settings.tags.length > 0 ? (
              <div className="divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
                {settings.tags.map((tag) => (
                  <div
                    key={tag}
                    className="px-4 py-2 min-h-[48px] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Tag
                        className="w-[17px] h-[17px] text-pal-royal dark:text-pal-amethyst shrink-0"
                        strokeWidth={1.8}
                      />
                      <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                        {tag}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      aria-label={`Rimuovi argomento ${tag}`}
                      className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] -mr-2 rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.06] hover:text-pal-deep dark:hover:text-white transition-colors shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-4 py-4 text-[13px] text-pal-muted dark:text-pal-lilac/80">
                Nessun argomento configurato. Aggiungi una parola chiave o scegli dai suggerimenti qui sotto.
              </p>
            )}
          </div>
        </div>

        {suggestions.length > 0 && (
          <div className="space-y-2">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Suggerimenti rapidi
            </h2>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => addTag(tag)}
                  className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/65 dark:border-white/[0.1] text-xs font-medium text-pal-deep dark:text-pal-mist hover:bg-pal-mist/80 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-pal-royal dark:text-pal-amethyst shrink-0" />
                  <span>{tag}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  /* -------------------------------------------------------------------------- */
  /* SUB-SCREEN: CONFIGURA DIGEST                                               */
  /* -------------------------------------------------------------------------- */

  if (section === 'digest' && digestSettings && onUpdateDigestSettings) {
    return (
      <section className="max-w-2xl mx-auto space-y-3 pb-6">
        <SubPageHeader
          title="Configura digest"
          backLabel="Torna a Notifiche"
          onBack={() => {
            setDigestTestNotice(null);
            setSection('menu');
          }}
        />

        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Programmazione
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
            <label className="w-full px-4 py-3 min-h-[54px] flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3.5 min-w-0">
                <Clock
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                  Orario
                </span>
              </div>
              <input
                type="time"
                value={formatDigestTime(digestSettings.hour, digestSettings.minute)}
                onChange={(e) => {
                  const [hStr, mStr] = e.target.value.split(':');
                  const hour = Number(hStr);
                  const minute = Number(mStr);
                  if (Number.isFinite(hour) && Number.isFinite(minute)) {
                    onUpdateDigestSettings({ ...digestSettings, hour, minute });
                  }
                }}
                className="min-h-[40px] px-3 rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] font-mono tabular-nums text-sm font-medium text-pal-deep dark:text-pal-mist focus:outline-none focus:border-pal-royal dark:focus:border-pal-amethyst"
              />
            </label>

            <div className="px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Calendar
                    className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                    strokeWidth={1.8}
                  />
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                      Numero di notizie
                    </p>
                    <p className="text-[12px] text-pal-muted dark:text-pal-lilac/80">
                      Notizie non lette delle ultime 24 ore incluse nel riepilogo.
                    </p>
                  </div>
                </div>
              </div>

              <div
                role="radiogroup"
                aria-label="Numero massimo di notizie nel digest"
                className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/75 border border-pal-lilac/65 dark:border-white/[0.08]"
              >
                {([5, 8, 10] as const).map((count) => {
                  const active = digestSettings.maxItems === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onUpdateDigestSettings({ ...digestSettings, maxItems: count })
                      }
                      className={`min-h-[42px] rounded-lg text-sm font-semibold font-mono tabular-nums transition-colors ${
                        active
                          ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                          : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
            </div>

            {onSendDigestNow && (
              <button
                type="button"
                onClick={() => {
                  const sent = onSendDigestNow();
                  setDigestTestNotice(
                    sent
                      ? 'Anteprima del riepilogo inviata.'
                      : 'Nessuna notizia non letta recente o notifiche di sistema non attive.'
                  );
                }}
                className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center gap-3.5 text-left transition-colors"
              >
                <Bell
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-royal dark:text-pal-amethyst">
                  Prova ora
                </span>
              </button>
            )}
          </div>

          {digestTestNotice && (
            <p
              role="status"
              className="px-1 pt-1 text-xs font-medium text-pal-royal dark:text-pal-amethyst"
            >
              {digestTestNotice}
            </p>
          )}

          <p className="px-1 pt-0.5 text-[12px] leading-relaxed text-pal-muted dark:text-pal-lilac/75">
            {!digestSettings.enabled
              ? 'Il digest giornaliero è disattivato: nessun invio automatico verrà programmato.'
              : hasNativeBackgroundDigest()
                ? backgroundEnabled
                  ? 'L’invio in background dipende dalle finestre consentite da Android.'
                  : 'Attiva il controllo in background in Tag e notifiche per riceverlo anche ad app chiusa.'
                : 'Il riepilogo raccoglie le notizie non lette delle ultime 24 ore.'}
          </p>
        </div>
      </section>
    );
  }

  /* -------------------------------------------------------------------------- */
  /* SUB-SCREEN: ORARI DI SILENZIO                                              */
  /* -------------------------------------------------------------------------- */

  if (section === 'quietHours') {
    const quietEnabled = Boolean(settings.quietHoursEnabled);

    return (
      <section className="max-w-2xl mx-auto space-y-3 pb-6">
        <SubPageHeader
          title="Orari di silenzio"
          backLabel="Torna a Notifiche"
          onBack={() => setSection('menu')}
        />

        <div className="space-y-1.5">
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
            <div className="px-4 py-3 min-h-[52px] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Moon
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                  Attiva orari di silenzio
                </span>
              </div>
              <ToggleSwitch
                checked={quietEnabled}
                label="Attiva orari di silenzio"
                onToggle={() =>
                  onUpdateSettings({
                    ...settings,
                    quietHoursEnabled: !quietEnabled,
                  })
                }
              />
            </div>

            {quietEnabled && (
              <>
                <label className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                    Dalle
                  </span>
                  <input
                    type="time"
                    value={settings.quietHoursStart || '22:30'}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        quietHoursStart: e.target.value || '22:30',
                      })
                    }
                    className="min-h-[40px] px-3 rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] font-mono tabular-nums text-sm font-medium text-pal-deep dark:text-pal-mist"
                  />
                </label>

                <label className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                    Alle
                  </span>
                  <input
                    type="time"
                    value={settings.quietHoursEnd || '07:30'}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        quietHoursEnd: e.target.value || '07:30',
                      })
                    }
                    className="min-h-[40px] px-3 rounded-xl bg-pal-mist/75 dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] font-mono tabular-nums text-sm font-medium text-pal-deep dark:text-pal-mist"
                  />
                </label>
              </>
            )}
          </div>

          <p className="px-1 pt-0.5 text-[12px] leading-relaxed text-pal-muted dark:text-pal-lilac/75">
            Sospende le notifiche di sistema nella fascia oraria scelta. Gli avvisi in-app restano disponibili.
          </p>
        </div>
      </section>
    );
  }

  /* -------------------------------------------------------------------------- */
  /* MAIN NOTIFICHE MENU                                                        */
  /* -------------------------------------------------------------------------- */

  return (
    <section className="max-w-2xl mx-auto space-y-3 pb-6">
      <SubPageHeader
        title="Notifiche"
        backLabel="Torna alle opzioni"
        onBack={onBack}
      />

      {/* NOTIFICHE DI SISTEMA */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Notifiche di sistema
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <div className="px-4 py-3 min-h-[50px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <Bell
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Notifiche di sistema
              </span>
            </div>
            <span className="text-[13px] text-pal-muted dark:text-pal-lilac/80 shrink-0">
              {systemStatusLabel}
            </span>
          </div>

          {needsPermissionAction && (
            <button
              type="button"
              onClick={() => void handleEnableSystemNotifications()}
              className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center gap-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
            >
              <ExternalLink
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-royal dark:text-pal-amethyst">
                Abilita notifiche
              </span>
            </button>
          )}
        </div>

        {permNotice && (
          <p
            role="status"
            className="px-1 pt-0.5 text-[12px] leading-relaxed text-pal-muted dark:text-pal-lilac/80"
          >
            {permNotice}
          </p>
        )}
      </div>

      <div id="notification-background" className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">Attività in background</h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="font-medium text-sm">Controllo ad app chiusa</span>
            <ToggleSwitch checked={backgroundEnabled} label="Controllo ad app chiusa" onToggle={()=>{onUpdateSettings({...settings,backgroundEnabled:!backgroundEnabled});if(!backgroundEnabled && permState==='default')void handleEnableSystemNotifications();}}/>
          </div>
          {backgroundEnabled && <>
            <div className="p-3 space-y-2">
              <p className="text-xs text-pal-muted dark:text-pal-lilac">Frequenza in background</p>
              <div role="group" aria-label="Frequenza in background" className="grid grid-cols-3 gap-1 p-1 bg-pal-mist dark:bg-pal-dark-bg rounded-xl">
                {([15,30,60] as const).map(minutes=><button type="button" key={minutes} aria-pressed={(settings.backgroundIntervalMinutes??30)===minutes} onClick={()=>onUpdateSettings({...settings,backgroundIntervalMinutes:minutes})} className={`min-h-[42px] rounded-lg text-xs font-semibold ${(settings.backgroundIntervalMinutes??30)===minutes?'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg':'text-pal-muted dark:text-pal-lilac'}`}>{minutes} min</button>)}
              </div>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Solo su Wi-Fi</span>
              <ToggleSwitch checked={settings.backgroundWifiOnly===true} label="Solo su Wi-Fi" onToggle={()=>onUpdateSettings({...settings,backgroundWifiOnly:!settings.backgroundWifiOnly})}/>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Rispetta il risparmio energetico</span>
              <ToggleSwitch checked={settings.respectBatterySaver!==false} label="Rispetta il risparmio energetico" onToggle={()=>onUpdateSettings({...settings,respectBatterySaver:settings.respectBatterySaver===false})}/>
            </div>
          </>}
        </div>
        <p className="px-1 text-xs text-pal-muted dark:text-pal-lilac">Android gestisce automaticamente le finestre di aggiornamento. I prezzi Amazon vengono controllati al massimo ogni tre ore.</p>
      </div>

      {/* AVVISI PER TAG */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Avvisi per tag
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <div className="px-4 py-3 min-h-[50px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <Bell
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Notifiche per tag
              </span>
            </div>
            <ToggleSwitch
              checked={settings.enabled}
              label="Notifiche per tag"
              onToggle={() => void handleToggleEnabled()}
            />
          </div>

          <button
            type="button"
            onClick={() => onOpenTagControl?onOpenTagControl():setSection('tags')}
            className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Tag
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Argomenti seguiti
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {settings.tags.length+(settings.feedTags?.length??0)+(settings.telegramGlobalTags?.length??0)}
              </span>
              <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
            </div>
          </button>
        </div>

        <p className="px-1 pt-0.5 text-[12px] text-pal-muted dark:text-pal-lilac/75">
          Gli avvisi in-app restano disponibili.
        </p>
      </div>

      {/* RIEPILOGO */}
      {digestSettings && onUpdateDigestSettings && (
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Riepilogo
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
            <div className="px-4 py-3 min-h-[50px] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Calendar
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Digest giornaliero
                </span>
              </div>
              <ToggleSwitch
                checked={digestSettings.enabled}
                label="Digest giornaliero"
                onToggle={async () => {
                  const nextEnabled = !digestSettings.enabled;
                  onUpdateDigestSettings({ ...digestSettings, enabled: nextEnabled });
                  if (nextEnabled && permState === 'default') {
                    const result = await requestNotificationPermission();
                    setPermState(result);
                  }
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => setSection('digest')}
              className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Clock
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Configura digest
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {formatDigestTime(digestSettings.hour, digestSettings.minute)}
                </span>
                <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ORARI DI SILENZIO (funzionalità preservata in stile compatto) */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Non disturbare
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
          <button
            type="button"
            onClick={() => setSection('quietHours')}
            className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Moon
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Orari di silenzio
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {quietHoursSummary}
              </span>
              <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}

