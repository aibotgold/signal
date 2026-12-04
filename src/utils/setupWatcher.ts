import type { CustomSetupRule, LiveQuote, MarketAlert, Timeframe } from '../types/market';

export interface SetupEvaluationResult {
  updatedRules: CustomSetupRule[];
  triggeredAlerts: MarketAlert[];
}

export function isRuleConditionMet(rule: CustomSetupRule, livePrice: number): boolean {
  if (!rule.active) return false;

  if (rule.operator === 'ABOVE') {
    return livePrice >= rule.targetPrice;
  }
  if (rule.operator === 'BELOW') {
    return livePrice <= rule.targetPrice;
  }
  // ZONE: within +/- tolerance around targetPrice
  return Math.abs(livePrice - rule.targetPrice) <= Math.max(0.1, rule.tolerance);
}

export function evaluateCustomSetupRules(
  rules: CustomSetupRule[],
  quote: LiveQuote,
  timeframe: Timeframe
): SetupEvaluationResult {
  const now = Date.now();
  const livePrice = quote.mid;
  const triggeredAlerts: MarketAlert[] = [];

  const updatedRules = rules.map((rule) => {
    if (!rule.active) return rule;
    if (!isRuleConditionMet(rule, livePrice)) return rule;

    const formattedPrice = `$${livePrice.toFixed(2)}`;
    const operatorText =
      rule.operator === 'ABOVE'
        ? `stijging boven $${rule.targetPrice.toFixed(2)}`
        : rule.operator === 'BELOW'
          ? `daling onder $${rule.targetPrice.toFixed(2)}`
          : `zone $${(rule.targetPrice - rule.tolerance).toFixed(2)}–$${(rule.targetPrice + rule.tolerance).toFixed(2)}`;

    triggeredAlerts.push({
      id: `rule-${rule.id}-${now}`,
      timestamp: now,
      category: 'SETUP_CONFIRMED',
      severity: 'HIGH',
      direction: rule.direction,
      title: `Setup geactiveerd: ${rule.asset} op ${formattedPrice}`,
      message: `${rule.direction}-voorwaarde bereikt (${operatorText}). ${rule.conditionNote || ''}`.trim(),
      price: livePrice,
      timeframe,
      details: `Doelprijs: $${rule.targetPrice.toFixed(2)} · Actuele Bid/Ask: $${quote.bid.toFixed(2)} / $${quote.ask.toFixed(2)}`,
    });

    return {
      ...rule,
      active: false,
      triggeredAt: now,
      triggeredPrice: livePrice,
    };
  });

  return { updatedRules, triggeredAlerts };
}
