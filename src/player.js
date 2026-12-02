import * as THREE from 'three';
import { BlockId } from './blocks.js';
import { WORLD_SIZE, SODA_LEVEL } from './world.js';

const WIDTH = 0.6;
const HALF_WIDTH = WIDTH / 2;
const HEIGHT = 1.8;
const EYE_HEIGHT = 1.62;

const WALK_SPEED = 5;
const JUMP_SPEED = 8.5;
const GRAVITY = 28;
const MAX_FALL_SPEED = 50;

// Soda is thick and fizzy: slower movement, slow sinking, swim up with Space.
const SODA_SPEED = 2.2;
const SODA_GRAVITY = 9;
const SODA_MAX_SINK = 2.5;
const SWIM_ACCEL = 22;
const SWIM_SPEED = 3.2;

const MOUSE_SENSITIVITY = 0.0022;
const EPS = 1e-3;

export class Player {
  constructor(camera, world, saved) {
    this.camera = camera;
    this.world = world;
    this.position = new THREE.Vector3(); // feet position
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.hitWall = false;
    this.inSoda = false;
    this.keys = new Set();
    this.enabled = false;

    document.addEventListener('keydown', (e) => {
      if (this.enabled) this.keys.add(e.code);
    });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    document.addEventListener('mousemove', (e) => this.onMouseMove(e));

    if (saved && [saved.x, saved.y, saved.z].every(Number.isFinite)) {
      this.position.set(saved.x, saved.y, saved.z);
      this.yaw = Number(saved.yaw) || 0;
      this.pitch = Number(saved.pitch) || 0;
      this.syncCamera();
    } else {
      this.spawn();
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) this.keys.clear();
  }

  // Spiral out from the center to find dry candy ground to stand on.
  // Returns the feet position of the spawn point.
  findSpawn() {
    const c = Math.floor(WORLD_SIZE / 2);
    let spot = { x: c, z: c };
    search: for (let r = 0; r < WORLD_SIZE / 2; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const id = this.world.getBlock(c + dx, this.world.topSolidY(c + dx, c + dz), c + dz);
          if ((id === BlockId.FROSTING || id === BlockId.SUGAR_SAND) &&
              this.world.topSolidY(c + dx, c + dz) >= SODA_LEVEL) {
            spot = { x: c + dx, z: c + dz };
            break search;
          }
        }
      }
    }
    return new THREE.Vector3(spot.x + 0.5, this.world.topSolidY(spot.x, spot.z) + 1, spot.z + 0.5);
  }

  spawn() {
    this.teleport(this.findSpawn());
  }

  teleport(position, yaw = this.yaw) {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.syncCamera();
  }

  onMouseMove(e) {
    if (!this.enabled) return;
    this.yaw -= e.movementX * MOUSE_SENSITIVITY;
    this.pitch -= e.movementY * MOUSE_SENSITIVITY;
    const limit = Math.PI / 2 - 0.01;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  isSodaAt(x, y, z) {
    return this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) === BlockId.SODA;
  }

  get eyeInSoda() {
    const c = this.camera.position;
    return this.isSodaAt(c.x, c.y, c.z);
  }

  update(dt) {
    const p = this.position;
    this.inSoda = this.isSodaAt(p.x, p.y + 0.1, p.z) || this.isSodaAt(p.x, p.y + 0.9, p.z);

    // Horizontal movement relative to where we're facing.
    const forward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let mx = -sin * forward + cos * strafe;
    let mz = -cos * forward - sin * strafe;
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      mx /= len;
      mz /= len;
    }
    const speed = this.inSoda ? SODA_SPEED : WALK_SPEED;
    this.velocity.x = mx * speed;
    this.velocity.z = mz * speed;

    const jump = this.keys.has('Space');
    if (this.inSoda) {
      this.velocity.y -= SODA_GRAVITY * dt;
      this.velocity.y *= 1 - Math.min(1, 3 * dt); // fizzy drag
      this.velocity.y = Math.max(this.velocity.y, -SODA_MAX_SINK);
      if (jump) {
        this.velocity.y = Math.min(this.velocity.y + SWIM_ACCEL * dt, SWIM_SPEED);
        // Swimming into the shore: hop out onto it.
        if (this.hitWall) this.velocity.y = JUMP_SPEED * 0.75;
      }
    } else {
      if (jump && this.onGround) this.velocity.y = JUMP_SPEED;
      this.velocity.y = Math.max(this.velocity.y - GRAVITY * dt, -MAX_FALL_SPEED);
    }

    // Sub-step so fast falls never tunnel through a block.
    const maxMove =
      Math.max(Math.abs(this.velocity.x), Math.abs(this.velocity.y), Math.abs(this.velocity.z)) * dt;
    const steps = Math.max(1, Math.ceil(maxMove / 0.4));
    const sdt = dt / steps;

    this.onGround = false;
    this.hitWall = false;
    for (let i = 0; i < steps; i++) {
      this.moveAxis('x', this.velocity.x * sdt);
      this.moveAxis('z', this.velocity.z * sdt);
      this.moveAxis('y', this.velocity.y * sdt);
    }

    if (p.y < -20) this.spawn();
    this.syncCamera();
  }

  // Move along one axis, then push back out of any block we ended up inside.
  moveAxis(axis, delta) {
    if (delta === 0) return;
    const p = this.position;
    p[axis] += delta;

    const minX = Math.floor(p.x - HALF_WIDTH);
    const maxX = Math.floor(p.x + HALF_WIDTH - EPS);
    const minY = Math.floor(p.y);
    const maxY = Math.floor(p.y + HEIGHT - EPS);
    const minZ = Math.floor(p.z - HALF_WIDTH);
    const maxZ = Math.floor(p.z + HALF_WIDTH - EPS);

    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (!this.world.isSolidForCollision(bx, by, bz)) continue;

          if (axis === 'x') {
            p.x = delta > 0 ? bx - HALF_WIDTH - EPS : bx + 1 + HALF_WIDTH + EPS;
            this.hitWall = true;
          } else if (axis === 'z') {
            p.z = delta > 0 ? bz - HALF_WIDTH - EPS : bz + 1 + HALF_WIDTH + EPS;
            this.hitWall = true;
          } else {
            if (delta < 0) {
              p.y = by + 1;
              this.onGround = true;
            } else {
              p.y = by - HEIGHT - EPS;
            }
            this.velocity.y = 0;
          }
          return;
        }
      }
    }
  }

  // True if the player's body overlaps the unit block at (bx, by, bz).
  intersectsBlock(bx, by, bz) {
    const p = this.position;
    return (
      p.x + HALF_WIDTH > bx &&
      p.x - HALF_WIDTH < bx + 1 &&
      p.y + HEIGHT > by &&
      p.y < by + 1 &&
      p.z + HALF_WIDTH > bz &&
      p.z - HALF_WIDTH < bz + 1
    );
  }

  toJSON() {
    const p = this.position;
    return { x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch };
  }

  syncCamera() {
    this.camera.position.set(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
