import * as THREE from 'three';
import { BLOCK_TYPES } from './blocks.js';

// Shared building blocks for mobs, the boss and combat: shaded boxes that match
// the blocky world, day/night tinting with a red hit flash, and particles.

// Per-face brightness, like the world's chunk shading: +x, -x, +y, -y, +z, -z.
const FACE_SHADE = [0.82, 0.82, 1.0, 0.55, 0.92, 0.72];
const geometryCache = new Map();

function shadedBoxGeometry(w, h, d) {
  const key = `${w}|${h}|${d}`;
  let geometry = geometryCache.get(key);
  if (geometry) return geometry;
  geometry = new THREE.BoxGeometry(w, h, d);
  const colors = [];
  for (let face = 0; face < 6; face++) {
    for (let v = 0; v < 4; v++) colors.push(FACE_SHADE[face], FACE_SHADE[face], FACE_SHADE[face]);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometryCache.set(key, geometry);
  return geometry;
}

// A cube textured with a block's atlas tiles (for dropped items and arena towers).
const blockGeometryCache = new Map();
export function blockGeometry(atlas, blockId, size) {
  const key = `${blockId}|${size}`;
  let g = blockGeometryCache.get(key);
  if (g) return g;
  g = new THREE.BoxGeometry(size, size, size);
  const tiles = BLOCK_TYPES[blockId].textures;
  const faceTiles = [tiles.side, tiles.side, tiles.top, tiles.bottom, tiles.side, tiles.side];
  const uv = g.getAttribute('uv');
  const colors = [];
  for (let face = 0; face < 6; face++) {
    const r = atlas.uv(faceTiles[face]);
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
      colors.push(FACE_SHADE[face], FACE_SHADE[face], FACE_SHADE[face]);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  blockGeometryCache.set(key, g);
  return g;
}

// A box with its own material so it can be tinted and flashed.
// `glow` boxes (eyes) ignore night dimming.
export function makeBox(w, h, d, color, x = 0, y = 0, z = 0, { glow = false } = {}) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  material.userData.base = new THREE.Color(color);
  material.userData.glow = glow;
  material.color.copy(material.userData.base);
  const mesh = new THREE.Mesh(shadedBoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

export function collectMaterials(object) {
  const materials = [];
  object.traverse((child) => {
    if (child.isMesh && child.material.userData.base) materials.push(child.material);
  });
  return materials;
}

const FLASH_RED = new THREE.Color(1, 0.12, 0.12);
const ANGRY_RED = new THREE.Color(1, 0.1, 0.05);

// flash: 0..1 hit flash amount. anger: 0..1 permanent shift toward red.
export function applyTint(materials, tint, flash = 0, anger = 0) {
  for (const m of materials) {
    m.color.copy(m.userData.base);
    if (anger > 0 && !m.userData.glow) m.color.lerp(ANGRY_RED, anger);
    if (!m.userData.glow) m.color.multiply(tint);
    if (flash > 0) m.color.lerp(FLASH_RED, flash);
  }
}

// ---------- Particles ----------
// One instanced mesh of little cubes that fly out, fall and shrink away.

const MAX_PARTICLES = 800;

export class Particles {
  constructor(scene) {
    const material = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.mesh = new THREE.InstancedMesh(shadedBoxGeometry(1, 1, 1), material, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.items = [];
    this.matrix = new THREE.Matrix4();
    this.quat = new THREE.Quaternion();
    this.euler = new THREE.Euler();
    this.scale = new THREE.Vector3();
    this.color = new THREE.Color();
  }

  burst(position, { count = 20, colors = ['#5fd35f'], speed = 4, size = 0.12, life = 0.8, gravity = 14, up = 3 } = {}) {
    for (let i = 0; i < count && this.items.length < MAX_PARTICLES; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const s = speed * (0.4 + Math.random() * 0.8);
      this.items.push({
        pos: position.clone(),
        vel: dir.multiplyScalar(s).add(new THREE.Vector3(0, up * Math.random(), 0)),
        rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0),
        spin: (Math.random() - 0.5) * 12,
        size: size * (0.6 + Math.random() * 0.8),
        life: life * (0.6 + Math.random() * 0.6),
        age: 0,
        gravity,
        color: new THREE.Color(colors[Math.floor(Math.random() * colors.length)]),
      });
    }
  }

  update(dt, tint) {
    this.mesh.material.color.copy(tint).lerp(new THREE.Color(1, 1, 1), 0.4);
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.items.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.spin * dt;
      p.rot.y += p.spin * dt;
      const s = p.size * (1 - p.age / p.life);
      this.quat.setFromEuler(this.euler.set(p.rot.x, p.rot.y, 0));
      this.matrix.compose(p.pos, this.quat, this.scale.set(s, s, s));
      this.mesh.setMatrixAt(n, this.matrix);
      this.mesh.setColorAt(n, p.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------- Box collision shared by walking mobs ----------

const EPS = 1e-3;

// Moves an entity (feet position `p`, half width `hw`, height `h`) along one
// axis and pushes it back out of solid blocks. Returns 'wall', 'ground', 'ceiling' or null.
export function moveAxis(world, p, hw, h, axis, delta) {
  if (delta === 0) return null;
  p[axis] += delta;
  const minX = Math.floor(p.x - hw);
  const maxX = Math.floor(p.x + hw - EPS);
  const minY = Math.floor(p.y);
  const maxY = Math.floor(p.y + h - EPS);
  const minZ = Math.floor(p.z - hw);
  const maxZ = Math.floor(p.z + hw - EPS);
  for (let bx = minX; bx <= maxX; bx++) {
    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        if (!world.isSolidForCollision(bx, by, bz)) continue;
        if (axis === 'x') {
          p.x = delta > 0 ? bx - hw - EPS : bx + 1 + hw + EPS;
          return 'wall';
        }
        if (axis === 'z') {
          p.z = delta > 0 ? bz - hw - EPS : bz + 1 + hw + EPS;
          return 'wall';
        }
        if (delta < 0) {
          p.y = by + 1;
          return 'ground';
        }
        p.y = by - h - EPS;
        return 'ceiling';
      }
    }
  }
  return null;
}
