import React, { useState } from 'react';
import { Bell, Plus, RefreshCw, Trash2, Volume2, VolumeX } from 'lucide-react';
import type {
  AlertCategory,
  AlertSettings,
  CustomSetupRule,
  LiveQuote,
  MarketAlert,
  SetupConditionOperator,
} from '../types/market';

interface AlertsCenterProps {
  quote: LiveQuote | null;
  settings: AlertSettings;
  onUpdateSettings: (next: Partial<AlertSettings>) => void;
  rules: CustomSetupRule[];
  onAddRule: (rule: Omit<CustomSetupRule, 'id' | 'createdAt' | 'active'>) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  alerts: MarketAlert[];
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestPermission: () => void;
  onSendTestAlert: () => void;
  onClearAlerts: () => void;
}

const THRESHOLD_PRESETS = [2, 3.5, 5, 8, 12];

export const AlertsCenter: React.FC<AlertsCenterProps> = ({
  quote,
  settings,
  onUpdateSettings,
  rules,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  alerts,
  notificationPermission,
  onRequestPermission,
  onSendTestAlert,
  onClearAlerts,
}) => {
  const [direction, setDirection] = useState<'BUY' | 'SELL'>('BUY');
  const [operator, setOperator] = useState<SetupConditionOperator>('ABOVE');
  const [targetPriceInput, setTargetPriceInput] = useState<string>('');
  const [toleranceInput, setToleranceInput] = useState<string>('0.75');
  const [conditionNote, setConditionNote] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<'ALL' | AlertCategory>('ALL');

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackPrice = quote ? quote.mid : 3780;
    const parsedPrice = Number.parseFloat(targetPriceInput || fallbackPrice.toFixed(2));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) return;

    const parsedTol = Number.parseFloat(toleranceInput);
    onAddRule({
      asset: 'XAUUSD',
      direction,
      operator,
      targetPrice: Math.round(parsedPrice * 100) / 100,
      tolerance: Number.isFinite(parsedTol) && parsedTol > 0 ? parsedTol : 0.75,
      conditionNote:
        conditionNote.trim() ||
        (direction === 'BUY'
          ? 'Bevestigde bullish reactie op ingesteld prijsniveau'
          : 'Bevestigde bearish reactie op ingesteld prijsniveau'),
    });
    setTargetPriceInput('');
    setConditionNote('');
  };

  const filteredAlerts =
    filterCategory === 'ALL'
      ? alerts
      : alerts.filter((a) => a.category === filterCategory);

  return (
    <section id="meldingen" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Setup-Voorwaarden & Drempel Configuratie */}
      <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Setup-voorwaarden & Meldingen
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Vergelijkt continu de live XAUUSD koers met uw drempelwaarden
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
              aria-label={settings.soundEnabled ? 'Geluid uitschakelen' : 'Geluid inschakelen'}
              className="p-2 rounded-lg border border-slate-800 bg-[#0B0F17] text-slate-300 hover:text-slate-100 cursor-pointer"
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-amber-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500" />
              )}
            </button>
            <button
              type="button"
              onClick={onSendTestAlert}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B0F17] text-slate-200 hover:border-amber-500/40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Test melding
            </button>
          </div>
        </div>

        {/* Browser Push Status */}
        <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
          <div className="text-xs">
            <div className="font-medium text-slate-200">Desktop & Browser Pushmeldingen</div>
            <div className="text-slate-400 mt-0.5">
              {notificationPermission === 'granted'
                ? 'Actief — u ontvangt direct pushmeldingen buiten dit tabblad.'
                : notificationPermission === 'denied'
                  ? 'Geblokkeerd in browserinstellingen; in-app meldingen blijven actief.'
                  : 'Schakel pushmeldingen in voor directe notificaties op uw scherm.'}
            </div>
          </div>
          {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestPermission}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              Activeer
            </button>
          )}
        </div>

        {/* Custom Setup Rule Form */}
        <form onSubmit={handleCreateRule} className="space-y-3 pt-2 border-t border-slate-800">
          <div className="text-xs font-semibold text-slate-200">
            Nieuwe setup-voorwaarde instellen (XAUUSD)
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Richting</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDirection('BUY')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    direction === 'BUY'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  BUY
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('SELL')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    direction === 'SELL'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  SELL
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Voorwaarde</label>
              <select
                value={operator}
                onChange={(e) => setOperator(e.target.value as SetupConditionOperator)}
                className="w-full px-2.5 py-2 text-xs bg-[#0B0F17] border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
              >
                <option value="ABOVE">Koers stijgt boven (&ge;)</option>
                <option value="BELOW">Koers daalt onder (&le;)</option>
                <option value="ZONE">Binnen prijszone (&plusmn;)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Doelprijs (USD)
              </label>
              <input
                type="number"
                step="0.01"
                value={targetPriceInput}
                onChange={(e) => setTargetPriceInput(e.target.value)}
                placeholder={quote ? quote.mid.toFixed(2) : '3785.00'}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0F17] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {operator === 'ZONE' ? 'Zone-marge ($)' : 'Notitie (optioneel)'}
              </label>
              {operator === 'ZONE' ? (
                <input
                  type="number"
                  step="0.05"
                  value={toleranceInput}
                  onChange={(e) => setToleranceInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0F17] border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                />
              ) : (
                <input
                  type="text"
                  value={conditionNote}
                  onChange={(e) => setConditionNote(e.target.value)}
                  placeholder="Bijv. BOS na sweep"
                  className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              )}
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Setup-voorwaarde activeren
          </button>
        </form>

        {/* Active Setup Rules List */}
        <div className="pt-3 border-t border-slate-800">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-slate-200">
              Actieve bewakingsregels ({rules.filter((r) => r.active).length})
            </span>
            <span className="text-slate-500">Live vergelijking</span>
          </div>

          {rules.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              Nog geen eigen prijsdrempels ingesteld. Klik op &ldquo;Bewaak entry&rdquo; bij Snelle Signalen of voeg hierboven een drempel toe.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-56 overflow-y-auto">
              {rules.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold ${
                          r.direction === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {r.direction}
                      </span>
                      <span className="font-mono tabular-nums text-slate-100 font-medium">
                        {r.operator === 'ABOVE' ? '≥' : r.operator === 'BELOW' ? '≤' : '±'} $
                        {r.targetPrice.toFixed(2)}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className={r.active ? 'text-amber-400' : 'text-emerald-400'}>
                        {r.active
                          ? 'Bewaakt'
                          : `Geactiveerd op $${r.triggeredPrice?.toFixed(2) ?? r.targetPrice.toFixed(2)}`}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {r.conditionNote}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleRule(r.id)}
                      aria-label={r.active ? 'Pauzeer regel' : 'Heractiveer regel'}
                      className="p-1.5 text-slate-400 hover:text-amber-300 rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(r.id)}
                      aria-label="Verwijder regel"
                      className="p-1.5 text-slate-400 hover:text-rose-400 rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Volatility & Automatic Trigger Settings */}
        <div className="pt-3 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">
              Koersschommeling drempel (5 min)
            </span>
            <span className="font-mono tabular-nums text-amber-300 font-semibold">
              ${settings.volatilityThresholdUsd.toFixed(2)}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {THRESHOLD_PRESETS.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => onUpdateSettings({ volatilityThresholdUsd: val })}
                className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors cursor-pointer ${
                  settings.volatilityThresholdUsd === val
                    ? 'bg-amber-500 text-slate-950 border-amber-500 font-semibold'
                    : 'bg-[#0B0F17] text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                ${val}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifyOnVolatility}
                onChange={(e) => onUpdateSettings({ notifyOnVolatility: e.target.checked })}
                className="accent-amber-500"
              />
              Koersschommelingen
            </label>
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifyOnSetupActivation}
                onChange={(e) => onUpdateSettings({ notifyOnSetupActivation: e.target.checked })}
                className="accent-amber-500"
              />
              Actieve setup bevestigd
            </label>
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifyOnLiquiditySweep}
                onChange={(e) => onUpdateSettings({ notifyOnLiquiditySweep: e.target.checked })}
                className="accent-amber-500"
              />
              Liquiditeitssweeps
            </label>
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifyOnLevelHit}
                onChange={(e) => onUpdateSettings({ notifyOnLevelHit: e.target.checked })}
                className="accent-amber-500"
              />
              TP1 / TP2 / TP3 / SL hits
            </label>
          </div>
        </div>
      </div>

      {/* Right: Chronological Notification Feed */}
      <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Live Meldingenlog
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Directe registratie van setup-activaties, sweeps en snelle koersbewegingen
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
              {(
                [
                  { id: 'ALL', label: 'Alles' },
                  { id: 'SETUP_CONFIRMED', label: 'Setups' },
                  { id: 'PRICE_SWING', label: 'Schommeling' },
                  { id: 'LIQUIDITY_SWEEP', label: 'Liquiditeit' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterCategory(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    filterCategory === tab.id
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {alerts.length > 0 && (
              <button
                type="button"
                onClick={onClearAlerts}
                className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Wis log
              </button>
            )}
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm font-medium text-slate-300">
              Nog geen meldingen geactiveerd in deze sessie
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md">
              Zodra XAUUSD een ingestelde drempel bereikt, een setup wordt bevestigd of de koers sterk beweegt, verschijnt de melding hier direct.
            </p>
          </div>
        ) : (
          <div className="mt-3 divide-y divide-slate-800/80 max-h-[540px] overflow-y-auto">
            {filteredAlerts.map((a) => (
              <div key={a.id} className="py-3.5 first:pt-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        a.direction === 'BUY'
                          ? 'text-emerald-400'
                          : a.direction === 'SELL'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {a.title}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap">
                    {new Date(a.timestamp).toLocaleTimeString('nl-NL')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">{a.message}</p>
                {a.details && (
                  <p className="mt-1 text-[11px] text-slate-500">{a.details}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
