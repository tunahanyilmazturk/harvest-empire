import * as THREE from 'three';
import { crownGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group } from '../../geom';
import { PAL, mat } from '../../materials';
import { globalUniforms, makeSwayMaterial } from '../../shaders';
import { VOLCANO, terrainHeight } from '../terrain';
import { addAll, byQuality, cottage, drapedStrip, instanced, lantern, placed, plant, rng, scatter, smoke, stand, type SceneryBuild, type SceneryContext } from './shared';

/** Molten rock: a dark crust that drifts and cracks over a glow of its own. */
function lavaMaterial(flow: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: globalUniforms.uTime, uFlow: { value: flow } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec3 vW; uniform float uTime, uFlow;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vW.xz * 0.55; p += vec2(vW.y * 0.4 + uTime * uFlow, vW.y * 0.3 + uTime * uFlow * 0.7);
        float n = noise(p + noise(p * 0.7 + uTime * 0.08) * 1.6), v = abs(n - 0.5) * 2.0;
        float heat = 1.0 - smoothstep(0.0, 0.5, v);
        vec3 c = mix(vec3(0.13, 0.012, 0.006), vec3(0.85, 0.09, 0.008), smoothstep(0.0, 0.55, heat));
        c = mix(c, vec3(1.0, 0.36, 0.03), smoothstep(0.6, 1.0, heat));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Yanardağ (v0.60): a black cone with a lake of lava in its mouth, streams of fire and warm springs of steam. */
export function buildVolcano(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(671), { x: vx, z: vz } = VOLCANO;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(VOLCANO.r - 0.4, 36), lavaMaterial(0.03));
  pool.rotation.x = -Math.PI / 2; pool.position.set(vx, VOLCANO.lava, vz); g.add(pool);

  // ---- streams run down the side that faces the camera and end in glowing pools
  const flow = lavaMaterial(-0.22), beds: THREE.Vector3[] = [];
  for (const [a0, bend, reach, w] of [[0.35, 0.35, 31, 2.6], [1.25, -0.3, 27, 2.1], [2.05, 0.25, 22, 1.7]] as const) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 9; i++) { const f = i / 9, d = VOLCANO.r - 0.8 + f * (reach - VOLCANO.r), a = a0 + Math.sin(f * 4) * bend * 0.5 + f * bend * 0.3; pts.push([vx + Math.cos(a) * d, vz + Math.sin(a) * d]); }
    const s = drapedStrip(pts, w, flow as unknown as THREE.Material, 0.28, 0.8); s.receiveShadow = false; g.add(s);
    const [ex, ez] = pts[9], end = new THREE.Mesh(new THREE.CircleGeometry(w * 1.15, 18), flow);
    end.rotation.x = -Math.PI / 2; end.position.set(ex, terrainHeight(ex, ez) + 0.3, ez); g.add(end);
    for (const [x, z] of pts) beds.push(new THREE.Vector3(x, 0, z));
  }
  const cold = (x: number, z: number, d: number) => !beds.some((b) => Math.hypot(b.x - x, b.z - z) < d);
  const dist = (x: number, z: number) => Math.hypot(x - vx, z - vz);

  // ---- lava rock, thick on the cone; charred trunks; green returning at the edges
  const rock = new THREE.DodecahedronGeometry(1, 0);
  addAll(g, instanced(rock, mat(0x3b3431), scatter(ctx, byQuality(q, [110, 180, 260]), 672, { margin: 1, accept: (x, z) => dist(x, z) > VOLCANO.r + 2 && dist(x, z) < 44 && cold(x, z, 2.6) }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.4 + r() * 1.3, 0.4 + r() * 1.1, 0.5 + r()))));
  const dead = trunkGeometry(0.1, 0.26, 3.4, 5, 1.3, 9);
  addAll(g, instanced(dead, mat(0x2c2624), scatter(ctx, 26, 673, { margin: 3, spacing: 4, accept: (x, z) => dist(x, z) > 27 && dist(x, z) < 40 && cold(x, z, 4) }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.8 + r() * 0.5))));
  const hut: [number, number] = [120, -130];
  const crown = crownGeometry(1.6); crown.translate(0, 3, 0);
  plant(g, r, scatter(ctx, byQuality(q, [16, 24, 34]), 674, { margin: 3, spacing: 4, accept: (x, z) => dist(x, z) > 38 && cold(x, z, 5) && Math.hypot(x - hut[0], z - hut[1]) > 7 }), { trunk: trunkGeometry(0.18, 0.3, 2.2), crown, crownMat: makeSwayMaterial(0x6d8f3e, 0.04) });

  // ---- the watch hut: a seismograph mast, a telescope on the deck
  const watch = group(cottage(5, 2.8, 4, 0xe0d3bb, 0x8a3f30), box(7, 0.3, 3, PAL.plank, 0, 0, 3.4), cyl(0.07, 0.09, 6, PAL.metalDark, 3.4, 0, -1, 6), box(1, 0.06, 1, PAL.metal, 3.4, 5.2, -1), cyl(0.14, 0.2, 1.3, PAL.white, -1.6, 1.4, 3.6, 8), cyl(0.05, 0.05, 1.3, PAL.woodDark, -1.6, 0.3, 3.6, 5));
  watch.children[4].rotation.x = -1; stand(g, watch, hut[0], hut[1], Math.PI + Math.PI / 4);
  g.add(lantern(hut[0] - 4, terrainHeight(hut[0] - 4, hut[1] - 3), hut[1] - 3));

  const plume = smoke(g, new THREE.Vector3(vx, VOLCANO.lava + 2, vz), { color: 0x8d8580, count: byQuality(q, [9, 12, 15]), size: 4.6, rise: 26, drift: 11, opacity: 0.42, speed: 0.05 });
  const vents = [[72, -132], [112, -172], [108, -126]].map(([x, z]) => {
    stand(g, group(cyl(0.7, 1.3, 0.7, 0x4a403a, 0, 0, 0, 9)), x, z);
    return smoke(g, new THREE.Vector3(x, terrainHeight(x, z) + 0.6, z), { color: 0xf0f0ec, count: 5, size: 0.8, rise: 5, drift: 1.6, opacity: 0.4 });
  });
  // sparks thrown up from the mouth
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xff8a2a }), byQuality(q, [14, 22, 32]));
  sparks.frustumCulled = false; g.add(sparks);
  const m = new THREE.Matrix4();
  return {
    group: g,
    update(t) {
      plume(t); vents.forEach((v) => v(t));
      for (let i = 0; i < sparks.count; i++) {
        const k = (t * 0.42 + i * 0.618) % 1, a = i * 2.4 + Math.floor(t * 0.42 + i * 0.618), d = k * (2 + (i % 4) * 1.4), s = 1 - k * 0.7;
        m.makeScale(s, s, s).setPosition(vx + Math.cos(a) * d, VOLCANO.lava + (9 + (i % 5) * 1.6) * k - 13 * k * k, vz + Math.sin(a) * d);
        sparks.setMatrixAt(i, m);
      }
      sparks.instanceMatrix.needsUpdate = true;
    },
  };
}
