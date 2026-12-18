/**
 * Road network data (pure, no Three.js objects) so it can be validated in
 * tests: no road may cross a building footprint or the river.
 */
export type P = [number, number];

/** River centreline x for a given z, and its half width. */
export const riverX = (z: number) => 31 + 3 * Math.sin(z * 0.06);
export const RIVER_HALF = 3.6;

export interface Road {
  pts: P[];
  /** Ribbon width in world units. */
  w: number;
  /** Main roads get a centre line once they are paved. */
  main?: boolean;
}

const BRIDGE_Z = 20.5;
const BX = riverX(BRIDGE_Z);

/** Delivery truck route, depot yard → bridge → market (reversed on the way back). Indices 4/5 are the bridge ends. */
export const TRUCK_ROUTE: P[] = [[13, 15], [16.5, 19.6], [22, 21], [27, 20.6], [BX - 5, BRIDGE_Z], [BX + 5, BRIDGE_Z + 0.1], [40, 22], [43, 24]];

export const ROADS: Road[] = [
  // farm spine: farmhouse gate → between silo and mill → hub → juice factory front → joins the bridge road
  { main: true, w: 2.4, pts: [[-6.6, -10.8], [-7.2, -4.5], [-3.5, -0.4], [3.5, 0.2], [8.5, -2.25], [16.5, -2.3], [21, 0.2], [22.6, 7], [22.8, 14], [22, 21]] },
  // west lane: along the wheat field and the silo, between the cow barn and the dairy, to the pastures
  { w: 2.2, pts: [[-7.2, -4.5], [-11, -1.2], [-13.4, 3], [-13.4, 10], [-13.8, 15], [-15.3, 20.5], [-15.3, 28], [-17, 32.3], [-24, 32.6], [-32, 32.4]] },
  // south street: west lane → behind the dairy → warehouse and depot fronts → bridge road
  { w: 2.4, pts: [[-13.8, 15], [-9.5, 19.4], [-2, 20.8], [6, 21.3], [14, 21.4], [18.5, 21.2], [22, 21]] },
  // wool road: pasture corner → behind the spinning mill
  { w: 2.2, pts: [[-17, 32.3], [-11, 32.4], [-4, 32.4]] },
  // orchard road
  { w: 2.2, pts: [[8.5, -2.25], [9.6, -5], [10.2, -10], [10.2, -15.3]] },
  // north road: farmhouse → greenhouse → Kahvaltı Vadisi (oil press, konak) → apiary
  { w: 2.4, pts: [[-7.2, -4.5], [-10.5, -5.5], [-12.9, -7.3], [-13.7, -10.1], [-14.6, -13], [-16.8, -16], [-17.6, -20], [-17.6, -24], [-16.8, -29], [-13, -33], [-4, -34.6], [4, -34.8], [10.2, -35.4], [12.6, -38.4], [12.9, -40.6]] },
  { w: 2.2, pts: [[-16.8, -29], [-21, -29.4]] },
  // port road and the back lane to the textile workshop
  { w: 2.6, pts: [[22, 21], [23.5, 26.5], [24, 30]] },
  { w: 2.2, pts: [[23.2, 25.5], [16.6, 30.5], [14.6, 36.6], [11.5, 38.4], [7, 38.6]] },
  // east bank: market → along the river past the sugar mill → beet field gate; branch to the patisserie
  { w: 2.4, pts: [[40, 20.5], [38.4, 14], [37.6, 5], [37.9, -2], [40, -5.8], [44.5, -6.6]] },
  { w: 2.2, pts: [[38.4, 13.2], [44, 13.2], [48.4, 13.5]] },
];

/** The truck route as a road (wider, main). */
export const TRUCK_ROAD: Road = { pts: TRUCK_ROUTE, w: 3.4, main: true };
