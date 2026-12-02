import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BlockId, isSolid } from './blocks.js';
import { WORLD_SIZE, WORLD_HEIGHT, SODA_LEVEL } from './world.js';
import { showPickup } from './inventory.js';
import { blockGeometry } from './effects.js';

// Resource nodes: little candy decorations that drop blocks when broken.
// Each node type is one merged geometry shared by every node of that type, and
// all nodes share two materials, so each node costs a single draw call.

const RESPAWN_TIME = 180; // seconds after breaking (3 minutes)
const MAX_NODES = 80;
const PICKUP_DELAY = 0.5; // let drops fly out before they can be collected
const DROP_LIFETIME = 300;

// ---------- Geometry helpers ----------

const FACE_SHADE = [0.82, 0.82, 1.0, 0.55, 0.92, 0.72];
const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

// part(w, h, d, color, x, y, z, [rx, ry, rz]) -> a colored, shaded, positioned box.
function part(w, h, d, color, x, y, z, rot = [0, 0, 0]) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const c = new THREE.Color(color);
  const colors = [];
  for (let face = 0; face < 6; face++) {
    for (let v = 0; v < 4; v++) colors.push(c.r * FACE_SHADE[face], c.g * FACE_SHADE[face], c.b * FACE_SHADE[face]);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  tmpQuat.setFromEuler(tmpEuler.set(rot[0], rot[1], rot[2]));
  g.applyMatrix4(tmpMatrix.compose(new THREE.Vector3(x, y, z), tmpQuat, new THREE.Vector3(1, 1, 1)));
  return g;
}

// Deterministic jitter so every node of a type looks the same (geometry is shared).
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ---------- Node models (feet at y = 0, roughly within one block) ----------

function buildLicoriceBush() {
  const parts = [];
  const r = seeded(11);
  const stalks = [[-0.22, -0.15], [0.2, -0.2], [0, 0.18], [-0.15, 0.25], [0.25, 0.15]];
  for (const [bx, bz] of stalks) {
    const height = 6 + Math.floor(r() * 3);
    const phase = r() * 6;
    for (let i = 0; i < height; i++) {
      const a = phase + i * 0.9;
      parts.push(part(0.12, 0.12, 0.12, i % 2 ? '#ff3355' : '#c8102e', bx + Math.cos(a) * 0.05, 0.06 + i * 0.11, bz + Math.sin(a) * 0.05, [0, a, 0.2]));
    }
  }
  parts.push(part(0.7, 0.06, 0.7, '#8a0f22', 0, 0.03, 0));
  return parts;
}

function buildLicoriceRock() {
  return [
    part(0.85, 0.45, 0.75, '#3a0d14', 0, 0.22, 0),
    part(0.6, 0.3, 0.55, '#2a080e', -0.1, 0.55, 0.05),
    part(0.4, 0.25, 0.4, '#5a1220', 0.2, 0.5, -0.15),
    part(0.3, 0.2, 0.3, '#22070b', -0.3, 0.15, 0.35),
    part(0.25, 0.18, 0.25, '#7a1a2a', 0.15, 0.75, 0.05),
    part(0.28, 0.2, 0.25, '#22070b', 0.38, 0.12, 0.25),
    part(0.12, 0.05, 0.3, '#a8263a', -0.2, 0.71, -0.05),
  ];
}

function buildFrostingSwirl() {
  const parts = [];
  const widths = [0.9, 0.78, 0.64, 0.5, 0.36, 0.22, 0.1];
  widths.forEach((w, i) => parts.push(part(w, 0.14, w, i % 2 ? '#ffb3dc' : '#ff8fcb', 0, 0.07 + i * 0.13, 0, [0, i * 0.45, 0])));
  const sprinkles = ['#4fc3ff', '#ffe14d', '#5fe07a', '#ffffff', '#b98bff'];
  const r = seeded(7);
  for (let i = 0; i < 10; i++) {
    const a = r() * Math.PI * 2;
    const level = Math.floor(r() * 4);
    const rad = widths[level] / 2;
    parts.push(part(0.06, 0.03, 0.03, sprinkles[i % 5], Math.cos(a) * rad, 0.14 + level * 0.13, Math.sin(a) * rad, [0, r() * 3, 0]));
  }
  return parts;
}

function buildCakeStump() {
  const parts = [];
  // A wedge: slabs that get shallower toward the tip.
  const depths = [0.8, 0.64, 0.48, 0.32, 0.16];
  depths.forEach((d, i) => {
    const x = -0.36 + i * 0.18;
    parts.push(part(0.18, 0.25, d, '#c9a8ff', x, 0.125, 0));
    parts.push(part(0.18, 0.06, d + 0.01, '#fff4fb', x, 0.28, 0)); // cream filling
    parts.push(part(0.18, 0.22, d, '#b98bff', x, 0.42, 0));
    parts.push(part(0.185, 0.08, d + 0.02, '#ffd9f2', x, 0.57, 0)); // frosting top
  });
  parts.push(part(0.2, 0.2, 0.2, '#e8322a', -0.33, 0.71, 0)); // cherry
  parts.push(part(0.14, 0.24, 0.14, '#e8322a', -0.33, 0.71, 0));
  parts.push(part(0.03, 0.18, 0.03, '#3f8f3a', -0.3, 0.88, 0, [0, 0, -0.4]));
  parts.push(part(0.06, 0.04, 0.04, '#ffffff', -0.38, 0.77, 0.08));
  return parts;
}

function buildGeode() {
  const parts = [part(0.75, 0.2, 0.7, '#4a3a66', 0, 0.1, 0), part(0.5, 0.12, 0.45, '#3a2d52', 0.05, 0.25, 0)];
  const crystals = [
    [0, 0.8, 0.2, '#b98bff', 0, 0, 0],
    [-0.2, 0.55, 0.16, '#d6b8ff', 0.1, 0, 0.35],
    [0.22, 0.6, 0.17, '#9b6bff', -0.1, 0, -0.35],
    [0.05, 0.45, 0.14, '#e4d0ff', 0.4, 0, 0.1],
    [-0.1, 0.4, 0.13, '#9b6bff', -0.4, 0, -0.1],
  ];
  for (const [x, h, w, color, rx, , rz] of crystals) {
    const z = rx * 0.4;
    parts.push(part(w, h, w, color, x, 0.2 + h / 2, z, [rx, 0.4, rz]));
    parts.push(part(w * 0.55, 0.1, w * 0.55, '#ffffff', x + Math.sin(-rz) * h * 0.5, 0.2 + h + 0.02, z + Math.sin(rx) * h * 0.5, [rx, 0.4, rz]));
  }
  return parts;
}

function gumdrop(parts, x, y, z, color) {
  parts.push(part(0.3, 0.18, 0.3, color, x, y + 0.09, z));
  parts.push(part(0.22, 0.1, 0.22, color, x, y + 0.23, z));
  parts.push(part(0.1, 0.05, 0.1, color, x, y + 0.3, z));
  parts.push(part(0.04, 0.02, 0.04, '#ffffff', x + 0.08, y + 0.2, z + 0.15)); // sugar sparkle
}

function buildGumdropPile() {
  const parts = [];
  const limes = ['#8ee04f', '#a8f070', '#6cc23e'];
  [[-0.2, -0.15], [0.18, -0.18], [0, 0.2]].forEach(([x, z], i) => gumdrop(parts, x, 0, z, limes[i]));
  [[-0.08, -0.05], [0.12, 0.05]].forEach(([x, z], i) => gumdrop(parts, x, 0.24, z, limes[(i + 1) % 3]));
  gumdrop(parts, 0.02, 0.48, 0, '#8ee04f');
  return parts;
}

function buildTaffyTwist() {
  const parts = [part(0.36, 0.08, 0.36, '#fff4fb', 0, 0.04, 0)];
  for (let i = 0; i < 9; i++) {
    parts.push(part(0.22, 0.12, 0.22, i % 2 ? '#ffffff' : '#ff9a3c', 0, 0.14 + i * 0.12, 0, [0, i * 0.4, 0]));
  }
  parts.push(part(0.3, 0.06, 0.3, '#ff9a3c', 0, 1.24, 0, [0, 0.2, 0]));
  parts.push(part(0.12, 0.1, 0.12, '#ffffff', 0, 1.31, 0));
  return parts;
}

function buildSugarDune() {
  const parts = [];
  [[1.0, '#fff1a8'], [0.78, '#ffe98a'], [0.56, '#fff1a8'], [0.34, '#ffe98a'], [0.16, '#fff8cc']].forEach(([w, color], i) =>
    parts.push(part(w, 0.12, w * 0.85, color, 0.03 * i, 0.06 + i * 0.11, 0)),
  );
  const r = seeded(5);
  for (let i = 0; i < 12; i++) {
    const level = Math.floor(r() * 4);
    const w = [1.0, 0.78, 0.56, 0.34][level];
    parts.push(part(0.04, 0.04, 0.04, '#ffffff', (r() - 0.5) * w, 0.13 + level * 0.11, (r() - 0.5) * w * 0.8));
  }
  return parts;
}

function buildCottonBush() {
  const parts = [part(0.08, 0.55, 0.08, '#2a1a2e', 0, 0.275, 0), part(0.09, 0.05, 0.09, '#4a2a4e', 0, 0.2, 0)];
  const puffs = [
    [0, 0.72, 0, 0.42, '#ffb3dc'],
    [-0.2, 0.66, 0.08, 0.3, '#a8d8ff'],
    [0.2, 0.68, -0.06, 0.32, '#ffc4e4'],
    [0.04, 0.68, 0.2, 0.28, '#a8d8ff'],
    [-0.04, 0.7, -0.2, 0.3, '#ffb3dc'],
    [0.02, 0.92, 0.02, 0.26, '#ffd6ec'],
  ];
  for (const [x, y, z, s, color] of puffs) parts.push(part(s, s * 0.85, s, color, x, y, z));
  return parts;
}

function buildGummySpike() {
  return [
    part(0.5, 0.1, 0.45, '#6a1f60', 0, 0.05, 0),
    part(0.24, 1.0, 0.24, '#ff4fe0', 0, 0.55, 0, [0.05, 0.3, 0.05]),
    part(0.12, 0.16, 0.12, '#ffd0f8', 0.02, 1.08, 0.02, [0.05, 0.3, 0.05]),
    part(0.16, 0.55, 0.16, '#ff8af0', -0.17, 0.32, 0.08, [0.2, 0, 0.35]),
    part(0.14, 0.45, 0.14, '#ff2fd0', 0.16, 0.27, -0.1, [-0.25, 0, -0.35]),
    part(0.12, 0.35, 0.12, '#ff8af0', 0.08, 0.22, 0.18, [0.4, 0, -0.1]),
  ];
}

// ---------- Node types ----------
// `where` names a placement rule (see `spotMatches`).

export const NODE_TYPES = {
  licoriceBush: { name: 'Licorice Bush', block: BlockId.LICORICE_WOOD, drop: [3, 5], health: 3, count: 10, where: 'hills', colors: ['#ff3355', '#c8102e'], build: buildLicoriceBush },
  licoriceRock: { name: 'Licorice Rock', block: BlockId.LICORICE_WOOD, drop: [4, 6], health: 5, count: 7, where: 'hillsideOrCave', colors: ['#3a0d14', '#5a1220', '#a8263a'], build: buildLicoriceRock },
  frostingSwirl: { name: 'Frosting Swirl', block: BlockId.FROSTING, drop: [4, 6], health: 4, count: 9, where: 'field', colors: ['#ff8fcb', '#ffb3dc', '#ffffff'], build: buildFrostingSwirl },
  cakeStump: { name: 'Cake Stump', block: BlockId.CAKE, drop: [4, 6], health: 4, count: 7, where: 'highHills', colors: ['#c9a8ff', '#b98bff', '#fff4fb'], build: buildCakeStump },
  geode: { name: 'Rock Candy Geode', block: BlockId.ROCK_CANDY, drop: [3, 5], health: 6, count: 9, where: 'caveOrHillBottom', colors: ['#b98bff', '#d6b8ff', '#9b6bff'], build: buildGeode },
  gumdropPile: { name: 'Gumdrop Pile', block: BlockId.GUMDROP, drop: [3, 5], health: 4, count: 9, where: 'field', colors: ['#8ee04f', '#a8f070', '#6cc23e'], build: buildGumdropPile },
  taffyTwist: { name: 'Taffy Twist', block: BlockId.TAFFY, drop: [3, 5], health: 4, count: 8, where: 'nearLake', colors: ['#ff9a3c', '#ffffff'], build: buildTaffyTwist },
  sugarDune: { name: 'Sugar Dune Mound', block: BlockId.SUGAR_SAND, drop: [5, 8], health: 3, count: 8, where: 'shore', colors: ['#fff1a8', '#ffe98a', '#ffffff'], build: buildSugarDune },
  cottonBush: { name: 'Cotton Candy Cloud Bush', block: BlockId.COTTON_CANDY, drop: [3, 5], health: 3, count: 8, where: 'nearTree', colors: ['#ffb3dc', '#a8d8ff', '#ffffff'], build: buildCottonBush },
  gummySpike: { name: 'Gummy Crystal Spike', block: BlockId.GUMMY_CRYSTAL, drop: [1, 2], health: 6, count: 4, where: 'cave', colors: ['#ff4fe0', '#ff8af0', '#ffd0f8'], glow: true, build: buildGummySpike },
};

export class Resources {
  constructor({ scene, world, player, sky, particles, atlas, inventory }) {
    this.scene = scene;
    this.world = world; // the main world (nodes only live there)
    this.player = player;
    this.sky = sky;
    this.particles = particles;
    this.atlas = atlas;
    this.inventory = inventory;
    this.isReserved = () => false; // set by main.js: cells nodes must stay out of (the portal)

    this.material = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.dropMaterial = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });

    this.geometries = {};
    for (const [key, type] of Object.entries(NODE_TYPES)) {
      this.geometries[key] = mergeGeometries(type.build());
    }

    this.nodes = [];
    this.respawns = []; // { type, time }
    this.drops = [];
    this.ray = new THREE.Ray();
    this.hitPoint = new THREE.Vector3();
    this.candidates = null;
  }

  // Place the starting nodes. Call after the portal is in the world.
  populate() {
    this.candidates = this.findCandidates();
    for (const [key, type] of Object.entries(NODE_TYPES)) {
      for (let i = 0; i < type.count && this.nodes.length < MAX_NODES; i++) this.spawnNode(key, false);
    }
  }

  // ---------- Where nodes can go ----------

  findCandidates() {
    const w = this.world;
    const heights = new Int16Array(WORLD_SIZE * WORLD_SIZE);
    for (let x = 0; x < WORLD_SIZE; x++) for (let z = 0; z < WORLD_SIZE; z++) heights[x * WORLD_SIZE + z] = w.topSolidY(x, z);
    const h = (x, z) => (x < 0 || z < 0 || x >= WORLD_SIZE || z >= WORLD_SIZE ? -1 : heights[x * WORLD_SIZE + z]);

    const near = (x, y, z, radius, test) => {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (test(w.getBlock(x + dx, y, z + dz), x + dx, z + dz)) return true;
        }
      }
      return false;
    };

    const lists = {};
    for (const key of Object.keys(NODE_TYPES)) lists[key] = [];
    const add = (rule, spot) => {
      for (const [key, type] of Object.entries(NODE_TYPES)) if (type.where === rule || (Array.isArray(rule) && rule.includes(type.where))) lists[key].push(spot);
    };

    // Surface spots.
    for (let x = 1; x < WORLD_SIZE - 1; x++) {
      for (let z = 1; z < WORLD_SIZE - 1; z++) {
        const y = h(x, z);
        if (y < 0 || w.getBlock(x, y + 1, z) !== BlockId.AIR) continue;
        const ground = w.getBlock(x, y, z);
        const slope = Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => Math.abs(h(x + dx, z + dz) - y)));
        const spot = { x, y: y + 1, z };
        const rules = [];
        const sodaNear = (r) => near(x, SODA_LEVEL, z, r, (id) => id === BlockId.SODA);

        if (ground === BlockId.FROSTING) {
          if (y >= SODA_LEVEL + 4 && slope <= 1) rules.push('hills');
          if (y >= SODA_LEVEL + 6 && slope <= 1) rules.push('highHills');
          if (slope >= 2) rules.push('hillsideOrCave');
          if (slope >= 2 && y <= SODA_LEVEL + 4) rules.push('caveOrHillBottom');
          if (slope === 0 && y <= SODA_LEVEL + 5 && !sodaNear(2)) rules.push('field');
          if (near(x, y + 2, z, 3, (id) => id === BlockId.LICORICE_WOOD)) rules.push('nearTree');
        }
        if ((ground === BlockId.FROSTING || ground === BlockId.SUGAR_SAND) && sodaNear(4) && !sodaNear(1)) rules.push('nearLake');
        if (ground === BlockId.SUGAR_SAND && sodaNear(2)) rules.push('shore');
        for (const rule of rules) add(rule, spot);
      }
    }

    // Cave floors: open air underground with solid rock below and headroom above.
    for (let x = 1; x < WORLD_SIZE - 1; x++) {
      for (let z = 1; z < WORLD_SIZE - 1; z++) {
        const top = h(x, z);
        for (let y = 2; y < Math.min(top - 3, WORLD_HEIGHT - 2); y++) {
          if (w.getBlock(x, y, z) !== BlockId.AIR || w.getBlock(x, y + 1, z) !== BlockId.AIR) continue;
          if (!isSolid(w.getBlock(x, y - 1, z))) continue;
          add(['cave', 'hillsideOrCave', 'caveOrHillBottom'], { x, y, z });
        }
      }
    }
    return lists;
  }

  spotIsFree(spot, awayFromPlayer) {
    const w = this.world;
    const { x, y, z } = spot;
    if (w.getBlock(x, y, z) !== BlockId.AIR || !isSolid(w.getBlock(x, y - 1, z))) return false;
    if (this.isReserved(x, y, z)) return false;
    for (const n of this.nodes) if (Math.abs(n.x - x) <= 1 && Math.abs(n.z - z) <= 1 && Math.abs(n.y - y) <= 1) return false;
    if (awayFromPlayer) {
      const p = this.player.position;
      if (Math.hypot(p.x - (x + 0.5), p.z - (z + 0.5)) < 8) return false; // don't pop in right next to you
    }
    return true;
  }

  spawnNode(key, awayFromPlayer = true) {
    const list = this.candidates[key];
    if (!list || list.length === 0 || this.nodes.length >= MAX_NODES) return false;
    for (let attempt = 0; attempt < 30; attempt++) {
      const spot = list[Math.floor(Math.random() * list.length)];
      if (!this.spotIsFree(spot, awayFromPlayer)) continue;
      this.addNode(key, spot);
      return true;
    }
    return false;
  }

  addNode(key, { x, y, z }) {
    const type = NODE_TYPES[key];
    const mesh = new THREE.Mesh(this.geometries[key], type.glow ? this.glowMaterial : this.material);
    mesh.position.set(x + 0.5, y, z + 0.5);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(0.9 + Math.random() * 0.2);
    mesh.matrixAutoUpdate = false; // only updated while shaking
    mesh.updateMatrix();
    this.scene.add(mesh);

    const hitBox = new THREE.Box3().setFromObject(mesh);
    this.nodes.push({ key, type, x, y, z, mesh, health: type.health, shake: 0, hitBox });
  }

  // ---------- Hitting and breaking ----------

  // Nearest node the ray hits within `maxDistance`: { node, distance } or null.
  raycast(origin, direction, maxDistance) {
    this.ray.set(origin, direction);
    let best = null;
    for (const node of this.nodes) {
      const hit = this.ray.intersectBox(node.hitBox, this.hitPoint);
      if (!hit) continue;
      const distance = hit.distanceTo(origin);
      if (distance <= maxDistance && (!best || distance < best.distance)) best = { node, distance };
    }
    return best;
  }

  nodeAt(x, y, z) {
    return this.nodes.find((n) => n.x === x && n.y === y && n.z === z) ?? null;
  }

  hit(node, damage) {
    node.health -= damage;
    node.shake = 0.3;
    const center = node.hitBox.getCenter(new THREE.Vector3());
    this.particles.burst(center, { count: 8, colors: node.type.colors, speed: 2.5, size: 0.08, life: 0.45 });
    if (node.health <= 0) this.breakNode(node);
  }

  breakNode(node, scheduleRespawn = true) {
    const index = this.nodes.indexOf(node);
    if (index < 0) return;
    this.nodes.splice(index, 1);
    this.scene.remove(node.mesh);
    const center = node.hitBox.getCenter(new THREE.Vector3());
    this.particles.burst(center, { count: 22, colors: node.type.colors, speed: 4, size: 0.12, life: 0.7 });

    const [min, max] = node.type.drop;
    const amount = min + Math.floor(Math.random() * (max - min + 1));
    for (let i = 0; i < amount; i++) this.spawnDrop(node.type.block, center);
    if (scheduleRespawn) this.respawns.push({ key: node.key, time: RESPAWN_TIME });
  }

  // A block next to a node changed: if its ground is gone, it pops.
  onBlockChanged(x, y, z) {
    for (const node of [...this.nodes]) {
      if (node.x === x && node.z === z && (node.y === y || node.y - 1 === y)) {
        if (!isSolid(this.world.getBlock(node.x, node.y - 1, node.z)) || this.world.getBlock(node.x, node.y, node.z) !== BlockId.AIR) {
          this.breakNode(node);
        }
      }
    }
  }

  // ---------- Drops ----------

  spawnDrop(blockId, position) {
    const mesh = new THREE.Mesh(blockGeometry(this.atlas, blockId, 0.26), this.dropMaterial);
    mesh.position.copy(position);
    this.scene.add(mesh);
    const a = Math.random() * Math.PI * 2;
    const speed = 1.5 + Math.random() * 1.5;
    this.drops.push({
      blockId,
      mesh,
      velocity: new THREE.Vector3(Math.cos(a) * speed, 4 + Math.random() * 2, Math.sin(a) * speed),
      resting: false,
      restY: 0,
      age: 0,
    });
  }

  updateDrops(dt) {
    const w = this.world;
    const pp = this.player.position;
    const gained = new Map();

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      const m = d.mesh;
      d.age += dt;
      m.rotation.y += dt * 2.6;

      if (!d.resting) {
        d.velocity.y -= 20 * dt;
        const next = m.position.clone().addScaledVector(d.velocity, dt);
        if (isSolid(w.getBlock(Math.floor(next.x), Math.floor(m.position.y), Math.floor(next.z)))) {
          d.velocity.x = 0; // bumped a wall
          d.velocity.z = 0;
          next.x = m.position.x;
          next.z = m.position.z;
        }
        const below = Math.floor(next.y - 0.13);
        if (d.velocity.y < 0 && isSolid(w.getBlock(Math.floor(next.x), below, Math.floor(next.z)))) {
          next.y = below + 1 + 0.13;
          d.resting = true;
          d.restY = next.y + 0.08;
        }
        m.position.copy(next);
      } else {
        m.position.y = d.restY + Math.sin(d.age * 3 + i) * 0.06;
      }

      const near = Math.hypot(m.position.x - pp.x, m.position.z - pp.z) < 1.0;
      const collect = d.age > PICKUP_DELAY && near && m.position.y > pp.y - 0.6 && m.position.y < pp.y + 1.9;
      if (collect || d.age > DROP_LIFETIME || m.position.y < -10) {
        this.scene.remove(m);
        this.drops.splice(i, 1);
        if (collect) gained.set(d.blockId, (gained.get(d.blockId) ?? 0) + 1);
      }
    }

    for (const [blockId, amount] of gained) {
      this.inventory.add(blockId, amount);
      showPickup(blockId, amount);
    }
  }

  // ---------- Per-frame ----------

  update(dt) {
    // Shared materials follow the day/night tint; crystal spikes glow brighter at night.
    this.material.color.copy(this.sky.tint);
    this.dropMaterial.color.copy(this.sky.tint);
    this.glowMaterial.color.setScalar(1 + (1 - this.sky.daylight) * 0.8);

    for (const node of this.nodes) {
      if (node.shake <= 0) continue;
      node.shake = Math.max(0, node.shake - dt);
      const s = node.shake / 0.3;
      node.mesh.rotation.z = Math.sin(node.shake * 70) * 0.12 * s;
      node.mesh.rotation.x = Math.cos(node.shake * 55) * 0.08 * s;
      node.mesh.updateMatrix();
    }

    for (let i = this.respawns.length - 1; i >= 0; i--) {
      const r = this.respawns[i];
      r.time -= dt;
      if (r.time > 0) continue;
      if (this.spawnNode(r.key, true)) this.respawns.splice(i, 1);
      else r.time = 10; // no room right now; try again shortly
    }

    this.updateDrops(dt);
  }
}
