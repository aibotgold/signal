import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  enrichQuoteWithCandles,
  fetchCandles,
  fetchLiveXauSpot,
  getLatestQuote,
  getTickHistory,
} from './server/marketFeed.js';
import {
  analyzeTimeframe,
  evaluateRealtimeAlerts,
  summarizeConfluence,
} from './server/xauusdEngine.js';
import { generateAiMarketNarrative } from './server/geminiAnalysis.js';
import type {
  AlertSettings,
  MarketAlert,
  MarketAnalysisSnapshot,
  Timeframe,
  TimeframeConfluenceItem,
} from './src/types/market.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_TIMEFRAMES: Timeframe[] = ['5m', '15m', '1h', '4h', '1d'];

function parseTimeframe(raw: unknown): Timeframe {
  if (typeof raw === 'string' && VALID_TIMEFRAMES.includes(raw as Timeframe)) {
    return raw as Timeframe;
  }
  return '15m';
}

let alertSettings: AlertSettings = {
  volatilityThresholdUsd: 3.5,
  notifyOnVolatility: true,
  notifyOnSetupActivation: true,
  notifyOnLiquiditySweep: true,
  notifyOnLevelHit: true,
  soundEnabled: true,
};

const alertHistory: MarketAlert[] = [];

function recordAlerts(newAlerts: MarketAlert[]) {
  for (const a of newAlerts) {
    alertHistory.unshift(a);
  }
  if (alertHistory.length > 60) {
    alertHistory.length = 60;
  }
}

async function buildFullSnapshot(tf: Timeframe, forceCandles = false) {
  const rawQuote = await fetchLiveXauSpot();
  const candles = await fetchCandles(tf, forceCandles);

  // Compute multi-timeframe confluence in parallel (best-effort)
  const confluenceFrames: Timeframe[] = ['5m', '15m', '1h', '4h', '1d'];
  const frameCandles = new Map<Timeframe, typeof candles>();
  await Promise.all(
    confluenceFrames.map(async (cTf) => {
      try {
        const cCandles = cTf === tf ? candles : await fetchCandles(cTf);
        frameCandles.set(cTf, cCandles);
      } catch {
        // Ignore single timeframe transient error
      }
    })
  );

  const quote = enrichQuoteWithCandles(
    rawQuote,
    frameCandles.get('15m') ?? candles,
    frameCandles.get('1d') ?? []
  );

  const core = analyzeTimeframe(candles, tf, quote.mid);
  const confluenceResults: TimeframeConfluenceItem[] = [];
  for (const cTf of confluenceFrames) {
    const cCandles = frameCandles.get(cTf);
    if (cCandles) {
      confluenceResults.push(summarizeConfluence(cTf, cCandles, quote.mid));
    }
  }

  const snapshot: MarketAnalysisSnapshot = {
    ...core,
    timeframeConfluence: confluenceResults,
    aiNarrative: null,
  };

  const triggered = evaluateRealtimeAlerts(snapshot, getTickHistory(), alertSettings);
  if (triggered.length > 0) {
    recordAlerts(triggered);
  }

  return { quote, candles, snapshot, triggered };
}

async function startServer() {
  const app = express();
  const port = 3000;

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, symbol: 'XAUUSD', timestamp: Date.now() });
  });

  app.get('/api/market/snapshot', async (req, res) => {
    try {
      const tf = parseTimeframe(req.query.tf);
      const force = req.query.force === '1';
      const { quote, candles, snapshot } = await buildFullSnapshot(tf, force);
      res.json({
        quote,
        candles,
        snapshot,
        settings: alertSettings,
        alerts: alertHistory,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fout bij ophalen live marktdata';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/market/stream', async (req, res) => {
    const tf = parseTimeframe(req.query.tf);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    const pushTick = async () => {
      if (closed) return;
      try {
        const { quote, candles, snapshot, triggered } = await buildFullSnapshot(tf, false);
        const payload = JSON.stringify({
          quote,
          latestCandle: candles[candles.length - 1],
          snapshot,
          newAlerts: triggered,
        });
        res.write(`event: tick\ndata: ${payload}\n\n`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Stream tijdelijk onderbroken';
        res.write(`event: feed_error\ndata: ${JSON.stringify({ error: msg })}\n\n`);
      }
    };

    await pushTick();
    const timer = setInterval(pushTick, 2500);
    req.on('close', () => clearInterval(timer));
  });

  app.post('/api/alerts/settings', (req, res) => {
    const body = req.body as Partial<AlertSettings>;
    if (typeof body.volatilityThresholdUsd === 'number') {
      alertSettings.volatilityThresholdUsd = Math.min(25, Math.max(1, body.volatilityThresholdUsd));
    }
    if (typeof body.notifyOnVolatility === 'boolean') {
      alertSettings.notifyOnVolatility = body.notifyOnVolatility;
    }
    if (typeof body.notifyOnSetupActivation === 'boolean') {
      alertSettings.notifyOnSetupActivation = body.notifyOnSetupActivation;
    }
    if (typeof body.notifyOnLiquiditySweep === 'boolean') {
      alertSettings.notifyOnLiquiditySweep = body.notifyOnLiquiditySweep;
    }
    if (typeof body.notifyOnLevelHit === 'boolean') {
      alertSettings.notifyOnLevelHit = body.notifyOnLevelHit;
    }
    if (typeof body.soundEnabled === 'boolean') {
      alertSettings.soundEnabled = body.soundEnabled;
    }
    res.json({ settings: alertSettings });
  });

  app.post('/api/alerts/test', async (req, res) => {
    try {
      const quote = getLatestQuote() ?? (await fetchLiveXauSpot());
      const testAlert: MarketAlert = {
        id: `test-${Date.now()}`,
        timestamp: Date.now(),
        category: 'SETUP_CONFIRMED',
        severity: 'HIGH',
        direction: 'BUY',
        title: `Setup geactiveerd: XAUUSD op $${quote.mid.toFixed(2)}`,
        message: `Testmelding actief. Drempelbewaking en directe pushmeldingen zijn operationeel.`,
        price: quote.mid,
        timeframe: parseTimeframe(req.body?.tf),
        details: 'Drempelwaarde en pushnotificaties staan klaar voor koersschommelingen en actieve setups.',
      };
      recordAlerts([testAlert]);
      res.json({ alert: testAlert });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Testmelding mislukt';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/analyze/ai', async (req, res) => {
    try {
      const tf = parseTimeframe(req.body?.tf);
      const { candles, snapshot } = await buildFullSnapshot(tf, false);
      const aiNarrative = await generateAiMarketNarrative(snapshot, candles);
      res.json({ aiNarrative });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI-analyse kon niet worden uitgevoerd';
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Super Signal I7 server running on http://0.0.0.0:${port}`);
  });
}

startServer();
