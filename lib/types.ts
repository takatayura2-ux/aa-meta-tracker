export type DamageType = "Physical" | "Magic" | "True";

export type PlacementType = "Ground" | "Hill" | "Hybrid";

export type UnitRole = "DPS" | "Support" | "Boss Killer" | "Wave Skipper";

export type UpdateVersion =
  | "Update 20"
  | "Update 20.4"
  | "Update 21"
  | "Update 21.5"
  | "Update 22+";

export type TraitName =
  | "None"
  | "Unique"
  | "Divine"
  | "Golden"
  | "Reaper"
  | "Celestial";

export type VerificationStatus = "verified_video" | "wiki_only" | "conflict";

export type UniqueRecommendation = "must_unique" | "situational" | "do_not_unique";

export type DotType = "None" | "Bleed" | "Burn" | "Poison" | "BlackFlames";

export type ElementType =
  | "Dark"
  | "Storm"
  | "Fire"
  | "Aqua"
  | "Ice"
  | "Nature"
  | "Light"
  | "Physical";

export interface VideoProof {
  videoId: string;
  title: string;
  channel: string;
  timestamp: string; // "MM:SS"
  timestampSeconds: number;
  url: string;
  claim: string;
  conditions: string; // e.g. "Max upgrade, no buffs, no trait, lvl 100"
  publishedAt: string; // ISO date
  confidence: number; // 0.0 - 1.0
}

export interface DotConfig {
  type: DotType;
  /** Total DoT damage per hit as a multiplier of direct hit damage (e.g., 5.0 = 500% of base hit) */
  multiplier: number;
  /** Duration over which this single application deals its damage, in seconds */
  durationSec: number;
  /** Whether multiple hits stack DoT independently (true) or refresh a single active instance (false) */
  stacks: boolean;
  /** Optional cap on simultaneous stacks (null = uncapped within durationSec) */
  maxStacks: number | null;
}

export interface UnitRecord {
  id: string;
  name: string;
  alias: string;
  rarity: "Mythic" | "Secret" | "Vanguard" | "Exclusive";
  update: UpdateVersion;
  damageType: DamageType;
  element: ElementType;
  placementType: PlacementType;
  hitsSoaring: boolean;
  roles: UnitRole[];
  tags: string[]; // e.g. ["Summon", "Bleed", "Aqua", "Buffer"]
  isSummon: boolean;
  /** Raw max-upgrade stats WITHOUT traits, relics, or buffs */
  baseDamage: number;
  baseSpa: number;
  baseRange: number;
  placementLimit: number;
  upgradeCost: number;
  /** Base crit chance (0.0 - 1.0) and crit damage multiplier (e.g. 1.5) */
  baseCritChance: number;
  critMultiplier: number;
  /** If true, SPA does NOT scale with Unique or SPA traits */
  fixedSpa: boolean;
  /** Optional ramp-up seconds to reach full passive damage (e.g. stack building) */
  rampUpSec: number;
  /** Multiplier bonus achieved at full ramp (e.g. 1.35 = +35% DMG at full stacks) */
  rampMaxMultiplier: number;
  /** Optional extra passive damage multiplier that ONLY applies on Unique (hidden scaling) */
  uniqueHiddenDmgBonus: number;
  dot: DotConfig;
  passiveSummary: string;
  hiddenMechanics: string[];
  weaknesses: string[];
  uniqueVerdict: {
    recommendation: UniqueRecommendation;
    reason: string;
  };
  verification: {
    status: VerificationStatus;
    videoCount: number;
    lastVerifiedAt: string;
    conflictNote?: string;
  };
  proofs: VideoProof[];
}

export type PartyMode = "solo" | "duo" | "party6";

export interface PartyBuffs {
  commander: boolean; // +100% Phys
  elfy: boolean; // +100% Magic
  griffith: boolean; // +100% All
  idol: boolean; // +15% All DMG, +10% Range, -20% Cost
  switchblade: boolean; // +25% Phys debuff (multiplicative vulnerability)
  chuuniCount: number; // 0..6 (+50% Magic per copy, cap +300%)
  zombieCount: number; // 0..8 (+25% Summons per copy, cap +200%)
  waterGoddess: boolean; // +50% Aqua
  bloodcry: boolean; // x5 Bleed
  nezuko: boolean; // Copies 100% Bleed into Burn
  marco: boolean; // +300% Burn (x4 Burn)
  hakari: boolean; // +50% Crit Chance
  pucci: boolean; // -50% SPA window
}

export interface PartySlotConfig {
  mode: PartyMode;
  primaryTrait: TraitName;
  secondaryTrait: TraitName;
  /** Number of accounts running primaryTrait (e.g. 1 Unique + 5 None in party6) */
  primaryAccounts: number;
  /** Total accounts in party (1, 2, or 6) */
  totalAccounts: number;
}

export interface SingleAccountDpsResult {
  trait: TraitName;
  effectiveDamagePerHit: number;
  effectiveSpa: number;
  effectiveRange: number;
  effectivePlacement: number;
  effectiveCostPerUnit: number;
  effectiveCritChance: number;
  critExpectedMultiplier: number;
  directDpsPerUnit: number;
  realDotDps15sPerUnit: number;
  peakDotDps60sPerUnit: number;
  /** Total for 1 account (multiplied by effectivePlacement) */
  realDps15s: number;
  peakDps60s: number;
  /** Ratio showing how much peak 60s DPS inflates over real 15s wave DPS */
  dotTrapRatio: number;
  appliedBuffSummary: string[];
}

export interface PartySlotCalculation {
  unitId: string;
  mode: PartyMode;
  totalAccounts: number;
  primaryAccounts: number;
  secondaryAccounts: number;
  primaryAccountResult: SingleAccountDpsResult;
  secondaryAccountResult: SingleAccountDpsResult | null;
  totalPlacements: number;
  totalUpgradeCost: number;
  /** Combined 1-slot DPS across all accounts in first 15s / waves */
  totalRealDps15s: number;
  /** Combined 1-slot Peak DPS across all accounts on standing boss (60s+) */
  totalPeakDps60s: number;
  /** Efficiency per $10k spent */
  dpsPer10kYen: number;
}

export interface ValueSnapshot {
  date: string; // YYYY-MM-DD
  value: number;
  demand: number; // 1-10
}

export interface TradeUnitFactors {
  /** Rarity & acquisition score (0-25): pity, macro-ability, leaderboard/limited */
  rarityScore: number;
  rarityNote: string;
  /** Event lifecycle score (0-25): long active banner dilutes; closing soon boosts */
  eventLifecycleScore: number;
  eventLifecycleNote: string;
  /** Patch/trailer synergy score (0-25): e.g. new Storm unit boosts Enel */
  synergyScore: number;
  synergyNote: string;
}

export interface UnitValueHistory {
  unitId: string;
  unitName: string;
  tier: "S+" | "S" | "A+" | "A" | "B" | "C";
  obtainMethod: string;
  isLimited: boolean;
  isMacroable: boolean;
  hasPity: boolean;
  factors: TradeUnitFactors;
  history: ValueSnapshot[];
}

export interface GrowthIndexBreakdown {
  totalScore: number; // 0-100
  label: "Высокий потенциал" | "Умеренный рост" | "Стабильный" | "Риск размытия";
  rarityScore: number; // 0-25
  eventLifecycleScore: number; // 0-25
  synergyScore: number; // 0-25
  trendScore: number; // 0-25 (computed from history)
  trendNote: string;
  change14dPct: number;
  change30dPct: number;
  currentValue: number;
  currentDemand: number;
}

export interface ProcessedVideo {
  videoId: string;
  title: string;
  channel: string;
  channelId: string;
  url: string;
  publishedAt: string;
  processedAt: string;
  status: "applied" | "no_changes" | "blocked" | "conflict";
  unitsTouched: string[];
  summary: string;
  changes: string[];
}

export interface AlertRecord {
  id: string;
  createdAt: string;
  severity: "info" | "warning" | "blocked" | "conflict";
  category: "guardrail" | "conflict" | "value_spike" | "patch_update";
  unitId?: string;
  unitName?: string;
  sourceUrl?: string;
  title: string;
  details: string;
  reasoning?: string;
  resolved: boolean;
}
