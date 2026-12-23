/** Global tunables. Keep balancing numbers here, not in logic files. */
export const CONFIG = {
  saveVersion: 24,
  /** The game's first name; kept, because renaming the key would lose every saved farm. */
  saveKey: 'harvest-empire.save',
  /** Longest farm name, in characters. */
  farmNameMax: 22,
  autosaveSeconds: 15,

  startGold: 0,
  startGems: 10,

  offline: { baseCapSeconds: 4 * 3600, minSecondsForReport: 60, maxSimSteps: 20_000 },

  /** Truck waits this long for a fuller load before an automated departure. */
  truckAutoWaitSeconds: 2.5,

  xp: { base: 30, exponent: 1.55, levelUpGems: 3 },

  prestige: {
    /**
     * Run earnings needed before investing becomes possible (≈ the first sheaf).
     * v0.7 rebalance: an 8-hour first run (~600 Tn) now gives ~200 sheaves (×5 profit)
     * instead of ~39 000 (×780), which had turned every later run into a few minutes.
     */
    minRunEarnings: 20_000_000_000,
    /** tokens = floor(coeff * sqrt(runEarnings / divisor)) */
    coeff: 8,
    divisor: 1e12,
    profitPerToken: 0.02,
  },

  /** Day/night + weather (visual only; no effect on the simulation). */
  dayNight: { cycleSeconds: 600, rainEverySeconds: [240, 480] as [number, number], rainSeconds: [50, 90] as [number, number] },

  /** v0.47: length of one season in seconds of play (visual only; see seasons.ts). */
  seasons: { seconds: 1200 },

  /**
   * Export: each product's demand multiplier changes every window and blends
   * into the next one during the last `blendFraction` of the window.
   */
  export: { demandWindowSeconds: 1800, demandMin: 1.15, demandMax: 2.1, blendFraction: 0.25, autoWaitSeconds: 8, autoMinFill: 0.6 },

  /**
   * Export contracts (v0.4): a country asks for a big amount of one product by a
   * deadline. Offers wait on the port board; one contract can be active at a time.
   */
  contracts: {
    offerSlots: 2, offerLifetimeSeconds: 900, offerRefreshSeconds: 90, firstOfferDelaySeconds: 20,
    durationMinSeconds: 1200, durationMaxSeconds: 2400,
    productionFractionMin: 0.3, productionFractionMax: 0.55, shipLoadsFraction: 0.5, minAmount: 20,
    rewardMult: 1.0, streakBonus: 0.1, streakMax: 5, gemsMin: 4, gemsMax: 7,
  },

  /** River crate: appears every 2.5–5 min of play, drifts for 45 s, pays ~90 s of income (+ sometimes gems). */
  riverCrate: { everySeconds: [150, 300] as [number, number], driftSeconds: 60, goldSeconds: 90, minGold: 60, gemChance: 0.2, gems: [2, 5] as [number, number], fromQuest: 'q_flour' },
  /** v0.32 villager requests: a little of one product (rate x amountSeconds), paid tipMult x the sale price. */
  requests: { everySeconds: [90, 180] as [number, number], expireSeconds: 180, amountSeconds: [20, 40] as [number, number], minAmount: 3, tipMult: 3, minGold: 40, gemChance: 0.25, gems: [1, 2] as [number, number], fromQuest: 'q_flour' },
  /** Orders ask for `amountSeconds` of what the farm can spare of a product (v0.51). */
  orders: { slots: 3, expireSeconds: 600, refreshSeconds: 60, amountSeconds: [30, 70] as [number, number], rewardMult: 2.4, gemChance: 0.25 },

  /**
   * Logistics (v0.14): delivery requests from town customers (2 on the board,
   * a new one every 1–2.5 min, sized to the biggest truck), paid on arrival.
   * The freight train leaves once 60 % full or after waiting 10 s.
   */
  logistics: {
    deliverySlots: 2, deliveryEverySeconds: [60, 150] as [number, number], deliveryLifetimeSeconds: 480, deliveryFromQuest: 'q_silo5',
    deliveryTripMult: 1.2, deliveryCapFraction: [0.5, 0.9] as [number, number], deliveryRate: [60, 180] as [number, number],
    deliveryReward: [1.8, 2.4] as [number, number], deliveryGemChance: 0.3, deliveryGems: [2, 4] as [number, number],
    trainAutoWaitSeconds: 10, trainAutoMinFill: 0.6,
  },

  /** Income tracker smoothing window. */
  incomeWindowSeconds: 30,
};
