import React from 'react';
import { Sparkles } from 'lucide-react';
import type { AiNarrativeResult, MarketAnalysisSnapshot, Timeframe } from '../types/market';

interface AnalysisSectionProps {
  snapshot: MarketAnalysisSnapshot | null;
  aiNarrative: AiNarrativeResult | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAiAnalysis: () => void;
  onSelectTimeframe: (tf: Timeframe) => void;
}

export const AnalysisSection: React.FC<AnalysisSectionProps> = ({
  snapshot,
  aiNarrative,
  aiLoading,
  aiError,
  onRunAiAnalysis,
  onSelectTimeframe,
}) => {
  if (!snapshot) {
    return (
      <section className="bg-[#111827] border border-slate-800 rounded-xl p-6">
        <p className="text-sm text-slate-400">Live structuuranalyse wordt opgebouwd...</p>
      </section>
    );
  }

  const displaySteps =
    aiNarrative && aiNarrative.numberedAnalysis.length > 0
      ? aiNarrative.numberedAnalysis.map((item) => ({
          step: item.step,
          title: item.title,
          text: item.detail,
        }))
      : snapshot.numberedSteps.map((s) => ({
          step: s.step,
          title: s.title,
          text: s.summary,
        }));

  return (
    <div id="analyse" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* 7-Step Numbered Analysis */}
      <section className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Genummerde Marktanalyse
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              XAUUSD · {snapshot.timeframe.toUpperCase()} · Live berekend op actuele candles
            </p>
          </div>
          <button
            type="button"
            onClick={onRunAiAnalysis}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'AI analyseert...' : 'Verdiep met AI-rapport'}
          </button>
        </div>

        {aiError && (
          <div className="mt-4 p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300">
            {aiError}
          </div>
        )}

        {aiNarrative && (
          <div className="mt-4 p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/5">
            <div className="text-xs font-semibold text-amber-300 mb-1">
              AI-synthese · {new Date(aiNarrative.generatedAt).toLocaleTimeString('nl-NL')}
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              {aiNarrative.executiveSummary}
            </p>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              <span className="text-slate-400 font-medium">Bevestigingsoordeel: </span>
              {aiNarrative.confirmationVerdict}
            </p>
          </div>
        )}

        <ol className="mt-4 divide-y divide-slate-800/80">
          {displaySteps.map((st) => (
            <li key={st.step} className="py-3 first:pt-0 last:pb-0">
              <div className="text-xs font-semibold text-slate-200">
                {String(st.step).padStart(2, '0')}. {st.title}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{st.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Multi-Timeframe Confluence & Liquidity Zones */}
      <section className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col gap-5">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Multi-Timeframe Confluence
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Klik op een tijdframe om direct naar die grafiek te schakelen
          </p>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-left">
                  <th className="py-2 font-medium">TF</th>
                  <th className="py-2 font-medium">Structuur</th>
                  <th className="py-2 font-medium">Laatste Breuk</th>
                  <th className="py-2 font-medium text-right">Sleutelzone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {snapshot.timeframeConfluence.map((row) => {
                  const isCurrent = row.timeframe === snapshot.timeframe;
                  return (
                    <tr
                      key={row.timeframe}
                      onClick={() => onSelectTimeframe(row.timeframe)}
                      className={`cursor-pointer transition-colors hover:bg-slate-800/40 ${
                        isCurrent ? 'bg-slate-800/50' : ''
                      }`}
                    >
                      <td className="py-2.5 font-mono font-semibold text-slate-200">
                        {row.timeframe.toUpperCase()}
                      </td>
                      <td
                        className={`py-2.5 font-medium ${
                          row.structure === 'BULLISH'
                            ? 'text-emerald-400'
                            : row.structure === 'BEARISH'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {row.structure === 'BULLISH'
                          ? 'Bullish'
                          : row.structure === 'BEARISH'
                            ? 'Bearish'
                            : 'Range'}
                      </td>
                      <td className="py-2.5 font-mono tabular-nums text-slate-300">
                        {row.lastBreak}
                      </td>
                      <td className="py-2.5 font-mono tabular-nums text-right text-slate-200">
                        ${row.keyLevel.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Active Liquidity & Reaction Zones */}
        <div className="pt-4 border-t border-slate-800">
          <h3 className="text-sm font-semibold text-slate-100">
            Liquiditeit & Reactiezones ({snapshot.timeframe.toUpperCase()})
          </h3>
          <div className="mt-2.5 divide-y divide-slate-800/70 text-xs">
            {snapshot.liquidityZones.map((lz) => (
              <div key={lz.id} className="py-2 flex items-center justify-between gap-3">
                <span className="text-slate-300">{lz.label}</span>
                <span
                  className={`font-medium whitespace-nowrap ${
                    lz.reactionConfirmed
                      ? 'text-amber-400'
                      : lz.swept
                        ? 'text-slate-300'
                        : 'text-slate-500'
                  }`}
                >
                  {lz.reactionConfirmed
                    ? 'Sweep + reactie'
                    : lz.swept
                      ? 'Opgehaald'
                      : 'Open pool'}
                </span>
              </div>
            ))}
            {snapshot.reactionZones.slice(0, 4).map((rz) => (
              <div key={rz.id} className="py-2 flex items-center justify-between gap-3">
                <span
                  className={
                    rz.kind === 'SUPPORT_DEMAND' ? 'text-emerald-300' : 'text-rose-300'
                  }
                >
                  {rz.label}
                </span>
                <span className="text-slate-400 whitespace-nowrap">{rz.strength}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
