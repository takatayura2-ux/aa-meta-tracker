import type { GrowthIndexBreakdown, UnitValueHistory, ValueSnapshot } from "./types";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function findSnapshotDaysAgo(history: ValueSnapshot[], daysAgo: number): ValueSnapshot {
  if (history.length === 0) {
    return { date: "", value: 0, demand: 0 };
  }
  const latest = history[history.length - 1];
  const latestMs = Date.parse(latest.date);
  if (Number.isNaN(latestMs)) {
    return history[0];
  }
  const targetMs = latestMs - daysAgo * 24 * 60 * 60 * 1000;

  let closest = history[0];
  let bestDiff = Math.abs(Date.parse(history[0].date) - targetMs);
  for (const snap of history) {
    const diff = Math.abs(Date.parse(snap.date) - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = snap;
    }
  }
  return closest;
}

/**
 * Computes transparent Growth Potential Index (0-100) from 4 equal 0-25 pillars:
 * 1. Rarity & Acquisition (pity, macro-ability, limited/leaderboard)
 * 2. Event Lifecycle (long active banner dilutes; closing/closed boosts)
 * 3. Patch & Trailer Synergies (e.g. new Storm unit boosts Enel)
 * 4. Historical Value & Demand Trend (strictly computed from values_history.json)
 */
export function calculateGrowthIndex(entry: UnitValueHistory): GrowthIndexBreakdown {
  const sorted = [...entry.history].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1] ?? { date: "", value: 0, demand: 5 };
  const snap14 = findSnapshotDaysAgo(sorted, 14);
  const snap30 = findSnapshotDaysAgo(sorted, 30);

  const change14dPct =
    snap14.value > 0 ? round1(((latest.value - snap14.value) / snap14.value) * 100) : 0;
  const change30dPct =
    snap30.value > 0 ? round1(((latest.value - snap30.value) / snap30.value) * 100) : 0;

  // Trend score (0-25): combines Demand level (0-10 -> up to 12 pts) + 14d/30d momentum (-13..+13)
  const demandComponent = (clamp(latest.demand, 1, 10) / 10) * 12;
  const momentumPct = change14dPct * 0.6 + change30dPct * 0.4;
  // Map -25%..+25% momentum to 0..13 points
  const momentumComponent = clamp(((momentumPct + 25) / 50) * 13, 0, 13);
  const trendScore = Math.round(clamp(demandComponent + momentumComponent, 0, 25));

  let trendNote = "Нейтральная динамика Value и Demand.";
  if (change14dPct >= 8 && latest.demand >= 8) {
    trendNote = `Уверенный восходящий тренд (+${change14dPct}% за 14д) при высоком спросе (${latest.demand}/10).`;
  } else if (change14dPct <= -6) {
    trendNote = `Нисходящее давление (${change14dPct}% за 14д), спрос ${latest.demand}/10 — признак размытия цены.`;
  } else if (change30dPct > 5) {
    trendNote = `Плавный рост (+${change30dPct}% за 30д), стабильный спрос (${latest.demand}/10).`;
  }

  const rarityScore = clamp(Math.round(entry.factors.rarityScore), 0, 25);
  const eventLifecycleScore = clamp(Math.round(entry.factors.eventLifecycleScore), 0, 25);
  const synergyScore = clamp(Math.round(entry.factors.synergyScore), 0, 25);

  const totalScore = clamp(
    rarityScore + eventLifecycleScore + synergyScore + trendScore,
    0,
    100
  );

  let label: GrowthIndexBreakdown["label"] = "Стабильный";
  if (totalScore >= 78) {
    label = "Высокий потенциал";
  } else if (totalScore >= 62) {
    label = "Умеренный рост";
  } else if (totalScore < 48) {
    label = "Риск размытия";
  }

  return {
    totalScore,
    label,
    rarityScore,
    eventLifecycleScore,
    synergyScore,
    trendScore,
    trendNote,
    change14dPct,
    change30dPct,
    currentValue: latest.value,
    currentDemand: latest.demand,
  };
}
