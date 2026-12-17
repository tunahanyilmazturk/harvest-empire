import * as THREE from 'three';

export interface CameraBounds { minX: number; maxX: number; minZ: number; maxZ: number }

/**
 * Tilted "isometric-ish" camera with touch and mouse support:
 *  - drag (1 finger / left mouse): pan over the ground
 *  - pinch / wheel: zoom (distance)
 *  - 2-finger twist / right mouse drag: rotate
 *  - tap: forwarded to `onTap` (picking)
 * Movement is smoothed with damping + inertia; `flyTo` animates focus changes.
 */
export class CameraController {
  target = new THREE.Vector3(-1, 0, 2);
  distance = 74;
  yaw = Math.PI / 4;
  pitch = 0.92;
  minDistance = 14;
  maxDistance = 115;

  private goal = { target: this.target.clone(), distance: this.distance, yaw: this.yaw };
  private velocity = new THREE.Vector2();
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  private lastPinch = 0;
  private lastAngle = 0;
  private dragMode: 'pan' | 'rotate' | null = null;
  private moved = 0;
  onTap?: (x: number, y: number) => void;
  onInteract?: () => void;

  constructor(private camera: THREE.PerspectiveCamera, private el: HTMLElement, private bounds: CameraBounds) {
    el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.key);
  }

  private down = (e: PointerEvent) => {
    this.el.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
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
    if (this.pointers.size === 1) {
      if (this.dragMode === 'rotate') {
        this.goal.yaw -= dx * 0.006;
      } else {
        this.panPixels(dx, dy);
        this.velocity.set(dx, dy);
      }
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (this.lastPinch > 0) this.goal.distance = THREE.MathUtils.clamp(this.goal.distance * (this.lastPinch / d), this.minDistance, this.maxDistance);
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
    const quick = performance.now() - p.t < 450;
    if (this.pointers.size === 0 && this.moved < 8 && quick && e.button !== 2) this.onTap?.(e.clientX, e.clientY);
    if (this.pointers.size === 1) {
      const [rest] = this.pointers.values();
      rest.sx = rest.x; rest.sy = rest.y;
      this.velocity.set(0, 0);
    }
    this.lastPinch = 0;
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    const k = Math.exp(e.deltaY * 0.0012);
    this.goal.distance = THREE.MathUtils.clamp(this.goal.distance * k, this.minDistance, this.maxDistance);
    this.onInteract?.();
  };

  private key = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
    const step = 40;
    if (e.key === 'ArrowLeft' || e.key === 'a') this.panPixels(step, 0);
    if (e.key === 'ArrowRight' || e.key === 'd') this.panPixels(-step, 0);
    if (e.key === 'ArrowUp' || e.key === 'w') this.panPixels(0, step);
    if (e.key === 'ArrowDown' || e.key === 's') this.panPixels(0, -step);
    if (e.key === 'q') this.goal.yaw += 0.2;
    if (e.key === 'e') this.goal.yaw -= 0.2;
    if (e.key === '+' || e.key === '=') this.goal.distance = Math.max(this.minDistance, this.goal.distance * 0.85);
    if (e.key === '-') this.goal.distance = Math.min(this.maxDistance, this.goal.distance * 1.15);
  };

  /** Converts a screen-space drag into a ground-plane pan. */
  private panPixels(dx: number, dy: number) {
    const h = this.el.clientHeight || 800;
    const worldPerPx = (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / h;
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.goal.target.addScaledVector(right, -dx * worldPerPx);
    this.goal.target.addScaledVector(fwd, (dy * worldPerPx) / Math.sin(this.pitch));
    this.clampGoal();
  }

  private clampGoal() {
    const b = this.bounds;
    this.goal.target.x = THREE.MathUtils.clamp(this.goal.target.x, b.minX, b.maxX);
    this.goal.target.z = THREE.MathUtils.clamp(this.goal.target.z, b.minZ, b.maxZ);
  }

  /** Instantly places the camera (no animation). */
  jumpTo(x: number, z: number, distance: number) {
    this.flyTo(x, z, distance);
    this.target.copy(this.goal.target);
    this.distance = this.goal.distance;
  }

  flyTo(x: number, z: number, distance?: number) {
    this.goal.target.set(x, 0, z);
    if (distance) this.goal.distance = THREE.MathUtils.clamp(distance, this.minDistance, this.maxDistance);
    this.velocity.set(0, 0);
    this.clampGoal();
  }

  /** Shifts the focus so a bottom sheet does not hide the selected building. */
  get isDragging() { return this.pointers.size > 0; }

  update(dt: number) {
    if (this.pointers.size === 0 && this.velocity.lengthSq() > 0.01) {
      this.panPixels(this.velocity.x, this.velocity.y);
      this.velocity.multiplyScalar(Math.pow(0.006, dt));
    }
    const k = 1 - Math.pow(0.0005, dt);
    this.target.lerp(this.goal.target, k);
    this.distance += (this.goal.distance - this.distance) * k;
    this.yaw += (this.goal.yaw - this.yaw) * k;
    // zooming in flattens the angle slightly for a more cinematic close-up
    const zoomT = (this.distance - this.minDistance) / (this.maxDistance - this.minDistance);
    this.pitch = THREE.MathUtils.lerp(0.62, 1.0, Math.min(1, zoomT * 1.4));
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.distance,
      this.target.y + sp * this.distance,
      this.target.z + Math.cos(this.yaw) * cp * this.distance,
    );
    this.camera.lookAt(this.target);
  }
}
