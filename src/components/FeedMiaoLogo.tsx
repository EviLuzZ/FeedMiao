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

/**
 * Pure vector FeedMiao cat + dual broadcast waves mark.
 * Transparent background with no bounding box, adapting cleanly across
 * Light, Dark, AMOLED, and all color palettes.
 */
function FeedMiaoMark({
  className = '',
  width,
  height,
  label,section,
}: FeedMiaoMarkProps) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
    >
      {/* Rounded cat head silhouette */}
      <path
        d="M25 26.2C22.4 26.2 20.6 25.8 19.1 25.1C16.4 21.7 14.4 19 12.4 19C10.4 19 9.2 22 8.2 26.4C6.9 31.8 5.5 36.8 5.5 41.2C5.5 47.6 10.7 51.5 25 51.5C39.3 51.5 44.5 47.6 44.5 41.2C44.5 36.8 43.1 31.8 41.8 26.4C40.8 22 39.6 19 37.6 19C35.6 19 33.6 21.7 30.9 25.1C29.4 25.8 27.6 26.2 25 26.2Z"
        className="stroke-pal-body dark:stroke-pal-mist"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Eyes */}
      <circle
        cx="16.8"
        cy="38.2"
        r="2.15"
        className="fill-pal-body dark:fill-pal-mist"
      />
      <circle
        cx="33.2"
        cy="38.2"
        r="2.15"
        className="fill-pal-body dark:fill-pal-mist"
      />
      {/* Rounded cat mouth */}
      <path
        d="M21.4 41C21.8 43.3 24.4 43.3 25 41C25.6 43.3 28.2 43.3 28.6 41"
        className="stroke-pal-body dark:stroke-pal-mist"
        strokeWidth="2.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {section==='Feed'?<g className="stroke-pal-amethyst" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M37 9h20v17H37zM41 14h12M41 19h8"/></g>:
       section==='Seguiti'?<g className="stroke-pal-amethyst" strokeWidth="2.6" strokeLinecap="round"><circle cx="42" cy="16" r="6"/><circle cx="55" cy="16" r="6"/><path d="M48 16h1M39 10l2-4M55 10l-2-4"/></g>:
       section==='Salvati'?<g className="stroke-pal-amethyst" strokeWidth="2.6" strokeLinejoin="round"><path d="M41 7h15v23l-7.5-6-7.5 6z"/></g>:
       section==='Avvisi'?<g className="stroke-pal-amethyst" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M38 23c4-3 3-7 4-11a7 7 0 0 1 14 0c1 4 0 8 4 11H38M46 27c1 3 5 3 6 0"/></g>:
       section==='Opzioni'?<g className="stroke-pal-amethyst" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="49" cy="16" r="6"/><path d="M49 4v5m0 14v5M37 16h5m14 0h5M40.5 7.5l4 4m9 9 4 4M57.5 7.5l-4 4m-9 9-4 4"/></g>:
       <>      {/* Concentric broadcast signal waves */}
      <path
        d="M43.2 17.6A11.4 11.4 0 0 1 51.4 27.4"
        className="stroke-pal-amethyst"
        strokeWidth="3.3"
        strokeLinecap="round"
      />
      <path
        d="M43.4 10.6A18.4 18.4 0 0 1 58.4 27.8"
        className="stroke-pal-amethyst"
        strokeWidth="3.3"
        strokeLinecap="round"
      />
</>}
    </svg>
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
 * Renders the crisp vector FeedMiao logo directly on the UI canvas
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
