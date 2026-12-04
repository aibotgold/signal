import React, { useState } from 'react';
import { BellPlus, Check, Copy } from 'lucide-react';
import type { MarketAnalysisSnapshot, TradeScenario } from '../types/market';

interface QuickSignalsPanelProps {
  snapshot: MarketAnalysisSnapshot | null;
  onPinSetupRule: (scenario: TradeScenario) => void;
}

function buildClipboardText(snapshot: MarketAnalysisSnapshot): string {
  const formatScenario = (sc: TradeScenario, prefix = '') => {
    const header = prefix ? `${prefix} ${sc.direction}` : sc.direction;
    return [
      header,
      `Entry: ${sc.entry.toFixed(2)}`,
      `SL: ${sc.sl.toFixed(2)}`,
      `TP1: ${sc.tp1.toFixed(2)}`,
      `TP2: ${sc.tp2.toFixed(2)}`,
      `TP3: ${sc.tp3.toFixed(2)}`,
      `Activatie/bevestiging: ${sc.activationCondition}`,
    ].join('\n');
  };

  if (snapshot.bias === 'WAIT') {
    return [
      'SNELLE SIGNALEN',
      '',
      'NO TRADE / WAIT',
      `Reden: ${snapshot.waitReason ?? 'Onvoldoende bevestiging uit structuur en prijsactie.'}`,
      '',
      formatScenario(snapshot.buyScenario, 'VOORWAARDELIJKE'),
      '',
      formatScenario(snapshot.sellScenario, 'VOORWAARDELIJKE'),
    ].join('\n');
  }

  return [
    'SNELLE SIGNALEN',
    '',
    formatScenario(snapshot.primaryScenario),
    '',
    formatScenario(snapshot.secondaryScenario),
  ].join('\n');
}

const ScenarioBlock: React.FC<{
  scenario: TradeScenario;
  conditionalPrefix: boolean;
  onPin: (sc: TradeScenario) => void;
}> = ({ scenario, conditionalPrefix, onPin }) => {
  const isBuy = scenario.direction === 'BUY';
  const isActive = scenario.status === 'ACTIEF';
  const heading = conditionalPrefix
    ? `VOORWAARDELIJKE ${scenario.direction}`
    : scenario.direction;

  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`text-sm font-semibold tracking-tight ${
              isBuy ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {heading}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span
            className={`text-xs font-medium ${
              isActive ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            {isActive ? 'Actief signaal' : 'Voorwaardelijk'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onPin(scenario)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-amber-300 bg-[#0B0F17] border border-slate-800 hover:border-amber-500/40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BellPlus className="w-3.5 h-3.5" />
          Bewaak entry
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
          <dt className="text-slate-400">Entry</dt>
          <dd className="font-mono tabular-nums font-semibold text-amber-300">
            ${scenario.entry.toFixed(2)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
          <dt className="text-slate-400">Stop Loss (SL)</dt>
          <dd className="font-mono tabular-nums font-semibold text-rose-400">
            ${scenario.sl.toFixed(2)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
          <dt className="text-slate-400">TP1 · {scenario.rrTp1.toFixed(1)}R</dt>
          <dd className="font-mono tabular-nums font-medium text-emerald-400">
            ${scenario.tp1.toFixed(2)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
          <dt className="text-slate-400">TP2 · {scenario.rrTp2.toFixed(1)}R</dt>
          <dd className="font-mono tabular-nums font-medium text-emerald-400">
            ${scenario.tp2.toFixed(2)}
          </dd>
        </div>
        <div className="col-span-2 flex items-center justify-between py-1 border-b border-slate-800/70">
          <dt className="text-slate-400">TP3 · {scenario.rrTp3.toFixed(1)}R</dt>
          <dd className="font-mono tabular-nums font-medium text-emerald-400">
            ${scenario.tp3.toFixed(2)}
          </dd>
        </div>
      </dl>

      <div className="mt-2.5 text-xs leading-relaxed text-slate-300">
        <span className="text-slate-400 font-medium">Activatie/bevestiging: </span>
        <span>{scenario.activationCondition}</span>
      </div>
    </div>
  );
};

export const QuickSignalsPanel: React.FC<QuickSignalsPanelProps> = ({
  snapshot,
  onPinSetupRule,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(buildClipboardText(snapshot));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!snapshot) {
    return (
      <aside className="bg-[#111827] border border-slate-800 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-100">Snelle Signalen</h2>
        <p className="mt-2 text-xs text-slate-400">Live XAUUSD niveaus worden berekend...</p>
      </aside>
    );
  }

  return (
    <aside
      id="snelle-signalen"
      aria-label="Snelle Signalen"
      className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-100">
              SNELLE SIGNALEN
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              XAUUSD · {snapshot.timeframe.toUpperCase()} · Directe samenvatting
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0F17] border border-slate-800 hover:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Gekopieerd' : 'Kopieer'}
          </button>
        </div>

        {/* Strict Ordering per PDF §9 & §10 */}
        <div className="mt-4 divide-y divide-slate-800">
          {snapshot.bias === 'WAIT' ? (
            <>
              <div className="pb-4">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-sm font-semibold text-amber-400">
                    NO TRADE / WAIT
                  </span>
                  <span className="text-xs text-slate-400">Geen bevestigde richting</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  <span className="text-slate-400 font-medium">Reden: </span>
                  {snapshot.waitReason}
                </p>
              </div>
              <ScenarioBlock
                scenario={snapshot.buyScenario}
                conditionalPrefix={true}
                onPin={onPinSetupRule}
              />
              <ScenarioBlock
                scenario={snapshot.sellScenario}
                conditionalPrefix={true}
                onPin={onPinSetupRule}
              />
            </>
          ) : (
            <>
              <ScenarioBlock
                scenario={snapshot.primaryScenario}
                conditionalPrefix={false}
                onPin={onPinSetupRule}
              />
              <ScenarioBlock
                scenario={snapshot.secondaryScenario}
                conditionalPrefix={true}
                onPin={onPinSetupRule}
              />
            </>
          )}
        </div>
      </div>

      <p className="mt-4 pt-3 border-t border-slate-800 text-[11px] leading-relaxed text-slate-500">
        Geen winstgaranties. Een technisch scenario kan ongeldig worden en XAUUSD kan snel bewegen.
      </p>
    </aside>
  );
};
