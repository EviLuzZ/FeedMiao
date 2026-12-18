import { useEffect, useState } from 'react';
import { Newspaper } from 'lucide-react';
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
  const validPrimary = src && isSafeHttpUrl(src) ? src : '';
  const fallbackAsset = getFallbackEditorialImage(category);
  const [stage, setStage] = useState<'primary' | 'editorial' | 'css'>(
    validPrimary ? 'primary' : 'editorial'
  );

  useEffect(() => {
    setStage(validPrimary ? 'primary' : 'editorial');
  }, [validPrimary, fallbackAsset]);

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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const dims = size === 'md' ? 'w-6 h-6 text-xs' : 'w-4 h-4 text-[10px]';
  const initial = (name || 'R').trim().charAt(0).toUpperCase();

  if (!src || !isSafeHttpUrl(src) || failed) {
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
