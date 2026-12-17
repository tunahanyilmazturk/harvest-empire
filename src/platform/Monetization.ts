/**
 * Monetisation extension point – intentionally inert in this version.
 *
 * Design rules for the future (see ECONOMY.md):
 *  - Gems stay earnable through normal play; purchases only speed things up.
 *  - No paywalled content, no loot boxes, rewarded ads are always optional.
 *
 * A store integration (Google Play Billing / StoreKit via Capacitor, or a web
 * payment provider) implements this interface and is registered at startup.
 */
export interface ProductOffer {
  id: string;
  title: string;
  gems: number;
  priceLabel: string;
}

export interface MonetizationProvider {
  readonly available: boolean;
  listOffers(): Promise<ProductOffer[]>;
  purchase(offerId: string): Promise<{ ok: boolean; gems: number }>;
  showRewardedAd?(placement: string): Promise<boolean>;
}

/** Default provider: nothing for sale. The UI hides purchase entry points when unavailable. */
export const NoMonetization: MonetizationProvider = {
  available: false,
  async listOffers() { return []; },
  async purchase() { return { ok: false, gems: 0 }; },
};
