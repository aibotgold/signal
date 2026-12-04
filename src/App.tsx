import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { LiveCandlestickChart } from './components/LiveCandlestickChart';
import { QuickSignalsPanel } from './components/QuickSignalsPanel';
import { AnalysisSection } from './components/AnalysisSection';
import { AlertsCenter } from './components/AlertsCenter';
import {
  dispatchBrowserNotification,
  getNotificationPermission,
  playAlertSound,
  requestBrowserNotificationPermission,
} from './utils/notifications';
import { evaluateCustomSetupRules } from './utils/setupWatcher';
import type {
  AiNarrativeResult,
  AlertSettings,
  Candle,
  CustomSetupRule,
  LiveQuote,
  MarketAlert,
  MarketAnalysisSnapshot,
  Timeframe,
  TradeScenario,
} from './types/market';

const STORAGE_RULES_KEY = 'super_signal_i7_setup_rules_v1';

function loadSavedRules(): CustomSetupRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_RULES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [quote, setQuote] = useState<LiveQuote | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [snapshot, setSnapshot] = useState<MarketAnalysisSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState<boolean>(false);

  const [alerts, setAlerts] = useState<MarketAlert[]>([]);
  const [settings, setSettings] = useState<AlertSettings>({
    volatilityThresholdUsd: 3.5,
    notifyOnVolatility: true,
    notifyOnSetupActivation: true,
    notifyOnLiquiditySweep: true,
    notifyOnLevelHit: true,
    soundEnabled: true,
  });

  const [rules, setRules] = useState<CustomSetupRule[]>(loadSavedRules);
  const rulesRef = useRef<CustomSetupRule[]>(rules);
  rulesRef.current = rules;

  const settingsRef = useRef<AlertSettings>(settings);
  settingsRef.current = settings;

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getNotificationPermission);

  const [aiNarrative, setAiNarrative] = useState<AiNarrativeResult | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Persist custom setup rules
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RULES_KEY, JSON.stringify(rules));
    } catch {
      // Ignore storage quota errors
    }
  }, [rules]);

  const emitAlertsToUser = useCallback((incoming: MarketAlert[]) => {
    if (incoming.length === 0) return;

    setAlerts((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      const fresh = incoming.filter((a) => !seen.has(a.id));
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev].slice(0, 80);
    });

    for (const alert of incoming) {
      if (settingsRef.current.soundEnabled) {
        playAlertSound(alert.category);
      }
      dispatchBrowserNotification(alert);

      if (alert.direction === 'BUY') {
        toast.success(alert.title, {
          description: alert.message,
          duration: 8000,
        });
      } else if (alert.direction === 'SELL') {
        toast.error(alert.title, {
          description: alert.message,
          duration: 8000,
        });
      } else {
        toast.warning(alert.title, {
          description: alert.message,
          duration: 7000,
        });
      }
    }
  }, []);

  const loadSnapshot = useCallback(async (tf: Timeframe, force = false) => {
    setLoading(true);
    setFeedError(null);
    try {
      const res = await fetch(`/api/market/snapshot?tf=${tf}${force ? '&force=1' : ''}`);
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        quote: LiveQuote;
        candles: Candle[];
        snapshot: MarketAnalysisSnapshot;
        settings: AlertSettings;
        alerts: MarketAlert[];
      };
      setQuote(data.quote);
      setCandles(data.candles);
      setSnapshot(data.snapshot);
      setSettings(data.settings);
      if (Array.isArray(data.alerts) && data.alerts.length > 0) {
        setAlerts((prev) => {
          const ids = new Set(prev.map((a) => a.id));
          const merged = [...data.alerts.filter((a) => !ids.has(a.id)), ...prev];
          return merged.slice(0, 80);
        });
      }
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Kan live marktdata niet laden.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load full snapshot on timeframe change and connect live SSE stream
  useEffect(() => {
    setAiNarrative(null);
    loadSnapshot(timeframe, false);

    const es = new EventSource(`/api/market/stream?tf=${timeframe}`);

    es.onopen = () => {
      setStreamConnected(true);
      setFeedError(null);
    };

    es.addEventListener('tick', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as {
          quote: LiveQuote;
          latestCandle?: Candle;
          snapshot: MarketAnalysisSnapshot;
          newAlerts?: MarketAlert[];
        };
        setStreamConnected(true);
        setFeedError(null);
        setQuote(data.quote);
        setSnapshot(data.snapshot);

        if (data.latestCandle) {
          const incomingCandle = data.latestCandle;
          setCandles((prev) => {
            if (prev.length === 0) return [incomingCandle];
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (incomingCandle.time > last.time) {
              copy.push(incomingCandle);
              if (copy.length > 180) copy.shift();
            } else if (incomingCandle.time === last.time) {
              copy[copy.length - 1] = incomingCandle;
            }
            return copy;
          });
        }

        // Evaluate custom user setup thresholds against live quote
        const ruleEval = evaluateCustomSetupRules(rulesRef.current, data.quote, timeframe);
        if (ruleEval.triggeredAlerts.length > 0) {
          setRules(ruleEval.updatedRules);
        }

        const combinedAlerts = [...(data.newAlerts ?? []), ...ruleEval.triggeredAlerts];
        if (combinedAlerts.length > 0) {
          emitAlertsToUser(combinedAlerts);
        }
      } catch {
        // Ignore malformed SSE tick payload
      }
    });

    es.addEventListener('feed_error', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { error?: string };
        if (data.error) setFeedError(data.error);
      } catch {
        // Ignore parse failure
      }
    });

    es.onerror = () => {
      setStreamConnected(false);
    };

    return () => {
      es.close();
    };
  }, [timeframe, loadSnapshot, emitAlertsToUser]);

  const handleRequestPermission = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotificationPermission(res);
    if (res === 'granted') {
      toast.success('Pushmeldingen geactiveerd', {
        description: 'U ontvangt nu directe meldingen bij koersschommelingen en setup-bevestigingen.',
      });
    } else if (res === 'denied') {
      toast.error('Pushmeldingen geblokkeerd', {
        description: 'Sta meldingen toe in uw browserinstellingen; in-app meldingen blijven actief.',
      });
    }
  };

  const handleUpdateSettings = async (patch: Partial<AlertSettings>) => {
    const optimistic = { ...settings, ...patch };
    setSettings(optimistic);
    try {
      const res = await fetch('/api/alerts/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { settings: AlertSettings };
        setSettings(data.settings);
      }
    } catch {
      // Keep local optimistic update
    }
  };

  const handleSendTestAlert = async () => {
    try {
      const res = await fetch('/api/alerts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tf: timeframe }),
      });
      if (res.ok) {
        const data = (await res.json()) as { alert: MarketAlert };
        emitAlertsToUser([data.alert]);
      }
    } catch {
      toast.error('Testmelding kon niet worden verzonden.');
    }
  };

  const handleAddRule = (input: Omit<CustomSetupRule, 'id' | 'createdAt' | 'active'>) => {
    const newRule: CustomSetupRule = {
      ...input,
      id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      active: true,
    };
    setRules((prev) => [newRule, ...prev]);
    toast.info(`Bewaking actief: ${newRule.asset} ${newRule.direction} op $${newRule.targetPrice.toFixed(2)}`, {
      description: 'De app vergelijkt continu elke live tick met uw ingestelde drempel.',
    });
  };

  const handlePinFromQuickSignal = (scenario: TradeScenario) => {
    const currentMid = quote?.mid ?? scenario.entry;
    const operator = scenario.entry >= currentMid ? 'ABOVE' : 'BELOW';
    handleAddRule({
      asset: 'XAUUSD',
      direction: scenario.direction,
      operator,
      targetPrice: scenario.entry,
      tolerance: 0.75,
      conditionNote: scenario.activationCondition,
    });
  };

  const handleToggleRule = (id: string) => {
    setRules((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              active: !r.active,
              triggeredAt: !r.active ? undefined : r.triggeredAt,
              triggeredPrice: !r.active ? undefined : r.triggeredPrice,
            }
          : r
      )
    );
  };

  const handleDeleteRule = (id: string) => {
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleRunAiAnalysis = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/analyze/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tf: timeframe }),
      });
      const data = (await res.json()) as { aiNarrative?: AiNarrativeResult; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (data.aiNarrative) {
        setAiNarrative(data.aiNarrative);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI-analyse mislukt.');
    } finally {
      setAiLoading(false);
    }
  };

  const isUp24h = (quote?.change24h ?? 0) >= 0;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <Toaster
        theme="dark"
        position="top-right"
        richColors
        toastOptions={{
          style: {
            background: '#111827',
            border: '1px solid #334155',
            color: '#F8FAFC',
          },
        }}
      />

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#0B0F17]/95 backdrop-blur-sm border-b border-slate-800">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#marktoverzicht"
            className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            Super Signal I7
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a
              href="#marktoverzicht"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Marktoverzicht
            </a>
            <a
              href="#snelle-signalen"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Snelle Signalen
            </a>
            <a
              href="#analyse"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Analyse
            </a>
            <a
              href="#meldingen"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Meldingen
            </a>
          </nav>

          <div className="shrink-0">
            {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' ? (
              <button
                type="button"
                onClick={handleRequestPermission}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Activeer meldingen
              </button>
            ) : (
              <button
                type="button"
                onClick={() => loadSnapshot(timeframe, true)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ververs marktdata
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="marktoverzicht" className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
        {/* Live XAUUSD Telemetry Strip */}
        <section
          aria-label="Live XAUUSD Koersinformatie"
          className="bg-[#111827] border border-slate-800 rounded-xl px-5 py-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex flex-wrap items-baseline gap-4">
              <div>
                <div className="text-xs text-slate-400">
                  XAUUSD · {quote?.source ?? 'Live Spotfeed'}
                </div>
                <div className="mt-0.5 flex items-baseline gap-3">
                  <span className="font-mono tabular-nums text-3xl font-semibold tracking-tight text-slate-50">
                    {quote ? `$${quote.mid.toFixed(2)}` : '—'}
                  </span>
                  {quote && (
                    <span
                      className={`font-mono tabular-nums text-sm font-medium ${
                        isUp24h ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isUp24h ? '+' : ''}
                      {quote.change24h.toFixed(2)} ({isUp24h ? '+' : ''}
                      {quote.change24hPct.toFixed(2)}%)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs">
              <div>
                <div className="text-slate-400">Bid / Ask</div>
                <div className="mt-0.5 font-mono tabular-nums text-slate-200 font-medium">
                  {quote ? `${quote.bid.toFixed(2)} / ${quote.ask.toFixed(2)}` : '—'}
                </div>
              </div>
              <div className="pl-6 border-l border-slate-800">
                <div className="text-slate-400">Dag High / Low</div>
                <div className="mt-0.5 font-mono tabular-nums text-slate-200 font-medium">
                  {quote ? `${quote.dayHigh.toFixed(2)} / ${quote.dayLow.toFixed(2)}` : '—'}
                </div>
              </div>
              <div className="pl-6 border-l border-slate-800">
                <div className="text-slate-400">ATR (14) · Spread</div>
                <div className="mt-0.5 font-mono tabular-nums text-slate-200 font-medium">
                  {snapshot ? `$${snapshot.atr14.toFixed(2)}` : '—'} ·{' '}
                  {quote ? `$${quote.spread.toFixed(2)}` : '—'}
                </div>
              </div>
              <div className="pl-6 border-l border-slate-800">
                <div className="text-slate-400">Structuur · Status</div>
                <div className="mt-0.5 font-medium flex items-center gap-2">
                  <span
                    className={
                      snapshot?.dominantStructure === 'BULLISH'
                        ? 'text-emerald-400'
                        : snapshot?.dominantStructure === 'BEARISH'
                          ? 'text-rose-400'
                          : 'text-amber-400'
                    }
                  >
                    {snapshot?.dominantStructure === 'BULLISH'
                      ? 'Bullish'
                      : snapshot?.dominantStructure === 'BEARISH'
                        ? 'Bearish'
                        : 'Range'}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className={streamConnected ? 'text-emerald-400' : 'text-slate-400'}>
                    {streamConnected ? 'Live stream' : 'Verbinden...'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {feedError && (
            <div className="mt-3 pt-3 border-t border-slate-800 text-xs text-rose-400">
              Marktfeed melding: {feedError}
            </div>
          )}
        </section>

        {/* Primary Workspace: Live Candlestick Chart + Snelle Signalen */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <LiveCandlestickChart
              candles={candles}
              quote={quote}
              snapshot={snapshot}
              timeframe={timeframe}
              onTimeframeChange={setTimeframe}
              loading={loading}
            />
          </div>

          <div className="lg:col-span-4">
            <QuickSignalsPanel
              snapshot={snapshot}
              onPinSetupRule={handlePinFromQuickSignal}
            />
          </div>
        </div>

        {/* 7-Step Genummerde Analyse & Multi-Timeframe Confluence */}
        <AnalysisSection
          snapshot={snapshot}
          aiNarrative={aiNarrative}
          aiLoading={aiLoading}
          aiError={aiError}
          onRunAiAnalysis={handleRunAiAnalysis}
          onSelectTimeframe={setTimeframe}
        />

        {/* Directe Notificaties, Setup-Voorwaarden & Meldingenlog */}
        <AlertsCenter
          quote={quote}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          rules={rules}
          onAddRule={handleAddRule}
          onToggleRule={handleToggleRule}
          onDeleteRule={handleDeleteRule}
          alerts={alerts}
          notificationPermission={notificationPermission}
          onRequestPermission={handleRequestPermission}
          onSendTestAlert={handleSendTestAlert}
          onClearAlerts={() => setAlerts([])}
        />
      </main>
    </div>
  );
}
