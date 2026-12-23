import type * as THREE from 'three';

import type { BuildingStatus } from '../../game/status';
export type { BuildingStatus };

/** Live data a building model may animate from. */
export interface ViewInfo {
  status: BuildingStatus;
  /** 0..1 progress of the current cycle. */
  progress: number;
  level: number;
  tier: number;
  worker: boolean;
  manager: boolean;
  stage: number;
  /** Storage fill ratio 0..1 (storage buildings). */
  fill: number;
  /**
   * Ambar/Depo (v0.20): ramps open (1..3), what stands on each ramp (-1 empty, else
   * 0..1 share loaded) and the storage module tiers.
   */
  storage?: { docks: number; bays: number[]; mods: Record<string, number> };
  /** Port / station (v0.28): the ship or train is being loaded right now. */
  loading?: boolean;
  /** Town market (v0.61): the fair is on. */
  fair?: boolean;
}

export interface BuildingModel {
  group: THREE.Group;
  /** Local-space height where status bubbles float. */
  anchorY: number;
  update?(time: number, dt: number, info: ViewInfo): void;
  /** Optional hook played when the player collects output. */
  onCollect?(): void;
  /** Vehicles that kick up dust from the soil while they move (e.g. the field tractor). */
  dusters?: THREE.Object3D[];
  dispose?(): void;
}

/** `looks`: the town market's stalls, 0 (empty pitch) to 3 each. */
export type ModelFactory = (tier: number, stage: number, quality: number, looks?: number[]) => BuildingModel;
