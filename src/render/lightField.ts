import * as THREE from 'three';
import { PAL } from './materials';
import { globalUniforms } from './shaders';

/**
 * Lamplight (v0.43): a small top-down map of all artificial light round the
 * place the camera looks at. Street lamps, lit windows, headlights and
 * fireflies are drawn into it as soft blobs and cones; every patched material
 * and the water read it back by world position (`LIGHT_GLSL`, `nightLight`),
 * so light falls on roads, walls, trees and people alike however many lamps
 * there are. The alpha channel carries the height of the light, which keeps a
 * lamp from lighting the roofs above it.
 *
 * The scene is searched for light sources twice a second; objects say they
 * have headlights with `userData.beam`. Medium and high quality only.
 */

/** Headlights at the front of an object (+z): distance ahead, half width of the vehicle, reach in metres. */
export interface Beam { front: number; half: number; reach: number }

export interface Glow { x: number; y: number; z: number; r: number; c: THREE.Color; k: number }

const SIZE = 512, MAX = 700;
const WINDOW = new THREE.Color(1, 0.52, 0.17), LAMP = new THREE.Color(1, 0.62, 0.26), HEAD = new THREE.Color(1, 0.88, 0.62);

const isGlass = (m: THREE.MeshLambertMaterial) => !!m.emissive && m.color?.getHex() === PAL.glass;
const isLamp = (m: THREE.MeshLambertMaterial) => !!m.emissive && m.color?.getHex() === PAL.yellow && (m.userData.lamp === true || m.emissive.getHex() !== 0);

/**
 * Light sources of a glass or lamp mesh, in its own space: its faces gathered
 * into groups. Windows shine outwards, so panes back to back stay apart;
 * bulbs shine all round.
 */
export function meshGlows(geo: THREE.BufferGeometry, lamp: boolean, dim = 1): Glow[] {
  const p = geo.getAttribute('position'), ix = geo.index, n = ix ? ix.count : p.count, cell = lamp ? 0.8 : 1.3;
  // sums weighted by area; the centre so far is x / a, y / a, z / a
  const cells: { x: number; y: number; z: number; nx: number; nz: number; a: number }[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    const at = (k: number) => (ix ? ix.getX(i + k) : i + k);
    a.fromBufferAttribute(p, at(0)); b.fromBufferAttribute(p, at(1)); c.fromBufferAttribute(p, at(2));
    const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
    e.subVectors(c, a); b.sub(a).cross(e);
    const area = b.length() / 2;
    if (area < 1e-6) continue;
    b.divideScalar(area * 2);
    if (!lamp && Math.abs(b.y) > 0.7) continue;
    // join the nearest group facing the same way (a fixed grid would cut a pane on its lines in two)
    let q = cells.find((k) => Math.hypot(k.x / k.a - x, k.y / k.a - y, k.z / k.a - z) < cell && (lamp || k.nx * b.x + k.nz * b.z > 0.7));
    if (!q) cells.push((q = { x: 0, y: 0, z: 0, nx: b.x, nz: b.z, a: 0 }));
    q.x += x * area; q.y += y * area; q.z += z * area; q.a += area;
  }
  const out: Glow[] = [];
  for (const q of cells) {
    if (!lamp && q.a < 0.12) continue; // the edge of a pane
    const s = Math.sqrt(q.a), off = lamp ? 0 : 0.9;
    out.push({ x: q.x / q.a + q.nx * off, y: q.y / q.a, z: q.z / q.a + q.nz * off, r: lamp ? THREE.MathUtils.clamp(1.6 + s * 7, 2, 6.2) : THREE.MathUtils.clamp(1.7 + s * 1.3, 2, 4), c: lamp ? LAMP : WINDOW, k: dim * (lamp ? Math.min(1, 0.45 + q.a * 1.4) : Math.min(0.75, 0.35 + q.a * 0.3)) });
  }
  return out;
}

export class LightField {
  private rt: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private geo: THREE.InstancedBufferGeometry;
  private at: THREE.InstancedBufferAttribute;
  private dir: THREE.InstancedBufferAttribute;
  private col: THREE.InstancedBufferAttribute;
  private rect = new THREE.Vector3();
  private n = 0;
  private scan = 0;
  private glows: Glow[] = [];
  private beams: { o: THREE.Object3D; b: Beam; x: number; z: number; on: number }[] = [];
  /** Extra lights for this frame (fireflies), set by their owner. */
  extra: Glow[] = [];

  constructor(private world: THREE.Object3D) {
    this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false });
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (name: string, k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.at = attr('aAt', 4); this.dir = attr('aDir', 4); this.col = attr('aCol', 3);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uRect: { value: this.rect } },
      // aAt: x, height, z, radius. aDir: heading and half width of a beam (0 = a round light)
      vertexShader: `
        attribute vec4 aAt, aDir; attribute vec3 aCol; uniform vec3 uRect;
        varying vec2 vP; varying vec4 vC; varying float vHalf;
        void main() {
          vec2 q = position.xy, w;
          vHalf = aDir.z / aAt.w;
          if (aDir.z > 0.0) { vP = vec2(q.x, q.y * 0.5 + 0.5); w = vec2(aDir.y, -aDir.x) * vP.x * aAt.w * 0.6 + aDir.xy * vP.y * aAt.w; }
          else { vP = q; w = q * aAt.w; }
          vC = vec4(aCol, (aCol.r + aCol.g + aCol.b) * aAt.y);
          gl_Position = vec4(((aAt.xz + w - uRect.xy) * uRect.z) * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vP; varying vec4 vC; varying float vHalf;
        void main() {
          float k;
          if (vHalf > 0.0) {
            float w = (vHalf + 0.42 * vP.y) / 0.6;
            k = (1.0 - smoothstep(0.35, 1.0, abs(vP.x) / w)) * pow(1.0 - vP.y, 1.1) * smoothstep(0.0, 0.06, vP.y);
          } else { float d = clamp(1.0 - dot(vP, vP), 0.0, 1.0); k = d * d * d + 0.12 * d; }
          gl_FragColor = vC * k;
        }`,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  private collect(): void {
    this.glows = [];
    const beams: typeof this.beams = [];
    const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
    const visit = (o: THREE.Object3D) => {
      if (!o.visible) return;
      if (o.userData.beam) { beams.push(this.beams.find((k) => k.o === o) ?? { o, b: o.userData.beam as Beam, x: NaN, z: NaN, on: 0 }); return; }
      const m = o as THREE.InstancedMesh, mt = m.material as unknown as THREE.MeshLambertMaterial;
      if (m.isMesh && mt && !Array.isArray(mt) && !mt.userData.noLight && (isGlass(mt) || isLamp(mt))) {
        const lamp = isLamp(mt);
        const list = (m.userData.glows ??= meshGlows(m.geometry, lamp, mt.transparent ? 0.5 : 1)) as Glow[];
        const each = (w: THREE.Matrix4) => { const s = w.getMaxScaleOnAxis(); for (const l of list) { v.set(l.x, l.y, l.z).applyMatrix4(w); this.glows.push({ ...l, x: v.x, y: v.y, z: v.z, r: l.r * Math.min(1.3, s) }); } };
        if (m.isInstancedMesh) for (let i = 0; i < Math.min(m.count, 200); i++) { m.getMatrixAt(i, m4); each(m4.premultiply(m.matrixWorld)); }
        else each(m.matrixWorld);
      }
      for (const c of o.children) visit(c);
    };
    visit(this.world);
    this.beams = beams;
  }

  private put(x: number, y: number, z: number, r: number, c: THREE.Color, k: number, dx = 0, dz = 0, half = 0): void {
    if (this.n >= MAX) return;
    const u = (x - this.rect.x) * this.rect.z, w = (z - this.rect.y) * this.rect.z, m = r * this.rect.z;
    if (u < -m || w < -m || u > 1 + m || w > 1 + m) return;
    this.at.setXYZW(this.n, x, y, z, r); this.dir.setXYZW(this.n, dx, dz, half, 0); this.col.setXYZ(this.n, c.r * k, c.g * k, c.b * k);
    this.n++;
  }

  /** Draws the map round `target`; `power` 0 (day) switches the whole system off. */
  render(renderer: THREE.WebGLRenderer, target: THREE.Vector3, distance: number, power: number, dt: number): void {
    const out = globalUniforms.uLfRect.value;
    if (power < 0.02) { out.w = 0; this.scan = 0; return; }
    if ((this.scan -= dt) <= 0) { this.scan = 0.5; this.collect(); }
    // the window grows as the camera pulls back and moves in whole texels, so edges do not crawl
    const size = THREE.MathUtils.clamp(Math.ceil((distance * 3.2) / 40) * 40, 120, 480), step = size / SIZE;
    const snap = (c: number) => Math.round((c - size / 2) / step) * step;
    this.rect.set(snap(target.x), snap(target.z), 1 / size);
    this.n = 0;
    // beams first: they must not be the ones dropped when the list is full
    const v = new THREE.Vector3();
    for (const s of this.beams) {
      const e = s.o.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, dx = e[8] / l, dz = e[10] / l;
      v.setFromMatrixPosition(s.o.matrixWorld);
      // lights stay on at a red light and go out slowly on parked vehicles
      const moving = Math.hypot(v.x - s.x, v.z - s.z) > dt * 0.15 ? 1 : 0;
      s.on += (moving - s.on) * Math.min(1, dt * (moving ? 4 : 0.08)); s.x = v.x; s.z = v.z;
      if (!s.o.visible || s.on < 0.03) continue;
      this.put(v.x + dx * s.b.front, v.y + 0.7, v.z + dz * s.b.front, s.b.reach, HEAD, 1.7 * s.on, dx, dz, s.b.half);
    }
    for (const g of this.extra) this.put(g.x, g.y, g.z, g.r, g.c, g.k);
    for (const g of this.glows) this.put(g.x, g.y, g.z, g.r, g.c, g.k);
    this.geo.instanceCount = this.n;
    this.at.needsUpdate = this.dir.needsUpdate = this.col.needsUpdate = true;
    const old = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(old);
    renderer.setClearColor(clear, alpha);
    globalUniforms.uLf.value = this.rt.texture;
    out.set(this.rect.x, this.rect.y, this.rect.z, power);
  }
}
