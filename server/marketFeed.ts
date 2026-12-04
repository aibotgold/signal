import type { Candle, LiveQuote, Timeframe } from '../src/types/market.js';

interface CachedCandles {
  candles: Candle[];
  fetchedAt: number;
  prevClose: number;
  basis: number;
}

const CANDLE_CACHE_TTL_MS: Record<Timeframe, number> = {
  '5m': 20_000,
  '15m': 30_000,
  '1h': 60_000,
  '4h': 120_000,
  '1d': 300_000,
};

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

const candleCache = new Map<Timeframe, CachedCandles>();
let latestQuote: LiveQuote | null = null;
const tickHistory: { time: number; price: number }[] = [];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function fetchLiveXauSpot(): Promise<LiveQuote> {
  const now = Date.now();
  let bid = 0;
  let ask = 0;
  let mid = 0;
  let source = 'Swissquote Live BBO';

  try {
    const res = await fetch(
      'https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD',
      {
        headers: { 'User-Agent': 'SuperSignalI7/1.0' },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (res.ok) {
      const json = (await res.json()) as Array<{
        spreadProfilePrices?: Array<{
          spreadProfile?: string;
          bid?: number;
          ask?: number;
        }>;
      }>;
      const profiles = json?.[0]?.spreadProfilePrices ?? [];
      const standard =
        profiles.find((p) => p.spreadProfile === 'standard') ??
        profiles.find((p) => p.spreadProfile === 'premium') ??
        profiles[0];

      if (standard && typeof standard.bid === 'number' && typeof standard.ask === 'number') {
        bid = round2(standard.bid);
        ask = round2(standard.ask);
        mid = round2((bid + ask) / 2);
      }
    }
  } catch {
    // Fall through to Gold-API fallback
  }

  if (!mid) {
    try {
      const res = await fetch('https://api.gold-api.com/price/XAU', {
        headers: { 'User-Agent': 'SuperSignalI7/1.0' },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const json = (await res.json()) as { price?: number };
        if (typeof json.price === 'number' && json.price > 0) {
          mid = round2(json.price);
          bid = round2(mid - 0.25);
          ask = round2(mid + 0.25);
          source = 'Gold-API Spot';
        }
      }
    } catch {
      // Throw below if no cached quote exists
    }
  }

  if (!mid) {
    if (latestQuote) {
      return latestQuote;
    }
    throw new Error('Kan geen live XAUUSD spotkoers ophalen bij marktfeeds.');
  }

  // Record rolling tick window (keep last 15 minutes)
  tickHistory.push({ time: now, price: mid });
  const cutoff = now - 15 * 60 * 1000;
  while (tickHistory.length > 0 && tickHistory[0].time < cutoff) {
    tickHistory.shift();
  }

  // Compute day high/low and change vs previous day close from daily/15m cache
  const dailyCache = candleCache.get('1d');
  const intradayCache = candleCache.get('15m');

  let prevClose = dailyCache?.prevClose ?? intradayCache?.prevClose ?? mid;
  let dayHigh = mid;
  let dayLow = mid;

  if (intradayCache && intradayCache.candles.length > 0) {
    const utcDayStart = Math.floor(Date.UTC(
      new Date(now).getUTCFullYear(),
      new Date(now).getUTCMonth(),
      new Date(now).getUTCDate()
    ) / 1000);
    const todayCandles = intradayCache.candles.filter((c) => c.time >= utcDayStart);
    const sample = todayCandles.length > 0 ? todayCandles : intradayCache.candles.slice(-24);
    for (const c of sample) {
      if (c.high > dayHigh) dayHigh = c.high;
      if (c.low < dayLow) dayLow = c.low;
    }
  }

  if (latestQuote) {
    dayHigh = Math.max(dayHigh, latestQuote.dayHigh, mid);
    dayLow = Math.min(dayLow, latestQuote.dayLow, mid);
  }

  const change24h = round2(mid - prevClose);
  const change24hPct = prevClose > 0 ? Math.round((change24h / prevClose) * 10000) / 100 : 0;

  latestQuote = {
    symbol: 'XAUUSD',
    bid,
    ask,
    mid,
    spread: round2(ask - bid),
    timestamp: now,
    source,
    change24h,
    change24hPct,
    dayHigh: round2(dayHigh),
    dayLow: round2(dayLow),
    prevClose: round2(prevClose),
  };

  return latestQuote;
}

export function getTickHistory(): { time: number; price: number }[] {
  return tickHistory;
}

export function getLatestQuote(): LiveQuote | null {
  return latestQuote;
}

export function enrichQuoteWithCandles(
  quote: LiveQuote,
  intradayCandles: Candle[],
  dailyCandles: Candle[]
): LiveQuote {
  const now = Date.now();
  let dayHigh = quote.mid;
  let dayLow = quote.mid;

  if (intradayCandles.length > 0) {
    const utcDayStart = Math.floor(
      Date.UTC(
        new Date(now).getUTCFullYear(),
        new Date(now).getUTCMonth(),
        new Date(now).getUTCDate()
      ) / 1000
    );
    const todayCandles = intradayCandles.filter((c) => c.time >= utcDayStart);
    const sample = todayCandles.length > 0 ? todayCandles : intradayCandles.slice(-24);
    for (const c of sample) {
      if (c.high > dayHigh) dayHigh = c.high;
      if (c.low < dayLow) dayLow = c.low;
    }
  }

  let prevClose = quote.prevClose;
  if (dailyCandles.length >= 2) {
    prevClose = dailyCandles[dailyCandles.length - 2].close;
  } else if (candleCache.get('1d')?.prevClose) {
    prevClose = candleCache.get('1d')!.prevClose;
  }

  const change24h = round2(quote.mid - prevClose);
  const change24hPct = prevClose > 0 ? Math.round((change24h / prevClose) * 10000) / 100 : 0;

  const enriched: LiveQuote = {
    ...quote,
    dayHigh: round2(dayHigh),
    dayLow: round2(dayLow),
    prevClose: round2(prevClose),
    change24h,
    change24hPct,
  };
  latestQuote = enriched;
  return enriched;
}

async function fetchYahooGoldFutures(interval: string, range: string): Promise<{
  candles: Candle[];
  prevClose: number;
  lastRawClose: number;
}> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=${interval}&range=${range}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SuperSignalI7/1.0)' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`Yahoo Finance GC=F HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: { chartPreviousClose?: number; regularMarketPrice?: number };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
    };
  };

  const result = json.chart?.result?.[0];
  if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
    throw new Error('Ongeldige Yahoo Finance candle-structuur');
  }

  const timestamps = result.timestamp;
  const q = result.indicators.quote[0];
  const candles: Candle[] = [];

  for (let i = 0; i < timestamps.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    const v = q.volume?.[i] ?? 0;

    if (
      typeof o === 'number' &&
      typeof h === 'number' &&
      typeof l === 'number' &&
      typeof c === 'number' &&
      Number.isFinite(o) &&
      Number.isFinite(h) &&
      Number.isFinite(l) &&
      Number.isFinite(c)
    ) {
      candles.push({
        time: timestamps[i],
        open: o,
        high: h,
        low: l,
        close: c,
        volume: typeof v === 'number' && Number.isFinite(v) ? v : 0,
      });
    }
  }

  if (candles.length === 0) {
    throw new Error('Geen geldige candles ontvangen');
  }

  const lastRawClose = candles[candles.length - 1].close;
  const prevClose = result.meta?.chartPreviousClose ?? candles[0].open;

  return { candles, prevClose, lastRawClose };
}

function aggregateTo4H(hourly: Candle[]): Candle[] {
  const buckets = new Map<number, Candle>();
  for (const c of hourly) {
    const bucketTime = Math.floor(c.time / 14400) * 14400;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, { ...c, time: bucketTime });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

export async function fetchCandles(timeframe: Timeframe, forceRefresh = false): Promise<Candle[]> {
  const cached = candleCache.get(timeframe);
  const now = Date.now();

  if (!forceRefresh && cached && now - cached.fetchedAt < CANDLE_CACHE_TTL_MS[timeframe]) {
    return mergeLiveSpotIntoCandles(cached.candles, timeframe, latestQuote?.mid);
  }

  try {
    let rawData: { candles: Candle[]; prevClose: number; lastRawClose: number };
    if (timeframe === '5m') {
      rawData = await fetchYahooGoldFutures('5m', '5d');
    } else if (timeframe === '15m') {
      rawData = await fetchYahooGoldFutures('15m', '5d');
    } else if (timeframe === '1h') {
      rawData = await fetchYahooGoldFutures('1h', '1mo');
    } else if (timeframe === '4h') {
      const hourly = await fetchYahooGoldFutures('1h', '3mo');
      const agg = aggregateTo4H(hourly.candles);
      rawData = {
        candles: agg,
        prevClose: hourly.prevClose,
        lastRawClose: agg[agg.length - 1]?.close ?? hourly.lastRawClose,
      };
    } else {
      rawData = await fetchYahooGoldFutures('1d', '6mo');
    }

    const spot = latestQuote ?? (await fetchLiveXauSpot());
    // Align COMEX GC=F futures candles to live XAU/USD spot basis
    const basis = spot.mid - rawData.lastRawClose;

    const aligned: Candle[] = rawData.candles.slice(-180).map((c) => ({
      time: c.time,
      open: round2(c.open + basis),
      high: round2(c.high + basis),
      low: round2(c.low + basis),
      close: round2(c.close + basis),
      volume: c.volume,
    }));

    const adjustedPrevClose = round2(
      timeframe === '1d' && aligned.length >= 2
        ? aligned[aligned.length - 2].close
        : rawData.prevClose + basis
    );

    candleCache.set(timeframe, {
      candles: aligned,
      fetchedAt: now,
      prevClose: adjustedPrevClose,
      basis,
    });

    return mergeLiveSpotIntoCandles(aligned, timeframe, spot.mid);
  } catch (err) {
    if (cached) {
      return mergeLiveSpotIntoCandles(cached.candles, timeframe, latestQuote?.mid);
    }
    throw err;
  }
}

function mergeLiveSpotIntoCandles(
  candles: Candle[],
  timeframe: Timeframe,
  spotPrice?: number
): Candle[] {
  if (!spotPrice || candles.length === 0) return candles;
  const copy = candles.map((c) => ({ ...c }));
  const stepSec = TIMEFRAME_SECONDS[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const currentBucket = Math.floor(nowSec / stepSec) * stepSec;
  const last = copy[copy.length - 1];

  if (currentBucket > last.time) {
    // Open a fresh developing live candle at the current timeframe bucket
    const open = last.close;
    copy.push({
      time: currentBucket,
      open,
      high: round2(Math.max(open, spotPrice)),
      low: round2(Math.min(open, spotPrice)),
      close: round2(spotPrice),
      volume: 1,
    });
    if (copy.length > 180) {
      copy.shift();
    }
  } else {
    last.close = round2(spotPrice);
    last.high = round2(Math.max(last.high, spotPrice));
    last.low = round2(Math.min(last.low, spotPrice));
  }

  return copy;
}
