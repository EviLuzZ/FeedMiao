import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canUseBrowserSpeech,
  getAiTtsUnavailableReason,
  pickItalianBrowserVoice,
  stopBrowserSpeech,
  synthesizeAiSpeech,
  TtsApiError,
  type TtsRate,
  type TtsVoiceId,
} from '../lib/tts';

export type SpeechStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type SpeechSource = 'ai' | 'device' | null;

interface UseSpeechPlayerOptions {
  voice: TtsVoiceId;
  rate: TtsRate;
  deviceVoiceUri?: string;
}

export function useSpeechPlayer({
  voice,
  rate,
  deviceVoiceUri = '',
}: UseSpeechPlayerOptions) {
  const [status, setStatus] = useState<SpeechStatus>('idle');
  const [source, setSource] = useState<SpeechSource>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [aiUnavailableReason, setAiUnavailableReason] = useState<string | null>(() =>
    getAiTtsUnavailableReason()
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const rateRef = useRef<TtsRate>(rate);
  const deviceVoiceUriRef = useRef<string>(deviceVoiceUri);
  const requestIdRef = useRef(0);
  rateRef.current = rate;
  deviceVoiceUriRef.current = deviceVoiceUri;

  const stop = useCallback(() => {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.onloadedmetadata = null;
      audioRef.current.onerror = null;
      audioRef.current.src = '';
      audioRef.current = null;
    }

    if (utteranceRef.current) {
      utteranceRef.current.onend = null;
      utteranceRef.current.onerror = null;
      utteranceRef.current = null;
    }
    stopBrowserSpeech();

    setStatus('idle');
    setSource(null);
    setCurrentTime(0);
    setDuration(0);
    setErrorMessage(null);
    setActiveKey(null);
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
      stopBrowserSpeech();
    };
  }, []);

  const startDeviceSpeech = useCallback(
    (text: string, reqId: number, key: string, overrideDeviceVoiceUri?: string) => {
      if (!canUseBrowserSpeech()) {
        if (requestIdRef.current !== reqId) return;
        setStatus('error');
        setSource(null);
        setErrorMessage(
          'Voce AI non raggiungibile e sintesi vocale non disponibile su questo dispositivo.'
        );
        return;
      }

      stopBrowserSpeech();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'it-IT';
      utterance.rate = rateRef.current;
      const chosenUri =
        overrideDeviceVoiceUri !== undefined
          ? overrideDeviceVoiceUri
          : deviceVoiceUriRef.current;
      const itVoice = pickItalianBrowserVoice(chosenUri || undefined);
      if (itVoice) {
        utterance.voice = itVoice;
      }

      utterance.onstart = () => {
        if (requestIdRef.current !== reqId) return;
        setSource('device');
        setStatus('playing');
        setActiveKey(key);
      };
      utterance.onend = () => {
        if (requestIdRef.current !== reqId) return;
        setStatus('idle');
        setSource(null);
        setActiveKey(null);
      };
      utterance.onerror = () => {
        if (requestIdRef.current !== reqId) return;
        setStatus('error');
        setSource(null);
        setErrorMessage('Impossibile riprodurre l’audio su questo dispositivo.');
      };

      utteranceRef.current = utterance;
      setSource('device');
      setStatus('playing');
      setCurrentTime(0);
      setDuration(0);
      setActiveKey(key);
      setErrorMessage(null);

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        if (requestIdRef.current !== reqId) return;
        setStatus('error');
        setSource(null);
        setErrorMessage('Impossibile avviare la lettura vocale.');
      }
    },
    []
  );

  const play = useCallback(
    async (
      text: string,
      opts?: {
        voice?: TtsVoiceId;
        key?: string;
        preferDevice?: boolean;
        deviceVoiceUri?: string;
      }
    ) => {
      const cleanText = text.replace(/\s+/g, ' ').trim();
      if (!cleanText) {
        setStatus('error');
        setErrorMessage('Testo dell’articolo insufficiente per la lettura.');
        return;
      }

      stop();
      const reqId = ++requestIdRef.current;
      const targetVoice = opts?.voice ?? voice;
      const targetKey = opts?.key ?? targetVoice;
      const knownUnavailableReason = getAiTtsUnavailableReason();
      setAiUnavailableReason(knownUnavailableReason);

      if ((opts?.preferDevice || knownUnavailableReason) && canUseBrowserSpeech()) {
        startDeviceSpeech(cleanText, reqId, targetKey, opts?.deviceVoiceUri);
        return;
      }

      setStatus('loading');
      setErrorMessage(null);
      setSource(null);
      setCurrentTime(0);
      setDuration(0);
      setActiveKey(targetKey);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const audioUrl = await synthesizeAiSpeech(cleanText, targetVoice, controller.signal);
        if (requestIdRef.current !== reqId || controller.signal.aborted) return;

        setAiUnavailableReason(null);
        const audio = new Audio(audioUrl);
        audio.playbackRate = rateRef.current;
        audio.preload = 'auto';

        audio.onloadedmetadata = () => {
          if (requestIdRef.current !== reqId) return;
          setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
        };
        audio.ontimeupdate = () => {
          if (requestIdRef.current !== reqId) return;
          setCurrentTime(audio.currentTime || 0);
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDuration(audio.duration);
          }
        };
        audio.onended = () => {
          if (requestIdRef.current !== reqId) return;
          setStatus('idle');
          setCurrentTime(0);
          setActiveKey(null);
        };
        audio.onerror = () => {
          if (requestIdRef.current !== reqId) return;
          startDeviceSpeech(cleanText, reqId, targetKey, opts?.deviceVoiceUri);
        };

        audioRef.current = audio;
        setSource('ai');
        await audio.play();
        if (requestIdRef.current !== reqId) return;
        setStatus('playing');
      } catch (err) {
        if (requestIdRef.current !== reqId || controller.signal.aborted) return;
        if (
          err instanceof TtsApiError &&
          (err.code === 'TTS_CREDITS_DEPLETED' || err.code === 'TTS_UNAVAILABLE')
        ) {
          setAiUnavailableReason(getAiTtsUnavailableReason());
        }
        // Graceful fallback to device built-in speech synthesis when offline or server TTS is unavailable
        if (canUseBrowserSpeech()) {
          startDeviceSpeech(cleanText, reqId, targetKey, opts?.deviceVoiceUri);
          return;
        }
        setStatus('error');
        setSource(null);
        setActiveKey(null);
        setErrorMessage(
          err instanceof Error && err.message && err.message !== 'TTS_SERVER_UNAVAILABLE'
            ? err.message
            : 'Voce AI non raggiungibile in questo momento.'
        );
      }
    },
    [voice, stop, startDeviceSpeech]
  );

  const togglePlayPause = useCallback(async () => {
    if (status === 'playing') {
      if (source === 'ai' && audioRef.current) {
        audioRef.current.pause();
        setStatus('paused');
      } else if (source === 'device' && canUseBrowserSpeech()) {
        try {
          window.speechSynthesis.pause();
          setStatus('paused');
        } catch {
          stop();
        }
      }
      return;
    }

    if (status === 'paused') {
      if (source === 'ai' && audioRef.current) {
        try {
          await audioRef.current.play();
          setStatus('playing');
        } catch {
          setStatus('error');
          setErrorMessage('Impossibile riprendere la riproduzione.');
        }
      } else if (source === 'device' && canUseBrowserSpeech()) {
        try {
          window.speechSynthesis.resume();
          setStatus('playing');
        } catch {
          stop();
        }
      }
    }
  }, [status, source, stop]);

  const seek = useCallback(
    (nextSeconds: number) => {
      if (!audioRef.current || source !== 'ai') return;
      const clamped = Math.max(
        0,
        Math.min(
          Number.isFinite(audioRef.current.duration) ? audioRef.current.duration : nextSeconds,
          nextSeconds
        )
      );
      audioRef.current.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [source]
  );

  return {
    status,
    source,
    currentTime,
    duration,
    errorMessage,
    activeKey,
    aiUnavailableReason,
    play,
    togglePlayPause,
    seek,
    stop,
  };
}
