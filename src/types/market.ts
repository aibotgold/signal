export type Timeframe = '5m' | '15m' | '1h' | '4h' | '1d';

export interface Candle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LiveQuote {
  symbol: 'XAUUSD';
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  timestamp: number;
  source: string;
  change24h: number;
  change24hPct: number;
  dayHigh: number;
  dayLow: number;
  prevClose: number;
}

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  type: 'HIGH' | 'LOW';
  label: 'HH' | 'HL' | 'LH' | 'LL';
}

export interface StructureBreak {
  index: number;
  time: number;
  level: number;
  direction: 'BULLISH' | 'BEARISH';
  kind: 'BOS' | 'CHOCH';
}

export interface LiquidityZone {
  id: string;
  side: 'BUY_SIDE' | 'SELL_SIDE';
  top: number;
  bottom: number;
  label: string;
  swept: boolean;
  sweptAt?: number;
  reactionConfirmed: boolean;
}

export interface ReactionZone {
  id: string;
  kind: 'SUPPORT_DEMAND' | 'RESISTANCE_SUPPLY';
  top: number;
  bottom: number;
  strength: string;
  label: string;
}

export interface TradeScenario {
  direction: 'BUY' | 'SELL';
  status: 'ACTIEF' | 'VOORWAARDELIJK';
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  activationCondition: string;
  rrTp1: number;
  rrTp2: number;
  rrTp3: number;
  invalidationReason: string;
}

export type SignalBias = 'BUY' | 'SELL' | 'WAIT';

export interface TimeframeConfluenceItem {
  timeframe: Timeframe;
  structure: 'BULLISH' | 'BEARISH' | 'RANGING';
  lastBreak: string;
  keyLevel: number;
  bias: SignalBias;
}

export interface NumberedAnalysisStep {
  step: number;
  title: string;
  summary: string;
}

export interface AiNarrativeResult {
  generatedAt: number;
  model: string;
  executiveSummary: string;
  numberedAnalysis: {
    step: number;
    title: string;
    detail: string;
  }[];
  confirmationVerdict: string;
}

export interface MarketAnalysisSnapshot {
  timeframe: Timeframe;
  generatedAt: number;
  spotPrice: number;
  dominantStructure: 'BULLISH' | 'BEARISH' | 'RANGING';
  atr14: number;
  bias: SignalBias;
  waitReason?: string;
  primaryScenario: TradeScenario;
  secondaryScenario: TradeScenario;
  buyScenario: TradeScenario;
  sellScenario: TradeScenario;
  swingPoints: SwingPoint[];
  structureBreaks: StructureBreak[];
  liquidityZones: LiquidityZone[];
  reactionZones: ReactionZone[];
  numberedSteps: NumberedAnalysisStep[];
  timeframeConfluence: TimeframeConfluenceItem[];
  aiNarrative?: AiNarrativeResult | null;
}

export type AlertCategory =
  | 'PRICE_SWING'
  | 'SETUP_CONFIRMED'
  | 'LIQUIDITY_SWEEP'
  | 'LEVEL_HIT';

export interface MarketAlert {
  id: string;
  timestamp: number;
  category: AlertCategory;
  severity: 'HIGH' | 'MEDIUM';
  direction?: 'BUY' | 'SELL';
  title: string;
  message: string;
  price: number;
  timeframe?: Timeframe;
  details?: string;
}

export interface AlertSettings {
  volatilityThresholdUsd: number;
  notifyOnVolatility: boolean;
  notifyOnSetupActivation: boolean;
  notifyOnLiquiditySweep: boolean;
  notifyOnLevelHit: boolean;
  soundEnabled: boolean;
}

export type SetupConditionOperator = 'ABOVE' | 'BELOW' | 'ZONE';

export interface CustomSetupRule {
  id: string;
  asset: string;
  direction: 'BUY' | 'SELL';
  operator: SetupConditionOperator;
  targetPrice: number;
  tolerance: number;
  conditionNote: string;
  active: boolean;
  createdAt: number;
  triggeredAt?: number;
  triggeredPrice?: number;
}

