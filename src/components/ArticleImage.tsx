import { useEffect, useState } from 'react';
import { ImageDown, Newspaper } from 'lucide-react';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import { getFallbackEditorialImage, isSafeHttpUrl } from '../types/feed';

interface ArticleImageProps {
  src?: string;
  alt: string;
  category: string;
  sourceName: string;
  className?: string;
}

export function ArticleImage({
  src,
  alt,
  category,
  sourceName,
  className = 'w-full h-full object-cover',
}: ArticleImageProps) {
  const { autoLoad } = useImageLoadingPolicy();
  const validPrimary = src && isSafeHttpUrl(src) ? src : '';
  const fallbackAsset = getFallbackEditorialImage(category);
  const [manualLoad, setManualLoad] = useState(false);
  const [stage, setStage] = useState<'primary' | 'editorial' | 'css'>(
    validPrimary ? 'primary' : 'editorial'
  );

  useEffect(() => {
    setManualLoad(false);
    setStage(validPrimary ? 'primary' : 'editorial');
  }, [validPrimary, fallbackAsset]);

  if (validPrimary && !autoLoad && !manualLoad) {
    return (
      <span
        role="button"
        tabIndex={0}
        aria-label={`Carica immagine: ${alt}`}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setManualLoad(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            e.preventDefault();
            setManualLoad(true);
          }
        }}
        className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#EDE6F8] to-[#DDD2F2] dark:from-[#2C2338] dark:to-[#1E1728] text-pal-royal dark:text-[#D2B2F8] p-3 text-center cursor-pointer select-none ${className}`}
      >
        <ImageDown className="w-5 h-5" aria-hidden="true" />
        <span className="text-[11px] font-semibold leading-tight">Carica immagine</span>
      </span>
    );
  }

  if (stage === 'css') {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-pal-mist to-pal-lilac/60 dark:from-pal-deep dark:to-pal-dark-bg text-pal-royal dark:text-pal-lilac p-4 text-center ${className}`}
      >
        <Newspaper className="w-6 h-6 opacity-60 mb-1.5" aria-hidden="true" />
        <span className="text-xs font-medium line-clamp-1">{sourceName}</span>
      </div>
    );
  }

  const activeSrc = stage === 'primary' ? validPrimary : fallbackAsset;

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (stage === 'primary') {
          setStage('editorial');
        } else {
          setStage('css');
        }
      }}
    />
  );
}

interface SourceFaviconProps {
  src?: string;
  name: string;
  size?: 'sm' | 'md';
}

export function SourceFavicon({ src, name, size = 'sm' }: SourceFaviconProps) {
  const {autoLoad}=useImageLoadingPolicy();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const dims = size === 'md' ? 'w-6 h-6 text-xs' : 'w-4 h-4 text-[10px]';
  const initial = (name || 'R').trim().charAt(0).toUpperCase();

  if (!autoLoad || !src || !isSafeHttpUrl(src) || failed) {
    return (
      <span
        aria-hidden="true"
        className={`${dims} inline-flex shrink-0 items-center justify-center rounded-sm bg-pal-lilac/55 dark:bg-pal-royal/60 text-pal-deep dark:text-pal-mist font-semibold`}
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dims} shrink-0 rounded-sm object-contain bg-white dark:bg-pal-deep`}
    />
  );
}
