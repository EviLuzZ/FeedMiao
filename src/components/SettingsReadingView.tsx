import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Hand,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Type,
  Volume2,
} from 'lucide-react';
import { useSpeechPlayer } from '../hooks/useSpeechPlayer';
import {
  FEED_DENSITY_OPTIONS,
  saveFeedDensity,
  useFeedDensity,
  type FeedDensity,
} from '../lib/settingsPrefs';
import {
  formatTtsRate,
  hasNativeAndroidTts,
  listDeviceItalianVoices,
  listItalianBrowserVoices,
  openNativeTtsSettings,
  TTS_RATE_OPTIONS,
  type DeviceVoiceOption,
  type TtsRate,
  type TtsVoiceId,
} from '../lib/tts';
import {
  FONT_PRESET_OPTIONS,
  TEXT_SIZE_OPTIONS,
  type FontPreset,
  type TextSize,
} from '../types/feed';

interface SettingsReadingViewProps {
  header: ReactNode;
  onOpenGestureSettings: () => void;
  textSize: TextSize;
  onSetTextSize: (size: TextSize) => void;
  fontPreset: FontPreset;
  onSetFontPreset: (font: FontPreset) => void;
  ttsVoice: TtsVoiceId;
  ttsDeviceVoiceUri: string;
  onSetTtsDeviceVoiceUri: (uri: string) => void;
  ttsRate: TtsRate;
  onSetTtsRate: (rate: TtsRate) => void;
}

export function SettingsReadingView({
  header,
  onOpenGestureSettings,
  textSize,
  onSetTextSize,
  fontPreset,
  onSetFontPreset,
  ttsVoice,
  ttsDeviceVoiceUri,
  onSetTtsDeviceVoiceUri,
  ttsRate,
  onSetTtsRate,
}: SettingsReadingViewProps) {
  const feedDensity = useFeedDensity();
  const [deviceVoices, setDeviceVoices] = useState<DeviceVoiceOption[]>(() =>
    listItalianBrowserVoices()
  );
  const [loadingVoices, setLoadingVoices] = useState(false);

  const voicePreview = useSpeechPlayer({
    voice: ttsVoice,
    rate: ttsRate,
    deviceVoiceUri: ttsDeviceVoiceUri,
  });
  const stopPreviewRef = useRef(voicePreview.stop);
  stopPreviewRef.current = voicePreview.stop;

  const loadVoices = useRef(() => {});
  loadVoices.current = () => {
    setLoadingVoices(true);
    void listDeviceItalianVoices()
      .then((voices) => setDeviceVoices(voices))
      .finally(() => setLoadingVoices(false));
  };

  useEffect(() => {
    loadVoices.current();
    if (hasNativeAndroidTts()) {
      return () => stopPreviewRef.current();
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return () => stopPreviewRef.current();
    }
    const syncVoices = () => setDeviceVoices(listItalianBrowserVoices());
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', syncVoices);
      return () => {
        synth.removeEventListener('voiceschanged', syncVoices);
        stopPreviewRef.current();
      };
    }
    return () => stopPreviewRef.current();
  }, []);

  const currentSizeIndex = Math.max(
    0,
    TEXT_SIZE_OPTIONS.findIndex((opt) => opt.id === textSize)
  );
  const currentSizeOption = TEXT_SIZE_OPTIONS[currentSizeIndex];
  const currentFontOption =
    FONT_PRESET_OPTIONS.find((opt) => opt.id === fontPreset) ?? FONT_PRESET_OPTIONS[0];
  const currentRateIndex = Math.max(
    0,
    TTS_RATE_OPTIONS.findIndex((r) => r === ttsRate)
  );

  const displayedDeviceVoices: DeviceVoiceOption[] = useMemo(
    () =>
      deviceVoices.length > 0
        ? deviceVoices
        : [{ uri: '', name: 'Voce del dispositivo', lang: 'it-IT' }],
    [deviceVoices]
  );

  const selectedDeviceUri = displayedDeviceVoices.some((v) => v.uri === ttsDeviceVoiceUri)
    ? ttsDeviceVoiceUri
    : displayedDeviceVoices[0].uri;

  const activeDeviceVoice =
    displayedDeviceVoices.find((v) => v.uri === selectedDeviceUri) ?? displayedDeviceVoices[0];

  const isAndroidNative = hasNativeAndroidTts();

  const stepTextSize = (delta: -1 | 1) => {
    const nextIdx = Math.min(
      TEXT_SIZE_OPTIONS.length - 1,
      Math.max(0, currentSizeIndex + delta)
    );
    onSetTextSize(TEXT_SIZE_OPTIONS[nextIdx].id);
  };

  const handleToggleDeviceSample = (dv: DeviceVoiceOption) => {
    const sampleKey = dv.uri || 'device-default';
    const isSameActive =
      voicePreview.activeKey === sampleKey &&
      (voicePreview.status === 'playing' || voicePreview.status === 'loading');
    if (isSameActive) {
      voicePreview.stop();
      return;
    }
    voicePreview.play(
      'Ciao, questa è la voce italiana del tuo dispositivo per leggere gli articoli di FeedMiao.',
      {
        preferDevice: true,
        deviceVoiceUri: dv.uri,
        key: sampleKey,
      }
    );
  };

  /* MAIN LETTURA E CONTENUTI SCREEN                                            */
  /* -------------------------------------------------------------------------- */

  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      {header}

      <button type="button" onClick={onOpenGestureSettings} className="w-full flex items-center gap-3 px-4 py-3.5 min-h-[66px] rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] text-left hover:border-pal-amethyst/50">
        <span className="w-10 h-10 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst shrink-0 flex items-center justify-center"><Hand className="w-5 h-5"/></span>
        <span className="flex-1 min-w-0"><span className="block text-sm font-medium">Gesture e azioni rapide</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/85 mt-1">Personalizza e scopri i gesti</span></span>
        <ChevronRight className="w-4 h-4 text-pal-muted dark:text-pal-lilac shrink-0"/>
      </button>

      {/* TESTO E FONT */}
      <div className="space-y-1.5">
        <div className="px-1 flex items-center justify-between gap-2">
          <h2 id="reading-font" className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Testo e font
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80 truncate">
            {currentFontOption.name} · {currentSizeOption.short}
          </span>
        </div>

        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
          <div className="p-4 bg-pal-mist/45 dark:bg-pal-dark-bg/45 space-y-1">
            <p className="font-editorial text-lg font-semibold leading-snug text-pal-deep dark:text-pal-mist">
              Le notizie che scegli, chiare e senza distrazioni.
            </p>
            <p className="text-sm leading-relaxed text-pal-muted dark:text-pal-lilac/90">
              Così appariranno i titoli e i paragrafi mentre sfogli i tuoi feed.
            </p>
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Type
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                  Dimensione testo
                </span>
              </div>
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {currentSizeOption.label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepTextSize(-1)}
                disabled={currentSizeIndex === 0}
                aria-label="Rimpicciolisci testo"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] text-xs font-semibold text-pal-deep dark:text-pal-mist disabled:opacity-40 transition-colors shrink-0"
              >
                A−
              </button>

              <div
                role="radiogroup"
                aria-label="Dimensione del testo"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] flex-1 min-w-0"
              >
                {TEXT_SIZE_OPTIONS.map((opt) => {
                  const active = textSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSetTextSize(opt.id)}
                      className={`min-h-[36px] px-1 rounded-lg text-xs font-semibold transition-colors truncate ${
                        active
                          ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                          : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => stepTextSize(1)}
                disabled={currentSizeIndex === TEXT_SIZE_OPTIONS.length - 1}
                aria-label="Ingrandisci testo"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] text-sm font-semibold text-pal-deep dark:text-pal-mist disabled:opacity-40 transition-colors shrink-0"
              >
                A+
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                Stile del font
              </span>
              <span className="text-[13px] text-pal-muted dark:text-pal-lilac/80 truncate">
                {currentFontOption.name}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Stile del font"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2"
            >
              {FONT_PRESET_OPTIONS.map((opt) => {
                const active = fontPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSetFontPreset(opt.id)}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[50px] rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-pal-royal/10 dark:bg-pal-amethyst/18 border-pal-royal dark:border-pal-amethyst text-pal-deep dark:text-pal-mist'
                        : 'bg-pal-mist/55 dark:bg-pal-dark-bg/50 border-pal-lilac/60 dark:border-white/[0.08] text-pal-deep dark:text-pal-mist hover:border-pal-amethyst/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold leading-tight truncate ${opt.previewClass}`}>
                        {opt.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-pal-muted dark:text-pal-lilac/80 truncate">
                        {opt.subtitle}
                      </p>
                    </div>
                    <span
                      className={`flex items-center justify-center h-5 w-5 rounded-full shrink-0 transition-colors ${
                        active
                          ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                          : 'border border-pal-lilac dark:border-white/20'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" strokeWidth={2.75} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* DENSITÀ */}
      <div className="space-y-1.5">
        <h2 id="reading-density" className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Densità delle notizie
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-3.5">
          <div
            role="radiogroup"
            aria-label="Densità delle notizie"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2"
          >
            {FEED_DENSITY_OPTIONS.map((opt) => {
              const active = feedDensity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => saveFeedDensity(opt.id as FeedDensity)}
                  className={`flex flex-col justify-between gap-2 p-3 min-h-[76px] rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-pal-royal/10 dark:bg-pal-amethyst/18 border-pal-royal dark:border-pal-amethyst'
                      : 'bg-pal-mist/55 dark:bg-pal-dark-bg/50 border-pal-lilac/60 dark:border-white/[0.08] hover:border-pal-amethyst/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-pal-deep dark:text-pal-mist">
                      {opt.label}
                    </span>
                    {active && (
                      <span className="h-4 w-4 rounded-full bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg inline-flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5" strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] leading-snug text-pal-muted dark:text-pal-lilac/80">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* VOCE DI LETTURA */}
      <div className="space-y-1.5">
        <h2 id="reading-voice" className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Voce di lettura
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
          <div className="px-4 py-3 min-h-[58px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <Volume2
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <div className="min-w-0">
                <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate leading-snug">
                  {activeDeviceVoice.name}
                </p>
                <p className="text-[12px] text-pal-muted dark:text-pal-lilac/80">
                  Velocità {formatTtsRate(ttsRate)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleToggleDeviceSample(activeDeviceVoice)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] text-xs font-semibold text-pal-deep dark:text-pal-mist hover:border-pal-amethyst/50 transition-colors shrink-0"
            >
              {voicePreview.status === 'loading' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : voicePreview.status === 'playing' ? (
                <Square className="w-3 h-3 fill-current" />
              ) : (
                <Play className="w-3 h-3 fill-current" />
              )}
              <span>{voicePreview.status === 'playing' ? 'Ferma' : 'Prova'}</span>
            </button>
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-medium text-pal-deep dark:text-pal-mist">
                Velocità di lettura
              </span>
              <span className="text-[13px] font-mono tabular-nums font-semibold text-pal-royal dark:text-pal-amethyst">
                {formatTtsRate(ttsRate)}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={TTS_RATE_OPTIONS.length - 1}
              step={1}
              value={currentRateIndex}
              aria-label="Velocità di lettura"
              onChange={(e) => {
                const idx = Number(e.target.value);
                const next = TTS_RATE_OPTIONS[idx];
                if (next) onSetTtsRate(next);
              }}
              className="w-full accent-[var(--pal-royal)] dark:accent-[var(--pal-amethyst)] cursor-pointer"
            />

            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
              {TTS_RATE_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onSetTtsRate(rate)}
                  className={`px-1 py-0.5 rounded transition-colors ${
                    rate === ttsRate
                      ? 'font-bold text-pal-royal dark:text-pal-amethyst'
                      : 'hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  {formatTtsRate(rate)}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-pal-lilac/40 dark:divide-white/[0.06]">
            <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-pal-mist/35 dark:bg-pal-dark-bg/35">
              <span className="text-xs font-medium text-pal-muted dark:text-pal-lilac/85">
                {loadingVoices
                  ? 'Ricerca voci italiane…'
                  : `${displayedDeviceVoices.length} ${displayedDeviceVoices.length === 1 ? 'voce italiana' : 'voci italiane'} disponibili`}
              </span>
              <div className="flex items-center gap-1.5">
                {isAndroidNative && (
                  <button
                    type="button"
                    onClick={() => openNativeTtsSettings()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.1] text-[11px] font-semibold text-pal-royal dark:text-pal-amethyst"
                  >
                    Voci Android
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadVoices.current()}
                  disabled={loadingVoices}
                  aria-label="Aggiorna elenco voci"
                  className="inline-flex items-center justify-center h-[34px] w-[34px] rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.1] text-pal-royal dark:text-pal-amethyst disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingVoices ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <details className="group"><summary className="px-4 py-3 cursor-pointer text-sm font-semibold text-pal-royal dark:text-pal-amethyst">Scegli voce · {displayedDeviceVoices.find(v=>v.uri===selectedDeviceUri)?.name??'Predefinita'}</summary><div className="divide-y divide-pal-lilac/40 dark:divide-white/[0.06]">
            {displayedDeviceVoices.map((dv) => {
              const sampleKey = dv.uri || 'device-default';
              const active = selectedDeviceUri === dv.uri;
              const playing =
                voicePreview.activeKey === sampleKey &&
                (voicePreview.status === 'playing' || voicePreview.status === 'loading');
              return (
                <div
                  key={sampleKey}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 min-h-[52px] ${
                    active ? 'bg-pal-royal/[0.05] dark:bg-pal-amethyst/[0.09]' : ''
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSetTtsDeviceVoiceUri(dv.uri)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[42px]"
                  >
                    <span
                      className={`flex items-center justify-center h-4 w-4 rounded-full shrink-0 ${
                        active
                          ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                          : 'border border-pal-lilac dark:border-white/25'
                      }`}
                    >
                      {active && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                        {dv.name}{' '}
                        <span className="font-normal text-pal-muted dark:text-pal-lilac/75">
                          {dv.lang}
                        </span>
                      </p>
                      <p className="text-[11px] text-pal-muted dark:text-pal-lilac/75">
                        {dv.network ? 'Richiede rete' : 'Offline'}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleDeviceSample(dv)}
                    className="inline-flex items-center justify-center min-h-[36px] px-3 rounded-lg bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] text-[11px] font-semibold text-pal-deep dark:text-pal-mist shrink-0"
                  >
                    {playing ? 'Ferma' : 'Prova'}
                  </button>
                </div>
              );
            })}
            </div></details>
          </div>

          {voicePreview.status === 'error' && voicePreview.errorMessage && (
            <p role="status" className="px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {voicePreview.errorMessage}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
