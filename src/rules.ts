// Diziler grup, seviye veya sahip olunan etkin mülk sayısıyla indekslenir.
const rentByLevel = Object.freeze([1, 4, 8, 15, 23, 32] as const);

export const RULES = Object.freeze({
  startingCash: 1500,
  startIncome: 200,
  jailFee: 50,
  jailAttemptLimit: 3,
  doublesLimit: 3,
  buildingCosts: Object.freeze([0, 60, 80, 100, 120, 150, 170, 190, 220] as const),
  maxLevel: rentByLevel.length - 1,
  maxLevelGap: 1,
  rentByLevel,
  fullGroupMultiplier: 2,
  buildingSalePercent: 50,
  mortgagePercent: 50,
  releaseSurchargePercent: 10,
  transportRent: Object.freeze([0, 20, 45, 95, 180] as const),
  utilityMultipliers: Object.freeze([0, 4, 9] as const),
  marketRates: Object.freeze([100, 120, 80] as const),
  roundsPerRate: 3,
} as const);

export const upgradeCost = (group: number, targetLevel: number) =>
  RULES.buildingCosts[group] * targetLevel;

export const buildingSaleValue = (group: number) =>
  Math.floor(RULES.buildingCosts[group] * RULES.buildingSalePercent / 100);
