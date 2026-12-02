import * as THREE from 'three';
import { createNoise2D, createNoise3D } from 'simplex-noise';
import { BlockId, BLOCK_TYPES, isSolid, isValidBlock } from './blocks.js';

export const WORLD_SIZE = 64;
export const WORLD_HEIGHT = 48;
export const CHUNK_SIZE = 16;
export const SODA_LEVEL = 11; // low ground below this fills with soda

const SODA_SURFACE = 0.875; // soda's top face sits a little below a full block
const CHUNKS_PER_SIDE = WORLD_SIZE / CHUNK_SIZE;

// Each face: neighbor direction, brightness, corner offsets and their UVs (CCW from outside).
const FACES = [
  { dir: [-1, 0, 0], shade: 0.8, slot: 'side',
    corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]], uvs: [[0, 1], [0, 0], [1, 1], [1, 0]] },
  { dir: [1, 0, 0], shade: 0.8, slot: 'side',
    corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]], uvs: [[0, 1], [0, 0], [1, 1], [1, 0]] },
  { dir: [0, -1, 0], shade: 0.55, slot: 'bottom',
    corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]], uvs: [[1, 0], [0, 0], [1, 1], [0, 1]] },
  { dir: [0, 1, 0], shade: 1.0, slot: 'top',
    corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]], uvs: [[1, 1], [0, 1], [1, 0], [0, 0]] },
  { dir: [0, 0, -1], shade: 0.68, slot: 'side',
    corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]], uvs: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { dir: [0, 0, 1], shade: 0.68, slot: 'side',
    corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], uvs: [[0, 0], [1, 0], [0, 1], [1, 1]] },
];

// Seeded PRNG so the same seed always builds the same kingdom.
function mulberry32(seed) {
  return function () {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable 0..1 hash of integer coordinates.
function hash(a, b, c, d = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 1274126177 + d * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function makeHaloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export class World {
  constructor(scene, atlas, { seed, edits = [] }) {
    this.scene = scene;
    this.seed = seed;
    this.data = new Uint8Array(WORLD_SIZE * WORLD_HEIGHT * WORLD_SIZE);
    this.edits = new Map(); // block index -> id, for blocks the player changed
    this.chunks = new Map();
    this.onChange = null;

    // One mesh per chunk, split into three material groups.
    this.materials = [
      new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true }), // opaque
      new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true }), // glowing
      new THREE.MeshBasicMaterial({
        map: atlas.texture,
        vertexColors: true,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        side: THREE.DoubleSide,
      }), // soda
    ];
    this.haloMaterial = new THREE.PointsMaterial({
      size: 2.6,
      map: makeHaloTexture(),
      color: 0xff4fe0,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Pre-resolve each block's face tiles to UV rectangles.
    this.faceUVs = {};
    for (const [id, type] of Object.entries(BLOCK_TYPES)) {
      const t = type.textures;
      this.faceUVs[id] = { top: atlas.uv(t.top), side: atlas.uv(t.side), bottom: atlas.uv(t.bottom) };
    }

    this.generate(seed);

    for (const [index, id] of edits) {
      if (index >= 0 && index < this.data.length && isValidBlock(id)) {
        this.data[index] = id;
        this.edits.set(index, id);
      }
    }

    for (let cx = 0; cx < CHUNKS_PER_SIDE; cx++) {
      for (let cz = 0; cz < CHUNKS_PER_SIDE; cz++) this.buildChunk(cx, cz);
    }
  }

  // ---------- Block access ----------

  inBounds(x, y, z) {
    return x >= 0 && x < WORLD_SIZE && z >= 0 && z < WORLD_SIZE && y >= 0 && y < WORLD_HEIGHT;
  }

  index(x, y, z) {
    return (y * WORLD_SIZE + z) * WORLD_SIZE + x;
  }

  getBlock(x, y, z) {
    if (!this.inBounds(x, y, z)) return BlockId.AIR;
    return this.data[this.index(x, y, z)];
  }

  // Collision treats the world edges and the floor as invisible walls.
  isSolidForCollision(x, y, z) {
    if (x < 0 || x >= WORLD_SIZE || z < 0 || z >= WORLD_SIZE || y < 0) return true;
    return isSolid(this.getBlock(x, y, z));
  }

  setBlock(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return false;
    const index = this.index(x, y, z);
    this.data[index] = id;
    this.edits.set(index, id);
    this.rebuildAround(x, z);
    if (this.onChange) this.onChange();
    return true;
  }

  // Change many blocks at once, rebuilding each touched chunk only once.
  setBlocks(changes) {
    const chunks = new Set();
    for (const { x, y, z, id } of changes) {
      if (!this.inBounds(x, y, z)) continue;
      const index = this.index(x, y, z);
      this.data[index] = id;
      this.edits.set(index, id);
      for (const [dx, dz] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = Math.min(WORLD_SIZE - 1, Math.max(0, x + dx));
        const nz = Math.min(WORLD_SIZE - 1, Math.max(0, z + dz));
        chunks.add(`${Math.floor(nx / CHUNK_SIZE)},${Math.floor(nz / CHUNK_SIZE)}`);
      }
    }
    for (const key of chunks) {
      const [cx, cz] = key.split(',').map(Number);
      this.buildChunk(cx, cz);
    }
    if (this.onChange) this.onChange();
  }

  topSolidY(x, z) {
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
      if (isSolid(this.getBlock(x, y, z))) return y;
    }
    return -1;
  }

  // Day/night: tint for normal blocks, brightness for glowing ones.
  setLighting(tint, glow, haloOpacity) {
    this.materials[0].color.copy(tint);
    this.materials[2].color.copy(tint);
    this.materials[1].color.setScalar(glow);
    this.haloMaterial.opacity = haloOpacity;
  }

  // ---------- Generation ----------

  generate(seed) {
    const rand = mulberry32(seed);
    const noise2 = createNoise2D(rand);
    const noise3 = createNoise3D(rand);
    const heights = new Int16Array(WORLD_SIZE * WORLD_SIZE);

    for (let x = 0; x < WORLD_SIZE; x++) {
      for (let z = 0; z < WORLD_SIZE; z++) {
        // A few octaves of simplex noise for soft rolling hills.
        const n =
          noise2(x * 0.03, z * 0.03) * 0.65 +
          noise2(x * 0.07, z * 0.07) * 0.25 +
          noise2(x * 0.16, z * 0.16) * 0.1;
        const h = Math.max(4, Math.floor(14 + n * 8));
        heights[x * WORLD_SIZE + z] = h;
        const shore = h <= SODA_LEVEL + 1;

        for (let y = 0; y <= h; y++) {
          let id;
          if (y === h) id = shore ? BlockId.SUGAR_SAND : BlockId.FROSTING;
          else if (shore && y >= h - 2) id = BlockId.SUGAR_SAND;
          else if (y >= h - 3) id = BlockId.CAKE;
          else id = BlockId.ROCK_CANDY;
          this.data[this.index(x, y, z)] = id;
        }
      }
    }

    this.carveCaves(noise3, heights);

    // Soda lakes in the low spots.
    for (let x = 0; x < WORLD_SIZE; x++) {
      for (let z = 0; z < WORLD_SIZE; z++) {
        for (let y = heights[x * WORLD_SIZE + z] + 1; y <= SODA_LEVEL; y++) {
          this.data[this.index(x, y, z)] = BlockId.SODA;
        }
      }
    }

    this.plantTrees(rand);
  }

  carveCaves(noise3, heights) {
    const cave = new Uint8Array(this.data.length);

    for (let x = 0; x < WORLD_SIZE; x++) {
      for (let z = 0; z < WORLD_SIZE; z++) {
        const h = heights[x * WORLD_SIZE + z];
        // Tunnels may break the surface on hills (cave entrances), never under lakes.
        const entrances = h > SODA_LEVEL + 3;
        for (let y = 1; y <= h; y++) {
          const deep = y <= h - 4;
          let carve = false;
          if (deep || entrances) {
            // Spaghetti tunnels where two noise fields both cross zero.
            const a = noise3(x * 0.045, y * 0.07, z * 0.045);
            const b = noise3(x * 0.045 + 57.3, y * 0.07 + 11.1, z * 0.045 - 23.7);
            carve = a * a + b * b < 0.02;
          }
          if (!carve && y <= h - 6) {
            // Occasional bigger caverns.
            carve = noise3(x * 0.09 + 200, y * 0.12, z * 0.09) > 0.62;
          }
          if (carve) {
            const i = this.index(x, y, z);
            this.data[i] = BlockId.AIR;
            cave[i] = 1;
          }
        }
      }
    }

    // Line caves with Rock Candy and sprinkle in glowing Gummy Crystals.
    for (let y = 1; y < WORLD_HEIGHT; y++) {
      for (let z = 0; z < WORLD_SIZE; z++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
          if (!cave[this.index(x, y, z)]) continue;
          for (const { dir } of FACES) {
            const nx = x + dir[0];
            const ny = y + dir[1];
            const nz = z + dir[2];
            if (!this.inBounds(nx, ny, nz)) continue;
            const j = this.index(nx, ny, nz);
            const id = this.data[j];
            if (cave[j] || (id !== BlockId.CAKE && id !== BlockId.ROCK_CANDY)) continue;
            this.data[j] = hash(nx, ny, nz, 99) < 0.05 ? BlockId.GUMMY_CRYSTAL : BlockId.ROCK_CANDY;
          }
        }
      }
    }
  }

  // Lollipop trees: a Licorice Wood stick with a round Cotton Candy top.
  plantTrees(rand) {
    const trees = [];
    for (let x = 3; x < WORLD_SIZE - 3; x++) {
      for (let z = 3; z < WORLD_SIZE - 3; z++) {
        if (rand() > 0.02) continue;
        const ground = this.topSolidY(x, z);
        if (this.getBlock(x, ground, z) !== BlockId.FROSTING) continue;
        if (trees.some((t) => Math.abs(t.x - x) < 5 && Math.abs(t.z - z) < 5)) continue;
        trees.push({ x, z });

        const trunk = 4 + Math.floor(rand() * 3);
        const topY = ground + trunk;
        const radius = 2.2 + rand() * 0.6;
        const cy = topY + 1;
        const r = Math.ceil(radius);
        for (let dx = -r; dx <= r; dx++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dz = -r; dz <= r; dz++) {
              if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
              const bx = x + dx;
              const by = cy + dy;
              const bz = z + dz;
              if (this.getBlock(bx, by, bz) === BlockId.AIR && this.inBounds(bx, by, bz)) {
                this.data[this.index(bx, by, bz)] = BlockId.COTTON_CANDY;
              }
            }
          }
        }
        for (let y = ground + 1; y <= topY; y++) {
          this.data[this.index(x, y, z)] = BlockId.LICORICE_WOOD;
        }
      }
    }
  }

  // ---------- Meshing ----------

  // Rebuild the chunk holding (x, z). A block on a chunk border also exposes or
  // hides a face in the neighbor chunk, so that neighbor is rebuilt too.
  rebuildAround(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const lx = x % CHUNK_SIZE;
    const lz = z % CHUNK_SIZE;

    this.buildChunk(cx, cz);
    if (lx === 0 && cx > 0) this.buildChunk(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1 && cx < CHUNKS_PER_SIDE - 1) this.buildChunk(cx + 1, cz);
    if (lz === 0 && cz > 0) this.buildChunk(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1 && cz < CHUNKS_PER_SIDE - 1) this.buildChunk(cx, cz + 1);
  }

  // Builds one merged mesh for a 16x16 column, emitting only faces that touch air
  // (or, for solid blocks, soda, since you can see through it).
  buildChunk(cx, cz) {
    const positions = [];
    const colors = [];
    const uvs = [];
    const lists = [[], [], []]; // opaque, glow, soda indices
    const halos = [];

    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;

    for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let z = z0; z < z0 + CHUNK_SIZE; z++) {
        for (let x = x0; x < x0 + CHUNK_SIZE; x++) {
          const id = this.data[this.index(x, y, z)];
          if (id === BlockId.AIR) continue;

          const type = BLOCK_TYPES[id];
          const liquid = !!type.liquid;
          const glow = !!type.glow;
          const list = liquid ? lists[2] : glow ? lists[1] : lists[0];
          const faceUVs = this.faceUVs[id];
          const lowered = liquid && this.getBlock(x, y + 1, z) !== BlockId.SODA;
          let exposed = false;

          for (const { dir, shade, slot, corners, uvs: cornerUVs } of FACES) {
            const nx = x + dir[0];
            const ny = y + dir[1];
            const nz = z + dir[2];
            if (ny < 0) continue; // nobody sees the underside of the world
            const neighbor = this.getBlock(nx, ny, nz);
            if (liquid ? neighbor !== BlockId.AIR : isSolid(neighbor)) continue;
            exposed = true;

            const uv = faceUVs[slot];
            const s = liquid || glow ? 1 : shade;
            const start = positions.length / 3;
            for (let c = 0; c < 4; c++) {
              const [px, py, pz] = corners[c];
              positions.push(x + px, y + (py === 1 && lowered ? SODA_SURFACE : py), z + pz);
              colors.push(s, s, s);
              uvs.push(uv.u0 + cornerUVs[c][0] * (uv.u1 - uv.u0), uv.v0 + cornerUVs[c][1] * (uv.v1 - uv.v0));
            }
            list.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
          }

          if (glow && exposed) halos.push(x + 0.5, y + 0.5, z + 0.5);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex([...lists[0], ...lists[1], ...lists[2]]);
    geometry.addGroup(0, lists[0].length, 0);
    geometry.addGroup(lists[0].length, lists[1].length, 1);
    geometry.addGroup(lists[0].length + lists[1].length, lists[2].length, 2);
    geometry.computeBoundingSphere();

    const haloGeometry = new THREE.BufferGeometry();
    haloGeometry.setAttribute('position', new THREE.Float32BufferAttribute(halos, 3));

    const key = `${cx},${cz}`;
    const chunk = this.chunks.get(key);
    if (chunk) {
      chunk.mesh.geometry.dispose();
      chunk.mesh.geometry = geometry;
      chunk.halos.geometry.dispose();
      chunk.halos.geometry = haloGeometry;
    } else {
      const mesh = new THREE.Mesh(geometry, this.materials);
      const haloPoints = new THREE.Points(haloGeometry, this.haloMaterial);
      this.scene.add(mesh, haloPoints);
      this.chunks.set(key, { mesh, halos: haloPoints });
    }
  }

  // ---------- Raycasting (voxel DDA) ----------

  // Returns { x, y, z, normal: [nx, ny, nz], id } for the first solid block hit, or null.
  // Soda is skipped, so you aim through it.
  raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);

    const tDeltaX = stepX !== 0 ? Math.abs(1 / direction.x) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / direction.y) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / direction.z) : Infinity;

    let tMaxX = stepX > 0 ? (x + 1 - origin.x) * tDeltaX : stepX < 0 ? (origin.x - x) * tDeltaX : Infinity;
    let tMaxY = stepY > 0 ? (y + 1 - origin.y) * tDeltaY : stepY < 0 ? (origin.y - y) * tDeltaY : Infinity;
    let tMaxZ = stepZ > 0 ? (z + 1 - origin.z) * tDeltaZ : stepZ < 0 ? (origin.z - z) * tDeltaZ : Infinity;

    let normal = [0, 0, 0];
    let t = 0;

    while (t <= maxDistance) {
      const id = this.getBlock(x, y, z);
      if (isSolid(id)) return { x, y, z, normal, id };

      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += tDeltaX;
        normal = [-stepX, 0, 0];
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += tDeltaY;
        normal = [0, -stepY, 0];
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
        normal = [0, 0, -stepZ];
      }
    }
    return null;
  }
}
