import { describe, expect, it } from "vitest";
import unitsData from "../data/units.json";
import type { UnitRecord } from "./types";
import {
  calculatePartySlot,
  calculateSingleAccountDps,
  DEFAULT_PARTY_BUFFS,
  FULL_PARTY_PRESET_BUFFS,
} from "./calculator";

const units = unitsData as UnitRecord[];

function getUnit(id: string): UnitRecord {
  const found = units.find((u) => u.id === id);
  if (!found) {
    throw new Error(`Unit not found in seed data: ${id}`);
  }
  return found;
}

describe("lib/calculator.ts — deterministic AA math engine", () => {
  it("Unique gives 4x DMG, 0.9x SPA, +10% Range, and placement cap = 1 on normal units", () => {
    const enel = getUnit("sky-god-enel");
    const noneRes = calculateSingleAccountDps(enel, "None", DEFAULT_PARTY_BUFFS);
    const uniqueRes = calculateSingleAccountDps(enel, "Unique", DEFAULT_PARTY_BUFFS);

    expect(noneRes.effectivePlacement).toBe(3);
    expect(uniqueRes.effectivePlacement).toBe(1);
    expect(uniqueRes.effectiveDamagePerHit).toBeCloseTo(
      noneRes.effectiveDamagePerHit * 4,
      1
    );
    expect(uniqueRes.effectiveSpa).toBeCloseTo(enel.baseSpa * 0.9, 2);
    expect(uniqueRes.effectiveRange).toBeCloseTo(enel.baseRange * 1.1, 2);
  });

  it("Unique preserves SPA (does NOT multiply by 0.9) when fixedSpa is true (Megumin)", () => {
    const megumin = getUnit("explosion-mage-megumin");
    expect(megumin.fixedSpa).toBe(true);

    const noneRes = calculateSingleAccountDps(megumin, "None", DEFAULT_PARTY_BUFFS);
    const uniqueRes = calculateSingleAccountDps(
      megumin,
      "Unique",
      DEFAULT_PARTY_BUFFS
    );

    expect(uniqueRes.effectiveSpa).toBe(megumin.baseSpa);
    expect(uniqueRes.effectiveDamagePerHit).toBeCloseTo(
      noneRes.effectiveDamagePerHit * 4,
      1
    );
    expect(uniqueRes.effectivePlacement).toBe(1);

    // Even Pucci does not break fixedSpa
    const pucciRes = calculateSingleAccountDps(megumin, "Unique", {
      ...DEFAULT_PARTY_BUFFS,
      pucci: true,
    });
    expect(pucciRes.effectiveSpa).toBe(megumin.baseSpa);
  });

  it("Divine, Golden, Reaper, Celestial preserve base placement limit N", () => {
    const misty = getUnit("misty-muichiro");
    expect(misty.placementLimit).toBe(4);

    for (const trait of ["Divine", "Golden", "Reaper", "Celestial"] as const) {
      const res = calculateSingleAccountDps(misty, trait, DEFAULT_PARTY_BUFFS);
      expect(res.effectivePlacement).toBe(4);
    }
  });

  it("Flutter (60s Poison DoT) cleanly separates 15s Real Wave DPS from 60s+ Peak Boss DPS", () => {
    const flutter = getUnit("flutter-shinobu");
    expect(flutter.dot.type).toBe("Poison");
    expect(flutter.dot.durationSec).toBe(60);

    const res = calculateSingleAccountDps(flutter, "None", DEFAULT_PARTY_BUFFS);

    // At 15s, only 3 hits (t=0,6,12) tick a small fraction of their 60s poison
    // At 60s+, all 10 steady-state poison stacks tick simultaneously
    expect(res.peakDotDps60sPerUnit).toBeGreaterThan(res.realDotDps15sPerUnit * 5);
    expect(res.peakDps60s).toBeGreaterThan(res.realDps15s * 3);
    expect(res.dotTrapRatio).toBeGreaterThan(3.0);
  });

  it("Enforces strict buff caps: 6x Chuuni (+300% Magic) and 8x Zombie (+200% Summons)", () => {
    const megumi = getUnit("shadow-sorcerer-megumi"); // Magic + Summon
    expect(megumi.damageType).toBe("Magic");
    expect(megumi.isSummon).toBe(true);

    const atCap = calculateSingleAccountDps(megumi, "None", {
      ...DEFAULT_PARTY_BUFFS,
      chuuniCount: 6,
      zombieCount: 8,
    });

    const overCap = calculateSingleAccountDps(megumi, "None", {
      ...DEFAULT_PARTY_BUFFS,
      chuuniCount: 12, // should clamp to 6
      zombieCount: 20, // should clamp to 8
    });

    const unbuffed = calculateSingleAccountDps(megumi, "None", DEFAULT_PARTY_BUFFS);

    // +300% Magic + 200% Summons = +500% => 6x damage
    expect(atCap.effectiveDamagePerHit).toBeCloseTo(
      unbuffed.effectiveDamagePerHit * 6,
      1
    );
    expect(overCap.effectiveDamagePerHit).toBe(atCap.effectiveDamagePerHit);
  });

  it("Applies Bleed -> Bloodcry (x5) -> Nezuko (100% Bleed to Burn) -> Marco (+300% Burn) chain accurately", () => {
    const misty = getUnit("misty-muichiro");
    const base = calculateSingleAccountDps(misty, "None", DEFAULT_PARTY_BUFFS);

    const withBloodcry = calculateSingleAccountDps(misty, "None", {
      ...DEFAULT_PARTY_BUFFS,
      bloodcry: true,
    });
    expect(withBloodcry.peakDotDps60sPerUnit).toBeCloseTo(
      base.peakDotDps60sPerUnit * 5,
      1
    );

    const withBloodcryNezukoMarco = calculateSingleAccountDps(misty, "None", {
      ...DEFAULT_PARTY_BUFFS,
      bloodcry: true,
      nezuko: true,
      marco: true,
    });
    // Bleed = 5x base; Nezuko copies 5x into Burn, Marco makes Burn 4x => 20x base Burn + 5x base Bleed = 25x base DoT
    expect(withBloodcryNezukoMarco.peakDotDps60sPerUnit).toBeCloseTo(
      base.peakDotDps60sPerUnit * 25,
      1
    );
  });

  it("Applies Water Goddess (+50% Aqua) only to Aqua units, and Switchblade (+25% Phys debuff) only to Physical", () => {
    const fishi = getUnit("fishi-obsession"); // Magic + Aqua
    const lovey = getUnit("lovey-mitsuri"); // Physical + Physical

    const fishiBase = calculateSingleAccountDps(fishi, "None", DEFAULT_PARTY_BUFFS);
    const fishiAqua = calculateSingleAccountDps(fishi, "None", {
      ...DEFAULT_PARTY_BUFFS,
      waterGoddess: true,
      switchblade: true, // should NOT apply to Magic
    });
    expect(fishiAqua.effectiveDamagePerHit).toBeCloseTo(
      fishiBase.effectiveDamagePerHit * 1.5,
      1
    );

    const loveyBase = calculateSingleAccountDps(lovey, "None", DEFAULT_PARTY_BUFFS);
    const loveyPhys = calculateSingleAccountDps(lovey, "None", {
      ...DEFAULT_PARTY_BUFFS,
      waterGoddess: true, // should NOT apply to Physical
      switchblade: true,
      commander: true,
    });
    // Commander (+100% -> 2x) * Switchblade (1.25x) = 2.5x
    expect(loveyPhys.effectiveDamagePerHit).toBeCloseTo(
      loveyBase.effectiveDamagePerHit * 2.5,
      1
    );
  });

  it("Calculates 1 slot across 6 accounts (1 Unique + 5 None)", () => {
    const enel = getUnit("sky-god-enel");
    const uniqueOne = calculateSingleAccountDps(
      enel,
      "Unique",
      FULL_PARTY_PRESET_BUFFS
    );
    const noneOne = calculateSingleAccountDps(enel, "None", FULL_PARTY_PRESET_BUFFS);

    const party = calculatePartySlot(
      enel,
      {
        mode: "party6",
        primaryTrait: "Unique",
        secondaryTrait: "None",
        primaryAccounts: 1,
        totalAccounts: 6,
      },
      FULL_PARTY_PRESET_BUFFS
    );

    expect(party.totalPlacements).toBe(1 * 1 + 5 * 3); // 16 placements total
    expect(party.totalRealDps15s).toBeCloseTo(
      uniqueOne.realDps15s + 5 * noneOne.realDps15s,
      0
    );
    expect(party.totalPeakDps60s).toBeCloseTo(
      uniqueOne.peakDps60s + 5 * noneOne.peakDps60s,
      0
    );
  });
});
