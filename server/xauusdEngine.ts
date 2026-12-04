import type {
  AlertSettings,
  Candle,
  LiquidityZone,
  MarketAlert,
  MarketAnalysisSnapshot,
  NumberedAnalysisStep,
  ReactionZone,
  SignalBias,
  StructureBreak,
  SwingPoint,
  Timeframe,
  TimeframeConfluenceItem,
  TradeScenario,
} from '../src/types/market.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 2.5;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prevClose),
      Math.abs(curr.low - prevClose)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-period);
  const avg = slice.reduce((sum, v) => sum + v, 0) / Math.max(1, slice.length);
  return round2(Math.max(avg, 0.8));
}

function detectSwings(candles: Candle[], left = 3, right = 3): SwingPoint[] {
  const raw: Array<{ index: number; time: number; price: number; type: 'HIGH' | 'LOW' }> = [];
  if (candles.length < left + right + 1) return [];

  for (let i = left; i < candles.length - right; i++) {
    const currHigh = candles[i].high;
    const currLow = candles[i].low;

    let isHigh = true;
    let isLow = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (candles[j].high >= currHigh) isHigh = false;
      if (candles[j].low <= currLow) isLow = false;
    }

    if (isHigh) {
      raw.push({ index: i, time: candles[i].time, price: round2(currHigh), type: 'HIGH' });
    }
    if (isLow) {
      raw.push({ index: i, time: candles[i].time, price: round2(currLow), type: 'LOW' });
    }
  }

  let lastHigh: number | null = null;
  let lastLow: number | null = null;

  return raw.map((sp) => {
    if (sp.type === 'HIGH') {
      const label: 'HH' | 'LH' = lastHigh === null || sp.price >= lastHigh ? 'HH' : 'LH';
      lastHigh = sp.price;
      return { ...sp, label };
    } else {
      const label: 'HL' | 'LL' = lastLow === null || sp.price >= lastLow ? 'HL' : 'LL';
      lastLow = sp.price;
      return { ...sp, label };
    }
  });
}

function detectStructureBreaks(candles: Candle[], swings: SwingPoint[]): StructureBreak[] {
  const breaks: StructureBreak[] = [];
  let trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';

  const orderedSwings = [...swings].sort((a, b) => a.index - b.index);
  for (const sw of orderedSwings) {
    if (sw.type === 'HIGH') {
      for (let i = sw.index + 1; i < candles.length; i++) {
        if (candles[i].close > sw.price) {
          const kind: 'BOS' | 'CHOCH' = trend === 'BEARISH' ? 'CHOCH' : 'BOS';
          breaks.push({
            index: i,
            time: candles[i].time,
            level: sw.price,
            direction: 'BULLISH',
            kind,
          });
          trend = 'BULLISH';
          break;
        }
      }
    } else {
      for (let i = sw.index + 1; i < candles.length; i++) {
        if (candles[i].close < sw.price) {
          const kind: 'BOS' | 'CHOCH' = trend === 'BULLISH' ? 'CHOCH' : 'BOS';
          breaks.push({
            index: i,
            time: candles[i].time,
            level: sw.price,
            direction: 'BEARISH',
            kind,
          });
          trend = 'BEARISH';
          break;
        }
      }
    }
  }

  return breaks.sort((a, b) => a.index - b.index).slice(-8);
}

function detectLiquidityZones(
  candles: Candle[],
  swings: SwingPoint[],
  atr: number
): LiquidityZone[] {
  const zones: LiquidityZone[] = [];
  const recentCandles = candles.slice(-12);
  const highs = swings.filter((s) => s.type === 'HIGH').slice(-6);
  const lows = swings.filter((s) => s.type === 'LOW').slice(-6);
  const bandHalf = round2(Math.max(atr * 0.22, 0.8));

  const majorHigh = highs.reduce<SwingPoint | null>(
    (acc, curr) => (!acc || curr.price > acc.price ? curr : acc),
    null
  );
  const latestHigh = highs[highs.length - 1] ?? null;

  const highTargets = [majorHigh, latestHigh].filter(
    (item, idx, arr): item is SwingPoint =>
      Boolean(item) && arr.findIndex((x) => x && Math.abs(x.price - item!.price) < atr * 0.4) === idx
  );

  for (const sh of highTargets) {
    const afterCandles = candles.slice(sh.index + 1);
    const sweepCandle = afterCandles.find((c) => c.high > sh.price && c.close <= sh.price);
    const recentSweep = recentCandles.find((c) => c.high > sh.price && c.close <= sh.price);
    const reactionConfirmed = Boolean(
      recentSweep && candles[candles.length - 1].close < sh.price - atr * 0.15
    );

    zones.push({
      id: `liq-high-${sh.price}`,
      side: 'BUY_SIDE',
      top: round2(sh.price + bandHalf),
      bottom: round2(sh.price - bandHalf * 0.4),
      label: `Buy-side liquiditeit boven ${sh.price.toFixed(2)}`,
      swept: Boolean(sweepCandle),
      sweptAt: sweepCandle?.time,
      reactionConfirmed,
    });
  }

  const majorLow = lows.reduce<SwingPoint | null>(
    (acc, curr) => (!acc || curr.price < acc.price ? curr : acc),
    null
  );
  const latestLow = lows[lows.length - 1] ?? null;

  const lowTargets = [majorLow, latestLow].filter(
    (item, idx, arr): item is SwingPoint =>
      Boolean(item) && arr.findIndex((x) => x && Math.abs(x.price - item!.price) < atr * 0.4) === idx
  );

  for (const sl of lowTargets) {
    const afterCandles = candles.slice(sl.index + 1);
    const sweepCandle = afterCandles.find((c) => c.low < sl.price && c.close >= sl.price);
    const recentSweep = recentCandles.find((c) => c.low < sl.price && c.close >= sl.price);
    const reactionConfirmed = Boolean(
      recentSweep && candles[candles.length - 1].close > sl.price + atr * 0.15
    );

    zones.push({
      id: `liq-low-${sl.price}`,
      side: 'SELL_SIDE',
      top: round2(sl.price + bandHalf * 0.4),
      bottom: round2(sl.price - bandHalf),
      label: `Sell-side liquiditeit onder ${sl.price.toFixed(2)}`,
      swept: Boolean(sweepCandle),
      sweptAt: sweepCandle?.time,
      reactionConfirmed,
    });
  }

  return zones;
}

function detectReactionZones(
  candles: Candle[],
  swings: SwingPoint[],
  spot: number,
  atr: number
): ReactionZone[] {
  const zones: ReactionZone[] = [];
  const zoneHeight = round2(Math.max(atr * 0.55, 1.5));

  const lowsBelow = swings
    .filter((s) => s.type === 'LOW' && s.price <= spot + atr * 0.4)
    .slice(-3);
  for (const sl of lowsBelow) {
    const baseCandle = candles[sl.index];
    const bottom = round2(Math.min(sl.price, baseCandle?.low ?? sl.price));
    const top = round2(bottom + zoneHeight);
    zones.push({
      id: `dem-${bottom}`,
      kind: 'SUPPORT_DEMAND',
      top,
      bottom,
      strength: sl.label === 'HL' ? 'Sterke HL-demand' : 'Swing low steun',
      label: `Demand / Steun ${bottom.toFixed(2)}–${top.toFixed(2)}`,
    });
  }

  const highsAbove = swings
    .filter((s) => s.type === 'HIGH' && s.price >= spot - atr * 0.4)
    .slice(-3);
  for (const sh of highsAbove) {
    const baseCandle = candles[sh.index];
    const top = round2(Math.max(sh.price, baseCandle?.high ?? sh.price));
    const bottom = round2(top - zoneHeight);
    zones.push({
      id: `sup-${top}`,
      kind: 'RESISTANCE_SUPPLY',
      top,
      bottom,
      strength: sh.label === 'LH' ? 'Sterke LH-supply' : 'Swing high weerstand',
      label: `Supply / Weerstand ${bottom.toFixed(2)}–${top.toFixed(2)}`,
    });
  }

  return zones;
}

export function analyzeTimeframe(
  candles: Candle[],
  timeframe: Timeframe,
  spotPrice: number
): Omit<MarketAnalysisSnapshot, 'timeframeConfluence' | 'aiNarrative'> {
  const atr = computeATR(candles, 14);
  const swings = detectSwings(candles, 3, 3);
  const breaks = detectStructureBreaks(candles, swings);
  const liquidityZones = detectLiquidityZones(candles, swings, atr);
  const reactionZones = detectReactionZones(candles, swings, spotPrice, atr);

  const recentHighs = swings.filter((s) => s.type === 'HIGH').slice(-3);
  const recentLows = swings.filter((s) => s.type === 'LOW').slice(-3);
  const lastHigh = recentHighs[recentHighs.length - 1];
  const lastLow = recentLows[recentLows.length - 1];
  const lastBreak = breaks[breaks.length - 1];

  // Determine dominant structure from HH/HL vs LH/LL and most recent BOS/CHoCH
  let dominantStructure: 'BULLISH' | 'BEARISH' | 'RANGING' = 'RANGING';
  const bullishSignals =
    (lastHigh?.label === 'HH' ? 1 : 0) +
    (lastLow?.label === 'HL' ? 1 : 0) +
    (lastBreak?.direction === 'BULLISH' ? 1 : 0);
  const bearishSignals =
    (lastHigh?.label === 'LH' ? 1 : 0) +
    (lastLow?.label === 'LL' ? 1 : 0) +
    (lastBreak?.direction === 'BEARISH' ? 1 : 0);

  if (bullishSignals >= 2 && bearishSignals <= 1) {
    dominantStructure = 'BULLISH';
  } else if (bearishSignals >= 2 && bullishSignals <= 1) {
    dominantStructure = 'BEARISH';
  }

  // Evaluate recent price action confirmation (last 3 closed candles + live candle)
  const closed = candles.slice(-4, -1);
  const prevClosed = closed[closed.length - 1] ?? candles[candles.length - 1];
  const liveCandle = candles[candles.length - 1];

  const prevBullishImpulse =
    prevClosed.close > prevClosed.open &&
    prevClosed.close - prevClosed.open >= atr * 0.45 &&
    liveCandle.close >= prevClosed.open;
  const prevBearishImpulse =
    prevClosed.close < prevClosed.open &&
    prevClosed.open - prevClosed.close >= atr * 0.45 &&
    liveCandle.close <= prevClosed.open;

  const sellSideReaction = liquidityZones.some(
    (z) => z.side === 'SELL_SIDE' && z.reactionConfirmed
  );
  const buySideReaction = liquidityZones.some(
    (z) => z.side === 'BUY_SIDE' && z.reactionConfirmed
  );

  const nearestDemand = reactionZones
    .filter((z) => z.kind === 'SUPPORT_DEMAND')
    .sort((a, b) => Math.abs(spotPrice - a.top) - Math.abs(spotPrice - b.top))[0];
  const nearestSupply = reactionZones
    .filter((z) => z.kind === 'RESISTANCE_SUPPLY')
    .sort((a, b) => Math.abs(a.bottom - spotPrice) - Math.abs(b.bottom - spotPrice))[0];

  const insideOrNearDemand = Boolean(
    nearestDemand && spotPrice >= nearestDemand.bottom - atr * 0.3 && spotPrice <= nearestDemand.top + atr * 0.8
  );
  const insideOrNearSupply = Boolean(
    nearestSupply && spotPrice >= nearestSupply.bottom - atr * 0.8 && spotPrice <= nearestSupply.top + atr * 0.3
  );

  const recentBullBreak = Boolean(
    lastBreak && lastBreak.direction === 'BULLISH' && candles.length - 1 - lastBreak.index <= 8
  );
  const recentBearBreak = Boolean(
    lastBreak && lastBreak.direction === 'BEARISH' && candles.length - 1 - lastBreak.index <= 8
  );

  // Strict confirmation gate (PDF §3: "Geen geforceerde trade — zone aantikken is geen geldige entry")
  const buyConfirmed =
    (dominantStructure === 'BULLISH' && (insideOrNearDemand || recentBullBreak) && prevBullishImpulse) ||
    (sellSideReaction && prevBullishImpulse);

  const sellConfirmed =
    (dominantStructure === 'BEARISH' && (insideOrNearSupply || recentBearBreak) && prevBearishImpulse) ||
    (buySideReaction && prevBearishImpulse);

  // Build technical BUY levels from actual swing structure & ATR invalidation margin
  const buyEntry = round2(
    buyConfirmed
      ? spotPrice
      : nearestDemand
        ? Math.min(spotPrice - atr * 0.2, nearestDemand.top)
        : (lastLow?.price ?? spotPrice - atr * 0.8) + atr * 0.25
  );
  const rawBuyInvalidation = Math.min(
    nearestDemand ? nearestDemand.bottom : buyEntry - atr * 1.4,
    lastLow ? lastLow.price : buyEntry - atr * 1.4
  );
  const buyRisk = Math.max(buyEntry - rawBuyInvalidation + atr * 0.35, atr * 1.35);
  const buySl = round2(buyEntry - buyRisk);

  const higherTargets = recentHighs
    .map((h) => h.price)
    .filter((p) => p > buyEntry + buyRisk * 0.9)
    .sort((a, b) => a - b);

  const buyTp1 = round2(higherTargets[0] ?? buyEntry + buyRisk * 1.35);
  const buyTp2 = round2(
    higherTargets[1] && higherTargets[1] > buyTp1 + atr * 0.5
      ? higherTargets[1]
      : Math.max(buyTp1 + atr * 1.2, buyEntry + buyRisk * 2.2)
  );
  const buyTp3 = round2(
    higherTargets[2] && higherTargets[2] > buyTp2 + atr * 0.6
      ? higherTargets[2]
      : Math.max(buyTp2 + atr * 1.6, buyEntry + buyRisk * 3.1)
  );

  const buyScenario: TradeScenario = {
    direction: 'BUY',
    status: buyConfirmed && !sellConfirmed ? 'ACTIEF' : 'VOORWAARDELIJK',
    entry: buyEntry,
    sl: buySl,
    tp1: buyTp1,
    tp2: buyTp2,
    tp3: buyTp3,
    activationCondition: buyConfirmed && !sellConfirmed
      ? `Bullish structuur + reactie boven ${nearestDemand?.bottom.toFixed(2) ?? lastLow?.price.toFixed(2) ?? buySl.toFixed(2)} bevestigd.`
      : `Wacht op sell-side liquiditeitssweep of candle-sluiting boven ${(lastHigh?.price ?? spotPrice + atr * 0.6).toFixed(2)} met bullish impuls.`,
    rrTp1: round2((buyTp1 - buyEntry) / buyRisk),
    rrTp2: round2((buyTp2 - buyEntry) / buyRisk),
    rrTp3: round2((buyTp3 - buyEntry) / buyRisk),
    invalidationReason: `Ongeldig bij candle-sluiting onder ${buySl.toFixed(2)} (onder technische demand/swing low).`,
  };

  // Build technical SELL levels from actual swing structure & ATR invalidation margin
  const sellEntry = round2(
    sellConfirmed
      ? spotPrice
      : nearestSupply
        ? Math.max(spotPrice + atr * 0.2, nearestSupply.bottom)
        : (lastHigh?.price ?? spotPrice + atr * 0.8) - atr * 0.25
  );
  const rawSellInvalidation = Math.max(
    nearestSupply ? nearestSupply.top : sellEntry + atr * 1.4,
    lastHigh ? lastHigh.price : sellEntry + atr * 1.4
  );
  const sellRisk = Math.max(rawSellInvalidation - sellEntry + atr * 0.35, atr * 1.35);
  const sellSl = round2(sellEntry + sellRisk);

  const lowerTargets = recentLows
    .map((l) => l.price)
    .filter((p) => p < sellEntry - sellRisk * 0.9)
    .sort((a, b) => b - a);

  const sellTp1 = round2(lowerTargets[0] ?? sellEntry - sellRisk * 1.35);
  const sellTp2 = round2(
    lowerTargets[1] && lowerTargets[1] < sellTp1 - atr * 0.5
      ? lowerTargets[1]
      : Math.min(sellTp1 - atr * 1.2, sellEntry - sellRisk * 2.2)
  );
  const sellTp3 = round2(
    lowerTargets[2] && lowerTargets[2] < sellTp2 - atr * 0.6
      ? lowerTargets[2]
      : Math.min(sellTp2 - atr * 1.6, sellEntry - sellRisk * 3.1)
  );

  const sellScenario: TradeScenario = {
    direction: 'SELL',
    status: sellConfirmed && !buyConfirmed ? 'ACTIEF' : 'VOORWAARDELIJK',
    entry: sellEntry,
    sl: sellSl,
    tp1: sellTp1,
    tp2: sellTp2,
    tp3: sellTp3,
    activationCondition: sellConfirmed && !buyConfirmed
      ? `Bearish structuur + afwijzing onder ${nearestSupply?.top.toFixed(2) ?? lastHigh?.price.toFixed(2) ?? sellSl.toFixed(2)} bevestigd.`
      : `Wacht op buy-side liquiditeitssweep of candle-sluiting onder ${(lastLow?.price ?? spotPrice - atr * 0.6).toFixed(2)} met bearish impuls.`,
    rrTp1: round2((sellEntry - sellTp1) / sellRisk),
    rrTp2: round2((sellEntry - sellTp2) / sellRisk),
    rrTp3: round2((sellEntry - sellTp3) / sellRisk),
    invalidationReason: `Ongeldig bij candle-sluiting boven ${sellSl.toFixed(2)} (boven technische supply/swing high).`,
  };

  let bias: SignalBias = 'WAIT';
  let waitReason: string | undefined;

  if (buyConfirmed && !sellConfirmed) {
    bias = 'BUY';
  } else if (sellConfirmed && !buyConfirmed) {
    bias = 'SELL';
  } else {
    bias = 'WAIT';
    if (buyConfirmed && sellConfirmed) {
      waitReason =
        'Tegenstrijdige signalen tussen reactiezones en momentum. Wacht op een eenduidige candle-sluiting buiten de directe range.';
    } else if (dominantStructure === 'RANGING') {
      waitReason =
        'Markt beweegt zonder dominante richting (range). Nog geen geldige structuurbreuk (BOS) of bevestigde liquiditeitssweep.';
    } else {
      waitReason =
        `Dominante structuur is ${dominantStructure === 'BULLISH' ? 'bullish' : 'bearish'}, maar actuele prijsactie mist een bevestigde zone-reactie of impulsieve candle-sluiting. Forceer geen entry.`;
    }
  }

  const primaryScenario =
    bias === 'SELL'
      ? sellScenario
      : bias === 'BUY'
        ? buyScenario
        : dominantStructure === 'BEARISH'
          ? sellScenario
          : buyScenario;

  const secondaryScenario =
    primaryScenario.direction === 'BUY' ? sellScenario : buyScenario;

  const swingHighSummary = recentHighs
    .map((h) => `${h.label} ${h.price.toFixed(2)}`)
    .join(' · ') || 'Geen recente swing highs';
  const swingLowSummary = recentLows
    .map((l) => `${l.label} ${l.price.toFixed(2)}`)
    .join(' · ') || 'Geen recente swing lows';

  const sweptSummary = liquidityZones.filter((z) => z.swept);

  const numberedSteps: NumberedAnalysisStep[] = [
    {
      step: 1,
      title: 'Dominante marktstructuur',
      summary:
        dominantStructure === 'BULLISH'
          ? `Bullish structuur op ${timeframe.toUpperCase()} met opeenvolgende hogere toppen/bodems rond spot ${spotPrice.toFixed(2)}.`
          : dominantStructure === 'BEARISH'
            ? `Bearish structuur op ${timeframe.toUpperCase()} met lagere toppen/bodems onder druk rond ${spotPrice.toFixed(2)}.`
            : `Neutrale/rangende structuur op ${timeframe.toUpperCase()} rond ${spotPrice.toFixed(2)} (ATR14: $${atr.toFixed(2)}).`,
    },
    {
      step: 2,
      title: 'Recente swing highs en swing lows',
      summary: `Highs: ${swingHighSummary}. Lows: ${swingLowSummary}.`,
    },
    {
      step: 3,
      title: 'Hogere toppen/bodems vs lagere toppen/bodems',
      summary:
        bullishSignals > bearishSignals
          ? 'Kopers verdedigen hogere bodems (HL) en duwen boven eerdere swing-niveaus.'
          : bearishSignals > bullishSignals
            ? 'Verkopers zetten lagere toppen (LH) neer en drukken op lagere bodems.'
            : 'Gemengde swing-sequentie zonder eenzijdige dominantie.',
    },
    {
      step: 4,
      title: 'Duidelijke structuurbreuken (BOS / CHoCH)',
      summary: lastBreak
        ? `Laatste structuurbreuk: ${lastBreak.kind} (${lastBreak.direction === 'BULLISH' ? 'omhoog' : 'omlaag'}) op niveau ${lastBreak.level.toFixed(2)}.`
        : 'Geen verse BOS of CHoCH in het actuele venster.',
    },
    {
      step: 5,
      title: 'Support, resistance en reactiezones',
      summary: `Steun/demand rond ${nearestDemand ? `${nearestDemand.bottom.toFixed(2)}–${nearestDemand.top.toFixed(2)}` : 'n.v.t.'}; weerstand/supply rond ${nearestSupply ? `${nearestSupply.bottom.toFixed(2)}–${nearestSupply.top.toFixed(2)}` : 'n.v.t.'}.`,
    },
    {
      step: 6,
      title: 'Liquiditeit boven highs / onder lows & reactie',
      summary:
        sweptSummary.length > 0
          ? `${sweptSummary.map((z) => z.label).join('; ')} — ${sweptSummary.some((z) => z.reactionConfirmed) ? 'reactie na sweep bevestigd.' : 'sweep waargenomen, wacht op verdere bevestiging.'}`
          : `Onopgehaalde liquiditeit rond ${liquidityZones.map((z) => z.side === 'BUY_SIDE' ? z.bottom.toFixed(2) : z.top.toFixed(2)).join(' & ')}.`,
    },
    {
      step: 7,
      title: 'Bevestiging uit prijsactie en eindbesluit',
      summary:
        bias === 'WAIT'
          ? `NO TRADE / WAIT: ${waitReason}`
          : `${bias}-setup ACTIEF op basis van structuur en prijsactiebevestiging. Volg strikt SL en TP-niveaus.`,
    },
  ];

  return {
    timeframe,
    generatedAt: Date.now(),
    spotPrice: round2(spotPrice),
    dominantStructure,
    atr14: atr,
    bias,
    waitReason,
    primaryScenario,
    secondaryScenario,
    buyScenario,
    sellScenario,
    swingPoints: swings.slice(-14),
    structureBreaks: breaks,
    liquidityZones,
    reactionZones,
    numberedSteps,
  };
}

export function summarizeConfluence(
  timeframe: Timeframe,
  candles: Candle[],
  spotPrice: number
): TimeframeConfluenceItem {
  const res = analyzeTimeframe(candles, timeframe, spotPrice);
  const lastBreak = res.structureBreaks[res.structureBreaks.length - 1];
  const keyLevel =
    res.dominantStructure === 'BEARISH'
      ? res.sellScenario.entry
      : res.buyScenario.entry;

  return {
    timeframe,
    structure: res.dominantStructure,
    lastBreak: lastBreak
      ? `${lastBreak.kind} ${lastBreak.direction === 'BULLISH' ? '↑' : '↓'} ${lastBreak.level.toFixed(2)}`
      : 'Geen verse breuk',
    keyLevel: round2(keyLevel),
    bias: res.bias,
  };
}

// Alert state tracker across live ticks
let previousBias: SignalBias | null = null;
let lastVolatilityAlertAt = 0;
let lastSweepKey = '';
const triggeredLevels = new Set<string>();

export function evaluateRealtimeAlerts(
  snapshot: MarketAnalysisSnapshot,
  tickHistory: { time: number; price: number }[],
  settings: AlertSettings
): MarketAlert[] {
  const alerts: MarketAlert[] = [];
  const now = Date.now();
  const price = snapshot.spotPrice;

  // 1. Price Swing / Volatility Alert (rolling 5-minute window)
  if (settings.notifyOnVolatility && tickHistory.length >= 2) {
    const windowCutoff = now - 5 * 60 * 1000;
    const recentTicks = tickHistory.filter((t) => t.time >= windowCutoff);
    if (recentTicks.length >= 2) {
      let minPrice = recentTicks[0].price;
      let maxPrice = recentTicks[0].price;
      let minTime = recentTicks[0].time;
      let maxTime = recentTicks[0].time;

      for (const t of recentTicks) {
        if (t.price < minPrice) {
          minPrice = t.price;
          minTime = t.time;
        }
        if (t.price > maxPrice) {
          maxPrice = t.price;
          maxTime = t.time;
        }
      }

      const swingDelta = round2(maxPrice - minPrice);
      if (swingDelta >= settings.volatilityThresholdUsd && now - lastVolatilityAlertAt > 90_000) {
        lastVolatilityAlertAt = now;
        const movingUp = maxTime >= minTime;
        alerts.push({
          id: `vol-${now}`,
          timestamp: now,
          category: 'PRICE_SWING',
          severity: swingDelta >= settings.volatilityThresholdUsd * 1.75 ? 'HIGH' : 'MEDIUM',
          direction: movingUp ? 'BUY' : 'SELL',
          title: `Sterke XAUUSD koersschommeling (${movingUp ? '+' : '-'}$${swingDelta.toFixed(2)})`,
          message: `Goud bewoog $${swingDelta.toFixed(2)} in < 5 min richting $${price.toFixed(2)}.`,
          price,
          timeframe: snapshot.timeframe,
          details: `Range laatste 5 min: $${minPrice.toFixed(2)} – $${maxPrice.toFixed(2)}`,
        });
      }
    }
  }

  // 2. Setup Activation Confirmation Alert
  if (settings.notifyOnSetupActivation) {
    if (previousBias !== null && snapshot.bias !== 'WAIT' && snapshot.bias !== previousBias) {
      const active = snapshot.bias === 'BUY' ? snapshot.buyScenario : snapshot.sellScenario;
      alerts.push({
        id: `setup-${snapshot.bias}-${now}`,
        timestamp: now,
        category: 'SETUP_CONFIRMED',
        severity: 'HIGH',
        direction: snapshot.bias,
        title: `Setup geactiveerd: XAUUSD op $${price.toFixed(2)}`,
        message: `${snapshot.bias}-setup bevestigd · Entry $${active.entry.toFixed(2)} · SL $${active.sl.toFixed(2)} · TP1 $${active.tp1.toFixed(2)}`,
        price,
        timeframe: snapshot.timeframe,
        details: active.activationCondition,
      });
      triggeredLevels.clear();
    }
    previousBias = snapshot.bias;
  }

  // 3. Liquidity Sweep Alert
  if (settings.notifyOnLiquiditySweep) {
    const confirmedSweeps = snapshot.liquidityZones.filter((z) => z.swept && z.reactionConfirmed);
    if (confirmedSweeps.length > 0) {
      const topSweep = confirmedSweeps[0];
      const key = `${topSweep.id}-${topSweep.sweptAt ?? 0}`;
      if (key !== lastSweepKey) {
        lastSweepKey = key;
        alerts.push({
          id: `sweep-${now}`,
          timestamp: now,
          category: 'LIQUIDITY_SWEEP',
          severity: 'HIGH',
          direction: topSweep.side === 'SELL_SIDE' ? 'BUY' : 'SELL',
          title: `Liquiditeitssweep + reactie gedetecteerd`,
          message: `${topSweep.label} opgehaald met directe prijsreactie rond $${price.toFixed(2)}.`,
          price,
          timeframe: snapshot.timeframe,
        });
      }
    }
  }

  // 4. Active Setup Level Hits (Entry / TP1 / TP2 / TP3 / SL)
  if (settings.notifyOnLevelHit && snapshot.bias !== 'WAIT') {
    const active = snapshot.bias === 'BUY' ? snapshot.buyScenario : snapshot.sellScenario;
    const checks: Array<{ key: string; label: string; target: number; hit: boolean }> =
      active.direction === 'BUY'
        ? [
            { key: 'TP1', label: 'TP1 bereikt', target: active.tp1, hit: price >= active.tp1 },
            { key: 'TP2', label: 'TP2 bereikt', target: active.tp2, hit: price >= active.tp2 },
            { key: 'TP3', label: 'TP3 bereikt', target: active.tp3, hit: price >= active.tp3 },
            { key: 'SL', label: 'Invalidatie / SL geraakt', target: active.sl, hit: price <= active.sl },
          ]
        : [
            { key: 'TP1', label: 'TP1 bereikt', target: active.tp1, hit: price <= active.tp1 },
            { key: 'TP2', label: 'TP2 bereikt', target: active.tp2, hit: price <= active.tp2 },
            { key: 'TP3', label: 'TP3 bereikt', target: active.tp3, hit: price <= active.tp3 },
            { key: 'SL', label: 'Invalidatie / SL geraakt', target: active.sl, hit: price >= active.sl },
          ];

    for (const c of checks) {
      const idKey = `${active.direction}-${c.key}-${c.target.toFixed(2)}`;
      if (c.hit && !triggeredLevels.has(idKey)) {
        triggeredLevels.add(idKey);
        alerts.push({
          id: `hit-${idKey}-${now}`,
          timestamp: now,
          category: 'LEVEL_HIT',
          severity: 'HIGH',
          direction: active.direction,
          title: `${active.direction} ${c.label} ($${c.target.toFixed(2)})`,
          message: `Actuele XAUUSD spotkoers ($${price.toFixed(2)}) heeft ${c.key} geraakt.`,
          price,
          timeframe: snapshot.timeframe,
        });
      }
    }
  }

  return alerts;
}
