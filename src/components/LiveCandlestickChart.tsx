import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  Candle,
  LiveQuote,
  MarketAnalysisSnapshot,
  Timeframe,
} from '../types/market';

interface LiveCandlestickChartProps {
  candles: Candle[];
  quote: LiveQuote | null;
  snapshot: MarketAnalysisSnapshot | null;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  loading: boolean;
}

const TIMEFRAMES: Timeframe[] = ['5m', '15m', '1h', '4h', '1d'];

function formatCandleTime(unixSec: number, tf: Timeframe): string {
  const d = new Date(unixSec * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  if (tf === '1d') return `${day}-${mon}`;
  if (tf === '4h' || tf === '1h') return `${day}-${mon} ${hh}:${mm}`;
  return `${hh}:${mm}`;
}

export const LiveCandlestickChart: React.FC<LiveCandlestickChartProps> = ({
  candles,
  quote,
  snapshot,
  timeframe,
  onTimeframeChange,
  loading,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [size, setSize] = useState({ width: 820, height: 460 });
  const [visibleCount, setVisibleCount] = useState(72);
  const [panOffset, setPanOffset] = useState(0); // candles back from right edge
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [hoverYPrice, setHoverYPrice] = useState<number | null>(null);

  const [showSetupLines, setShowSetupLines] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [showSwings, setShowSwings] = useState(true);

  const dragRef = useRef<{ active: boolean; startX: number; startOffset: number }>({
    active: false,
    startX: 0,
    startOffset: 0,
  });

  // Reset pan when timeframe changes
  useEffect(() => {
    setPanOffset(0);
    setHoverIndex(null);
  }, [timeframe]);

  // Measure container cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = w < 640 ? 340 : 460;
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visibleSlice = useMemo(() => {
    if (candles.length === 0) return { startIdx: 0, items: [] as Candle[] };
    const clampedCount = Math.min(Math.max(20, visibleCount), candles.length);
    const maxPan = Math.max(0, candles.length - clampedCount);
    const clampedPan = Math.min(Math.max(0, panOffset), maxPan);
    const endIdx = candles.length - clampedPan;
    const startIdx = Math.max(0, endIdx - clampedCount);
    return {
      startIdx,
      items: candles.slice(startIdx, endIdx),
    };
  }, [candles, visibleCount, panOffset]);

  // Compute chart price bounds
  const priceBounds = useMemo(() => {
    const items = visibleSlice.items;
    if (items.length === 0) return { min: 0, max: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const c of items) {
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
    }

    if (showSetupLines && snapshot) {
      const sc = snapshot.primaryScenario;
      const levels = [sc.entry, sc.sl, sc.tp1, sc.tp2];
      for (const lvl of levels) {
        if (Math.abs(lvl - (quote?.mid ?? lvl)) < (max - min) * 2.5) {
          min = Math.min(min, lvl);
          max = Math.max(max, lvl);
        }
      }
    }

    const range = Math.max(max - min, 1);
    const pad = range * 0.12;
    return { min: min - pad, max: max + pad };
  }, [visibleSlice.items, showSetupLines, snapshot, quote?.mid]);

  // Draw High-DPI Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    ctx.scale(dpr, dpr);

    const W = size.width;
    const H = size.height;
    const rightAxisWidth = 72;
    const bottomAxisHeight = 28;
    const plotW = W - rightAxisWidth;
    const plotH = H - bottomAxisHeight;

    // Clear canvas
    ctx.fillStyle = '#0D131F';
    ctx.fillRect(0, 0, W, H);

    const { items, startIdx } = visibleSlice;
    if (items.length === 0) return;

    const { min: minP, max: maxP } = priceBounds;
    const pRange = Math.max(maxP - minP, 0.01);
    const priceToY = (p: number) => plotH - ((p - minP) / pRange) * plotH;

    // 1. Horizontal price gridlines
    const gridSteps = 6;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= gridSteps; i++) {
      const p = minP + (pRange * i) / gridSteps;
      const y = Math.round(priceToY(p)) + 0.5;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'left';
      ctx.fillText(p.toFixed(2), plotW + 8, y);
    }

    // 2. Reaction Zones & Liquidity Zones
    if (showZones && snapshot) {
      for (const rz of snapshot.reactionZones) {
        const yTop = priceToY(rz.top);
        const yBot = priceToY(rz.bottom);
        const h = Math.max(2, yBot - yTop);
        if (yBot < 0 || yTop > plotH) continue;

        ctx.fillStyle =
          rz.kind === 'SUPPORT_DEMAND'
            ? 'rgba(22, 163, 74, 0.09)'
            : 'rgba(220, 38, 38, 0.09)';
        ctx.fillRect(0, yTop, plotW, h);

        ctx.strokeStyle =
          rz.kind === 'SUPPORT_DEMAND'
            ? 'rgba(22, 163, 74, 0.25)'
            : 'rgba(220, 38, 38, 0.25)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, yTop, plotW, h);
      }

      for (const lz of snapshot.liquidityZones) {
        const midY = priceToY((lz.top + lz.bottom) / 2);
        if (midY < 0 || midY > plotH) continue;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = lz.swept
          ? 'rgba(245, 158, 11, 0.7)'
          : 'rgba(217, 119, 6, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(plotW, midY);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = lz.swept ? '#FBBF24' : '#D97706';
        ctx.font = '10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(
          `${lz.side === 'BUY_SIDE' ? 'BSL' : 'SSL'}${lz.swept ? ' (Swept)' : ''}`,
          8,
          midY - 8
        );
      }
    }

    // 3. Candles
    const stepX = plotW / items.length;
    const bodyW = Math.max(2, Math.min(12, stepX * 0.66));

    // Vertical time ticks every ~12 candles
    const labelInterval = Math.max(6, Math.floor(items.length / 6));

    items.forEach((c, idx) => {
      const cx = idx * stepX + stepX / 2;
      const isBull = c.close >= c.open;
      const color = isBull ? '#22C55E' : '#EF4444';

      const yHigh = priceToY(c.high);
      const yLow = priceToY(c.low);
      const yOpen = priceToY(c.open);
      const yClose = priceToY(c.close);

      // Wick
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, yHigh);
      ctx.lineTo(Math.round(cx) + 0.5, yLow);
      ctx.stroke();

      // Body
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyW / 2, bodyTop, bodyW, bodyH);

      // Time axis label
      if (idx % labelInterval === 0) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(cx) + 0.5, 0);
        ctx.lineTo(Math.round(cx) + 0.5, plotH);
        ctx.stroke();

        ctx.fillStyle = '#64748B';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(formatCandleTime(c.time, timeframe), cx, plotH + 14);
      }
    });

    // 4. Swing Points & Structure Breaks
    if (showSwings && snapshot) {
      ctx.font = '600 10px "JetBrains Mono", monospace';
      for (const sp of snapshot.swingPoints) {
        const localIdx = sp.index - startIdx;
        if (localIdx < 0 || localIdx >= items.length) continue;
        const cx = localIdx * stepX + stepX / 2;
        const cy = priceToY(sp.price);
        ctx.fillStyle = sp.type === 'HIGH' ? '#F87171' : '#4ADE80';
        ctx.textAlign = 'center';
        ctx.fillText(sp.label, cx, sp.type === 'HIGH' ? cy - 10 : cy + 12);
      }

      for (const br of snapshot.structureBreaks) {
        const localIdx = br.index - startIdx;
        if (localIdx < 0 || localIdx >= items.length) continue;
        const cx = localIdx * stepX + stepX / 2;
        const y = priceToY(br.level);
        if (y < 0 || y > plotH) continue;
        ctx.strokeStyle = br.direction === 'BULLISH' ? '#34D399' : '#FB7185';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(Math.max(0, cx - stepX * 6), y);
        ctx.lineTo(cx, y);
        ctx.stroke();

        ctx.fillStyle = br.direction === 'BULLISH' ? '#34D399' : '#FB7185';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(br.kind, cx - 4, y - 7);
      }
    }

    // 5. Active/Primary Setup Price Lines (Entry, SL, TP1, TP2, TP3)
    if (showSetupLines && snapshot) {
      const sc = snapshot.primaryScenario;
      const lines = [
        { label: `${sc.direction} ENTRY`, price: sc.entry, color: '#F59E0B', dash: [6, 4] },
        { label: 'SL', price: sc.sl, color: '#EF4444', dash: [4, 3] },
        { label: 'TP1', price: sc.tp1, color: '#22C55E', dash: [3, 3] },
        { label: 'TP2', price: sc.tp2, color: '#16A34A', dash: [3, 3] },
        { label: 'TP3', price: sc.tp3, color: '#15803D', dash: [2, 4] },
      ];

      for (const l of lines) {
        const y = priceToY(l.price);
        if (y < 6 || y > plotH - 6) continue;
        ctx.save();
        ctx.setLineDash(l.dash);
        ctx.strokeStyle = l.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
        ctx.restore();

        // Tag on right axis
        ctx.fillStyle = l.color;
        ctx.fillRect(plotW + 2, y - 9, rightAxisWidth - 6, 18);
        ctx.fillStyle = '#0B0F17';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(l.price.toFixed(2), plotW + 6, y);

        // Label at left
        ctx.fillStyle = l.color;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(l.label, plotW - 6, y - 7);
      }
    }

    // 6. Live Spot Price Line
    const livePrice = quote?.mid ?? items[items.length - 1]?.close;
    if (typeof livePrice === 'number') {
      const y = priceToY(livePrice);
      const clampedY = Math.min(Math.max(10, y), plotH - 10);
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, clampedY);
      ctx.lineTo(plotW, clampedY);
      ctx.stroke();

      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(plotW + 2, clampedY - 10, rightAxisWidth - 4, 20);
      ctx.fillStyle = '#0B0F17';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(livePrice.toFixed(2), plotW + 6, clampedY);
    }

    // 7. Crosshair on hover
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < items.length) {
      const cx = hoverIndex * stepX + stepX / 2;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, plotH);
      ctx.stroke();

      if (hoverYPrice !== null) {
        const cy = priceToY(hoverYPrice);
        if (cy >= 0 && cy <= plotH) {
          ctx.beginPath();
          ctx.moveTo(0, cy);
          ctx.lineTo(plotW, cy);
          ctx.stroke();

          ctx.fillStyle = '#334155';
          ctx.fillRect(plotW + 2, cy - 9, rightAxisWidth - 6, 18);
          ctx.fillStyle = '#F8FAFC';
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(hoverYPrice.toFixed(2), plotW + 6, cy);
        }
      }
      ctx.restore();
    }

    // Plot separators
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotW + 0.5, 0);
    ctx.lineTo(plotW + 0.5, plotH);
    ctx.moveTo(0, plotH + 0.5);
    ctx.lineTo(W, plotH + 0.5);
    ctx.stroke();
  }, [
    size,
    visibleSlice,
    priceBounds,
    quote?.mid,
    snapshot,
    timeframe,
    showSetupLines,
    showZones,
    showSwings,
    hoverIndex,
    hoverYPrice,
  ]);

  const hoveredCandle =
    hoverIndex !== null && visibleSlice.items[hoverIndex]
      ? visibleSlice.items[hoverIndex]
      : visibleSlice.items[visibleSlice.items.length - 1];

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const plotW = size.width - 72;
    const plotH = size.height - 28;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const stepX = plotW / Math.max(1, visibleSlice.items.length);
      const deltaCandles = Math.round(dx / stepX);
      const maxPan = Math.max(0, candles.length - visibleCount);
      setPanOffset(Math.min(maxPan, Math.max(0, dragRef.current.startOffset + deltaCandles)));
      return;
    }

    if (x >= 0 && x <= plotW && visibleSlice.items.length > 0) {
      const idx = Math.min(
        visibleSlice.items.length - 1,
        Math.max(0, Math.floor((x / plotW) * visibleSlice.items.length))
      );
      setHoverIndex(idx);
    } else {
      setHoverIndex(null);
    }

    if (y >= 0 && y <= plotH) {
      const ratio = 1 - y / plotH;
      setHoverYPrice(priceBounds.min + ratio * (priceBounds.max - priceBounds.min));
    } else {
      setHoverYPrice(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 8 : -8;
    setVisibleCount((prev) => Math.min(160, Math.max(24, prev + delta)));
  };

  return (
    <section
      aria-label="Live XAUUSD Candlestick Chart"
      className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800">
        <div className="flex items-center gap-1 bg-[#0B0F17] p-1 rounded-lg border border-slate-800">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange(tf)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                timeframe === tf
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tf.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSetupLines((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSetupLines
                ? 'bg-slate-800 text-amber-300 border-amber-500/40'
                : 'bg-transparent text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            Setup-niveaus
          </button>
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showZones
                ? 'bg-slate-800 text-slate-100 border-slate-700'
                : 'bg-transparent text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            Liquiditeit & Zones
          </button>
          <button
            type="button"
            onClick={() => setShowSwings((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSwings
                ? 'bg-slate-800 text-slate-100 border-slate-700'
                : 'bg-transparent text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            Swings & BOS
          </button>

          <div className="flex items-center gap-1 pl-2 border-l border-slate-800">
            <button
              type="button"
              aria-label="Inzoomen"
              onClick={() => setVisibleCount((c) => Math.max(24, c - 12))}
              className="p-1.5 text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Uitzoomen"
              onClick={() => setVisibleCount((c) => Math.min(160, c + 12))}
              className="p-1.5 text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Reset grafiek"
              onClick={() => {
                setVisibleCount(72);
                setPanOffset(0);
              }}
              className="p-1.5 text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* OHLC Readout Row (Unboxed metadata) */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 bg-[#0D131F] border-b border-slate-800/80 text-xs font-mono tabular-nums text-slate-400">
        {hoveredCandle ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-200 font-semibold">XAUUSD · {timeframe.toUpperCase()}</span>
            <span>O {hoveredCandle.open.toFixed(2)}</span>
            <span>H {hoveredCandle.high.toFixed(2)}</span>
            <span>L {hoveredCandle.low.toFixed(2)}</span>
            <span
              className={
                hoveredCandle.close >= hoveredCandle.open ? 'text-emerald-400' : 'text-rose-400'
              }
            >
              C {hoveredCandle.close.toFixed(2)}
            </span>
            <span className="text-slate-500">·</span>
            <span>Bereik ${(hoveredCandle.high - hoveredCandle.low).toFixed(2)}</span>
          </div>
        ) : (
          <span>Live marktdata wordt geladen...</span>
        )}
        <span className="text-slate-500 font-sans">Sleep om te verschuiven · Scroll om te zoomen</span>
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="relative w-full select-none bg-[#0D131F]">
        {loading && candles.length === 0 ? (
          <div className="h-[460px] flex items-center justify-center text-sm text-slate-400">
            Live XAUUSD candlesticks ophalen...
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            style={{ width: `${size.width}px`, height: `${size.height}px` }}
            className="block cursor-crosshair"
            onMouseDown={(e) => {
              dragRef.current = {
                active: true,
                startX: e.clientX,
                startOffset: panOffset,
              };
            }}
            onMouseUp={() => {
              dragRef.current.active = false;
            }}
            onMouseLeave={() => {
              dragRef.current.active = false;
              setHoverIndex(null);
              setHoverYPrice(null);
            }}
            onMouseMove={handleMouseMove}
            onWheel={handleWheel}
          />
        )}
      </div>
    </section>
  );
};
