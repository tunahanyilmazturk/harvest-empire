/**
 * Building carts (v0.21): every processing building fetches its own inputs.
 * The cart drives the road graph to the building that makes the input (the
 * mill's cart to the wheat field), loads there and brings it back; the
 * building only works from what its cart delivered.
 */
export const CART = {
  /** Driving speed in world units per second (route lengths come from the road graph). */
  speed: 5,
  /** Seconds at the source while the load goes on, and at home while it comes off. */
  loadSeconds: 1.4,
  unloadSeconds: 1,
  /** A load covers this many times the input the building uses during the cart's full round of sources. */
  capacityFactor: 1.6,
  /** A load is never smaller than this many full cycles of input. */
  minCycles: 2,
  /** The input heap at the building holds this many loads. */
  bufferLoads: 2,
  /** Wait before trying again after a trip found nothing to load. */
  retrySeconds: 3,
} as const;
