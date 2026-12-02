import * as THREE from 'three';
import { BlockId, isSolid } from './blocks.js';
import { World, WORLD_SIZE, SODA_LEVEL } from './world.js';
import { makeBox, applyTint } from './effects.js';

// The Veggie Portal (in the main world), The Veggie Patch boss arena, and a
// small router that sends block lookups to whichever of the two you're in.

export const LEAVES_TO_OPEN = 15; // Veggie Leaves needed to open the portal

const PORTAL_DISTANCE = 40; // blocks from the spawn point
const FRAME_WIDTH = 4;
const FRAME_HEIGHT = 5;
const MESSAGE_COOLDOWN = 3;

// The arena floats far away from the main world so the two never see each other.
export const ARENA = { x: 1000, y: 60, z: 1000, radius: 18 };
const ARENA_SKY = new THREE.Color('#1c3322');
const ARENA_FOG = new THREE.Color('#22402a');
const ARENA_TINT = new THREE.Color(0.68, 0.8, 0.66);

const isArenaX = (x) => x > 500;

// ---------- Realm router ----------
// Player, mobs, boss and combat all talk to this instead of a specific world.

export class Realms {
  constructor(main, arena) {
    this.main = main;
    this.arena = arena;
  }

  pick(x) {
    return isArenaX(x) ? this.arena : this.main;
  }

  getBlock(x, y, z) {
    return this.pick(x).getBlock(x, y, z);
  }

  isSolidForCollision(x, y, z) {
    return this.pick(x).isSolidForCollision(x, y, z);
  }

  inBounds(x, y, z) {
    return this.pick(x).inBounds(x, y, z);
  }

  topSolidY(x, z) {
    return this.pick(x).topSolidY(x, z);
  }

  raycast(origin, direction, maxDistance) {
    return this.pick(origin.x).raycast(origin, direction, maxDistance);
  }

  // Only the main world can be edited.
  setBlock(x, y, z, id) {
    return isArenaX(x) ? false : this.main.setBlock(x, y, z, id);
  }
}

// ---------- The Veggie Patch ----------

const SOIL = 1; // drawn soil block
const HIDDEN = 2; // solid but drawn by a decoration (pillars, towers)

export class VeggiePatch {
  constructor(scene) {
    this.scene = scene;
    this.size = ARENA.radius * 2 + 9;
    this.height = 40;
    this.x0 = ARENA.x - Math.floor(this.size / 2);
    this.y0 = ARENA.y - 10;
    this.z0 = ARENA.z - Math.floor(this.size / 2);
    this.data = new Uint8Array(this.size * this.size * this.height);
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.center = new THREE.Vector3(ARENA.x + 0.5, ARENA.y + 1, ARENA.z + 0.5); // standing height
    this.carve();
    this.buildMesh();
    this.buildDecorations();
  }

  // ----- Block access (same shape as World's) -----

  localIndex(x, y, z) {
    const lx = x - this.x0;
    const ly = y - this.y0;
    const lz = z - this.z0;
    if (lx < 0 || ly < 0 || lz < 0 || lx >= this.size || ly >= this.height || lz >= this.size) return -1;
    return (ly * this.size + lz) * this.size + lx;
  }

  cell(x, y, z) {
    const i = this.localIndex(x, y, z);
    return i < 0 ? 0 : this.data[i];
  }

  setCell(x, y, z, value) {
    const i = this.localIndex(x, y, z);
    if (i >= 0) this.data[i] = value;
  }

  getBlock(x, y, z) {
    return this.cell(x, y, z) ? BlockId.ROCK_CANDY : BlockId.AIR; // any solid id works for collision
  }

  isSolidForCollision(x, y, z) {
    return this.cell(x, y, z) !== 0; // no invisible walls: you can fall off
  }

  inBounds(x, y, z) {
    return this.localIndex(x, y, z) >= 0;
  }

  topSolidY(x, z) {
    for (let y = this.y0 + this.height - 1; y >= this.y0; y--) if (this.cell(x, y, z)) return y;
    return -1;
  }

  // ----- Shape -----

  carve() {
    const R = ARENA.radius;
    for (let dx = -R - 1; dx <= R + 1; dx++) {
      for (let dz = -R - 1; dz <= R + 1; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > R + 0.3) continue;
        // Flat top, rough cone underneath.
        const wobble = Math.sin(dx * 1.7 + dz * 0.9) * 0.8 + Math.cos(dz * 1.3 - dx * 0.4) * 0.8;
        const depth = Math.max(1, Math.floor((1 - d / (R + 0.5)) * 9 + wobble + 1));
        for (let y = 0; y < depth; y++) this.setCell(ARENA.x + dx, ARENA.y - y, ARENA.z + dz, SOIL);
      }
    }
  }

  buildMesh() {
    const positions = [];
    const colors = [];
    const indices = [];
    const faces = [
      { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.8 },
      { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.8 },
      { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
      { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
      { dir: [0, 0, 1], corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.9 },
      { dir: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.7 },
    ];
    const top = new THREE.Color('#5b3b22');
    const side = new THREE.Color('#40281a');
    const c = new THREE.Color();
    for (let ly = 0; ly < this.height; ly++) {
      for (let lz = 0; lz < this.size; lz++) {
        for (let lx = 0; lx < this.size; lx++) {
          const x = this.x0 + lx;
          const y = this.y0 + ly;
          const z = this.z0 + lz;
          if (this.cell(x, y, z) !== SOIL) continue;
          const jitter = 0.85 + (((x * 73856093) ^ (z * 19349663) ^ (y * 83492791)) & 255) / 255 * 0.25;
          for (const f of faces) {
            if (this.cell(x + f.dir[0], y + f.dir[1], z + f.dir[2]) === SOIL) continue;
            const base = positions.length / 3;
            c.copy(f.dir[1] === 1 ? top : side).multiplyScalar(f.shade * jitter);
            for (const [cx, cy, cz] of f.corners) {
              positions.push(x + cx, y + cy, z + cz);
              colors.push(c.r, c.g, c.b);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    this.soilMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.group.add(new THREE.Mesh(geometry, this.soilMaterial));
  }

  // Giant carrots and celery stalks around the rim.
  buildDecorations() {
    const decor = new THREE.Group();
    const count = 10;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.3;
      const r = ARENA.radius - 1.2;
      const x = Math.floor(ARENA.x + Math.cos(a) * r);
      const z = Math.floor(ARENA.z + Math.sin(a) * r);
      const y = this.topSolidY(x, z) + 1;
      if (y <= 0) continue;
      const pillar = i % 2 ? this.makeCarrot() : this.makeCelery();
      pillar.position.set(x + 0.5, y, z + 0.5);
      pillar.rotation.y = Math.random() * Math.PI;
      decor.add(pillar);
      const tall = i % 2 ? 7 : 9;
      for (let h = 0; h < tall; h++) this.setCell(x, y + h, z, HIDDEN);
    }
    applyTint(this.collect(decor), ARENA_TINT);
    this.group.add(decor);
  }

  collect(object) {
    const list = [];
    object.traverse((o) => o.isMesh && o.material.userData.base && list.push(o.material));
    return list;
  }

  makeCarrot() {
    const g = new THREE.Group();
    const widths = [1.9, 1.7, 1.45, 1.2, 0.95, 0.7, 0.45, 0.25];
    widths.forEach((w, i) => {
      g.add(makeBox(w, 0.9, w, i % 2 ? '#f58b26' : '#ee7a1a', 0, 0.45 + i * 0.85, 0));
      if (i % 2 === 0) g.add(makeBox(w + 0.04, 0.06, w + 0.04, '#c8580f', 0, 0.7 + i * 0.85, 0));
    });
    // Carrot leaves at the bottom, like it was planted upside down.
    for (const [x, z] of [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) {
      const leaf = makeBox(0.3, 1.4, 0.3, '#3fbf3f', x, 0.5, z);
      leaf.rotation.set(z * 0.6, 0, -x * 0.6);
      g.add(leaf);
    }
    return g;
  }

  makeCelery() {
    const g = new THREE.Group();
    g.add(makeBox(1.3, 8.5, 1.0, '#b6e07a', 0, 4.25, 0));
    for (const x of [-0.45, 0, 0.45]) g.add(makeBox(0.12, 8.5, 1.04, '#8fc25a', x, 4.25, 0)); // ribs
    for (const [x, z, h] of [[0, 0, 1.6], [-0.5, 0.2, 1.2], [0.5, -0.2, 1.3], [0.2, 0.4, 1.0]]) {
      g.add(makeBox(0.9, h, 0.9, '#5fbf3f', x, 8.5 + h / 2, z));
    }
    return g;
  }
}
VeggiePatch.prototype.raycast = World.prototype.raycast; // same voxel DDA, using this.getBlock

// ---------- The Veggie Portal (main world) ----------

const portalVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const portalFragment = /* glsl */ `
  uniform float time;
  uniform float mode;      // 0 locked, 1 open, 2 gold
  uniform float progress;  // leaves collected / needed
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * vec2(2.0, 3.0);
    float r = length(p);
    float a = atan(p.y, p.x);
    float swirl = sin(a * 3.0 + r * 6.0 - time * 3.0) * 0.5 + 0.5;
    float ripple = sin(r * 10.0 - time * 4.0) * 0.5 + 0.5;
    float edge = smoothstep(1.4, 0.4, r);

    vec3 color;
    float alpha;
    if (mode < 0.5) {
      // Dark and sleepy, with a hint of green as leaves come in.
      color = mix(vec3(0.03, 0.02, 0.06), vec3(0.06, 0.18, 0.08), swirl * (0.25 + progress * 0.6));
      alpha = 0.85;
    } else if (mode < 1.5) {
      vec3 green = vec3(0.25, 0.95, 0.35);
      vec3 purple = vec3(0.6, 0.2, 0.95);
      color = mix(purple, green, swirl);
      color = mix(color, vec3(0.9, 1.0, 0.9), pow(ripple, 6.0) * 0.4 * edge);
      color *= 0.75 + 0.5 * edge;
      alpha = 0.92;
    } else {
      vec3 gold = vec3(1.0, 0.8, 0.25);
      vec3 light = vec3(1.0, 0.95, 0.7);
      color = mix(gold * 0.8, light, swirl * 0.6 + pow(ripple, 8.0) * 0.4);
      alpha = 0.9;
    }
    gl_FragColor = vec4(color, alpha);
  }
`;

function makeSignTexture(lines) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(42, 20, 60, 0.85)';
  ctx.strokeStyle = '#8ee04f';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 116, 28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 34px Fredoka, "Trebuchet MS", sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, 256, 64 + (i - (lines.length - 1) / 2) * 40));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Portal {
  // saved: { x, y, z, axis, state } or null (then a spot is found and built).
  constructor({ scene, world, particles, spawnPoint, saved }) {
    this.scene = scene;
    this.world = world;
    this.particles = particles;
    this.state = 'locked'; // 'locked' | 'open' | 'defeated'
    this.leaves = 0;
    this.messageTimer = 0;
    this.time = 0;
    this.onMessage = null;
    this.onAnnounce = null;
    this.onEnter = null;

    if (saved && ['x', 'y', 'z'].every((k) => Number.isInteger(saved[k])) && (saved.axis === 'x' || saved.axis === 'z')) {
      Object.assign(this, { x: saved.x, y: saved.y, z: saved.z, axis: saved.axis });
      if (['locked', 'open', 'defeated'].includes(saved.state)) this.state = saved.state;
      // The frame blocks are already part of the saved world edits.
    } else {
      this.chooseSpot(spawnPoint);
      this.buildFrame();
    }

    this.computeCells();
    this.buildVisuals();
    this.applyState();
  }

  // ----- Placement -----

  // Along `axis` the frame is 4 wide; the portal faces the other horizontal axis.
  cellsAlong(i) {
    return this.axis === 'x' ? [this.x + i, this.z] : [this.x, this.z + i];
  }

  chooseSpot(spawn) {
    const w = this.world;
    let best = null;
    for (let x = 3; x < WORLD_SIZE - 6; x++) {
      for (let z = 3; z < WORLD_SIZE - 6; z++) {
        for (const axis of ['x', 'z']) {
          // Footprint: 4 along the axis, 3 deep (in front, under, behind).
          const heights = [];
          let ok = true;
          for (let i = 0; i < FRAME_WIDTH && ok; i++) {
            for (let j = -1; j <= 1 && ok; j++) {
              const fx = axis === 'x' ? x + i : x + j;
              const fz = axis === 'x' ? z + j : z + i;
              const top = w.topSolidY(fx, fz);
              const id = w.getBlock(fx, top, fz);
              if (top <= SODA_LEVEL || (id !== BlockId.FROSTING && id !== BlockId.SUGAR_SAND)) ok = false;
              heights.push(top);
            }
          }
          if (!ok) continue;
          const spread = Math.max(...heights) - Math.min(...heights);
          if (spread > 1) continue;
          const cx = axis === 'x' ? x + 2 : x + 0.5;
          const cz = axis === 'x' ? z + 0.5 : z + 2;
          const dist = Math.hypot(cx - spawn.x, cz - spawn.z);
          const score = Math.abs(dist - PORTAL_DISTANCE) + spread * 3;
          if (!best || score < best.score) best = { x, z, axis, y: Math.max(...heights) + 1, score };
        }
      }
    }
    if (!best) {
      // Tiny or watery world: just use a corner and flatten it.
      best = { x: 4, z: 4, axis: 'x', y: Math.max(SODA_LEVEL + 2, w.topSolidY(5, 4) + 1) };
    }
    Object.assign(this, { x: best.x, y: best.y, z: best.z, axis: best.axis });
  }

  buildFrame() {
    const changes = [];
    const set = (x, y, z, id) => changes.push({ x, y, z, id });
    for (let i = -1; i <= FRAME_WIDTH; i++) {
      for (let j = -2; j <= 2; j++) {
        const fx = this.axis === 'x' ? this.x + i : this.x + j;
        const fz = this.axis === 'x' ? this.z + j : this.z + i;
        // Level the ground under and around the frame, and clear the space above it.
        for (let y = this.y - 3; y < this.y; y++) {
          if (!isSolid(this.world.getBlock(fx, y, fz))) set(fx, y, fz, y === this.y - 1 ? BlockId.FROSTING : BlockId.CAKE);
        }
        for (let y = this.y; y < this.y + FRAME_HEIGHT + 2; y++) {
          if (this.world.getBlock(fx, y, fz) !== BlockId.AIR) set(fx, y, fz, BlockId.AIR);
        }
      }
    }
    for (const { x, y, z, glow } of this.frameCells()) set(x, y, z, glow ? BlockId.GUMMY_CRYSTAL : BlockId.LICORICE_WOOD);
    this.world.setBlocks(changes);
  }

  frameCells() {
    const cells = [];
    for (let i = 0; i < FRAME_WIDTH; i++) {
      for (let h = 0; h < FRAME_HEIGHT; h++) {
        const edge = i === 0 || i === FRAME_WIDTH - 1 || h === 0 || h === FRAME_HEIGHT - 1;
        if (!edge) continue;
        const [x, z] = this.cellsAlong(i);
        const corner = (i === 0 || i === FRAME_WIDTH - 1) && (h === 0 || h === FRAME_HEIGHT - 1);
        const middle = (i === 0 || i === FRAME_WIDTH - 1) && h === 2;
        cells.push({ x, y: this.y + h, z, glow: corner || middle });
      }
    }
    return cells;
  }

  computeCells() {
    this.frame = this.frameCells();
    this.frameKeys = new Set(this.frame.map(({ x, y, z }) => `${x},${y},${z}`));
    this.insideKeys = new Set();
    for (let i = 1; i < FRAME_WIDTH - 1; i++) {
      for (let h = 1; h < FRAME_HEIGHT - 1; h++) {
        const [x, z] = this.cellsAlong(i);
        this.insideKeys.add(`${x},${this.y + h},${z}`);
      }
    }
    // Center of the opening, and the spot in front where you come back out.
    const mid = FRAME_WIDTH / 2;
    this.center = this.axis === 'x'
      ? new THREE.Vector3(this.x + mid, this.y + FRAME_HEIGHT / 2, this.z + 0.5)
      : new THREE.Vector3(this.x + 0.5, this.y + FRAME_HEIGHT / 2, this.z + mid);
  }

  // Frame blocks can't be broken, and nothing can be placed in the opening.
  isProtected(x, y, z) {
    const key = `${x},${y},${z}`;
    return this.frameKeys.has(key) || this.insideKeys.has(key);
  }

  // Area resource nodes should stay out of.
  isReserved(x, y, z) {
    const c = this.center;
    return Math.abs(x + 0.5 - c.x) < 4.5 && Math.abs(z + 0.5 - c.z) < 4.5 && y >= this.y - 1 && y <= this.y + FRAME_HEIGHT;
  }

  // Where to put the player when they come back from the arena, facing the portal.
  exitPoint() {
    const out = this.axis === 'x' ? new THREE.Vector3(0, 0, 2.2) : new THREE.Vector3(2.2, 0, 0);
    const position = new THREE.Vector3(this.center.x, this.y, this.center.z).add(out);
    const yaw = this.axis === 'x' ? 0 : Math.PI / 2; // looking back toward the frame
    return { position, yaw };
  }

  // ----- Visuals -----

  buildVisuals() {
    this.group = new THREE.Group();
    this.scene.add(this.group);

    // The surface inside the frame.
    this.surfaceMaterial = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, mode: { value: 0 }, progress: { value: 0 } },
      vertexShader: portalVertex,
      fragmentShader: portalFragment,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(FRAME_WIDTH - 2, FRAME_HEIGHT - 2), this.surfaceMaterial);
    surface.position.copy(this.center);
    if (this.axis === 'z') surface.rotation.y = Math.PI / 2;
    this.group.add(surface);

    // A glowing shell over each frame block: brighter with every leaf, gold once the boss is beaten.
    this.shellMaterial = new THREE.MeshBasicMaterial({
      color: '#5fff7a',
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shellGeometry = new THREE.BoxGeometry(1.08, 1.08, 1.08);
    for (const { x, y, z } of this.frame) {
      const shell = new THREE.Mesh(shellGeometry, this.shellMaterial);
      shell.position.set(x + 0.5, y + 0.5, z + 0.5);
      this.group.add(shell);
    }

    // Sparkles drifting in the opening.
    const count = 24;
    this.sparkles = [];
    const sparkGeometry = new THREE.BufferGeometry();
    sparkGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    this.sparkMaterial = new THREE.PointsMaterial({
      color: '#8effa0',
      size: 0.12,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkPoints = new THREE.Points(sparkGeometry, this.sparkMaterial);
    this.sparkPoints.frustumCulled = false;
    this.group.add(this.sparkPoints);
    for (let i = 0; i < count; i++) this.sparkles.push({ seed: Math.random() * 100, speed: 0.3 + Math.random() * 0.5 });

    // Floating sign.
    this.signMaterial = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
    this.sign = new THREE.Sprite(this.signMaterial);
    this.sign.scale.set(4.4, 1.1, 1);
    this.sign.position.copy(this.center).add(new THREE.Vector3(0, FRAME_HEIGHT / 2 + 1.1, 0));
    this.group.add(this.sign);
  }

  setSign(lines) {
    if (this.signMaterial.map) this.signMaterial.map.dispose();
    this.signMaterial.map = makeSignTexture(lines);
    this.signMaterial.needsUpdate = true;
  }

  applyState() {
    const modes = { locked: 0, open: 1, defeated: 2 };
    this.surfaceMaterial.uniforms.mode.value = modes[this.state];
    if (this.state === 'locked') {
      this.setSign(['Collect ' + LEAVES_TO_OPEN + ' Veggie Leaves', 'to enter']);
      this.shellMaterial.color.set('#5fff7a');
      this.shellMaterial.blending = THREE.AdditiveBlending;
    } else if (this.state === 'open') {
      this.setSign(['The Veggie Portal is open!', 'Walk in to face the Villain']);
      this.shellMaterial.color.set('#9b6bff');
      this.shellMaterial.blending = THREE.AdditiveBlending;
    } else {
      this.setSign(['Champion of the', 'Candy Kingdom!']);
      this.shellMaterial.color.set('#ffc93a');
      this.shellMaterial.blending = THREE.NormalBlending;
      this.shellMaterial.opacity = 0.85;
    }
    this.shellMaterial.needsUpdate = true;
  }

  setState(state) {
    this.state = state;
    this.applyState();
  }

  // Called whenever the leaf count changes.
  setLeaves(count) {
    this.leaves = count;
    this.surfaceMaterial.uniforms.progress.value = Math.min(1, count / LEAVES_TO_OPEN);
    if (this.state === 'locked' && count >= LEAVES_TO_OPEN) {
      this.setState('open');
      this.particles.burst(this.center, { count: 120, colors: ['#5fff7a', '#9b6bff', '#c8ffb0', '#ffffff'], speed: 7, size: 0.2, life: 1.4, gravity: 4 });
      if (this.onAnnounce) this.onAnnounce('The Veggie Portal is open!');
    }
  }

  toJSON() {
    return { x: this.x, y: this.y, z: this.z, axis: this.axis, state: this.state };
  }

  // ----- Per-frame -----

  update(dt, player) {
    this.time += dt;
    this.messageTimer = Math.max(0, this.messageTimer - dt);
    this.surfaceMaterial.uniforms.time.value = this.time;

    // Frame glow.
    if (this.state === 'locked') {
      this.shellMaterial.opacity = 0.04 + 0.36 * Math.min(1, this.leaves / LEAVES_TO_OPEN);
    } else if (this.state === 'open') {
      this.shellMaterial.opacity = 0.4 + Math.sin(this.time * 3) * 0.12;
    }

    // Sparkles: a few faint ones while locked, lots of bright ones when open.
    const open = this.state === 'open';
    const gold = this.state === 'defeated';
    this.sparkMaterial.opacity = open ? 0.95 : gold ? 0.8 : 0.35;
    this.sparkMaterial.color.set(gold ? '#fff2a0' : '#8effa0');
    const visible = open || gold ? this.sparkles.length : 6;
    const pos = this.sparkPoints.geometry.getAttribute('position');
    const halfW = (FRAME_WIDTH - 2) / 2;
    const halfH = (FRAME_HEIGHT - 2) / 2;
    this.sparkles.forEach((s, i) => {
      const t = this.time * s.speed + s.seed;
      const u = Math.sin(t * 1.3 + s.seed) * halfW * 0.9;
      const v = ((t * 0.4 + s.seed) % 1) * halfH * 2 - halfH;
      const depth = Math.sin(t * 2.1) * 0.15;
      const hidden = i >= visible ? -1000 : 0;
      if (this.axis === 'x') pos.setXYZ(i, this.center.x + u, this.center.y + v + hidden, this.center.z + depth);
      else pos.setXYZ(i, this.center.x + depth, this.center.y + v + hidden, this.center.z + u);
    });
    pos.needsUpdate = true;
    this.sign.position.y = this.center.y + FRAME_HEIGHT / 2 + 1.1 + Math.sin(this.time * 1.5) * 0.08;

    // Walking into the opening.
    if (this.playerInside(player)) {
      if (this.state === 'locked' && this.messageTimer <= 0) {
        this.messageTimer = MESSAGE_COOLDOWN;
        if (this.onMessage) this.onMessage(`The portal needs ${LEAVES_TO_OPEN} Veggie Leaves (you have ${this.leaves}).`);
      } else if (this.state === 'open' && this.onEnter) {
        this.onEnter();
      }
    }
  }

  playerInside(player) {
    const p = player.position;
    const c = this.center;
    const halfW = (FRAME_WIDTH - 2) / 2;
    const along = this.axis === 'x' ? p.x - c.x : p.z - c.z;
    const across = this.axis === 'x' ? p.z - c.z : p.x - c.x;
    return Math.abs(along) < halfW + 0.2 && Math.abs(across) < 0.55 && p.y < this.y + FRAME_HEIGHT - 1 && p.y + 1.8 > this.y + 1;
  }

  // Bearing for the on-screen compass: angle relative to where the player looks, and distance.
  bearing(player) {
    const dx = this.center.x - player.position.x;
    const dz = this.center.z - player.position.z;
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    const rx = Math.cos(player.yaw);
    const rz = -Math.sin(player.yaw);
    return { angle: Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz), distance: Math.hypot(dx, dz) };
  }
}

// Stormy sky settings for the arena (used by sky.js while you're there).
export const ARENA_ATMOSPHERE = { sky: ARENA_SKY, fog: ARENA_FOG, tint: ARENA_TINT, daylight: 0.45 };
