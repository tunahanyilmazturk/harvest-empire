/** Global tunables. Keep balancing numbers here, not in logic files. */
export const CONFIG = {
  saveVersion: 3,
  saveKey: 'harvest-empire.save',
  autosaveSeconds: 15,

  startGold: 0,
  startGems: 10,

  offline: { baseCapSeconds: 4 * 3600, minSecondsForReport: 60, maxSimSteps: 20_000 },

  /** Truck waits this long for a fuller load before an automated departure. */
  truckAutoWaitSeconds: 2.5,

  xp: { base: 30, exponent: 1.55, levelUpGems: 3 },

  prestige: {
    /** Run earnings needed before investing becomes possible. */
    minRunEarnings: 1_000_000,
    /** tokens = floor(coeff * sqrt(runEarnings / divisor)) */
    coeff: 50,
    divisor: 1e9,
    profitPerToken: 0.02,
  },

  /** Day/night + weather (visual only; no effect on the simulation). */
  dayNight: { cycleSeconds: 600, rainEverySeconds: [240, 480] as [number, number], rainSeconds: [50, 90] as [number, number] },

  orders: { slots: 3, expireSeconds: 600, refreshSeconds: 45, rewardMult: 2.4, gemChance: 0.25 },

  /** Income tracker smoothing window. */
  incomeWindowSeconds: 30,
};
