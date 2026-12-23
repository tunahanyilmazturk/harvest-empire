import * as THREE from 'three';

export interface CameraBounds { minX: number; maxX: number; minZ: number; maxZ: number }

/** Default overview framing (also used by the "home" button). */
/** Distance the pitch curve is laid out for (the zoom-out limit before the map grew). */
const PITCH_RANGE_MAX = 115;
const HOME = { x: -1, z: 2, distance: 74, yaw: Math.PI / 4 };
const ROTATE_STEP = Math.PI / 4;
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/**
 * Tilted "isometric-ish" camera with touch, mouse and keyboard support:
 *  - drag (1 finger / left mouse): pan over the ground, with inertia
 *  - pinch / wheel: zoom towards the fingers / cursor
 *  - 2-finger twist / right or middle mouse drag / Shift+drag: rotate
 *  - double tap / double click: zoom in on that spot
 *  - WASD / arrows (held): pan · Q/E: rotate 45° · +/-: zoom · H / Home: overview
 *  - tap: forwarded to `onTap` (picking)
 * Everything eases towards a goal pose, so buttons and `flyTo` animate smoothly.
 */
export class CameraController {
  target = new THREE.Vector3(HOME.x, 0, HOME.z);
  distance = HOME.distance;
  yaw = HOME.yaw;
  pitch = 0.92;
  minDistance = 14;
  maxDistance = 135;

  private goal = { target: this.target.clone(), distance: this.distance, yaw: this.yaw };
  /** Pan velocity in screen pixels per second (for inertia after a flick). */
  private velocity = new THREE.Vector2();
  private pointers = new Map<number, { x: number; y: number; t: number }>();
  private lastPinch = 0;
  private lastAngle = 0;
  private dragMode: 'pan' | 'rotate' | null = null;
  private moved = 0;
  private lastMoveT = 0;
  private lastTap = { t: 0, x: 0, y: 0 };
  private keys = new Set<string>();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private hit = new THREE.Vector3();
  onTap?: (x: number, y: number) => void;
  onInteract?: () => void;
  /** Ground height under the view centre, so the camera rides up hills and plateaus (v0.17). */
  heightAt?: (x: number, z: number) => number;

  constructor(private camera: THREE.PerspectiveCamera, private el: HTMLElement, private bounds: CameraBounds) {
    el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  // ------------------------------------------------------------- pointer --

  private down = (e: PointerEvent) => {
    this.el.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    this.velocity.set(0, 0);
    this.moved = 0;
    this.dragMode = e.button === 2 || e.button === 1 || e.shiftKey ? 'rotate' : 'pan';
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      this.lastAngle = Math.atan2(b.y - a.y, b.x - a.x);
    }
  };

  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (this.moved > 6) this.onInteract?.();
    const now = performance.now();
    const dt = Math.max(1, now - this.lastMoveT) / 1000;
    this.lastMoveT = now;
    if (this.pointers.size === 1) {
      if (this.dragMode === 'rotate') {
        this.goal.yaw -= dx * 0.006;
      } else {
        this.panPixels(dx, dy);
        // smoothed flick velocity (px/s), frame-rate independent
        this.velocity.lerp(new THREE.Vector2(dx / dt, dy / dt), 0.5);
      }
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (this.lastPinch > 0 && d > 0) this.zoomAt(this.lastPinch / d, (a.x + b.x) / 2, (a.y + b.y) / 2);
      let da = ang - this.lastAngle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.goal.yaw -= da;
      this.lastPinch = d;
      this.lastAngle = ang;
      this.panPixels(dx / 2, dy / 2);
    }
  };

  private up = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    const now = performance.now();
    const quick = now - p.t < 450;
    // a finger that rested before lifting should not fling the map
    if (now - this.lastMoveT > 80) this.velocity.set(0, 0);
    if (this.pointers.size === 0 && this.moved < 8 && quick && e.button !== 2) {
      const dbl = now - this.lastTap.t < 320 && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 30;
      this.lastTap = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: e.clientX, y: e.clientY };
      if (dbl) this.zoomAt(0.6, e.clientX, e.clientY);
      else this.onTap?.(e.clientX, e.clientY);
    }
    if (this.pointers.size === 1) this.velocity.set(0, 0);
    this.lastPinch = 0;
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    // trackpads send many small deltas, mouse wheels a few large ones
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.zoomAt(Math.exp(THREE.MathUtils.clamp(dy, -120, 120) * 0.0015), e.clientX, e.clientY);
    this.onInteract?.();
  };

  // ------------------------------------------------------------ keyboard --

  private keyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) {
      // don't scroll a focused list while panning
      if (k.startsWith('arrow') && (e.target as HTMLElement)?.closest?.('.sheet, .modal')) return;
      this.keys.add(k);
      this.velocity.set(0, 0);
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (k === 'q') this.rotate(1);
    if (k === 'e') this.rotate(-1);
    if (k === '+' || k === '=') this.zoom(0.8);
    if (k === '-' || k === '_') this.zoom(1.25);
    if (k === 'h' || k === 'home') this.home();
  };

  // ----------------------------------------------------------- commands ---

  /** Zooms by factor `k` (<1 = closer) around the screen centre. */
  zoom(k: number) {
    this.goal.distance = THREE.MathUtils.clamp(this.goal.distance * k, this.minDistance, this.maxDistance);
    this.onInteract?.();
  }

  /** Rotates by 45° steps and snaps to the step grid (dir: +1 = left). */
  rotate(dir: 1 | -1) {
    const steps = Math.round((this.goal.yaw - HOME.yaw) / ROTATE_STEP) + dir;
    this.goal.yaw = HOME.yaw + steps * ROTATE_STEP;
    this.onInteract?.();
  }

  /** Back to the overview pose, taking the shortest way round. */
  home() {
    const turns = Math.round((this.goal.yaw - HOME.yaw) / (Math.PI * 2));
    this.goal.yaw = HOME.yaw + turns * Math.PI * 2;
    // portrait phones frame the core farm (same as the first view)
    const portrait = this.camera.aspect < 0.8;
    this.goal.target.set(portrait ? -9 : HOME.x, 0, portrait ? 2 : HOME.z);
    this.goal.distance = portrait ? 66 : HOME.distance;
    this.velocity.set(0, 0);
    this.onInteract?.();
  }

  /** Zooms by factor `k`, keeping the ground point under (clientX, clientY) in place. */
  private zoomAt(k: number, clientX: number, clientY: number) {
    const before = this.goal.distance;
    this.goal.distance = THREE.MathUtils.clamp(before * k, this.minDistance, this.maxDistance);
    const real = this.goal.distance / before;
    const g = this.groundAt(clientX, clientY);
    if (g) {
      // moving the target towards the point by (1 - k) keeps it under the cursor
      this.goal.target.x += (g.x - this.goal.target.x) * (1 - real);
      this.goal.target.z += (g.z - this.goal.target.z) * (1 - real);
      this.clampGoal();
    }
  }

  private groundAt(clientX: number, clientY: number): THREE.Vector3 | null {
    const r = this.el.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    GROUND.constant = -this.target.y; // the plane the view centre rests on
    return this.raycaster.ray.intersectPlane(GROUND, this.hit);
  }

  /** Converts a screen-space drag into a ground-plane pan. */
  private panPixels(dx: number, dy: number) {
    this.offsetGoal(-dx, -dy, this.distance, this.yaw, this.pitch);
    this.clampGoal();
  }

  /** Moves the goal target by a screen-space offset, evaluated for a given pose. */
  private offsetGoal(px: number, py: number, distance: number, yaw: number, pitch: number) {
    const h = this.el.clientHeight || 800;
    const worldPerPx = (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / h;
    this.goal.target.x += (Math.cos(yaw) * px + Math.sin(yaw) * py / Math.sin(pitch)) * worldPerPx;
    this.goal.target.z += (-Math.sin(yaw) * px + Math.cos(yaw) * py / Math.sin(pitch)) * worldPerPx;
  }

  private clampGoal() {
    const b = this.bounds;
    this.goal.target.x = THREE.MathUtils.clamp(this.goal.target.x, b.minX, b.maxX);
    this.goal.target.z = THREE.MathUtils.clamp(this.goal.target.z, b.minZ, b.maxZ);
  }

  /** Camera tilt for a given zoom: closer views flatten for a more cinematic look. */
  private pitchFor(distance: number) {
    // the pitch curve keeps its pre-v0.15 range (14..115), so the extra zoom-out stays top-down
    const zoomT = (distance - this.minDistance) / (PITCH_RANGE_MAX - this.minDistance);
    return THREE.MathUtils.lerp(0.62, 1.0, Math.min(1, zoomT * 1.4));
  }

  /** Instantly places the camera (no animation). */
  /** Changes the pan range (owned land grows as regions are bought). */
  setBounds(b: CameraBounds) {
    this.bounds = b;
  }

  jumpTo(x: number, z: number, distance: number) {
    this.flyTo(x, z, distance);
    this.target.copy(this.goal.target);
    if (this.heightAt) this.target.y = Math.max(0, this.heightAt(this.target.x, this.target.z));
    this.distance = this.goal.distance;
  }

  /**
   * Animates to look at (x, z). `screenOffset` (pixels from the screen centre)
   * says where the point should end up — e.g. the middle of the area a panel
   * leaves free — so the selected building is never hidden behind UI. `height`
   * looks at a point that far up in the air instead of on the ground.
   */
  flyTo(x: number, z: number, distance?: number, screenOffset?: { x: number; y: number }, height = 0) {
    this.goal.target.set(x, 0, z);
    if (distance) this.goal.distance = THREE.MathUtils.clamp(distance, this.minDistance, this.maxDistance);
    const back = height / Math.tan(this.pitchFor(this.goal.distance));
    this.goal.target.x -= Math.sin(this.goal.yaw) * back;
    this.goal.target.z -= Math.cos(this.goal.yaw) * back;
    if (screenOffset) this.offsetGoal(-screenOffset.x, -screenOffset.y, this.goal.distance, this.goal.yaw, this.pitchFor(this.goal.distance));
    this.velocity.set(0, 0);
    this.clampGoal();
  }

  get isDragging() { return this.pointers.size > 0; }

  update(dt: number) {
    // held keys: pan at a speed proportional to the zoom
    if (this.keys.size) {
      const sp = 900 * dt;
      const kx = (this.keys.has('arrowleft') || this.keys.has('a') ? 1 : 0) - (this.keys.has('arrowright') || this.keys.has('d') ? 1 : 0);
      const ky = (this.keys.has('arrowup') || this.keys.has('w') ? 1 : 0) - (this.keys.has('arrowdown') || this.keys.has('s') ? 1 : 0);
      if (kx || ky) { this.panPixels(kx * sp, ky * sp); this.onInteract?.(); }
    }
    if (this.pointers.size === 0 && this.velocity.lengthSq() > 25) {
      this.panPixels(this.velocity.x * dt, this.velocity.y * dt);
      this.velocity.multiplyScalar(Math.pow(0.02, dt));
    }
    const k = 1 - Math.pow(0.0005, dt);
    if (this.heightAt) this.goal.target.y = this.target.y; // height is eased separately below
    this.target.lerp(this.goal.target, k);
    if (this.heightAt) {
      // average a few samples so small bumps and the river cut don't make the view bob
      const r = 6, tx = this.target.x, tz = this.target.z;
      const h = (this.heightAt(tx, tz) * 2 + this.heightAt(tx + r, tz) + this.heightAt(tx - r, tz) + this.heightAt(tx, tz + r) + this.heightAt(tx, tz - r)) / 6;
      this.target.y += (Math.max(0, h) - this.target.y) * (1 - Math.pow(0.02, dt));
    }
    this.distance += (this.goal.distance - this.distance) * k;
    this.yaw += (this.goal.yaw - this.yaw) * k;
    this.pitch = this.pitchFor(this.distance);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.distance,
      this.target.y + sp * this.distance,
      this.target.z + Math.cos(this.yaw) * cp * this.distance,
    );
    this.camera.lookAt(this.target);
  }
}
