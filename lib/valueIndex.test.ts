import { describe, expect, it } from "vitest";
import valuesData from "../data/values_history.json";
import type { UnitValueHistory } from "./types";
import { calculateGrowthIndex } from "./valueIndex";

const values = valuesData as UnitValueHistory[];

describe("lib/valueIndex.ts — Growth Potential Index", () => {
  it("Computes bounded 0-100 score and ranks rising limited unit (Enel) above diluting macroable unit (Fishi)", () => {
    const enel = values.find((v) => v.unitId === "sky-god-enel")!;
    const fishi = values.find((v) => v.unitId === "fishi-obsession")!;

    const enelIdx = calculateGrowthIndex(enel);
    const fishiIdx = calculateGrowthIndex(fishi);

    expect(enelIdx.totalScore).toBeGreaterThanOrEqual(0);
    expect(enelIdx.totalScore).toBeLessThanOrEqual(100);
    expect(enelIdx.totalScore).toBeGreaterThan(fishiIdx.totalScore);
    expect(enelIdx.change14dPct).toBeGreaterThan(0);
    expect(fishiIdx.change14dPct).toBeLessThan(0);
    expect(enelIdx.label).toBe("Высокий потенциал");
  });
});
