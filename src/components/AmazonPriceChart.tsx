import { useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { formatAmazonPrice, type AmazonPricePoint } from '../lib/amazon';

type TimeRange = '7d' | '30d' | 'all';

interface AmazonPriceChartProps {
  history: AmazonPricePoint[];
  currency: string;
  targetPrice: number | null;
}

const SHORT_DT = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const AXIS_DATE = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'short',
});

export function AmazonPriceChart({
  history,
  currency,
  targetPrice,
}: AmazonPriceChartProps) {
  const [range, setRange] = useState<TimeRange>('all');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const sorted = [...history].sort(
      (a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt)
    );
    if (range === 'all' || sorted.length <= 2) return sorted;
    const days = range === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const within = sorted.filter((pt) => Date.parse(pt.recordedAt) >= cutoff);
    return within.length >= 2 ? within : sorted;
  }, [history, range]);

  const width = 640;
  const height = 240;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const geometry = useMemo(() => {
    if (filtered.length === 0) return null;

    const prices = filtered.map((p) => p.price);
    let dataMin = Math.min(...prices);
    let dataMax = Math.max(...prices);
    if (targetPrice !== null && Number.isFinite(targetPrice) && targetPrice > 0) {
      dataMin = Math.min(dataMin, targetPrice);
      dataMax = Math.max(dataMax, targetPrice);
    }

    const span = dataMax - dataMin;
    const padVal = span > 0 ? span * 0.16 : Math.max(2, dataMax * 0.08);
    const yMin = Math.max(0, dataMin - padVal);
    const yMax = dataMax + padVal;
    const yRange = Math.max(0.01, yMax - yMin);

    const times = filtered.map((p) => Date.parse(p.recordedAt) || 0);
    const tMin = times[0];
    const tMax = times[times.length - 1];
    const tRange = tMax - tMin;

    const coords = filtered.map((pt, idx) => {
      const xRatio =
        filtered.length === 1
          ? 0.5
          : tRange > 0
            ? (times[idx] - tMin) / tRange
            : idx / Math.max(1, filtered.length - 1);
      const yRatio = (pt.price - yMin) / yRange;
      return {
        x: padLeft + xRatio * plotW,
        y: padTop + (1 - yRatio) * plotH,
        point: pt,
      };
    });

    const linePath = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const areaPath =
      coords.length >= 2
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : '';

    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const minY = padTop + (1 - (rawMin - yMin) / yRange) * plotH;
    const targetY =
      targetPrice !== null && Number.isFinite(targetPrice) && targetPrice > 0
        ? padTop + (1 - (targetPrice - yMin) / yRange) * plotH
        : null;

    const gridTicks = [0, 0.5, 1].map((frac) => {
      const value = yMin + (1 - frac) * yRange;
      const y = padTop + frac * plotH;
      return { value, y };
    });

    const xLabels =
      coords.length === 1
        ? [{ x: coords[0].x, label: AXIS_DATE.format(new Date(filtered[0].recordedAt)) }]
        : [
            { x: coords[0].x, label: AXIS_DATE.format(new Date(filtered[0].recordedAt)) },
            {
              x: coords[coords.length - 1].x,
              label: AXIS_DATE.format(new Date(filtered[filtered.length - 1].recordedAt)),
            },
          ];

    return {
      coords,
      linePath,
      areaPath,
      gridTicks,
      xLabels,
      rawMin,
      rawMax,
      minY,
      targetY,
    };
  }, [filtered, plotH, plotW, targetPrice]);

  const activeIdx =
    hoveredIdx !== null && geometry && hoveredIdx < geometry.coords.length
      ? hoveredIdx
      : geometry
        ? geometry.coords.length - 1
        : null;
  const activeCoord = activeIdx !== null && geometry ? geometry.coords[activeIdx] : null;
  const prevCoord =
    activeIdx !== null && activeIdx > 0 && geometry
      ? geometry.coords[activeIdx - 1]
      : null;

  const activeDelta =
    activeCoord && prevCoord
      ? Math.round((activeCoord.point.price - prevCoord.point.price) * 100) / 100
      : null;

  const handlePointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!geometry || geometry.coords.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = ((event.clientX - rect.left) / Math.max(1, rect.width)) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < geometry.coords.length; i++) {
      const d = Math.abs(geometry.coords[i].x - relX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setHoveredIdx(bestIdx);
  };

  if (!geometry || filtered.length === 0) {
    return (
      <div className="rounded-xl bg-pal-mist/60 dark:bg-pal-dark-bg/60 border border-pal-lilac/60 dark:border-pal-amethyst/20 p-6 text-center">
        <p className="text-xs text-pal-muted dark:text-pal-lilac">
          Nessuna rilevazione di prezzo disponibile ancora. Aggiorna il prodotto o registra il primo prezzo per visualizzare il grafico.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top bar: selected point readout + range buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {activeCoord && (
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="font-mono tabular-nums text-lg font-bold text-pal-deep dark:text-pal-mist">
                {formatAmazonPrice(activeCoord.point.price, currency)}
              </span>
              {activeDelta !== null && Math.abs(activeDelta) >= 0.01 ? (
                <span
                  className={`inline-flex items-center gap-1 font-mono tabular-nums text-xs font-semibold ${
                    activeDelta < 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {activeDelta < 0 ? (
                    <TrendingDown className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingUp className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {activeDelta > 0 ? '+' : ''}
                    {formatAmazonPrice(activeDelta, currency)}
                  </span>
                </span>
              ) : prevCoord ? (
                <span className="inline-flex items-center gap-1 text-xs text-pal-muted dark:text-pal-lilac">
                  <Minus className="w-3 h-3" />
                  <span>Stabile</span>
                </span>
              ) : null}
              <span className="text-[11px] text-pal-muted dark:text-pal-lilac">
                {SHORT_DT.format(new Date(activeCoord.point.recordedAt))}
                {activeCoord.point.source === 'manual' ? ' · manuale' : ''}
              </span>
            </div>
          )}
        </div>

        <div
          role="group"
          aria-label="Periodo del grafico"
          className="flex items-center gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-pal-amethyst/25"
        >
          {(
            [
              { id: '7d', label: '7G' },
              { id: '30d', label: '30G' },
              { id: 'all', label: 'Tutto' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setRange(opt.id);
                setHoveredIdx(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                range === opt.id
                  ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
                  : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Responsive SVG Chart */}
      <div className="relative rounded-xl bg-pal-mist/45 dark:bg-pal-dark-bg/55 border border-pal-lilac/60 dark:border-pal-amethyst/20 px-2 pt-3 pb-2 overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto touch-pan-y select-none"
          role="img"
          aria-label="Grafico dell'andamento del prezzo nel tempo"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="amzPriceAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--pal-royal)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--pal-royal)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid */}
          {geometry.gridTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="currentColor"
                strokeOpacity="0.12"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-pal-muted dark:fill-pal-lilac text-[10px] font-mono tabular-nums"
              >
                {tick.value >= 100
                  ? Math.round(tick.value).toString()
                  : tick.value.toFixed(2).replace('.', ',')}
              </text>
            </g>
          ))}

          {/* Target Price Reference Line */}
          {geometry.targetY !== null && targetPrice !== null && (
            <g>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={geometry.targetY}
                y2={geometry.targetY}
                stroke="#059669"
                strokeDasharray="5 4"
                strokeWidth="1.5"
                strokeOpacity="0.85"
              />
              <text
                x={width - padRight}
                y={Math.max(12, geometry.targetY - 5)}
                textAnchor="end"
                className="fill-emerald-700 dark:fill-emerald-400 text-[10px] font-semibold"
              >
                Obiettivo {formatAmazonPrice(targetPrice, currency)}
              </text>
            </g>
          )}

          {/* Area fill */}
          {geometry.areaPath && (
            <path d={geometry.areaPath} fill="url(#amzPriceAreaGrad)" />
          )}

          {/* Price Line */}
          {geometry.coords.length >= 2 && (
            <path
              d={geometry.linePath}
              fill="none"
              stroke="var(--pal-royal)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Active vertical cursor line */}
          {activeCoord && (
            <line
              x1={activeCoord.x}
              x2={activeCoord.x}
              y1={padTop}
              y2={padTop + plotH}
              stroke="var(--pal-amethyst)"
              strokeDasharray="3 3"
              strokeWidth="1.2"
              strokeOpacity="0.7"
            />
          )}

          {/* Data Points */}
          {geometry.coords.map((c, idx) => {
            const isSelected = idx === activeIdx;
            const isLow = geometry.coords.length >= 2 && c.point.price <= geometry.rawMin;
            return (
              <circle
                key={`${c.point.recordedAt}-${idx}`}
                cx={c.x}
                cy={c.y}
                r={isSelected ? 5.5 : geometry.coords.length > 24 ? 2 : 3.5}
                fill={
                  isSelected
                    ? 'var(--pal-royal)'
                    : isLow
                      ? '#059669'
                      : 'var(--pal-mist)'
                }
                stroke={isLow && !isSelected ? '#059669' : 'var(--pal-royal)'}
                strokeWidth={isSelected ? 2.5 : 1.75}
              />
            );
          })}

          {/* X Axis Labels */}
          {geometry.xLabels.map((lbl, idx) => (
            <text
              key={idx}
              x={lbl.x}
              y={height - 10}
              textAnchor={
                geometry.xLabels.length === 1
                  ? 'middle'
                  : idx === 0
                    ? 'start'
                    : 'end'
              }
              className="fill-pal-muted dark:fill-pal-lilac text-[10px] font-mono"
            >
              {lbl.label}
            </text>
          ))}
        </svg>

        {filtered.length === 1 && (
          <p className="mt-1 px-2 text-center text-[11px] text-pal-muted dark:text-pal-lilac">
            Prima rilevazione salvata: ai prossimi controlli il grafico mostrerà ogni variazione di prezzo.
          </p>
        )}
      </div>
    </div>
  );
}

export function AmazonMiniSparkline({
  history,
  dropped,
}: {
  history: AmazonPricePoint[];
  dropped?: boolean;
}) {
  if (history.length < 2) {
    return (
      <div
        aria-hidden="true"
        className="h-8 w-20 flex items-center justify-end text-[10px] font-mono text-pal-muted dark:text-pal-lilac/70"
      >
        1 ril.
      </div>
    );
  }

  const w = 84;
  const h = 30;
  const pad = 3;
  const slice = history.slice(-30);
  const prices = slice.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = Math.max(0.01, max - min);

  const pts = slice.map((pt, i) => {
    const x = pad + (i / Math.max(1, slice.length - 1)) * (w - pad * 2);
    const y = pad + (1 - (pt.price - min) / span) * (h - pad * 2);
    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  });

  const strokeColor = dropped ? '#059669' : 'var(--pal-royal)';
  const lastX = w - pad;
  const lastY =
    pad + (1 - (slice[slice.length - 1].price - min) / span) * (h - pad * 2);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-8 w-[84px] shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <path
        d={pts.join(' ')}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastX} cy={lastY} r="2.75" fill={strokeColor} />
    </svg>
  );
}
