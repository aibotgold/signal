import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AiNarrativeResult, Candle, MarketAnalysisSnapshot } from '../src/types/market.js';

const SYSTEM_INSTRUCTION = `Je bent Super Signal I7, een discipline-gedreven institutionele XAUUSD (goud) marktanalist.
Je werkt strikt volgens het MASTER XAUUSD / GPT OVERDRACHT protocol:
1. Gebruik uitsluitend de actuele live koers, marktstructuur en OHLCV-data uit de prompt. Hergebruik nooit oude of verzonnen prijsniveaus.
2. Analyseer systematisch in het Nederlands in exact 7 genummerde stappen:
   1. Dominante marktstructuur
   2. Recente swing highs en swing lows
   3. Hogere toppen/bodems versus lagere toppen/bodems
   4. Duidelijke structuurbreuken (BOS / CHoCH)
   5. Support, resistance en reactiezones met technische confluence
   6. Liquiditeit boven highs en onder lows & de reactie na sweep
   7. Bevestiging uit prijsactie en structuur (eindbesluit)
3. GEEN GEFORCEERDE TRADE: Een zone aantikken is op zichzelf geen geldige entry. Als bevestiging ontbreekt, adviseer expliciet NO TRADE / WAIT.
4. Zet SL op een technisch logisch invalidatiepunt (nooit extreem dicht bij entry) en koppel TP1, TP2, TP3 aan logische zones.
5. Maak geen winstgaranties; benoem beknopt het invalidatierisico omdat XAUUSD snel kan bewegen.`;

export async function generateAiMarketNarrative(
  snapshot: MarketAnalysisSnapshot,
  recentCandles: Candle[]
): Promise<AiNarrativeResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY ontbreekt op de server. Controleer Settings > Secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const lastCandlesSummary = recentCandles.slice(-12).map((c) => ({
    t: new Date(c.time * 1000).toISOString().slice(11, 16),
    o: c.open,
    h: c.high,
    l: c.low,
    c: c.close,
  }));

  const promptPayload = {
    instrument: 'XAUUSD',
    timeframe: snapshot.timeframe,
    liveSpotPrice: snapshot.spotPrice,
    atr14: snapshot.atr14,
    dominantStructure: snapshot.dominantStructure,
    currentBias: snapshot.bias,
    waitReason: snapshot.waitReason ?? null,
    recentSwingPoints: snapshot.swingPoints.slice(-8),
    structureBreaks: snapshot.structureBreaks.slice(-5),
    liquidityZones: snapshot.liquidityZones,
    reactionZones: snapshot.reactionZones,
    timeframeConfluence: snapshot.timeframeConfluence,
    buyScenario: snapshot.buyScenario,
    sellScenario: snapshot.sellScenario,
    last12CandlesUTC: lastCandlesSummary,
  };

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Voer de volledige 7-staps XAUUSD live marktanalyse uit op basis van deze exacte live marktdata:\n${JSON.stringify(promptPayload)}`,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: {
            type: Type.STRING,
            description: 'Korte, krachtige samenvatting van de actuele XAUUSD situatie (max 2 zinnen) in het Nederlands.',
          },
          confirmationVerdict: {
            type: Type.STRING,
            description: 'Helder oordeel: waarom BUY/SELL actief is OF waarom NO TRADE / WAIT geldt, inclusief concrete trigger.',
          },
          numberedAnalysis: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                step: { type: Type.INTEGER },
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['step', 'title', 'detail'],
            },
          },
        },
        required: ['executiveSummary', 'confirmationVerdict', 'numberedAnalysis'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Lege respons ontvangen van Gemini analyse-model.');
  }

  const parsed = JSON.parse(rawText) as {
    executiveSummary: string;
    confirmationVerdict: string;
    numberedAnalysis: Array<{ step: number; title: string; detail: string }>;
  };

  return {
    generatedAt: Date.now(),
    model: 'gemini-4-hydrogen',
    executiveSummary: parsed.executiveSummary,
    confirmationVerdict: parsed.confirmationVerdict,
    numberedAnalysis: parsed.numberedAnalysis.slice(0, 7),
  };
}
