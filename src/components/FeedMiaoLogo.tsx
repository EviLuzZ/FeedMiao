import { APP_NAME } from '../lib/appInfo';

interface FeedMiaoMarkProps {
  className?: string;
  width?: number;
  height?: number;
  label?: string;
  section?:string;
}

function stripBoxFrameClasses(className: string): string {
  return className
    .split(/\s+/)
    .filter(
      (token) =>
        token &&
        !/^(?:[a-z0-9-]+:)*(?:rounded(?:-[^\s]+)?|shadow(?:-[^\s]+)?|border(?:-[^\s]+)?|ring(?:-[^\s]+)?|bg-[^\s]+)$/.test(
          token
        )
    )
    .join(' ');
}

/** Approved transparent logo, with a matching asset for each theme. */
function FeedMiaoMark({className = '', width, height, label}: FeedMiaoMarkProps) {
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={`inline-flex items-center justify-center ${className}`} style={{width,height}}>
      <img src="/brand/logo-light.webp" width={width} height={height} alt="" className="w-full h-full object-contain dark:hidden"/>
      <img src="/brand/logo-dark.webp" width={width} height={height} alt="" className="hidden w-full h-full object-contain dark:block dark:scale-[1.055]"/>
    </span>
  );
}

interface FeedMiaoLogoProps {
  className?: string;
  size?: number;
  showWordmark?: boolean;
  wordmarkClassName?: string;
}

export function FeedMiaoLogo({
  className = '',
  size = 34,
  showWordmark = true,
  wordmarkClassName = '',
}: FeedMiaoLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2 shrink-0 select-none ${className}`}>
      <FeedMiaoMark width={size} height={size} className="shrink-0" />
      {showWordmark && (
        <span
          className={`font-editorial text-[19px] font-semibold tracking-tight text-pal-deep dark:text-pal-mist whitespace-nowrap ${wordmarkClassName}`}
        >
          {APP_NAME}
        </span>
      )}
    </span>
  );
}

interface AppIconProps {
  className?: string;
  width?: number;
  height?: number;
  alt?: string;
  section?:string;
}

/**
 * Renders the approved FeedMiao logo directly on the UI canvas
 * without any square tile, border, or raster artifacts.
 */
export function AppIcon({
  className = 'h-10 w-10 shrink-0 select-none',
  width = 40,
  height = 40,
  alt = APP_NAME,section,
}: AppIconProps) {
  const cleanClassName = stripBoxFrameClasses(className);
  return (
    <FeedMiaoMark
      width={width}
      height={height}
      label={alt} section={section}
      className={`shrink-0 select-none overflow-visible ${cleanClassName}`.trim()}
    />
  );
}
