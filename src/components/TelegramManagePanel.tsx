import { type FormEvent, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  Send,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  AUTO_REFRESH_OPTIONS,
  dispatchSystemTagNotification,
  getNotificationPermissionState,
  normalizeTagLabel,
  requestNotificationPermission,
  type AutoRefreshMinutes,
  type NotificationSettings,
} from '../lib/notifications';
import {
  fetchTelegramChannel,
  normalizeTelegramUsername,
  type TelegramChannel,
  type TelegramChannelStatus,
} from '../lib/telegram';
import { isSafeHttpUrl, type Article } from '../types/feed';
import { SourceFavicon } from './ArticleImage';

interface TelegramManagePanelProps {
  channels: TelegramChannel[];
  statuses: Record<string, TelegramChannelStatus>;
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  onAddChannel: (channel: TelegramChannel, initialPosts: Article[]) => void;
  onUpdateChannel: (channelId: string, patch: Partial<TelegramChannel>) => void;
  onRemoveChannel: (channelId: string) => void;
  onOpenPostsAfterAdd?: () => void;
  onOpenImport?: () => void;
}

const MAX_CHANNEL_TAGS = 20;
const MAX_GLOBAL_TG_TAGS = 30;

export function TelegramManagePanel({
  channels,
  statuses,
  notificationSettings,
  onUpdateNotificationSettings,
  onAddChannel,
  onUpdateChannel,
  onRemoveChannel,
  onOpenPostsAfterAdd,
  onOpenImport,
}: TelegramManagePanelProps) {
  const [channelInput, setChannelInput] = useState('');
  const [initialTagsInput, setInitialTagsInput] = useState('');
  const [globalTagDraft, setGlobalTagDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccess, setAddSuccess] = useState<string | null>(null);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [permState, setPermState] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >(() => getNotificationPermissionState());

  useEffect(() => {
    const syncPerm = () => setPermState(getNotificationPermissionState());
    window.addEventListener('focus', syncPerm);
    document.addEventListener('visibilitychange', syncPerm);
    return () => {
      window.removeEventListener('focus', syncPerm);
      document.removeEventListener('visibilitychange', syncPerm);
    };
  }, []);

  const pushEnabled = notificationSettings.telegramPushEnabled !== false;

  const handleTogglePush = async () => {
    const nextEnabled = !pushEnabled;
    onUpdateNotificationSettings({
      ...notificationSettings,
      telegramPushEnabled: nextEnabled,
    });
    setTestNotice(null);
    if (nextEnabled && permState === 'default') {
      const result = await requestNotificationPermission();
      setPermState(result);
    }
  };

  const handleRequestPermission = async () => {
    const result = await requestNotificationPermission();
    setPermState(result);
    setTestNotice(
      result === 'granted'
        ? 'Notifiche push abilitate sul dispositivo.'
        : result === 'denied'
          ? 'Permesso bloccato: puoi riattivarlo dalle impostazioni del browser o del telefono.'
          : null
    );
  };

  const handleSetInterval = (minutes: AutoRefreshMinutes) => {
    onUpdateNotificationSettings({
      ...notificationSettings,
      autoRefreshMinutes: minutes,
    });
  };

  const handleTestNotification = async () => {
    let currentPerm = permState;
    if (currentPerm === 'default') {
      currentPerm = await requestNotificationPermission();
      setPermState(currentPerm);
    }
    if (currentPerm !== 'granted') {
      setTestNotice(
        currentPerm === 'denied'
          ? 'Permesso notifiche bloccato dal dispositivo: abilitale dalle impostazioni di sistema.'
          : 'Notifiche di sistema non disponibili su questo dispositivo.'
      );
      return;
    }
    const ok = dispatchSystemTagNotification({
      id: `test_${Date.now()}`,
      articleKey: `tg_test_${Date.now()}`,
      matchedTags: ['Telegram'],
      title: 'Avviso di prova: le notifiche push Telegram sono attive.',
      sourceName: 'FeedMiao',
      category: 'Telegram',
      link: '',
      publishedAt: new Date().toISOString(),
      receivedAt: new Date().toISOString(),
      read: false,
    });
    setTestNotice(
      ok
        ? 'Notifica di prova inviata.'
        : 'Non è stato possibile inviare la notifica di prova.'
    );
  };

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = channelInput.trim();
    if (!raw) return;

    setAddError(null);
    setAddSuccess(null);

    const username = normalizeTelegramUsername(raw);
    if (!username) {
      setAddError(
        'Inserisci un nome canale o link Telegram pubblico valido (es. @nomecanale o https://t.me/nomecanale).'
      );
      return;
    }

    if (channels.some((c) => c.username === username)) {
      setAddError(`Il canale @${username} è già presente.`);
      return;
    }

    if (channels.length >= 25) {
      setAddError('Puoi collegare fino a 25 canali Telegram.');
      return;
    }

    setAdding(true);
    try {
      const result = await fetchTelegramChannel(username, {
        forceRefresh: true,
        category: 'Telegram',
      });

      const parsedTags = Array.from(
        new Set(
          initialTagsInput
            .split(',')
            .map(normalizeTagLabel)
            .filter(Boolean)
        )
      ).slice(0, MAX_CHANNEL_TAGS);

      const newChannel: TelegramChannel = {
        id: `tg_${result.username}`,
        username: result.username,
        name: result.title || `@${result.username}`,
        description: result.description || '',
        avatarUrl: result.avatarUrl || '',
        channelUrl: result.channelUrl || `https://t.me/${result.username}`,
        category: 'Telegram',
        tags: parsedTags,
        enabled: true,
        showInFeed: false,
        addedAt: new Date().toISOString(),
      };

      onAddChannel(newChannel, result.articles);
      setChannelInput('');
      setInitialTagsInput('');
      setAddSuccess(
        `«${newChannel.name}» aggiunto (${result.articles.length} post letti).`
      );
    } catch (err) {
      setAddError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossibile collegare questo canale Telegram.'
      );
    } finally {
      setAdding(false);
    }
  };

  const handleAddTagToChannel = (ch: TelegramChannel, rawTag: string) => {
    const clean = normalizeTagLabel(rawTag);
    if (!clean) return;
    if (ch.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagDrafts((prev) => ({ ...prev, [ch.id]: '' }));
      return;
    }
    if (ch.tags.length >= MAX_CHANNEL_TAGS) return;
    onUpdateChannel(ch.id, { tags: [...ch.tags, clean] });
    setTagDrafts((prev) => ({ ...prev, [ch.id]: '' }));
  };

  const handleRemoveTagFromChannel = (ch: TelegramChannel, target: string) => {
    onUpdateChannel(ch.id, {
      tags: ch.tags.filter((t) => t !== target),
    });
  };

  const telegramGlobalTags = notificationSettings.telegramGlobalTags ?? [];

  const handleAddGlobalTags = (rawInput: string) => {
    const incoming = rawInput
      .split(',')
      .map(normalizeTagLabel)
      .filter(Boolean);
    if (incoming.length === 0) return;

    const existingLower = new Set(telegramGlobalTags.map((t) => t.toLowerCase()));
    const next = [...telegramGlobalTags];
    for (const tag of incoming) {
      if (next.length >= MAX_GLOBAL_TG_TAGS) break;
      const lower = tag.toLowerCase();
      if (existingLower.has(lower)) continue;
      existingLower.add(lower);
      next.push(tag);
    }
    if (next.length !== telegramGlobalTags.length) {
      onUpdateNotificationSettings({
        ...notificationSettings,
        telegramGlobalTags: next,
      });
    }
    setGlobalTagDraft('');
  };

  const handleRemoveGlobalTag = (target: string) => {
    onUpdateNotificationSettings({
      ...notificationSettings,
      telegramGlobalTags: telegramGlobalTags.filter((t) => t !== target),
    });
  };

  return (
    <div className="space-y-5 max-w-3xl">
      {/* Push Notification Settings Card */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              {pushEnabled ? (
                <Bell className="w-5 h-5" />
              ) : (
                <BellOff className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Notifiche push Telegram
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Ricevi un avviso di sistema quando esce un nuovo post con uno dei tuoi tag nei canali attivi.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={pushEnabled}
            aria-label="Attiva notifiche push Telegram"
            onClick={() => void handleTogglePush()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors mt-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
              pushEnabled
                ? 'bg-pal-royal dark:bg-pal-amethyst'
                : 'bg-pal-lilac/70 dark:bg-pal-deep'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                pushEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {pushEnabled && permState !== 'granted' && permState !== 'unsupported' && (
          <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/80 dark:border-pal-amethyst/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
              {permState === 'denied'
                ? 'Le notifiche di sistema sono bloccate. Riceverai gli avvisi dentro l’app, oppure riattivale dalle impostazioni del dispositivo.'
                : 'Concedi il permesso al dispositivo per ricevere le notifiche push nella barra di stato.'}
            </p>
            {permState === 'default' && (
              <button
                type="button"
                onClick={() => void handleRequestPermission()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Abilita push</span>
              </button>
            )}
          </div>
        )}

        <div className="space-y-2.5 pt-1 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-deep dark:text-pal-mist">
              <Clock className="w-3.5 h-3.5 text-pal-royal dark:text-pal-lilac" />
              <span>Frequenza controllo</span>
            </div>
            {pushEnabled && permState !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void handleTestNotification()}
                className="text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline whitespace-nowrap"
              >
                Invia prova
              </button>
            )}
          </div>

          <div
            role="radiogroup"
            aria-label="Frequenza di controllo dei canali Telegram"
            className="grid grid-cols-3 gap-2 p-1.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
          >
            {AUTO_REFRESH_OPTIONS.map((opt) => {
              const active = notificationSettings.autoRefreshMinutes === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSetInterval(opt.id)}
                  className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                      : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {testNotice && (
            <p
              role="status"
              className="text-xs text-pal-royal dark:text-pal-lilac"
            >
              {testNotice}
            </p>
          )}
        </div>
      </div>

      {/* Global Telegram Tags Card */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Tag generali Telegram
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
              Una parola chiave qui genera notifiche e risultati tag su tutti i canali Telegram attivi, senza doverla ripetere canale per canale.
            </p>
          </div>
        </div>

        {telegramGlobalTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {telegramGlobalTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/35 text-xs font-medium text-pal-deep dark:text-pal-mist"
              >
                <Tag className="w-3 h-3 text-pal-royal dark:text-pal-lilac shrink-0" />
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveGlobalTag(tag)}
                  aria-label={`Rimuovi tag generale ${tag}`}
                  className="inline-flex items-center justify-center h-4 w-4 rounded hover:bg-pal-lilac/40 dark:hover:bg-pal-royal/50 text-pal-muted dark:text-pal-lilac"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAddGlobalTags(globalTagDraft);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={globalTagDraft}
            onChange={(e) => setGlobalTagDraft(e.target.value)}
            placeholder="Es. offerta, iPhone, aggiornamento (anche separati da virgola)"
            aria-label="Aggiungi tag generale per tutti i canali Telegram"
            maxLength={120}
            className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
          />
          <button
            type="submit"
            disabled={!globalTagDraft.trim() || telegramGlobalTags.length >= MAX_GLOBAL_TG_TAGS}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Aggiungi</span>
          </button>
        </form>
      </div>

      {/* Add Telegram Channel Card */}
      <form
        onSubmit={handleAddSubmit}
        className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
            <Send className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Aggiungi un canale pubblico
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
              Incolla il nome utente o il link del canale (senza bot o login). I post resteranno nella sezione Telegram separata dal Feed.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={channelInput}
            onChange={(e) => {
              setChannelInput(e.target.value);
              setAddError(null);
              setAddSuccess(null);
            }}
            placeholder="@nomecanale o https://t.me/nomecanale"
            aria-label="Nome o link del canale Telegram pubblico"
            className="w-full h-10 px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
          />

          <input
            type="text"
            value={initialTagsInput}
            onChange={(e) => setInitialTagsInput(e.target.value)}
            placeholder="Tag opzionali (es. Apple, Offerte, PS5)"
            aria-label="Tag iniziali separati da virgola"
            className="w-full h-10 px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
            Sono supportati solo i canali pubblici con anteprima web attiva.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenImport && (
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/35 hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Importa da Telegram</span>
              </button>
            )}
            <button
              type="submit"
              disabled={adding || !channelInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors whitespace-nowrap shrink-0"
            >
              {adding ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>{adding ? 'Verifica in corso…' : 'Aggiungi canale'}</span>
            </button>
          </div>
        </div>

        {addError && (
          <div
            role="alert"
            className="rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 px-3.5 py-2.5 text-xs leading-relaxed text-pal-deep dark:text-pal-mist"
          >
            {addError}
          </div>
        )}

        {addSuccess && (
          <div
            role="status"
            className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/80 dark:border-pal-amethyst/30 px-3.5 py-2.5 text-xs font-medium text-pal-deep dark:text-pal-mist flex items-center justify-between gap-3"
          >
            <span>{addSuccess}</span>
            {onOpenPostsAfterAdd && (
              <button
                type="button"
                onClick={onOpenPostsAfterAdd}
                className="font-semibold text-pal-royal dark:text-pal-lilac hover:underline whitespace-nowrap shrink-0"
              >
                Vedi post
              </button>
            )}
          </div>
        )}
      </form>

      {/* Channels List */}
      {channels.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-8 text-center space-y-2">
          <p className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
            Nessun canale Telegram collegato
          </p>
          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac max-w-md mx-auto">
            Aggiungi un canale pubblico qui sopra per leggere i post nella sezione Telegram e ricevere notifiche push sui tag che segui.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {channels.map((ch) => {
            const st = statuses[ch.id];
            const draft = tagDrafts[ch.id] ?? '';
            const safeChannelUrl = isSafeHttpUrl(ch.channelUrl)
              ? ch.channelUrl
              : `https://t.me/${ch.username}`;

            return (
              <div
                key={ch.id}
                className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3.5">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <SourceFavicon
                      src={ch.avatarUrl}
                      name={ch.name}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist truncate">
                          {ch.name}
                        </h3>
                        <a
                          href={safeChannelUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Apri ${ch.name} su Telegram`}
                          title="Apri su Telegram"
                          className="text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      <p className="text-xs text-pal-muted dark:text-pal-lilac truncate">
                        @{ch.username}
                        {st && ch.enabled ? (
                          st.ok ? (
                            <span className="ml-2 font-mono tabular-nums">
                              · {st.count} post
                            </span>
                          ) : (
                            <span className="ml-2 text-pal-royal dark:text-pal-lilac font-medium">
                              · {st.error || 'Non raggiungibile'}
                            </span>
                          )
                        ) : !ch.enabled ? (
                          <span className="ml-2">· In pausa</span>
                        ) : null}
                      </p>
                      {ch.description && (
                        <p className="mt-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac line-clamp-2">
                          {ch.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateChannel(ch.id, { enabled: !ch.enabled })
                      }
                      className={`h-8 px-3 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        ch.enabled
                          ? 'bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg'
                          : 'bg-pal-mist dark:bg-pal-dark-bg/60 text-pal-muted dark:text-pal-lilac border border-pal-lilac/70 dark:border-pal-amethyst/25'
                      }`}
                    >
                      {ch.enabled ? 'Attivo' : 'In pausa'}
                    </button>

                    {confirmRemoveId === ch.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveChannel(ch.id);
                            setConfirmRemoveId(null);
                          }}
                          className="h-8 px-2.5 rounded-lg bg-pal-royal text-pal-mist text-[11px] font-semibold"
                        >
                          Rimuovi
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="h-8 px-2 rounded-lg bg-pal-mist dark:bg-pal-dark-bg text-pal-muted dark:text-pal-lilac text-[11px]"
                        >
                          Annulla
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(ch.id)}
                        aria-label={`Rimuovi ${ch.name}`}
                        title="Rimuovi canale"
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:text-pal-deep hover:bg-pal-lilac/40 dark:hover:bg-pal-royal/55 dark:hover:text-pal-mist transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Per-Channel Tag Alerts */}
                <div className="rounded-xl bg-pal-mist/65 dark:bg-pal-dark-bg/65 border border-pal-lilac/65 dark:border-pal-amethyst/22 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-pal-deep dark:text-pal-mist">
                    <Bell className="w-3.5 h-3.5 text-pal-royal dark:text-pal-lilac" />
                    <span>Tag di avviso per questo canale</span>
                  </div>

                  {ch.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {ch.tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/35 text-xs font-medium text-pal-deep dark:text-pal-mist"
                        >
                          <Tag className="w-3 h-3 text-pal-royal dark:text-pal-lilac shrink-0" />
                          <span>{tag}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveTagFromChannel(ch, tag)}
                            aria-label={`Rimuovi tag ${tag}`}
                            className="inline-flex items-center justify-center h-4 w-4 rounded hover:bg-pal-lilac/40 dark:hover:bg-pal-royal/50 text-pal-muted dark:text-pal-lilac"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddTagToChannel(ch, draft);
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setTagDrafts((prev) => ({
                          ...prev,
                          [ch.id]: e.target.value,
                        }))
                      }
                      placeholder="Aggiungi parola chiave (es. sconto, aggiornamento)…"
                      aria-label={`Aggiungi tag per ${ch.name}`}
                      maxLength={36}
                      className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                    />
                    <button
                      type="submit"
                      disabled={!draft.trim() || ch.tags.length >= MAX_CHANNEL_TAGS}
                      className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Aggiungi</span>
                    </button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
