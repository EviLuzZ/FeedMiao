import { useImageLoadingPolicy } from '../lib/performancePrefs';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  ExternalLink,
  Loader2,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  buildAmazonCdnImageUrl,
  computePriceStats,
  extractAmazonAsin,
  fetchAmazonProduct,
  formatAmazonPrice,
  getAmazonImageCandidates,
  hasNativeAmazonVerify,
  isAllowedAmazonUrl,
  makeAmazonProductId,
  normalizeAmazonInputUrl,
  openExternalAmazonUrl,
  openNativeAmazonVerification,
  parseLocalizedPrice,
  submitAmazonCaptcha,
  type AmazonCaptchaInfo,
  type AmazonFetchResult,
  type AmazonProduct,
  type AmazonProductStatus,
} from '../lib/amazon';
import { AppIcon } from './FeedMiaoLogo';
import { useBackHandler } from '../lib/backNavigation';
import { formatFriendlyError } from '../lib/statusFormatting';
import { formatRelativeTimeIt, isSafeHttpUrl } from '../types/feed';
import { AmazonMiniSparkline, AmazonPriceChart } from './AmazonPriceChart';
import {
  SectionEmptyState,
  SectionErrorBanner,
  SectionLoadingState,
} from './SectionState';

interface AmazonViewProps {
  prefillUrl?: string;
  onPrefillConsumed?: () => void;
  products: AmazonProduct[];
  statuses: Record<string, AmazonProductStatus>;
  lastSuccessMap?: Record<string, string>;
  checkingAll: boolean;
  openedProductId: string | null;
  onSelectProduct: (productId: string | null) => void;
  onAddProduct: (product: AmazonProduct) => void;
  onUpdateProduct: (productId: string, patch: Partial<AmazonProduct>) => void;
  onRecordManualPrice: (productId: string, price: number) => void;
  onDeletePricePoint: (productId: string, recordedAt: string) => void;
  onRemoveProduct: (productId: string) => void;
  onRefreshOne: (productId: string) => Promise<AmazonFetchResult | null>;
  onApplyResolvedResult: (productId: string, result: AmazonFetchResult) => boolean;
  onRefreshAll: () => Promise<void>;
  minimal?: boolean;
  showAppIcon?: boolean;
}

// Quick management uses only the existing persisted product preferences.
function AmazonQuickManage({ product, onSave, onCancel, onRemove, onDetails }: {
  product: AmazonProduct;
  onSave: (patch: Partial<AmazonProduct>) => void;
  onCancel: () => void;
  onRemove: () => void;
  onDetails: () => void;
}) {
  const [target, setTarget] = useState(product.targetPrice === null ? '' : String(product.targetPrice).replace('.', ','));
  const [notify, setNotify] = useState(product.notifyOnAnyDrop);
  const [enabled, setEnabled] = useState(product.enabled);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);

  return (
    <form className="border-t border-pal-lilac/60 dark:border-pal-amethyst/30 pt-3 space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const value = target.trim() ? parseLocalizedPrice(target) : null;
      if (target.trim() && (!/^[0-9]+(?:[.,][0-9]{1,2})?$/.test(target.trim()) || value === null || value <= 0)) { setError('Inserisci un prezzo valido.'); return; }
      onSave({ targetPrice: value, notifyOnAnyDrop: notify, enabled });
    }}>
      <label className="block text-xs font-semibold text-pal-deep dark:text-pal-mist">
        Prezzo obiettivo ({product.currency})
        <input value={target} onChange={e => { setTarget(e.target.value); setError(''); }} inputMode="decimal" placeholder="Non impostato" className="mt-1 block w-full min-h-[44px] rounded-xl px-3 border border-pal-lilac/80 bg-white dark:bg-pal-dark-bg dark:border-pal-amethyst/30 text-sm" />
      </label>
      {error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <label className="flex items-center gap-2 min-h-[44px] text-sm"><input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} /> Avvisami a ogni calo di prezzo</label>
      <label className="flex items-center gap-2 min-h-[44px] text-sm"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Monitoraggio automatico attivo</label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg font-semibold text-xs">Salva</button>
        <button type="button" onClick={onCancel} className="min-h-[44px] px-3 text-xs">Annulla</button>
        <button type="button" onClick={onDetails} className="min-h-[44px] px-3 text-xs text-pal-royal dark:text-pal-lilac">Dettagli e verifica</button>
        <button type="button" onClick={() => setConfirm(true)} className="min-h-[44px] px-3 text-xs text-rose-700 dark:text-rose-300">Rimuovi</button>
      </div>
      {confirm && <div role="group" aria-label="Conferma rimozione" className="space-y-2"><p className="text-xs">Rimuovere il prodotto e il suo storico prezzi?</p><button type="button" onClick={onRemove} className="min-h-[44px] px-3 rounded-xl bg-rose-700 text-white text-xs">Conferma rimozione</button><button type="button" onClick={() => setConfirm(false)} className="min-h-[44px] px-3 text-xs">Mantieni</button></div>}
    </form>
  );
}

const HISTORY_DATE_FMT = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function ProductThumb({
  src,
  alt,
  asin,
  domain,
  url,
  size = 'md',
}: {
  src: string;
  alt: string;
  asin?: string;
  domain?: string;
  url?: string;
  size?: 'md' | 'lg';
}) {
  const {autoLoad}=useImageLoadingPolicy();
  const [manual,setManual]=useState(false);
  const candidates = useMemo(
    () => getAmazonImageCandidates(src, asin, domain, url),
    [src, asin, domain, url]
  );
  const [candidateIdx, setCandidateIdx] = useState(0);
  const candidatesKey = candidates.join('|');

  useEffect(() => {
    setCandidateIdx(0);
    setManual(false);
  }, [candidatesKey]);

  const boxClass = size === 'lg' ? 'h-24 w-24 sm:h-28 sm:w-28 rounded-2xl' : 'h-16 w-16 rounded-xl';
  const activeSrc = candidates[candidateIdx] || '';

  if (!activeSrc) {
    return (
      <div
        className={`${boxClass} bg-pal-lilac/30 dark:bg-pal-deep text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0 border border-pal-lilac/60 dark:border-pal-amethyst/25`}
      >
        <ShoppingBag className={size === 'lg' ? 'w-8 h-8' : 'w-6 h-6'} />
      </div>
    );
  }

  if(!autoLoad&&!manual) return <button type="button" onClick={e=>{e.preventDefault();e.stopPropagation();setManual(true);}} aria-label={'Carica immagine: '+alt} className={boxClass+' shrink-0 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-xs font-medium text-pal-royal dark:text-pal-amethyst'}>Carica</button>;
  return (
    <div
      className={`${boxClass} bg-white overflow-hidden shrink-0 border border-pal-lilac/60 dark:border-pal-amethyst/25 flex items-center justify-center p-1.5`}
    >
      <img
        key={activeSrc}
        src={activeSrc}
        alt={alt}
        loading="lazy" decoding="async"
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const img = e.currentTarget;
          // Skip Amazon's 1x1 transparent GIF placeholder returned for missing ASINs
          if (img.naturalWidth < 10 || img.naturalHeight < 10) {
            setCandidateIdx((idx) => idx + 1);
          }
        }}
        onError={() => setCandidateIdx((idx) => idx + 1)}
        className="w-full h-full object-contain"
      />
    </div>
  );
}

export function AmazonView({
  prefillUrl,
  onPrefillConsumed,
  products,
  statuses,
  lastSuccessMap,
  checkingAll,
  openedProductId,
  onSelectProduct,
  onAddProduct,
  onUpdateProduct,
  onRecordManualPrice,
  onDeletePricePoint,
  onRemoveProduct,
  onRefreshOne,
  onApplyResolvedResult,
  onRefreshAll,
  minimal = false,
  showAppIcon = true,
}: AmazonViewProps) {
  const [showAddForm, setShowAddForm] = useState(Boolean(prefillUrl));
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'dropped' | 'target' | 'error' | 'paused'>('all');

  const [managedProductId, setManagedProductId] = useState<string | null>(null);

  // Add-product form state
  const [urlInput, setUrlInput] = useState(prefillUrl ?? '');
  const [targetInput, setTargetInput] = useState('');
  const [notifyAnyDrop, setNotifyAnyDrop] = useState(true);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Manual fallback when Amazon shows anti-bot verification
  const [manualFallback, setManualFallback] = useState<{
    url: string;
    domain: string;
    asin: string;
    title: string;
    imageUrl: string;
    currency: string;
    reason: string;
  } | null>(null);
  const [manualTitle, setManualTitle] = useState('');
  const [manualPrice, setManualPrice] = useState('');

  // Detail view editors
  const [detailTargetInput, setDetailTargetInput] = useState('');
  const [editingTarget, setEditingTarget] = useState(false);
  const [manualUpdatePrice, setManualUpdatePrice] = useState('');
  const [showManualUpdate, setShowManualUpdate] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [detailFeedback, setDetailFeedback] = useState<string | null>(null);

  // In-app anti-bot verification modal (Web CAPTCHA or external-browser handoff)
  const [verifyModal, setVerifyModal] = useState<{
    url: string;
    domain: string;
    captcha: AmazonCaptchaInfo | null;
    imageFailed: boolean;
    error: string | null;
    submitting: boolean;
    mode:
      | { kind: 'add'; targetPrice: number | null; notifyAnyDrop: boolean }
      | { kind: 'refresh'; productId: string };
  } | null>(null);
  const [captchaInput, setCaptchaInput] = useState('');

  useEffect(() => {
    if (!prefillUrl) return;
    setUrlInput(prefillUrl);
    setTargetInput('');
    setNotifyAnyDrop(true);
    setAddError(null);
    setManualFallback(null);
    setShowAddForm(true);
    setManagedProductId(null);
    onPrefillConsumed?.();
  }, [prefillUrl, onPrefillConsumed]);

  const openedProduct = useMemo(
    () =>
      openedProductId
        ? products.find((p) => p.id === openedProductId) ?? null
        : null,
    [products, openedProductId]
  );

  const canGoBackInsideAmazon =
    verifyModal !== null || openedProduct !== null || managedProductId !== null || (showAddForm && products.length > 0);

  useBackHandler(canGoBackInsideAmazon, 50, () => {
    if (verifyModal !== null) {
      setVerifyModal(null);
      setCaptchaInput('');
      return true;
    }
    if (openedProduct !== null) {
      onSelectProduct(null);
      setEditingTarget(false);
      setShowManualUpdate(false);
      setConfirmRemove(false);
      setDetailFeedback(null);
      return true;
    }
    if (managedProductId !== null) {
      setManagedProductId(null);
      return true;
    }
    if (showAddForm && products.length > 0) {
      setShowAddForm(false);
      setAddError(null);
      setManualFallback(null);
      return true;
    }
    return false;
  });

  const droppedCount = useMemo(
    () =>
      products.filter((p) => {
        const s = computePriceStats(p);
        return p.hasUnreadDrop || (s.deltaFromPrev !== null && s.deltaFromPrev < 0);
      }).length,
    [products]
  );

  const targetCount = useMemo(
    () => products.filter((p) => computePriceStats(p).hitTarget).length,
    [products]
  );

  const failedProducts = useMemo(
    () => products.filter((p) => p.enabled && Boolean(p.lastError)),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const s = computePriceStats(p);
      if (filterMode === 'dropped') {
        const dropped = p.hasUnreadDrop || (s.deltaFromPrev !== null && s.deltaFromPrev < 0);
        if (!dropped) return false;
      }
      if (filterMode === 'target' && !s.hitTarget) return false;
      if (filterMode === 'error' && (!p.enabled || !p.lastError)) return false;
      if (filterMode === 'paused' && p.enabled) return false;
      if (q) {
        const hay = `${p.title} ${p.asin} ${p.domain}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, searchQuery, filterMode]);

  const resetAddState = () => {
    setUrlInput('');
    setTargetInput('');
    setNotifyAnyDrop(true);
    setAddError(null);
    setManualFallback(null);
    setManualTitle('');
    setManualPrice('');
  };

  const handleSubmitAdd = async (event: FormEvent) => {
    event.preventDefault();
    setAddError(null);

    const normalized = normalizeAmazonInputUrl(urlInput);
    if (!normalized || !isAllowedAmazonUrl(normalized)) {
      setAddError(
        'Incolla un link prodotto Amazon valido (es. https://www.amazon.it/dp/… oppure amzn.eu/…).'
      );
      return;
    }

    const parsedTarget = targetInput.trim()
      ? parseLocalizedPrice(targetInput)
      : null;
    if (targetInput.trim() && parsedTarget === null) {
      setAddError('Inserisci un prezzo obiettivo valido (es. 49,90).');
      return;
    }

    setAdding(true);
    setManualFallback(null);
    const finalizeAddedResult = (
      result: AmazonFetchResult,
      parsedTarget: number | null,
      notifyDropFlag: boolean
    ) => {
      const nowIso = result.fetchedAt || new Date().toISOString();
      const id = makeAmazonProductId(result.domain, result.asin, result.url);
      if (products.some((p) => p.id === id)) {
        setAddError('Questo articolo è già nella tua lista di monitoraggio.');
        return false;
      }

      const history =
        result.price !== null
          ? [{ price: result.price, recordedAt: nowIso, source: 'auto' as const }]
          : [];

      const newProduct: AmazonProduct = {
        id,
        asin: result.asin,
        url: result.url,
        domain: result.domain,
        title: result.title,
        imageUrl: result.imageUrl,
        currency: result.currency || 'EUR',
        currentPrice: result.price,
        listPrice: result.listPrice,
        targetPrice: parsedTarget,
        availability: result.availability,
        notifyOnAnyDrop: notifyDropFlag,
        enabled: true,
        hasUnreadDrop: false,
        priceHistory: history,
        addedAt: nowIso,
        lastCheckedAt: nowIso,
        lastError:
          result.price === null
            ? 'Prezzo momentaneamente non leggibile su questa pagina.'
            : null,
      };

      onAddProduct(newProduct);
      resetAddState();
      setShowAddForm(false);
      onSelectProduct(newProduct.id);
      return true;
    };

    const startVerificationFlow = async (
      targetUrl: string,
      result: AmazonFetchResult,
      mode:
        | { kind: 'add'; targetPrice: number | null; notifyAnyDrop: boolean }
        | { kind: 'refresh'; productId: string }
    ) => {
      const safeTargetUrl = isSafeHttpUrl(result.url) ? result.url : targetUrl;
      const resolvedDomain = result.domain || 'amazon.it';

      // Android APK: open real native in-app Amazon verification dialog
      if (hasNativeAmazonVerify()) {
        const outcome = await openNativeAmazonVerification(safeTargetUrl);
        if (outcome.status === 'solved') {
          if (mode.kind === 'add') {
            finalizeAddedResult(outcome.result, mode.targetPrice, mode.notifyAnyDrop);
          } else {
            const applied = onApplyResolvedResult(mode.productId, outcome.result);
            setDetailFeedback(applied ? 'Verifica completata e prezzo aggiornato.' : 'Prezzo non aggiornato: verifica il prodotto e riprova.');
          }
          return;
        }
        if (outcome.status === 'opened_external') {
          if (mode.kind === 'refresh') {
            setDetailFeedback(
              'La verifica non si è aperta nell’app: ho aperto Amazon nel browser esterno.'
            );
          } else {
            setAddError(
              'Verifica aperta nel browser esterno. Puoi anche salvare l’articolo manualmente qui sotto.'
            );
          }
          return;
        }
        if (outcome.status === 'error') {
          if (mode.kind === 'refresh') {
            setDetailFeedback(outcome.error);
          } else {
            setAddError(outcome.error);
          }
        }
        return;
      }

      // Web: show in-app CAPTCHA modal if Amazon returned one; otherwise offer/open external page
      setCaptchaInput('');
      setVerifyModal({
        url: safeTargetUrl,
        domain: resolvedDomain,
        captcha: result.captcha ?? null,
        imageFailed: false,
        error: result.captcha
          ? null
          : 'Amazon non ha mostrato una verifica compilabile dentro l’app. Apri la pagina su Amazon all’esterno per completarla.',
        submitting: false,
        mode,
      });
    };

    const tryNativeWebViewAdd = async (
      targetUrl: string,
      partial?: AmazonFetchResult,
      errorFallback?: string
    ) => {
      const safeTargetUrl = partial && isSafeHttpUrl(partial.url) ? partial.url : targetUrl;
      const resolvedAsin = partial?.asin || extractAmazonAsin(targetUrl) || '';
      const resolvedDomain = partial?.domain || 'amazon.it';
      setAdding(false);
      const outcome = await openNativeAmazonVerification(safeTargetUrl);
      if (
        outcome.status === 'solved' &&
        outcome.result.price !== null &&
        Number.isFinite(outcome.result.price) &&
        outcome.result.price > 0
      ) {
        finalizeAddedResult(outcome.result, parsedTarget, notifyAnyDrop);
        return;
      }
      const fallbackReason =
        outcome.status === 'opened_external'
          ? 'Pagina aperta nel browser esterno. Puoi inserire il prezzo manualmente qui sotto.'
          : outcome.status === 'error'
            ? outcome.error
            : errorFallback ||
              'Prezzo non rilevato automaticamente. Puoi inserirlo manualmente qui sotto.';
      setManualFallback({
        url: partial?.url || targetUrl,
        domain: resolvedDomain,
        asin: resolvedAsin,
        title: partial?.title || '',
        imageUrl:
          partial?.imageUrl || buildAmazonCdnImageUrl(resolvedAsin, resolvedDomain),
        currency: partial?.currency || 'EUR',
        reason: fallbackReason,
      });
      setManualTitle(partial?.title || '');
      setManualPrice('');
    };

    try {
      const result = await fetchAmazonProduct(normalized, { forceRefresh: true });

      if (!result.ok && result.blocked) {
        const resolvedAsin = result.asin || extractAmazonAsin(normalized) || '';
        const resolvedDomain = result.domain || 'amazon.it';
        setManualFallback({
          url: result.url || normalized,
          domain: resolvedDomain,
          asin: resolvedAsin,
          title: result.title || '',
          imageUrl:
            result.imageUrl || buildAmazonCdnImageUrl(resolvedAsin, resolvedDomain),
          currency: result.currency || 'EUR',
          reason:
            result.error ||
            'Amazon ha richiesto una verifica temporanea. Completa la verifica o inserisci nome e prezzo iniziale qui sotto.',
        });
        setManualTitle(result.title || '');
        setAdding(false);
        await startVerificationFlow(normalized, result, {
          kind: 'add',
          targetPrice: parsedTarget,
          notifyAnyDrop,
        });
        return;
      }

      if (!result.ok) {
        if (hasNativeAmazonVerify()) {
          await tryNativeWebViewAdd(normalized, result, result.error);
          return;
        }
        setAddError(result.error || 'Impossibile recuperare questo articolo Amazon.');
        setAdding(false);
        return;
      }

      if (result.price === null && hasNativeAmazonVerify()) {
        await tryNativeWebViewAdd(normalized, result);
        return;
      }

      finalizeAddedResult(result, parsedTarget, notifyAnyDrop);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Errore durante il recupero del prodotto Amazon.';
      if (hasNativeAmazonVerify()) {
        await tryNativeWebViewAdd(normalized, undefined, msg);
        return;
      }
      setAddError(msg);
    } finally {
      setAdding(false);
    }
  };

  const handleSubmitManualFallback = (event: FormEvent) => {
    event.preventDefault();
    if (!manualFallback) return;

    const cleanTitle = manualTitle.trim();
    if (!cleanTitle) {
      setAddError('Inserisci almeno il nome dell’articolo.');
      return;
    }

    const initialPrice = manualPrice.trim()
      ? parseLocalizedPrice(manualPrice)
      : null;
    if (manualPrice.trim() && initialPrice === null) {
      setAddError('Inserisci un prezzo iniziale valido (es. 79,90).');
      return;
    }

    const parsedTarget = targetInput.trim()
      ? parseLocalizedPrice(targetInput)
      : null;

    const id = makeAmazonProductId(
      manualFallback.domain,
      manualFallback.asin,
      manualFallback.url
    );
    if (products.some((p) => p.id === id)) {
      setAddError('Questo articolo è già nella tua lista.');
      return;
    }

    const nowIso = new Date().toISOString();
    const newProduct: AmazonProduct = {
      id,
      asin: manualFallback.asin,
      url: manualFallback.url,
      domain: manualFallback.domain,
      title: cleanTitle.slice(0, 260),
      imageUrl:
        manualFallback.imageUrl ||
        buildAmazonCdnImageUrl(manualFallback.asin, manualFallback.domain),
      currency: manualFallback.currency || 'EUR',
      currentPrice: initialPrice,
      listPrice: null,
      targetPrice: parsedTarget,
      availability: 'unknown',
      notifyOnAnyDrop: notifyAnyDrop,
      enabled: true,
      hasUnreadDrop: false,
      priceHistory:
        initialPrice !== null
          ? [{ price: initialPrice, recordedAt: nowIso, source: 'manual' }]
          : [],
      addedAt: nowIso,
      lastCheckedAt: null,
      lastError: manualFallback.reason,
    };

    onAddProduct(newProduct);
    resetAddState();
    setShowAddForm(false);
    onSelectProduct(newProduct.id);
  };

  const handleSaveTarget = (event: FormEvent) => {
    event.preventDefault();
    if (!openedProduct) return;
    if (!detailTargetInput.trim()) {
      onUpdateProduct(openedProduct.id, { targetPrice: null });
      setEditingTarget(false);
      setDetailFeedback('Prezzo obiettivo rimosso.');
      return;
    }
    const parsed = parseLocalizedPrice(detailTargetInput);
    if (parsed === null) {
      setDetailFeedback('Inserisci un importo valido (es. 59,90).');
      return;
    }
    onUpdateProduct(openedProduct.id, { targetPrice: parsed });
    setEditingTarget(false);
    setDetailFeedback(`Obiettivo impostato a ${formatAmazonPrice(parsed, openedProduct.currency)}.`);
  };

  const handleSaveManualUpdate = (event: FormEvent) => {
    event.preventDefault();
    if (!openedProduct) return;
    const parsed = parseLocalizedPrice(manualUpdatePrice);
    if (parsed === null) {
      setDetailFeedback('Inserisci un prezzo valido (es. 45,99).');
      return;
    }
    onRecordManualPrice(openedProduct.id, parsed);
    setManualUpdatePrice('');
    setShowManualUpdate(false);
    setDetailFeedback(`Prezzo registrato: ${formatAmazonPrice(parsed, openedProduct.currency)}.`);
  };

  const finalizeVerifiedProduct = (
    result: AmazonFetchResult,
    mode:
      | { kind: 'add'; targetPrice: number | null; notifyAnyDrop: boolean }
      | { kind: 'refresh'; productId: string }
  ) => {
    if (mode.kind === 'refresh') {
      const applied = onApplyResolvedResult(mode.productId, result);
      setDetailFeedback(applied ? 'Verifica completata e prezzo aggiornato.' : 'Prezzo non aggiornato: verifica il prodotto e riprova.');
      return;
    }
    const nowIso = result.fetchedAt || new Date().toISOString();
    const id = makeAmazonProductId(result.domain, result.asin, result.url);
    if (products.some((p) => p.id === id)) {
      setAddError('Questo articolo è già nella tua lista di monitoraggio.');
      return;
    }
    const history =
      result.price !== null
        ? [{ price: result.price, recordedAt: nowIso, source: 'auto' as const }]
        : [];
    const newProduct: AmazonProduct = {
      id,
      asin: result.asin,
      url: result.url,
      domain: result.domain,
      title: result.title,
      imageUrl: result.imageUrl,
      currency: result.currency || 'EUR',
      currentPrice: result.price,
      listPrice: result.listPrice,
      targetPrice: mode.targetPrice,
      availability: result.availability,
      notifyOnAnyDrop: mode.notifyAnyDrop,
      enabled: true,
      hasUnreadDrop: false,
      priceHistory: history,
      addedAt: nowIso,
      lastCheckedAt: nowIso,
      lastError:
        result.price === null
          ? 'Prezzo momentaneamente non leggibile su questa pagina.'
          : null,
    };
    onAddProduct(newProduct);
    resetAddState();
    setShowAddForm(false);
    onSelectProduct(newProduct.id);
  };

  const triggerRefreshWithVerify = async (product: AmazonProduct) => {
    setDetailFeedback(null);
    const result = await onRefreshOne(product.id);
    // A null response means busy, cancelled, or a displayed request error;
    // it must not start a second native verification dialog.
    if (!result || (result.ok && result.price !== null)) return;

    const safeTargetUrl =
      result && isSafeHttpUrl(result.url) ? result.url : product.url;
    if (hasNativeAmazonVerify()) {
      const outcome = await openNativeAmazonVerification(safeTargetUrl);
      if (
        outcome.status === 'solved' &&
        outcome.result.price !== null &&
        Number.isFinite(outcome.result.price) &&
        outcome.result.price > 0
      ) {
        finalizeVerifiedProduct(outcome.result, { kind: 'refresh', productId: product.id });
      } else if (outcome.status === 'opened_external') {
        setDetailFeedback(
          'La verifica non si è aperta nell’app: ho aperto Amazon nel browser esterno.'
        );
      } else {
        setShowManualUpdate(true);
        setDetailFeedback(
          outcome.status === 'error'
            ? outcome.error
            : 'Prezzo non rilevato automaticamente. Puoi inserirlo manualmente.'
        );
      }
      return;
    }

    if (!result || result.ok || !result.blocked) return;

    setCaptchaInput('');
    setVerifyModal({
      url: safeTargetUrl,
      domain: result.domain || product.domain || 'amazon.it',
      captcha: result.captcha ?? null,
      imageFailed: false,
      error: result.captcha
        ? null
        : 'Amazon non ha mostrato una verifica compilabile dentro l’app. Apri la pagina su Amazon all’esterno per completarla.',
      submitting: false,
      mode: { kind: 'refresh', productId: product.id },
    });
  };

  const handleSubmitCaptcha = async (event: FormEvent) => {
    event.preventDefault();
    if (!verifyModal || !verifyModal.captcha) return;
    const answer = captchaInput.trim();
    if (!answer) {
      setVerifyModal((prev) =>
        prev ? { ...prev, error: 'Inserisci i caratteri mostrati nell’immagine.' } : prev
      );
      return;
    }

    setVerifyModal((prev) => (prev ? { ...prev, submitting: true, error: null } : prev));
    try {
      const result = await submitAmazonCaptcha(
        verifyModal.captcha.sessionId,
        answer,
        verifyModal.url
      );
      if (result.ok) {
        const mode = verifyModal.mode;
        setVerifyModal(null);
        setCaptchaInput('');
        finalizeVerifiedProduct(result, mode);
        return;
      }
      setCaptchaInput('');
      setVerifyModal((prev) =>
        prev
          ? {
              ...prev,
              submitting: false,
              captcha: result.captcha ?? null,
              imageFailed: false,
              error:
                result.error ||
                (result.captcha
                  ? 'Caratteri non corretti, riprova con la nuova immagine.'
                  : 'Verifica non disponibile nell’app. Apri la pagina su Amazon all’esterno.'),
            }
          : prev
      );
    } catch (err) {
      setVerifyModal((prev) =>
        prev
          ? {
              ...prev,
              submitting: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Impossibile inviare la verifica su Amazon.',
            }
          : prev
      );
    }
  };

  const handleOpenExternalVerification = (url: string) => {
    if (openExternalAmazonUrl(url)) {
      setVerifyModal(null);
      setCaptchaInput('');
      setDetailFeedback('Pagina Amazon aperta nel browser esterno.');
    }
  };

  const verificationOverlay = verifyModal && (
    <div
      className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="amazon-verify-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !verifyModal.submitting) {
          setVerifyModal(null);
          setCaptchaInput('');
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/35 shadow-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 mt-0.5 text-pal-royal dark:text-pal-lilac shrink-0" />
            <div className="min-w-0">
              <h2
                id="amazon-verify-title"
                className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist"
              >
                Verifica anti-bot Amazon
              </h2>
              <p className="text-xs text-pal-muted dark:text-pal-lilac">
                {verifyModal.captcha && !verifyModal.imageFailed
                  ? 'Completa la verifica qui sotto per leggere subito prezzo e foto.'
                  : 'La verifica non è comparsa nell’app: apri la pagina Amazon all’esterno.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setVerifyModal(null);
              setCaptchaInput('');
            }}
            aria-label="Chiudi verifica"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {verifyModal.captcha && !verifyModal.imageFailed ? (
          <form onSubmit={handleSubmitCaptcha} className="space-y-3">
            <div className="rounded-xl bg-white border border-pal-lilac/80 p-3 flex items-center justify-center min-h-[96px]">
              <img
                src={verifyModal.captcha.imageUrl}
                alt="Codice di verifica Amazon"
                referrerPolicy="no-referrer"
                onError={() =>
                  setVerifyModal((prev) =>
                    prev
                      ? {
                          ...prev,
                          imageFailed: true,
                          error:
                            'Immagine di verifica non caricabile nell’app. Apri la pagina su Amazon all’esterno.',
                        }
                      : prev
                  )
                }
                className="max-h-24 w-auto object-contain"
              />
            </div>

            <input
              type="text"
              value={captchaInput}
              onChange={(e) => setCaptchaInput(e.target.value)}
              placeholder="Digita i caratteri che vedi"
              autoFocus
              autoComplete="off"
              autoCapitalize="characters"
              aria-label="Caratteri di verifica Amazon"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 text-sm tracking-widest uppercase text-center font-mono text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
            />

            {verifyModal.error && (
              <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                {verifyModal.error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={verifyModal.submitting || !captchaInput.trim()}
                className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                {verifyModal.submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifica…</span>
                  </>
                ) : (
                  <span>Verifica e continua</span>
                )}
              </button>

              {isSafeHttpUrl(verifyModal.url) &&
                (hasNativeAmazonVerify() ? (
                  <button
                    type="button"
                    onClick={() => handleOpenExternalVerification(verifyModal.url)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist"
                  >
                    <span>Browser esterno</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <a
                    href={verifyModal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist"
                  >
                    <span>Apri su Amazon</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ))}
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            {verifyModal.error && (
              <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
                {verifyModal.error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {isSafeHttpUrl(verifyModal.url) &&
                (hasNativeAmazonVerify() ? (
                  <button
                    type="button"
                    onClick={() => handleOpenExternalVerification(verifyModal.url)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold"
                  >
                    <span>Apri pagina su Amazon</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <a
                    href={verifyModal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      setVerifyModal(null);
                      setCaptchaInput('');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold"
                  >
                    <span>Apri pagina su Amazon</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ))}
              <button
                type="button"
                onClick={() => {
                  setVerifyModal(null);
                  setCaptchaInput('');
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-muted dark:text-pal-lilac"
              >
                Chiudi
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // --- Detail View with Interactive Price Chart ---
  if (openedProduct) {
    const stats = computePriceStats(openedProduct);
    const st = statuses[openedProduct.id];
    const safeUrl = isSafeHttpUrl(openedProduct.url) ? openedProduct.url : '';
    const historyDesc = [...openedProduct.priceHistory].sort(
      (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
    );
    const lastKnownPoint =
      stats.current !== null
        ? historyDesc.find((pt) => Math.abs(pt.price - stats.current!) < 0.005) ??
          historyDesc[0]
        : null;
    const lastKnownDate = lastKnownPoint
      ? new Date(lastKnownPoint.recordedAt).toLocaleDateString('it-IT', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : null;

    return (
      <section className="space-y-5 max-w-3xl mx-auto">
        <button
          type="button"
          onClick={() => {
            onSelectProduct(null);
            setEditingTarget(false);
            setShowManualUpdate(false);
            setConfirmRemove(false);
            setDetailFeedback(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Tutti i prodotti Amazon</span>
        </button>

        {/* Product Header Card */}
        <div
          className={`rounded-2xl p-5 sm:p-6 space-y-5 ${
            minimal
              ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
              : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28'
          }`}
        >
          <div className="flex flex-col sm:flex-row gap-4 sm:items-start">
            <ProductThumb
              src={openedProduct.imageUrl}
              alt={openedProduct.title}
              asin={openedProduct.asin}
              domain={openedProduct.domain}
              url={openedProduct.url}
              size="lg"
            />

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                <span>{openedProduct.domain}</span>
                {openedProduct.asin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{openedProduct.asin}</span>
                  </>
                )}
                {openedProduct.availability === 'out_of_stock' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-rose-700 dark:text-rose-400">
                      Non disponibile
                    </span>
                  </>
                )}
                {openedProduct.lastCheckedAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Controllato {formatRelativeTimeIt(openedProduct.lastCheckedAt)}
                    </span>
                  </>
                )}
                {lastSuccessMap?.[openedProduct.id] && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Ultimo aggiornamento riuscito{' '}
                      {formatRelativeTimeIt(lastSuccessMap[openedProduct.id])}
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-editorial text-xl sm:text-2xl font-semibold leading-snug text-pal-deep dark:text-pal-mist">
                {openedProduct.title}
              </h1>

              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-0.5">
                <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-pal-deep dark:text-pal-mist">
                  {formatAmazonPrice(stats.current, openedProduct.currency)}
                </span>
                {openedProduct.listPrice &&
                  stats.current !== null &&
                  openedProduct.listPrice > stats.current && (
                    <span className="font-mono tabular-nums text-sm line-through text-pal-muted dark:text-pal-lilac/75">
                      {formatAmazonPrice(openedProduct.listPrice, openedProduct.currency)}
                    </span>
                  )}
                {stats.deltaFromPrev !== null && stats.percentFromPrev !== null && (
                  stats.deltaFromPrev === 0 || stats.percentFromPrev === 0 ? (
                    <span className="inline-flex items-center font-mono tabular-nums text-xs font-semibold text-pal-muted dark:text-pal-lilac">
                      Invariato
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 font-mono tabular-nums text-xs font-semibold ${
                        stats.deltaFromPrev < 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {stats.deltaFromPrev < 0 ? (
                        <TrendingDown className="w-3.5 h-3.5" />
                      ) : (
                        <TrendingUp className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {stats.percentFromPrev > 0 ? '+' : ''}
                        {stats.percentFromPrev}% rispetto a prima
                      </span>
                    </span>
                  )
                )}
                {stats.isHistoricalLow && (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Minimo registrato
                  </span>
                )}
                {stats.hitTarget && (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Sotto l’obiettivo
                  </span>
                )}
              </div>
              {stats.current !== null && openedProduct.lastError && (
                <p className="text-xs text-pal-muted dark:text-pal-lilac">
                  {lastKnownDate
                    ? `Ultimo prezzo noto del ${lastKnownDate}`
                    : 'Ultimo prezzo noto'}
                </p>
              )}
            </div>
          </div>

          {/* Primary actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <span>Apri su Amazon</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            <button
              type="button"
              onClick={() => void triggerRefreshWithVerify(openedProduct)}
              disabled={Boolean(st?.checking)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/40 disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${st?.checking ? 'animate-spin' : ''}`}
              />
              <span>{st?.checking ? 'Controllo…' : 'Controlla ora'}</span>
            </button>

            {st?.blocked && safeUrl && hasNativeAmazonVerify() && (
              <button
                type="button"
                onClick={() => void triggerRefreshWithVerify(openedProduct)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-pal-lilac/35 dark:bg-pal-deep border border-pal-royal/30 dark:border-pal-amethyst/40 text-xs font-semibold text-pal-royal dark:text-pal-lilac whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verifica nell’app</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowManualUpdate((v) => !v);
                setManualUpdatePrice(
                  stats.current !== null ? String(stats.current).replace('.', ',') : ''
                );
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Aggiorna prezzo</span>
            </button>
          </div>

          {showManualUpdate && (
            <form
              onSubmit={handleSaveManualUpdate}
              className="pt-3 border-t border-pal-lilac/55 dark:border-pal-amethyst/20 flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                inputMode="decimal"
                value={manualUpdatePrice}
                onChange={(e) => setManualUpdatePrice(e.target.value)}
                placeholder="Es. 54,90"
                aria-label="Prezzo manuale attuale"
                className="w-36 h-10 px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 font-mono tabular-nums text-sm text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg text-xs font-semibold"
              >
                Registra prezzo
              </button>
              <button
                type="button"
                onClick={() => setShowManualUpdate(false)}
                className="h-10 px-3 rounded-xl text-xs font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist"
              >
                Annulla
              </button>
            </form>
          )}

          {openedProduct.lastError && (
            <SectionErrorBanner
              message={formatFriendlyError(
                openedProduct.lastError,
                'Prezzo momentaneamente non leggibile su questa pagina.'
              )}
              onRetry={() => void triggerRefreshWithVerify(openedProduct)}
              retryLoading={Boolean(st?.checking)}
            />
          )}

          {detailFeedback && (
            <p
              role="status"
              className="text-xs leading-relaxed text-pal-royal dark:text-pal-lilac"
            >
              {detailFeedback}
            </p>
          )}
        </div>

        {/* Interactive Price History Chart */}
        <div
          className={`rounded-2xl p-5 sm:p-6 space-y-5 ${
            minimal
              ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
              : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
              Andamento del prezzo
            </h2>
            <span className="font-mono tabular-nums text-xs text-pal-muted dark:text-pal-lilac">
              {openedProduct.priceHistory.length}{' '}
              {openedProduct.priceHistory.length === 1 ? 'rilevazione' : 'rilevazioni'}
            </span>
          </div>

          <AmazonPriceChart
            history={openedProduct.priceHistory}
            currency={openedProduct.currency}
            targetPrice={openedProduct.targetPrice}
          />

          {/* 4-column Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
            <div>
              <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Attuale</p>
              <p className="mt-0.5 font-mono tabular-nums text-base font-bold text-pal-deep dark:text-pal-mist">
                {formatAmazonPrice(stats.current, openedProduct.currency)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Minimo</p>
              <p className="mt-0.5 font-mono tabular-nums text-base font-bold text-emerald-700 dark:text-emerald-400">
                {formatAmazonPrice(stats.min, openedProduct.currency)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Massimo</p>
              <p className="mt-0.5 font-mono tabular-nums text-base font-bold text-pal-deep dark:text-pal-mist">
                {formatAmazonPrice(stats.max, openedProduct.currency)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Media</p>
              <p className="mt-0.5 font-mono tabular-nums text-base font-bold text-pal-deep dark:text-pal-mist">
                {formatAmazonPrice(stats.avg, openedProduct.currency)}
              </p>
            </div>
          </div>
        </div>

        {/* Alert Preferences */}
        <div
          className={`rounded-2xl p-5 space-y-4 ${
            minimal
              ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
              : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28'
          }`}
        >
          <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
            Avvisi di calo prezzo
          </h2>

          <div className="divide-y divide-pal-lilac/50 dark:divide-pal-amethyst/20">
            {/* Target Price */}
            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <Target className="w-4 h-4 mt-0.5 text-pal-royal dark:text-pal-lilac shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                    Prezzo obiettivo
                  </p>
                  <p className="text-xs text-pal-muted dark:text-pal-lilac">
                    {openedProduct.targetPrice !== null
                      ? `Notifica immediata sotto ${formatAmazonPrice(openedProduct.targetPrice, openedProduct.currency)}`
                      : 'Facoltativo: imposta la soglia ideale per te.'}
                  </p>
                </div>
              </div>

              {editingTarget ? (
                <form onSubmit={handleSaveTarget} className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={detailTargetInput}
                    onChange={(e) => setDetailTargetInput(e.target.value)}
                    placeholder="Es. 49,90"
                    aria-label="Nuovo prezzo obiettivo"
                    className="w-28 h-9 px-2.5 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 font-mono tabular-nums text-xs text-pal-deep dark:text-pal-mist"
                  />
                  <button
                    type="submit"
                    className="h-9 px-3 rounded-lg bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg text-xs font-semibold"
                  >
                    Salva
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDetailTargetInput(
                      openedProduct.targetPrice !== null
                        ? String(openedProduct.targetPrice).replace('.', ',')
                        : ''
                    );
                    setEditingTarget(true);
                  }}
                  className="text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline"
                >
                  {openedProduct.targetPrice !== null ? 'Modifica' : 'Imposta'}
                </button>
              )}
            </div>

            {/* Notify on any drop */}
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                {openedProduct.notifyOnAnyDrop ? (
                  <Bell className="w-4 h-4 mt-0.5 text-pal-royal dark:text-pal-lilac shrink-0" />
                ) : (
                  <BellOff className="w-4 h-4 mt-0.5 text-pal-muted dark:text-pal-lilac shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                    Avvisa ad ogni ribasso
                  </p>
                  <p className="text-xs text-pal-muted dark:text-pal-lilac">
                    Ricevi una notifica appena il prezzo scende rispetto al controllo precedente.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={openedProduct.notifyOnAnyDrop}
                aria-label="Avvisa ad ogni ribasso"
                onClick={() =>
                  onUpdateProduct(openedProduct.id, {
                    notifyOnAnyDrop: !openedProduct.notifyOnAnyDrop,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  openedProduct.notifyOnAnyDrop
                    ? 'bg-pal-royal dark:bg-pal-amethyst'
                    : 'bg-pal-lilac/70 dark:bg-pal-deep'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                    openedProduct.notifyOnAnyDrop ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Price History Log */}
        {historyDesc.length > 0 && (
          <div
            className={`rounded-2xl p-5 space-y-3 ${
              minimal
                ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
                : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28'
            }`}
          >
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Storico rilevazioni
            </h2>
            <div className="divide-y divide-pal-lilac/50 dark:divide-pal-amethyst/20 max-h-72 overflow-y-auto">
              {historyDesc.map((pt, idx) => {
                const older = historyDesc[idx + 1];
                const diff = older
                  ? Math.round((pt.price - older.price) * 100) / 100
                  : null;
                return (
                  <div
                    key={`${pt.recordedAt}-${idx}`}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-pal-deep dark:text-pal-mist font-medium">
                        {HISTORY_DATE_FMT.format(new Date(pt.recordedAt))}
                      </p>
                      <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                        {pt.source === 'manual' ? 'Inserito manualmente' : 'Controllo automatico'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {diff !== null && Math.abs(diff) >= 0.01 && (
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            diff < 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {diff > 0 ? '+' : ''}
                          {formatAmazonPrice(diff, openedProduct.currency)}
                        </span>
                      )}
                      <span className="font-mono tabular-nums text-sm font-bold text-pal-deep dark:text-pal-mist">
                        {formatAmazonPrice(pt.price, openedProduct.currency)}
                      </span>
                      {historyDesc.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onDeletePricePoint(openedProduct.id, pt.recordedAt)
                          }
                          aria-label="Elimina rilevazione"
                          title="Elimina rilevazione"
                          className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-pal-muted dark:text-pal-lilac hover:text-rose-700 dark:hover:text-rose-400 hover:bg-pal-lilac/30 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Remove Product */}
        <div className="flex justify-end pb-2">
          {confirmRemove ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-pal-muted dark:text-pal-lilac">
                Rimuovere questo prodotto e il suo grafico?
              </span>
              <button
                type="button"
                onClick={() => {
                  onRemoveProduct(openedProduct.id);
                  onSelectProduct(null);
                  setConfirmRemove(false);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold"
              >
                Rimuovi
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemove(false)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-muted dark:text-pal-lilac"
              >
                Annulla
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-pal-muted dark:text-pal-lilac hover:text-rose-700 dark:hover:text-rose-400 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Rimuovi prodotto</span>
            </button>
          )}
        </div>
        {verificationOverlay}
      </section>
    );
  }

  // --- Add Form (also shown inline on empty state) ---
  const addCard = (
    <div
      className={`rounded-2xl p-5 sm:p-6 space-y-4 ${
        minimal
          ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
          : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
            Aggiungi un prodotto Amazon
          </h2>
          <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
            Incolla il link della pagina Amazon (o lo short link amzn.eu) oppure il codice ASIN.
          </p>
        </div>
        {products.length > 0 && (
          <button
            type="button"
            onClick={() => {
              resetAddState();
              setShowAddForm(false);
            }}
            className="text-xs font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist"
          >
            Chiudi
          </button>
        )}
      </div>

      <form onSubmit={handleSubmitAdd} className="space-y-3">
        <div className="space-y-1.5">
          <label
            htmlFor="amazon-url-input"
            className="block text-xs font-semibold text-pal-deep dark:text-pal-mist"
          >
            Link prodotto Amazon o ASIN
          </label>
          <input
            id="amazon-url-input"
            type="text"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              if (addError) setAddError(null);
            }}
            placeholder="https://www.amazon.it/dp/B0…"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="amazon-target-input"
              className="block text-xs font-semibold text-pal-deep dark:text-pal-mist"
            >
              Prezzo obiettivo (facoltativo)
            </label>
            <input
              id="amazon-target-input"
              type="text"
              inputMode="decimal"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="Es. 49,90 €"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 font-mono tabular-nums text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
            />
          </div>

          <label className="flex items-center gap-2.5 sm:pt-6 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={notifyAnyDrop}
              onChange={(e) => setNotifyAnyDrop(e.target.checked)}
              className="h-4 w-4 rounded accent-pal-royal"
            />
            <span className="text-xs font-medium text-pal-deep dark:text-pal-mist">
              Avvisa ad ogni calo di prezzo
            </span>
          </label>
        </div>

        {addError && (
          <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
            {addError}
          </p>
        )}

        <button
          type="submit"
          disabled={adding || !urlInput.trim()}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold disabled:opacity-50 transition-colors"
        >
          {adding ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Recupero prezzo…</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              <span>Segui prodotto</span>
            </>
          )}
        </button>
      </form>

      {/* Graceful Manual Fallback when Amazon triggers anti-bot check */}
      {manualFallback && (
        <form
          onSubmit={handleSubmitManualFallback}
          className="pt-4 border-t border-pal-lilac/60 dark:border-pal-amethyst/25 space-y-3"
        >
          <p className="text-xs leading-relaxed text-pal-royal dark:text-pal-lilac">
            {manualFallback.reason}
          </p>
          <div className="flex items-start gap-3">
            <ProductThumb
              src={manualFallback.imageUrl}
              alt={manualTitle || 'Prodotto Amazon'}
              asin={manualFallback.asin}
              domain={manualFallback.domain}
              url={manualFallback.url}
            />
            <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px] gap-3">
              <input
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="Nome del prodotto"
                aria-label="Nome del prodotto"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist"
              />
              <input
                type="text"
                inputMode="decimal"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="Prezzo (€)"
                aria-label="Prezzo iniziale in euro"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 font-mono tabular-nums text-sm text-pal-deep dark:text-pal-mist"
              />
            </div>
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold"
          >
            Salva e inizia a monitorare
          </button>
        </form>
      )}
    </div>
  );

  // --- Main Amazon List View ---
  return (
    <section className="space-y-5 max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {showAppIcon && (
            <AppIcon
              width={46}
              height={46}
              className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
            />
          )}
          <div className="min-w-0">
            <p className="text-xs font-medium leading-4 text-pal-muted dark:text-pal-lilac truncate">
              <span className="font-mono tabular-nums">
                {products.length}{' '}
                {products.length === 1 ? 'articolo seguito' : 'articoli seguiti'}
              </span>
              {droppedCount > 0 && (
                <>
                  <span aria-hidden="true" className="mx-2">
                    ·
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-mono tabular-nums">
                    {droppedCount} in calo
                  </span>
                </>
              )}
            </p>
            <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
              Amazon
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {products.length > 0 && (
            <div className="relative basis-full sm:basis-auto sm:flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca prodotto…"
                aria-label="Cerca tra i prodotti Amazon"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
              />
            </div>
          )}

          {products.length > 0 && (
            <button
              type="button"
              onClick={() => void onRefreshAll()}
              disabled={checkingAll}
              aria-label="Controlla tutti i prezzi Amazon"
              title="Controlla tutti i prezzi"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${checkingAll ? 'animate-spin' : ''}`} />
            </button>
          )}

          {products.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                setAddError(null);
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi prodotto</span>
            </button>
          )}
        </div>
      </div>

      {/* Add form (always open on empty state, toggleable otherwise) */}
      {(products.length === 0 || showAddForm) && addCard}

      {checkingAll && products.length > 0 && (
        <SectionLoadingState
          variant="compact"
          label="Controllo prezzi Amazon in corso…"
        />
      )}

      {!checkingAll && failedProducts.length > 0 && (
        <SectionErrorBanner
          message={
            failedProducts.length === 1
              ? 'Un prezzo non è stato verificato.'
              : `${failedProducts.length} prodotti Amazon hanno avuto un errore nell’ultimo controllo.`
          }
          detail={
            failedProducts.length === 1
              ? formatFriendlyError(
                  statuses[failedProducts[0].id]?.error || failedProducts[0].lastError,
                  'Prezzo momentaneamente non leggibile.'
                ) + ' L’ultimo prezzo noto resta salvato.'
              : 'L’ultimo prezzo noto rimane salvato. Tocca un prodotto per vedere i dettagli o aggiornarlo manualmente.'
          }
          onRetry={() => void onRefreshAll()}
          retryLoading={checkingAll}
        />
      )}

      {/* Filter Tabs */}
      {products.length > 0 && (
        <div
          role="tablist"
          aria-label="Filtra prodotti Amazon"
          className={`flex flex-wrap items-center ${
            minimal
              ? 'gap-3 border-b border-black/[0.08] dark:border-white/[0.09]'
              : 'gap-2 pb-0.5'
          }`}
        >
          {(
            [
              { id: 'all', label: 'Tutti', count: products.length },
              { id: 'dropped', label: 'In calo', count: droppedCount },
              { id: 'target', label: 'Obiettivo', count: targetCount },
              { id: 'error', label: 'Errori', count: failedProducts.length },
              { id: 'paused', label: 'In pausa', count: products.filter(p => !p.enabled).length },
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterMode(tab.id)}
                className={
                  minimal
                    ? `inline-flex items-center gap-1.5 min-h-[44px] pb-2.5 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                          : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                      }`
                    : `inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst'
                          : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                      }`
                }
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums opacity-75">{tab.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Product List */}
      {products.length > 0 && filteredProducts.length === 0 ? (
        <SectionEmptyState
          title="Nessun articolo corrisponde al filtro"
          description="Prova a cambiare scheda o a rimuovere la ricerca."
          actionLabel="Mostra tutti"
          onAction={() => {
            setFilterMode('all');
            setSearchQuery('');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filteredProducts.map((product) => {
            const stats = computePriceStats(product);
            const st = statuses[product.id];
            const dropped =
              stats.deltaFromPrev !== null && stats.deltaFromPrev < 0;
            const lastKnownCardPoint =
              stats.current !== null && product.lastError
                ? [...product.priceHistory]
                    .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))
                    .find((pt) => Math.abs(pt.price - stats.current!) < 0.005) ??
                  product.priceHistory[product.priceHistory.length - 1]
                : null;
            const lastKnownCardDate = lastKnownCardPoint
              ? new Date(lastKnownCardPoint.recordedAt).toLocaleDateString('it-IT', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })
              : null;

            return (
              <article
                key={product.id}
                className={`group w-full rounded-2xl p-4 text-left flex flex-col gap-3 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                  minimal
                    ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08] hover:ring-black/[0.15] dark:hover:ring-white/[0.18]'
                    : product.hasUnreadDrop
                      ? 'bg-white dark:bg-pal-dark-card border border-emerald-600/50 dark:border-emerald-400/50'
                      : 'bg-white hover:bg-pal-lilac/16 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <ProductThumb
                    src={product.imageUrl}
                    alt={product.title}
                    asin={product.asin}
                    domain={product.domain}
                    url={product.url}
                  />

                  <button type="button" className="min-w-0 flex-1 space-y-1 text-left" aria-label={'Apri prodotto: '+product.title} onClick={() => { setManagedProductId(null); onSelectProduct(product.id); setDetailFeedback(null); setConfirmRemove(false); }}>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-pal-muted dark:text-pal-lilac">
                      <span className="truncate">
                        {product.domain}
                        {product.lastCheckedAt
                          ? ` · controllo ${formatRelativeTimeIt(product.lastCheckedAt)}`
                          : ''}
                      </span>
                      {st?.checking && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-pal-royal dark:text-pal-lilac shrink-0" />
                      )}
                    </div>

                    <h2 className="font-editorial text-sm sm:text-[15px] font-semibold leading-snug text-pal-deep dark:text-pal-mist line-clamp-2 group-hover:text-pal-royal dark:group-hover:text-pal-lilac transition-colors">
                      {product.title}
                    </h2>

                    {!product.enabled && <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac">In pausa</p>}
                    {product.lastError && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Prezzo non verificato</p>}
                    {(product.hasUnreadDrop || stats.hitTarget || stats.isHistoricalLow) && (
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {stats.hitTarget
                          ? 'Obiettivo raggiunto'
                          : stats.isHistoricalLow
                            ? 'Minimo registrato'
                            : 'Prezzo in calo'}
                      </p>
                    )}
                  </button>
                  <button type="button" aria-label={"Gestisci " + product.title} aria-expanded={managedProductId === product.id} onClick={() => setManagedProductId(id => id === product.id ? null : product.id)} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-pal-royal dark:text-pal-lilac"><MoreVertical className="w-5 h-5" /></button>
                </div>

                {/* Price + Sparkline row */}
                <div className="pt-2.5 border-t border-pal-lilac/45 dark:border-pal-amethyst/18 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-mono tabular-nums text-lg font-bold text-pal-deep dark:text-pal-mist">
                        {formatAmazonPrice(stats.current, product.currency)}
                      </span>
                      {stats.percentFromPrev !== null && (
                        stats.deltaFromPrev === 0 || stats.percentFromPrev === 0 ? (
                          <span className="inline-flex items-center font-mono tabular-nums text-[11px] font-semibold text-pal-muted dark:text-pal-lilac">
                            Invariato
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-0.5 font-mono tabular-nums text-[11px] font-semibold ${
                              dropped
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {dropped ? (
                              <TrendingDown className="w-3 h-3" />
                            ) : (
                              <TrendingUp className="w-3 h-3" />
                            )}
                            <span>
                              {stats.percentFromPrev > 0 ? '+' : ''}
                              {stats.percentFromPrev}%
                            </span>
                          </span>
                        )
                      )}
                    </div>
                    <p className="text-[11px] text-pal-muted dark:text-pal-lilac font-mono tabular-nums truncate">
                      {stats.current !== null && product.lastError
                        ? lastKnownCardDate
                          ? `Ultimo prezzo noto del ${lastKnownCardDate}`
                          : 'Ultimo prezzo noto'
                        : product.priceHistory.length > 1
                          ? `Min ${formatAmazonPrice(stats.min, product.currency)} · Max ${formatAmazonPrice(stats.max, product.currency)}`
                          : 'Grafico attivo dal prossimo controllo'}
                    </p>
                    <p className="text-xs font-medium text-pal-deep dark:text-pal-mist">Obiettivo: {product.targetPrice !== null ? formatAmazonPrice(product.targetPrice, product.currency) : "Non impostato"}</p>
                    {lastSuccessMap?.[product.id] && (
                      <p className="text-[10.5px] text-pal-subtle dark:text-pal-lilac/75 truncate">
                        Ultimo aggiornamento riuscito:{' '}
                        {formatRelativeTimeIt(lastSuccessMap[product.id])}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <AmazonMiniSparkline
                      history={product.priceHistory}
                      dropped={dropped || product.hasUnreadDrop}
                    />

                  </div>
                </div>
                {managedProductId === product.id && <AmazonQuickManage product={product} onSave={(patch) => { onUpdateProduct(product.id, patch); setManagedProductId(null); }} onCancel={() => setManagedProductId(null)} onRemove={() => { onRemoveProduct(product.id); setManagedProductId(null); }} onDetails={() => { setManagedProductId(null); onSelectProduct(product.id); setDetailFeedback(null); setConfirmRemove(false); }} />}
              </article>
            );
          })}
        </div>
      )}
      {verificationOverlay}
    </section>
  );
}
