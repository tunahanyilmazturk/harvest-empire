import type * as THREE from 'three';
import type { Game } from '../../game/Game';
import type { Effects } from '../Effects';

/**
 * What a scene sub-view needs from its owner. Views read game state and add
 * their own objects to the scene; they never mutate game state.
 */
export interface SceneContext {
  scene: THREE.Scene;
  game: Game;
  effects: Effects;
  /** Dust density by quality (fewer puffs on low). */
  dustRate: number;
}

/** Per-frame values shared by the views. */
export interface FrameInfo {
  time: number;
  dt: number;
  /** Current farm stage (road surface, etc.). */
  stage: number;
  /** 0..1 rain amount from the atmosphere. */
  rain: number;
}
