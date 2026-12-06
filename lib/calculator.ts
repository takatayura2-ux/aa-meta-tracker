import type {
  PartyBuffs,
  PartyMode,
  PartySlotCalculation,
  PartySlotConfig,
  SingleAccountDpsResult,
  TraitName,
  UnitRecord,
} from "./types";

export interface TraitModifier {
  name: TraitName;
  label: string;
  dmgMult: number;
  spaMult: number;
  rangeMult: number;
  costMult: number;
  /** null = preserves unit's base placementLimit N */
  placementCap: number | null;
  critBonus: number;
  dotBonusMult: number;
  summary: string;
}

export const TRAIT_MODIFIERS: Record<TraitName, TraitModifier> = {
  None: {
    name: "None",
    label: "Без трейта",
    dmgMult: 1.0,
    spaMult: 1.0,
    rangeMult: 1.0,
    costMult: 1.0,
    placementCap: null,
    critBonus: 0,
    dotBonusMult: 1.0,
    summary: "1x DMG, 1x SPA, базовый лимит N",
  },
  Unique: {
    name: "Unique",
    label: "Unique",
    dmgMult: 4.0,
    spaMult: 0.9,
    rangeMult: 1.1,
    costMult: 1.0,
    placementCap: 1,
    critBonus: 0,
    dotBonusMult: 1.0,
    summary: "4x DMG, 0.9x SPA (если не fixedSpa), +10% Range, лимит = 1",
  },
  Divine: {
    name: "Divine",
    label: "Divine",
    dmgMult: 1.2,
    spaMult: 0.9,
    rangeMult: 1.1,
    costMult: 1.0,
    placementCap: null,
    critBonus: 0.1,
    dotBonusMult: 1.0,
    summary: "+20% DMG, -10% SPA, +10% Range, +10% Crit, базовый лимит N",
  },
  Golden: {
    name: "Golden",
    label: "Golden",
    dmgMult: 1.3,
    spaMult: 1.0,
    rangeMult: 1.0,
    costMult: 0.85,
    placementCap: null,
    critBonus: 0,
    dotBonusMult: 1.0,
    summary: "+30% DMG, -15% стоимость апа, базовый лимит N",
  },
  Reaper: {
    name: "Reaper",
    label: "Reaper",
    dmgMult: 1.2,
    spaMult: 0.9,
    rangeMult: 1.0,
    costMult: 1.0,
    placementCap: null,
    critBonus: 0,
    dotBonusMult: 1.2,
    summary: "+20% DMG, -10% SPA, +20% DoT, базовый лимит N",
  },
  Celestial: {
    name: "Celestial",
    label: "Celestial",
    dmgMult: 1.2,
    spaMult: 0.85,
    rangeMult: 1.1,
    costMult: 1.0,
    placementCap: null,
    critBonus: 0,
    dotBonusMult: 1.0,
    summary: "+20% DMG, -15% SPA, +10% Range, базовый лимит N",
  },
};

export const BUFF_CAPS = {
  COMMANDER_PHYS: 1.0, // +100% Phys
  ELFY_MAGIC: 1.0, // +100% Magic
  GRIFFITH_ALL: 1.0, // +100% All
  IDOL_ALL_DMG: 0.15, // +15% All DMG
  IDOL_RANGE_MULT: 1.1, // +10% Range
  IDOL_COST_MULT: 0.8, // -20% upgrade cost
  SWITCHBLADE_PHYS_DEBUFF: 1.25, // +25% Phys vulnerability
  CHUUNI_PER_COPY: 0.5, // +50% Magic per copy
  CHUUNI_MAX_COPIES: 6, // cap +300% Magic
  ZOMBIE_PER_COPY: 0.25, // +25% Summons per copy
  ZOMBIE_MAX_COPIES: 8, // cap +200% Summons
  WATER_GODDESS_AQUA: 0.5, // +50% Aqua
  BLOODCRY_BLEED_MULT: 5.0, // x5 Bleed
  MARCO_BURN_MULT: 4.0, // +300% Burn => 4x
  HAKARI_CRIT_BONUS: 0.5, // +50% Crit Chance
  PUCCI_SPA_MULT: 0.5, // -50% SPA window
} as const;

export const REAL_WINDOW_SEC = 15;
export const PEAK_WINDOW_SEC = 60;

export const DEFAULT_PARTY_BUFFS: PartyBuffs = {
  commander: false,
  elfy: false,
  griffith: false,
  idol: false,
  switchblade: false,
  chuuniCount: 0,
  zombieCount: 0,
  waterGoddess: false,
  bloodcry: false,
  nezuko: false,
  marco: false,
  hakari: false,
  pucci: false,
};

export const FULL_PARTY_PRESET_BUFFS: PartyBuffs = {
  commander: true,
  elfy: true,
  griffith: true,
  idol: true,
  switchblade: true,
  chuuniCount: 6,
  zombieCount: 8,
  waterGoddess: true,
  bloodcry: true,
  nezuko: true,
  marco: true,
  hakari: true,
  pucci: false,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Average ramp-up multiplier across [0, windowSec].
 * Linearly ramps from 1.0 at t=0 to rampMaxMultiplier at t=rampUpSec.
 */
function computeAverageRampMultiplier(
  rampUpSec: number,
  rampMaxMultiplier: number,
  windowSec: number
): number {
  if (rampUpSec <= 0 || rampMaxMultiplier <= 1) {
    return 1.0;
  }
  const delta = rampMaxMultiplier - 1.0;
  if (rampUpSec >= windowSec) {
    return 1.0 + delta * (windowSec / (2 * rampUpSec));
  }
  const rampingIntegral = rampUpSec * 0.5;
  const fullIntegral = windowSec - rampUpSec;
  return 1.0 + delta * ((rampingIntegral + fullIntegral) / windowSec);
}

/**
 * Computes exact DoT damage delivered within [0, windowSec] from discrete hits at t_k = k * spa.
 */
function computeRealDotDpsInWindow(
  dotTotalPerHit: number,
  durationSec: number,
  spa: number,
  stacks: boolean,
  maxStacks: number | null,
  windowSec: number
): number {
  if (dotTotalPerHit <= 0 || durationSec <= 0 || spa <= 0) {
    return 0;
  }

  const hitTimes: number[] = [];
  for (let t = 0; t < windowSec - 1e-9; t += spa) {
    hitTimes.push(t);
  }
  if (hitTimes.length === 0) {
    return 0;
  }

  const dpsPerStack = dotTotalPerHit / durationSec;

  if (stacks && maxStacks === null) {
    let totalDamage = 0;
    for (const tHit of hitTimes) {
      const remaining = Math.min(durationSec, windowSec - tHit);
      totalDamage += dpsPerStack * remaining;
    }
    return totalDamage / windowSec;
  }

  // Exact event-based integration for capped stacks or refreshing (maxStacks = 1) DoT
  const cap = stacks ? (maxStacks ?? Infinity) : 1;
  const events: Array<{ time: number; delta: number }> = [];
  for (const tHit of hitTimes) {
    events.push({ time: tHit, delta: 1 });
    events.push({ time: Math.min(windowSec, tHit + durationSec), delta: -1 });
  }
  events.sort((a, b) => a.time - b.time || b.delta - a.delta);

  let active = 0;
  let prevTime = 0;
  let totalDamage = 0;

  for (const ev of events) {
    const dt = ev.time - prevTime;
    if (dt > 0 && active > 0) {
      totalDamage += Math.min(active, cap) * dpsPerStack * dt;
    }
    active += ev.delta;
    prevTime = ev.time;
  }

  if (windowSec > prevTime && active > 0) {
    totalDamage += Math.min(active, cap) * dpsPerStack * (windowSec - prevTime);
  }

  return totalDamage / windowSec;
}

/**
 * Steady-state Peak DoT DPS on a standing boss (60+ seconds).
 */
function computePeakDotDpsSteadyState(
  dotTotalPerHit: number,
  durationSec: number,
  spa: number,
  stacks: boolean,
  maxStacks: number | null
): number {
  if (dotTotalPerHit <= 0 || durationSec <= 0 || spa <= 0) {
    return 0;
  }

  const dpsPerStack = dotTotalPerHit / durationSec;

  if (!stacks) {
    const uptime = Math.min(1, durationSec / spa);
    return dpsPerStack * uptime;
  }

  const naturalStacks = durationSec / spa;
  const effectiveStacks =
    maxStacks !== null ? Math.min(naturalStacks, maxStacks) : naturalStacks;
  return dpsPerStack * effectiveStacks;
}

/**
 * Pure deterministic calculation for 1 account running a unit with a given trait and party buffs.
 */
export function calculateSingleAccountDps(
  unit: UnitRecord,
  traitName: TraitName,
  buffs: PartyBuffs
): SingleAccountDpsResult {
  const trait = TRAIT_MODIFIERS[traitName];
  const appliedBuffSummary: string[] = [];

  // 1. Placement cap
  const effectivePlacement =
    trait.placementCap !== null ? trait.placementCap : unit.placementLimit;

  // 2. SPA (fixedSpa units NEVER get SPA reduced by Unique or SPA traits)
  let spaMult = unit.fixedSpa ? 1.0 : trait.spaMult;
  if (buffs.pucci) {
    if (unit.fixedSpa) {
      appliedBuffSummary.push("Pucci проигнорирован (fixedSpa)");
    } else {
      spaMult *= BUFF_CAPS.PUCCI_SPA_MULT;
      appliedBuffSummary.push("Pucci (-50% SPA)");
    }
  }
  const effectiveSpa = Math.max(0.1, unit.baseSpa * spaMult);

  // 3. Range
  let rangeMult = trait.rangeMult;
  if (buffs.idol) {
    rangeMult *= BUFF_CAPS.IDOL_RANGE_MULT;
  }
  const effectiveRange = unit.baseRange * rangeMult;

  // 4. Cost
  let costMult = trait.costMult;
  if (buffs.idol) {
    costMult *= BUFF_CAPS.IDOL_COST_MULT;
  }
  const effectiveCostPerUnit = Math.round(unit.upgradeCost * costMult);

  // 5. Additive DMG% buffs with strict in-game caps
  let additiveDmgBonus = 0;

  if (buffs.griffith) {
    additiveDmgBonus += BUFF_CAPS.GRIFFITH_ALL;
    appliedBuffSummary.push("Griffith (+100% All)");
  }
  if (buffs.idol) {
    additiveDmgBonus += BUFF_CAPS.IDOL_ALL_DMG;
    appliedBuffSummary.push("Idol (+15% DMG, -20% Cost)");
  }
  if (buffs.commander && unit.damageType === "Physical") {
    additiveDmgBonus += BUFF_CAPS.COMMANDER_PHYS;
    appliedBuffSummary.push("Commander (+100% Phys)");
  }
  if (buffs.elfy && unit.damageType === "Magic") {
    additiveDmgBonus += BUFF_CAPS.ELFY_MAGIC;
    appliedBuffSummary.push("Elfy (+100% Magic)");
  }

  const clampedChuuni = clamp(
    Math.floor(buffs.chuuniCount),
    0,
    BUFF_CAPS.CHUUNI_MAX_COPIES
  );
  if (clampedChuuni > 0 && unit.damageType === "Magic") {
    const chuuniBonus = clampedChuuni * BUFF_CAPS.CHUUNI_PER_COPY;
    additiveDmgBonus += chuuniBonus;
    appliedBuffSummary.push(
      `${clampedChuuni}x Chuuni (+${Math.round(chuuniBonus * 100)}% Magic)`
    );
  }

  const clampedZombie = clamp(
    Math.floor(buffs.zombieCount),
    0,
    BUFF_CAPS.ZOMBIE_MAX_COPIES
  );
  if (clampedZombie > 0 && unit.isSummon) {
    const zombieBonus = clampedZombie * BUFF_CAPS.ZOMBIE_PER_COPY;
    additiveDmgBonus += zombieBonus;
    appliedBuffSummary.push(
      `${clampedZombie}x Zombie (+${Math.round(zombieBonus * 100)}% Summons)`
    );
  }

  if (buffs.waterGoddess && unit.element === "Aqua") {
    additiveDmgBonus += BUFF_CAPS.WATER_GODDESS_AQUA;
    appliedBuffSummary.push("Water Goddess (+50% Aqua)");
  }

  // 6. Multiplicative debuffs
  let debuffMult = 1.0;
  if (buffs.switchblade && unit.damageType === "Physical") {
    debuffMult *= BUFF_CAPS.SWITCHBLADE_PHYS_DEBUFF;
    appliedBuffSummary.push("Switchblade (+25% Phys debuff)");
  }

  // 7. Trait damage + hidden Unique scaling
  let traitDmgMult = trait.dmgMult;
  if (traitName === "Unique" && unit.uniqueHiddenDmgBonus > 0) {
    traitDmgMult *= 1 + unit.uniqueHiddenDmgBonus;
    appliedBuffSummary.push(
      `Скрытый Unique скейл (+${Math.round(unit.uniqueHiddenDmgBonus * 100)}%)`
    );
  }

  // 8. Critical hit expected multiplier
  const hakariBonus = buffs.hakari ? BUFF_CAPS.HAKARI_CRIT_BONUS : 0;
  if (buffs.hakari) {
    appliedBuffSummary.push("Hakari (+50% Crit)");
  }
  const effectiveCritChance = clamp(
    unit.baseCritChance + trait.critBonus + hakariBonus,
    0,
    1
  );
  const critExpectedMultiplier =
    1 + effectiveCritChance * Math.max(0, unit.critMultiplier - 1);

  const effectiveDamagePerHit =
    unit.baseDamage *
    traitDmgMult *
    (1 + additiveDmgBonus) *
    debuffMult *
    critExpectedMultiplier;

  // 9. Ramp-up factors (15s real vs 60s+ peak)
  const realRampMult = computeAverageRampMultiplier(
    unit.rampUpSec,
    unit.rampMaxMultiplier,
    REAL_WINDOW_SEC
  );
  const peakRampMult = Math.max(1.0, unit.rampMaxMultiplier);

  const baseDirectDpsPerUnit = effectiveDamagePerHit / effectiveSpa;
  const realDirectDpsPerUnit = baseDirectDpsPerUnit * realRampMult;
  const peakDirectDpsPerUnit = baseDirectDpsPerUnit * peakRampMult;

  // 10. DoT calculations (Bleed / Burn / Poison / BlackFlames)
  let effectiveDotTotalPerHit = 0;
  if (unit.dot.type !== "None" && unit.dot.multiplier > 0 && unit.dot.durationSec > 0) {
    const rawDotPerHit =
      effectiveDamagePerHit * unit.dot.multiplier * trait.dotBonusMult;

    if (unit.dot.type === "Bleed") {
      const bleedMult = buffs.bloodcry ? BUFF_CAPS.BLOODCRY_BLEED_MULT : 1.0;
      if (buffs.bloodcry) {
        appliedBuffSummary.push("Bloodcry (x5 Bleed)");
      }
      const bleedTotal = rawDotPerHit * bleedMult;

      let copiedBurnTotal = 0;
      if (buffs.nezuko) {
        const burnMult = buffs.marco ? BUFF_CAPS.MARCO_BURN_MULT : 1.0;
        copiedBurnTotal = bleedTotal * burnMult;
        appliedBuffSummary.push(
          buffs.marco
            ? "Nezuko (100% Bleed->Burn) + Marco (+300% Burn)"
            : "Nezuko (100% Bleed->Burn)"
        );
      }

      effectiveDotTotalPerHit = bleedTotal + copiedBurnTotal;
    } else if (unit.dot.type === "Burn") {
      const burnMult = buffs.marco ? BUFF_CAPS.MARCO_BURN_MULT : 1.0;
      if (buffs.marco) {
        appliedBuffSummary.push("Marco (+300% Burn)");
      }
      effectiveDotTotalPerHit = rawDotPerHit * burnMult;
    } else {
      effectiveDotTotalPerHit = rawDotPerHit;
    }
  }

  const realDotDps15sPerUnit =
    computeRealDotDpsInWindow(
      effectiveDotTotalPerHit,
      unit.dot.durationSec,
      effectiveSpa,
      unit.dot.stacks,
      unit.dot.maxStacks,
      REAL_WINDOW_SEC
    ) * realRampMult;

  const peakDotDps60sPerUnit =
    computePeakDotDpsSteadyState(
      effectiveDotTotalPerHit,
      unit.dot.durationSec,
      effectiveSpa,
      unit.dot.stacks,
      unit.dot.maxStacks
    ) * peakRampMult;

  const realDps15s = (realDirectDpsPerUnit + realDotDps15sPerUnit) * effectivePlacement;
  const peakDps60s = (peakDirectDpsPerUnit + peakDotDps60sPerUnit) * effectivePlacement;
  const dotTrapRatio = realDps15s > 0 ? peakDps60s / realDps15s : 1.0;

  return {
    trait: traitName,
    effectiveDamagePerHit: round2(effectiveDamagePerHit),
    effectiveSpa: round2(effectiveSpa),
    effectiveRange: round2(effectiveRange),
    effectivePlacement,
    effectiveCostPerUnit,
    effectiveCritChance: round2(effectiveCritChance),
    critExpectedMultiplier: round2(critExpectedMultiplier),
    directDpsPerUnit: round2(baseDirectDpsPerUnit),
    realDotDps15sPerUnit: round2(realDotDps15sPerUnit),
    peakDotDps60sPerUnit: round2(peakDotDps60sPerUnit),
    realDps15s: round2(realDps15s),
    peakDps60s: round2(peakDps60s),
    dotTrapRatio: round2(dotTrapRatio),
    appliedBuffSummary,
  };
}

export function getDefaultPartySlotConfig(mode: PartyMode): PartySlotConfig {
  if (mode === "solo") {
    return {
      mode: "solo",
      primaryTrait: "Unique",
      secondaryTrait: "None",
      primaryAccounts: 1,
      totalAccounts: 1,
    };
  }
  if (mode === "duo") {
    return {
      mode: "duo",
      primaryTrait: "Unique",
      secondaryTrait: "Divine",
      primaryAccounts: 1,
      totalAccounts: 2,
    };
  }
  return {
    mode: "party6",
    primaryTrait: "Unique",
    secondaryTrait: "None",
    primaryAccounts: 1,
    totalAccounts: 6,
  };
}

/**
 * Computes combined 1-slot output across 1, 2, or 6 accounts (e.g., 1 Unique + 5 None).
 */
export function calculatePartySlot(
  unit: UnitRecord,
  slotConfig: PartySlotConfig,
  buffs: PartyBuffs
): PartySlotCalculation {
  const totalAccounts = Math.max(1, Math.min(6, Math.floor(slotConfig.totalAccounts)));
  const primaryAccounts = clamp(Math.floor(slotConfig.primaryAccounts), 0, totalAccounts);
  const secondaryAccounts = totalAccounts - primaryAccounts;

  const primaryResult = calculateSingleAccountDps(
    unit,
    slotConfig.primaryTrait,
    buffs
  );
  const secondaryResult =
    secondaryAccounts > 0
      ? calculateSingleAccountDps(unit, slotConfig.secondaryTrait, buffs)
      : null;

  const totalPlacements =
    primaryAccounts * primaryResult.effectivePlacement +
    (secondaryResult ? secondaryAccounts * secondaryResult.effectivePlacement : 0);

  const totalUpgradeCost =
    primaryAccounts * primaryResult.effectivePlacement * primaryResult.effectiveCostPerUnit +
    (secondaryResult
      ? secondaryAccounts *
        secondaryResult.effectivePlacement *
        secondaryResult.effectiveCostPerUnit
      : 0);

  const totalRealDps15s = round2(
    primaryAccounts * primaryResult.realDps15s +
      (secondaryResult ? secondaryAccounts * secondaryResult.realDps15s : 0)
  );

  const totalPeakDps60s = round2(
    primaryAccounts * primaryResult.peakDps60s +
      (secondaryResult ? secondaryAccounts * secondaryResult.peakDps60s : 0)
  );

  const dpsPer10kYen =
    totalUpgradeCost > 0 ? round2((totalRealDps15s / totalUpgradeCost) * 10000) : 0;

  return {
    unitId: unit.id,
    mode: slotConfig.mode,
    totalAccounts,
    primaryAccounts,
    secondaryAccounts,
    primaryAccountResult: primaryResult,
    secondaryAccountResult: secondaryResult,
    totalPlacements,
    totalUpgradeCost,
    totalRealDps15s,
    totalPeakDps60s,
    dpsPer10kYen,
  };
}
