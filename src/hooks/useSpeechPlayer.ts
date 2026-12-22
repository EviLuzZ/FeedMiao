import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canUseBrowserSpeech,
  canUseDeviceSpeech,
  hasNativeAndroidTts,
  pickItalianBrowserVoice,
  speakNativeAndroidChunk,
  splitTextIntoSpeechChunks,
  stopBrowserSpeech,
  stopNativeAndroidSpeech,
  subscribeNativeTtsEvents,
  type TtsRate,
  type TtsVoiceId,
} from '../lib/tts';

export type SpeechStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type SpeechSource = 'device' | 'native' | null;

interface UseSpeechPlayerOptions {
  voice: TtsVoiceId;
  rate: TtsRate;
  deviceVoiceUri?: string;
}

let utteranceSeq = 0;

export function useSpeechPlayer({
  rate,
  deviceVoiceUri = '',
}: UseSpeechPlayerOptions) {
  const [status, setStatus] = useState<SpeechStatus>('idle');
  const [source, setSource] = useState<SpeechSource>(null);
  const [progress, setProgress] = useState(0);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [totalChunks, setTotalChunks] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const nativeUtteranceIdRef = useRef<string | null>(null);
  const chunksRef = useRef<string[]>([]);
  const chunkIndexRef = useRef(0);
  const activeKeyRef = useRef<string | null>(null);
  const statusRef = useRef<SpeechStatus>('idle');
  const rateRef = useRef<TtsRate>(rate);
  const deviceVoiceUriRef = useRef<string>(deviceVoiceUri);
  const activeOverrideVoiceRef = useRef<string | undefined>(undefined);
  const requestIdRef = useRef(0);

  rateRef.current = rate;
  deviceVoiceUriRef.current = deviceVoiceUri;
  statusRef.current = status;

  const stop = useCallback(() => {
    requestIdRef.current += 1;
    nativeUtteranceIdRef.current = null;
    chunksRef.current = [];
    chunkIndexRef.current = 0;
    activeKeyRef.current = null;
    activeOverrideVoiceRef.current = undefined;

    if (utteranceRef.current) {
      utteranceRef.current.onstart = null;
      utteranceRef.current.onend = null;
      utteranceRef.current.onerror = null;
      utteranceRef.current = null;
    }

    stopNativeAndroidSpeech();
    stopBrowserSpeech();

    setStatus('idle');
    setSource(null);
    setProgress(0);
    setChunkIndex(0);
    setTotalChunks(0);
    setErrorMessage(null);
    setActiveKey(null);
  }, []);

  const speakChunkRef = useRef<(idx: number, reqId: number) => void>(() => {});

  const speakChunk = useCallback((idx: number, reqId: number) => {
    const chunks = chunksRef.current;
    if (requestIdRef.current !== reqId) return;
    if (idx < 0 || idx >= chunks.length) {
      nativeUtteranceIdRef.current = null;
      chunksRef.current = [];
      chunkIndexRef.current = 0;
      activeKeyRef.current = null;
      activeOverrideVoiceRef.current = undefined;
      setStatus('idle');
      setSource(null);
      setProgress(0);
      setChunkIndex(0);
      setTotalChunks(0);
      setActiveKey(null);
      return;
    }

    const chunkText = chunks[idx];
    const key = activeKeyRef.current ?? 'device';
    const chosenVoiceUri =
      activeOverrideVoiceRef.current !== undefined
        ? activeOverrideVoiceRef.current
        : deviceVoiceUriRef.current;

    chunkIndexRef.current = idx;
    setChunkIndex(idx);
    setTotalChunks(chunks.length);
    setProgress(chunks.length > 0 ? idx / chunks.length : 0);
    setActiveKey(key);
    setErrorMessage(null);

    if (hasNativeAndroidTts()) {
      const uttId = `utt_${Date.now()}_${++utteranceSeq}`;
      nativeUtteranceIdRef.current = uttId;
      setSource('native');
      setStatus('loading');
      const ok = speakNativeAndroidChunk(uttId, chunkText, chosenVoiceUri, rateRef.current);
      if (!ok) {
        if (requestIdRef.current !== reqId) return;
        nativeUtteranceIdRef.current = null;
        setStatus('error');
        setSource(null);
        setActiveKey(null);
        setErrorMessage('Impossibile avviare la voce del telefono.');
      }
      return;
    }

    if (!canUseBrowserSpeech()) {
      setStatus('error');
      setSource(null);
      setActiveKey(null);
      setErrorMessage('Sintesi vocale non disponibile su questo dispositivo.');
      return;
    }

    stopBrowserSpeech();
    const utterance = new SpeechSynthesisUtterance(chunkText);
    utterance.lang = 'it-IT';
    utterance.rate = rateRef.current;
    const itVoice = pickItalianBrowserVoice(chosenVoiceUri || undefined);
    if (itVoice) {
      utterance.voice = itVoice;
    }

    utterance.onstart = () => {
      if (requestIdRef.current !== reqId) return;
      setSource('device');
      setStatus('playing');
    };
    utterance.onend = () => {
      if (requestIdRef.current !== reqId) return;
      if (statusRef.current === 'paused') return;
      const nextIdx = idx + 1;
      if (nextIdx < chunksRef.current.length) {
        speakChunkRef.current(nextIdx, reqId);
      } else {
        chunksRef.current = [];
        chunkIndexRef.current = 0;
        activeKeyRef.current = null;
        activeOverrideVoiceRef.current = undefined;
        setStatus('idle');
        setSource(null);
        setProgress(0);
        setChunkIndex(0);
        setTotalChunks(0);
        setActiveKey(null);
      }
    };
    utterance.onerror = (ev) => {
      if (requestIdRef.current !== reqId) return;
      // Ignore intentional cancel/interrupted errors triggered by pause/stop/rate change
      const errType = (ev as unknown as { error?: string })?.error;
      if (errType === 'canceled' || errType === 'interrupted') return;
      setStatus('error');
      setSource(null);
      setActiveKey(null);
      setErrorMessage('Impossibile riprodurre la voce su questo dispositivo.');
    };

    utteranceRef.current = utterance;
    setSource('device');
    setStatus('playing');

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      if (requestIdRef.current !== reqId) return;
      setStatus('error');
      setSource(null);
      setActiveKey(null);
      setErrorMessage('Impossibile avviare la lettura vocale.');
    }
  }, []);

  speakChunkRef.current = speakChunk;

  useEffect(() => {
    if (!hasNativeAndroidTts()) return undefined;
    return subscribeNativeTtsEvents((event) => {
      if (!nativeUtteranceIdRef.current || event.utteranceId !== nativeUtteranceIdRef.current) {
        return;
      }
      const reqId = requestIdRef.current;
      if (event.type === 'start') {
        setSource('native');
        setStatus('playing');
        return;
      }
      if (event.type === 'done') {
        nativeUtteranceIdRef.current = null;
        if (statusRef.current === 'paused') return;
        const nextIdx = chunkIndexRef.current + 1;
        if (nextIdx < chunksRef.current.length) {
          speakChunkRef.current(nextIdx, reqId);
        } else {
          chunksRef.current = [];
          chunkIndexRef.current = 0;
          activeKeyRef.current = null;
          activeOverrideVoiceRef.current = undefined;
          setStatus('idle');
          setSource(null);
          setProgress(0);
          setChunkIndex(0);
          setTotalChunks(0);
          setActiveKey(null);
        }
        return;
      }
      if (event.type === 'error') {
        nativeUtteranceIdRef.current = null;
        setStatus('error');
        setSource(null);
        setActiveKey(null);
        setErrorMessage(event.error || 'Errore durante la lettura vocale.');
      }
    });
  }, []);

  // Restart current sentence chunk smoothly when speed changes mid-playback
  const prevRateRef = useRef<TtsRate>(rate);
  useEffect(() => {
    if (prevRateRef.current === rate) return;
    prevRateRef.current = rate;
    if (statusRef.current === 'playing' && chunksRef.current.length > 0) {
      const reqId = ++requestIdRef.current;
      if (hasNativeAndroidTts()) {
        stopNativeAndroidSpeech();
      } else {
        stopBrowserSpeech();
      }
      speakChunkRef.current(chunkIndexRef.current, reqId);
    }
  }, [rate]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      nativeUtteranceIdRef.current = null;
      stopNativeAndroidSpeech();
      stopBrowserSpeech();
    };
  }, []);

  const play = useCallback(
    (
      text: string,
      opts?: {
        voice?: TtsVoiceId;
        key?: string;
        preferDevice?: boolean;
        deviceVoiceUri?: string;
      }
    ) => {
      const chunks = splitTextIntoSpeechChunks(text, 340);
      if (chunks.length === 0) {
        setStatus('error');
        setErrorMessage('Testo dell’articolo insufficiente per la lettura.');
        return;
      }
      if (!canUseDeviceSpeech()) {
        setStatus('error');
        setSource(null);
        setErrorMessage('Sintesi vocale non disponibile su questo dispositivo.');
        return;
      }

      stop();
      const reqId = ++requestIdRef.current;
      chunksRef.current = chunks;
      chunkIndexRef.current = 0;
      activeKeyRef.current = opts?.key ?? 'device';
      activeOverrideVoiceRef.current = opts?.deviceVoiceUri;

      speakChunk(0, reqId);
    },
    [stop, speakChunk]
  );

  const togglePlayPause = useCallback(() => {
    if (statusRef.current === 'playing' || statusRef.current === 'loading') {
      statusRef.current = 'paused';
      setStatus('paused');
      requestIdRef.current += 1;
      nativeUtteranceIdRef.current = null;
      if (utteranceRef.current) {
        utteranceRef.current.onstart = null;
        utteranceRef.current.onend = null;
        utteranceRef.current.onerror = null;
        utteranceRef.current = null;
      }
      stopNativeAndroidSpeech();
      stopBrowserSpeech();
      return;
    }

    if (statusRef.current === 'paused' && chunksRef.current.length > 0) {
      const reqId = ++requestIdRef.current;
      speakChunk(chunkIndexRef.current, reqId);
    }
  }, [speakChunk]);

  return {
    status,
    source,
    progress,
    chunkIndex,
    totalChunks,
    errorMessage,
    activeKey,
    play,
    togglePlayPause,
    stop,
  };
}
