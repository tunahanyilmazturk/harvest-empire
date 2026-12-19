import * as THREE from 'three';
import type { RegionDef } from '../../../data';
import { box, cyl } from '../../geom';
import { PAL, mat } from '../../materials';
import { globalUniforms } from '../../shaders';
import { terrainHeight } from '../terrain';
import { addAll, blockedLand, instanced, placed, rng, type SceneryContext } from './shared';

/**
 * The fog over a region that is not owned yet: two drifting cloud layers
 * (soft at the edges), a few cloud puffs for volume, a rope fence with
 * pennants along the borders it is reached across (its `requires`
 * neighbours, or the home valley), and a "for sale" sign.
 * `reveal()` dissolves it outwards from the sign.
 */
export class RegionVeil {
  readonly group = new THREE.Group();
  private layers: THREE.ShaderMaterial[] = [];
  private puffMat: THREE.MeshLambertMaterial;
  private fence = new THREE.Group();
  private sign: THREE.Group;
  private revealT = -1;
  readonly top: number;

  constructor(region: RegionDef, ctx: SceneryContext, gates: RegionDef[]) {
    const [x0, z0, x1, z1] = region.rect;
    // tallest ground (plus room for towers) decides how high the clouds float
    let maxH = 0;
    for (let x = x0; x <= x1; x += 5) for (let z = z0; z <= z1; z += 5) maxH = Math.max(maxH, terrainHeight(x, z));
    this.top = maxH + 13;
    const w = x1 - x0 + 8, d = z1 - z0 + 8;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const radius = Math.hypot(w, d);
    for (const [y, seed, op] of [[this.top, 0, 0.94], [maxH * 0.45 + 5, 7.3, 0.7]] as const) {
      const m = veilMaterial(region.rect, region.sign, radius, seed, op);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 1, 1), m);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(cx, y, cz);
      plane.renderOrder = 900;
      plane.raycast = () => {};
      this.layers.push(m);
      this.group.add(plane);
    }
    // puffs along the borders it is bought across, for a sense of volume from low angles
    this.puffMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, flatShading: true });
    const r = rng(region.id.length * 977);
    const edges = gates.map((g) => borderWith(region, g)).filter((e): e is Edge => !!e);
    const puffs: THREE.Matrix4[] = [];
    const posts: (THREE.Vector3 | null)[] = [];
    const postM: THREE.Matrix4[] = [], ropeM: THREE.Matrix4[] = [], flagM: THREE.Matrix4[] = [];
    for (const edge of edges) {
      const [ax, az, bx, bz, nx, nz] = edge;
      const len = Math.hypot(bx - ax, bz - az);
      for (let s = 4; s < len - 2; s += 7 + r() * 5) {
        const t = s / len, px = ax + (bx - ax) * t + nx * (6 + r() * 10), pz = az + (bz - az) * t + nz * (6 + r() * 10);
        const base = Math.max(0, terrainHeight(px, pz));
        for (let k = 0; k < 3; k++) {
          const rad = 2.4 + r() * 2.2;
          puffs.push(placed(px + (r() - 0.5) * 4, base + 3 + k * 2.2 + r() * 2, pz + (r() - 0.5) * 4, r() * 6, rad, rad * 0.65, rad));
        }
      }
      // rope fence with pennants on the border, skipping roads, water and rails
      for (let s = 0; s <= len; s += 3) {
        const t = s / len, px = ax + (bx - ax) * t + nx * 1.2, pz = az + (bz - az) * t + nz * 1.2;
        if (blockedLand(ctx, px, pz, 0.8)) { posts.push(null); continue; }
        const y = terrainHeight(px, pz);
        posts.push(new THREE.Vector3(px, y, pz));
        postM.push(placed(px, y, pz));
        if (posts.length % 4 === 0) flagM.push(placed(px, y + 1.3, pz, r() * 6));
      }
      posts.push(null); // no rope between two edges
    }
    const puffMesh = instanced(new THREE.IcosahedronGeometry(1, 1), this.puffMat, puffs, false);
    if (puffMesh) { puffMesh.receiveShadow = false; puffMesh.raycast = () => {}; this.group.add(puffMesh); }
    {
      const q = new THREE.Quaternion(), fwd = new THREE.Vector3(0, 0, 1);
      for (let i = 0; i + 1 < posts.length; i++) {
        const a = posts[i], b = posts[i + 1];
        if (!a || !b) continue;
        const dir = b.clone().sub(a);
        const l = dir.length();
        q.setFromUnitVectors(fwd, dir.normalize());
        ropeM.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5).setY((a.y + b.y) / 2 + 1.0), q, new THREE.Vector3(1, 1, l)));
      }
      const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.3, 5); postGeo.translate(0, 0.65, 0);
      const ropeGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
      const flagGeo = new THREE.BufferGeometry();
      flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.45, 0, 0.6, -0.22, 0], 3));
      flagGeo.computeVertexNormals();
      addAll(this.fence, instanced(postGeo, mat(PAL.woodDark), postM), instanced(ropeGeo, mat(0xf2e4c4), ropeM, false), instanced(flagGeo, mat(PAL.red, { side: THREE.DoubleSide }), flagM, false));
      this.group.add(this.fence);
    }
    this.sign = forSaleSign(region, edges[0]);
    this.group.add(this.sign);
  }

  /** Starts dissolving the veil (or hides it at once when `animate` is false). */
  reveal(animate: boolean) {
    if (!animate) { this.group.visible = false; this.revealT = 99; return; }
    if (this.revealT < 0) this.revealT = 0;
  }

  /** Puts the veil back (prestige resets the regions). */
  restore() {
    this.revealT = -1;
    this.group.visible = true;
    for (const m of this.layers) m.uniforms.uReveal.value = 0;
    this.puffMat.opacity = 0.85;
    this.fence.scale.y = 1; this.fence.visible = true;
    this.sign.scale.setScalar(1); this.sign.visible = true;
  }

  get revealing(): boolean { return this.revealT >= 0 && this.revealT < 3.2; }

  update(dt: number, tint: THREE.Color) {
    for (const m of this.layers) (m.uniforms.uTint.value as THREE.Color).copy(tint);
    this.puffMat.color.copy(tint);
    if (this.revealT < 0 || this.revealT > 50) return;
    this.revealT += dt;
    const k = Math.min(1, this.revealT / 3);
    const e = k * k * (3 - 2 * k);
    for (const m of this.layers) m.uniforms.uReveal.value = e;
    this.puffMat.opacity = 0.85 * (1 - Math.min(1, k * 1.8));
    this.fence.scale.y = Math.max(0.001, 1 - k * 2);
    this.sign.scale.setScalar(Math.max(0.001, 1 - k * 2.5));
    if (k >= 1) { this.group.visible = false; this.revealT = 99; }
  }
}

type Edge = [number, number, number, number, number, number];

/** The edge `region` shares with `home`: [ax, az, bx, bz, nx, nz] (n points into the region). */
function borderWith(region: RegionDef, home: RegionDef): Edge | null {
  const [x0, z0, x1, z1] = region.rect, [hx0, hz0, hx1, hz1] = home.rect;
  if (Math.abs(x0 - hx1) < 0.5) return [x0, Math.max(z0, hz0), x0, Math.min(z1, hz1), 1, 0];
  if (Math.abs(x1 - hx0) < 0.5) return [x1, Math.max(z0, hz0), x1, Math.min(z1, hz1), -1, 0];
  if (Math.abs(z0 - hz1) < 0.5) return [Math.max(x0, hx0), z0, Math.min(x1, hx1), z0, 0, 1];
  if (Math.abs(z1 - hz0) < 0.5) return [Math.max(x0, hx0), z1, Math.min(x1, hx1), z1, 0, -1];
  return null;
}

/** A wooden board on two posts with the region's name under a red "SATILIK" band, facing the land it is reached from. */
function forSaleSign(region: RegionDef, edge: Edge | undefined): THREE.Group {
  const g = new THREE.Group();
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f3e3c3'; c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#c0392b'; c.fillRect(0, 0, 512, 96);
  c.fillStyle = '#ffffff';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '700 64px Fredoka, system-ui, sans-serif';
  c.fillText('SATILIK', 256, 50);
  c.fillStyle = '#4a2e18';
  let size = 54;
  c.font = `600 ${size}px Fredoka, system-ui, sans-serif`;
  while (c.measureText(region.name).width > 470 && size > 28) { size -= 2; c.font = `600 ${size}px Fredoka, system-ui, sans-serif`; }
  c.fillText(region.name, 256, 170);
  c.strokeStyle = '#6e4325'; c.lineWidth = 12; c.strokeRect(6, 6, 500, 244);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.7), new THREE.MeshLambertMaterial({ map: tex }));
  board.position.y = 2.2;
  const back = box(3.5, 1.8, 0.1, PAL.woodDark, 0, 1.3, -0.07);
  g.add(cyl(0.1, 0.12, 3, PAL.woodDark, -1.4, 0, -0.12, 6), cyl(0.1, 0.12, 3, PAL.woodDark, 1.4, 0, -0.12, 6), back, board);
  const [x, z] = region.sign;
  g.position.set(x, Math.max(0, terrainHeight(x, z)), z);
  g.rotation.y = edge ? Math.atan2(-edge[4], -edge[5]) : Math.atan2(-x, -z); // face across the border it is bought from
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

function veilMaterial(rect: [number, number, number, number], origin: [number, number], radius: number, seed: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: globalUniforms.uTime, uLight: globalUniforms.uLight,
      uRect: { value: new THREE.Vector4(...rect) }, uOrigin: { value: new THREE.Vector2(...origin) },
      uRadius: { value: radius }, uReveal: { value: 0 }, uSeed: { value: seed }, uOpacity: { value: opacity },
      uTint: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      varying vec3 vW;
      uniform float uTime, uRadius, uReveal, uSeed, uOpacity;
      uniform vec4 uRect; uniform vec2 uOrigin; uniform vec3 uTint, uLight;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        vec2 p = vW.xz;
        float d = min(min(p.x - uRect.x, uRect.z - p.x), min(p.y - uRect.y, uRect.w - p.y));
        float edge = smoothstep(-3.0, 16.0, d);
        float n = fbm(p * 0.032 + vec2(uTime * 0.010, uTime * 0.006) + uSeed);
        float n2 = fbm(p * 0.09 - vec2(uTime * 0.02, -uTime * 0.012) + uSeed * 1.7);
        float billow = smoothstep(0.3, 0.75, n * 0.7 + n2 * 0.45);
        float dens = clamp(edge * (0.42 + billow * 0.7), 0.0, 1.0);
        float rr = length(p - uOrigin) + (n - 0.5) * 18.0;
        float front = uReveal * (uRadius + 20.0);
        float mask = smoothstep(front - 16.0, front + 2.0, rr);
        float a = dens * mask * uOpacity;
        if (a < 0.003) discard;
        vec3 col = uTint * mix(vec3(0.76, 0.8, 0.88), vec3(1.05), billow) * mix(vec3(0.62, 0.66, 0.8), vec3(1.0), dot(uLight, vec3(0.333)));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
}
