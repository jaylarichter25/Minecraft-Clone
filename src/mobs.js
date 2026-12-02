import * as THREE from 'three';
import { makeBox, collectMaterials, applyTint, moveAxis } from './effects.js';
import { BlockId } from './blocks.js';

// Mini veggie enemies. They come out at night, chase you, and drop Veggie Leaves.

const MAX_MOBS = 10;
const SPAWN_MIN = 15;
const SPAWN_MAX = 30;
const SPAWN_INTERVAL = 2.5; // seconds between spawn attempts at night
const CHASE_RANGE = 16;
const CONTACT_COOLDOWN = 1.2;
const CONTACT_DAMAGE = 1; // hearts
const GRAVITY = 26;
const NIGHT_BELOW = 0.3; // sky daylight under this counts as night
const DAY_ABOVE = 0.55; // ...and over this, veggies shrink away
const PLAYER_HALF = 0.3;
const PLAYER_HEIGHT = 1.8;

const SPAWN_GROUND = new Set([
  BlockId.FROSTING,
  BlockId.CAKE,
  BlockId.ROCK_CANDY,
  BlockId.GUMDROP,
  BlockId.TAFFY,
  BlockId.SUGAR_SAND,
]);

// ---------- Models (face +z, feet at y = 0) ----------

function addAngryFace(group, { y, z, spacing, size }) {
  for (const side of [-1, 1]) {
    group.add(makeBox(size, size, 0.04, '#ffffff', side * spacing, y, z));
    group.add(
      makeBox(size * 0.5, size * 0.55, 0.05, '#ff1a1a', side * spacing - side * size * 0.18, y - size * 0.12, z + 0.01, {
        glow: true,
      }),
    );
    const brow = makeBox(size * 1.5, size * 0.35, 0.05, '#1a0d05', side * spacing, y + size * 0.75, z + 0.015);
    brow.rotation.z = side * 0.5; // slanted down toward the middle = angry
    group.add(brow);
  }
  group.add(makeBox(spacing * 1.2, size * 0.28, 0.04, '#1a0d05', 0, y - size * 1.5, z)); // flat frown
}

function buildCarrot() {
  const g = new THREE.Group();
  for (const side of [-1, 1]) g.add(makeBox(0.12, 0.2, 0.12, '#c4560f', side * 0.12, 0.1, 0));
  g.add(makeBox(0.16, 0.16, 0.16, '#ee7a1a', 0, 0.26, 0)); // tip (points down)
  g.add(makeBox(0.32, 0.2, 0.32, '#f28322', 0, 0.44, 0));
  g.add(makeBox(0.44, 0.22, 0.44, '#f58b26', 0, 0.65, 0));
  g.add(makeBox(0.54, 0.24, 0.54, '#f7922b', 0, 0.88, 0));
  g.add(makeBox(0.45, 0.025, 0.46, '#d0661a', 0, 0.55, 0)); // ridges
  g.add(makeBox(0.55, 0.025, 0.56, '#d0661a', 0, 0.77, 0));
  for (const side of [-1, 1]) {
    const arm = makeBox(0.08, 0.26, 0.08, '#d0661a', side * 0.3, 0.7, 0);
    arm.rotation.z = side * 0.6;
    g.add(arm);
  }
  // Leafy top.
  g.add(makeBox(0.1, 0.32, 0.1, '#3fbf3f', 0, 1.16, 0));
  for (const side of [-1, 1]) {
    const leaf = makeBox(0.09, 0.28, 0.09, '#5fd35f', side * 0.1, 1.12, 0);
    leaf.rotation.z = -side * 0.5;
    g.add(leaf);
    const back = makeBox(0.09, 0.24, 0.09, '#2f9f3a', 0, 1.1, side * 0.1);
    back.rotation.x = side * 0.5;
    g.add(back);
  }
  addAngryFace(g, { y: 0.9, z: 0.28, spacing: 0.13, size: 0.11 });
  return g;
}

function buildBroccoli() {
  const g = new THREE.Group();
  for (const side of [-1, 1]) g.add(makeBox(0.2, 0.26, 0.2, '#6a9a3a', side * 0.2, 0.13, 0));
  g.add(makeBox(0.62, 0.72, 0.52, '#9ccc5a', 0, 0.62, 0)); // stalk
  for (const side of [-1, 1]) {
    const arm = makeBox(0.16, 0.4, 0.16, '#8abb4c', side * 0.42, 0.68, 0);
    arm.rotation.z = side * 0.7;
    g.add(arm);
  }
  // Bumpy floret head.
  g.add(makeBox(1.1, 0.5, 1.0, '#2f8f3a', 0, 1.2, 0));
  for (const [x, z] of [[-0.32, -0.28], [0.32, -0.28], [-0.32, 0.28], [0.32, 0.28], [0, 0]]) {
    g.add(makeBox(0.48, 0.3, 0.44, x === 0 ? '#2a7d33' : '#3aa845', x, 1.5, z));
  }
  addAngryFace(g, { y: 0.72, z: 0.27, spacing: 0.15, size: 0.13 });
  return g;
}

function buildPeaPod() {
  const g = new THREE.Group();
  for (const side of [-1, 1]) g.add(makeBox(0.08, 0.08, 0.08, '#4e9a2a', side * 0.12, 0.04, 0));
  g.add(makeBox(0.42, 0.3, 0.6, '#7bd14a', 0, 0.23, 0)); // pod
  g.add(makeBox(0.3, 0.22, 0.14, '#6cc23e', 0, 0.22, 0.36)); // pointy ends
  g.add(makeBox(0.3, 0.22, 0.14, '#6cc23e', 0, 0.22, -0.36));
  g.add(makeBox(0.06, 0.12, 0.06, '#4e9a2a', 0, 0.3, -0.46)); // stem
  for (const z of [-0.18, 0, 0.18]) g.add(makeBox(0.18, 0.12, 0.16, '#b4f27a', 0, 0.4, z)); // peas peeking out
  addAngryFace(g, { y: 0.24, z: 0.44, spacing: 0.08, size: 0.08 });
  return g;
}

function buildLeaf() {
  const g = new THREE.Group();
  const rows = [0.1, 0.2, 0.28, 0.3, 0.24, 0.14];
  rows.forEach((w, i) => g.add(makeBox(w, 0.075, 0.04, '#4fd65a', 0, 0.1 + i * 0.075, 0, { glow: true })));
  g.add(makeBox(0.03, 0.45, 0.05, '#c8ffb0', 0, 0.3, 0, { glow: true })); // vein
  g.add(makeBox(0.04, 0.12, 0.04, '#2f9f3a', 0, 0.03, 0, { glow: true })); // stem
  return g;
}

export const MOB_TYPES = {
  carrot: { name: 'Carrot Grunt', health: 3, speed: 2.6, width: 0.6, height: 1.2, build: buildCarrot },
  broccoli: { name: 'Broccoli Brute', health: 6, speed: 1.5, width: 1.0, height: 1.6, build: buildBroccoli },
  peaPod: { name: 'Pea Pod Hopper', health: 2, speed: 3.6, width: 0.5, height: 0.5, hopper: true, build: buildPeaPod },
};

const BURST_COLORS = {
  carrot: ['#5fd35f', '#3fbf3f', '#2f9f3a', '#f7922b'],
  broccoli: ['#5fd35f', '#3aa845', '#2f8f3a', '#9ccc5a'],
  peaPod: ['#5fd35f', '#7bd14a', '#b4f27a'],
};

class Mob {
  constructor(type, x, y, z, summoned) {
    const def = MOB_TYPES[type];
    this.type = type;
    this.def = def;
    this.health = def.health;
    this.alive = true;
    this.summoned = summoned; // boss minions stay out during the day
    this.position = new THREE.Vector3(x, y, z);
    this.velocity = new THREE.Vector3();
    this.group = def.build();
    this.materials = collectMaterials(this.group);
    this.hitBox = new THREE.Box3();
    this.yaw = Math.random() * Math.PI * 2;
    this.flash = 0;
    this.stun = 0;
    this.knock = new THREE.Vector2();
    this.contactCooldown = 0;
    this.wanderTimer = 0;
    this.wanderDir = null;
    this.hopTimer = Math.random();
    this.onGround = false;
    this.hitWall = false;
    this.shrink = null; // 1 -> 0 while vanishing at dawn
    this.walkTime = Math.random() * 10;
    this.updateHitBox();
  }

  updateHitBox() {
    const hw = this.def.width / 2;
    const p = this.position;
    this.hitBox.min.set(p.x - hw, p.y, p.z - hw);
    this.hitBox.max.set(p.x + hw, p.y + this.def.height, p.z + hw);
  }

  hurt(amount) {
    if (!this.alive) return 0;
    this.health -= amount;
    this.flash = 1;
    this.stun = 0.2;
    if (this.health <= 0) this.alive = false;
    return amount;
  }
}

export class Mobs {
  constructor({ scene, world, player, sky, particles, leafGoal }) {
    this.scene = scene;
    this.world = world;
    this.player = player;
    this.sky = sky;
    this.particles = particles;
    this.leafGoal = leafGoal;
    this.mobs = [];
    this.leaves = [];
    this.leafCount = 0;
    this.spawnTimer = 0;
    this.spawning = true; // night spawning (off in the arena)
    this.damagePlayer = () => false; // set by main.js once combat exists
    this.onLeavesChanged = null;
    this.counterEl = document.getElementById('leaves');
    this.renderCounter();
  }

  get list() {
    return this.mobs;
  }

  setLeafCount(count) {
    this.leafCount = Math.max(0, Math.floor(Number(count) || 0));
    this.renderCounter();
    if (this.onLeavesChanged) this.onLeavesChanged(this.leafCount);
  }

  renderCounter() {
    this.counterEl.innerHTML = `<span class="leaf-icon"></span>Veggie Leaves: ${this.leafCount} / ${this.leafGoal}`;
    this.counterEl.classList.toggle('complete', this.leafCount >= this.leafGoal);
  }

  // ---------- Spawning ----------

  spawn(type, x, y, z, summoned = false) {
    const mob = new Mob(type, x, y, z, summoned);
    this.scene.add(mob.group);
    this.mobs.push(mob);
    return mob;
  }

  groundAt(x, z) {
    // Works in the main world and the arena (the world here is the realm router).
    if (!this.world.inBounds(x - 1, 0, z - 1) && !this.world.inBounds(x - 1, 60, z - 1)) return null;
    if (!this.world.inBounds(x + 1, 0, z + 1) && !this.world.inBounds(x + 1, 60, z + 1)) return null;
    const y = this.world.topSolidY(x, z);
    if (y < 0 || !SPAWN_GROUND.has(this.world.getBlock(x, y, z))) return null;
    // Needs open air (not soda) for the tallest veggie.
    if (this.world.getBlock(x, y + 1, z) !== BlockId.AIR || this.world.getBlock(x, y + 2, z) !== BlockId.AIR) return null;
    return y + 1;
  }

  trySpawnNearPlayer() {
    const p = this.player.position;
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN);
      const x = Math.floor(p.x + Math.cos(angle) * dist);
      const z = Math.floor(p.z + Math.sin(angle) * dist);
      const y = this.groundAt(x, z);
      if (y === null) continue;
      const roll = Math.random();
      const type = roll < 0.5 ? 'carrot' : roll < 0.8 ? 'peaPod' : 'broccoli';
      this.spawn(type, x + 0.5, y, z + 0.5);
      return true;
    }
    return false;
  }

  // Boss minions: drop in close to the player, any time of day.
  summonNear(type, center, count) {
    let made = 0;
    for (let attempt = 0; attempt < count * 10 && made < count; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 4 + Math.random() * 4;
      const x = Math.floor(center.x + Math.cos(angle) * dist);
      const z = Math.floor(center.z + Math.sin(angle) * dist);
      const y = this.groundAt(x, z);
      if (y === null) continue;
      const mob = this.spawn(type, x + 0.5, y, z + 0.5, true);
      this.particles.burst(new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5), {
        count: 14,
        colors: ['#f7922b', '#5fd35f'],
        speed: 3,
        size: 0.1,
      });
      mob.contactCooldown = 0.8;
      made++;
    }
  }

  // ---------- Per-frame ----------

  update(dt) {
    const daylight = this.sky.daylight;

    if (this.spawning && daylight < NIGHT_BELOW && this.mobs.length < MAX_MOBS) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = SPAWN_INTERVAL;
        this.trySpawnNearPlayer();
      }
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const mob = this.mobs[i];
      if (!mob.alive) {
        this.killMob(mob);
        this.mobs.splice(i, 1);
        continue;
      }
      if (mob.shrink === null && daylight > DAY_ABOVE && !mob.summoned) mob.shrink = 1;
      if (mob.shrink !== null) {
        mob.shrink -= dt * 1.25;
        if (mob.shrink <= 0) {
          this.particles.burst(mob.position.clone().setY(mob.position.y + 0.2), {
            count: 6,
            colors: BURST_COLORS[mob.type],
            speed: 1.2,
            size: 0.06,
          });
          this.removeMob(mob);
          this.mobs.splice(i, 1);
          continue;
        }
        mob.group.scale.setScalar(mob.shrink);
        mob.group.rotation.y += dt * 8;
        mob.updateHitBox();
        applyTint(mob.materials, this.sky.tint);
        continue;
      }
      this.updateMob(mob, dt);
      if (mob.position.y < -10) {
        this.removeMob(mob);
        this.mobs.splice(i, 1);
      }
    }

    this.updateLeaves(dt);
  }

  updateMob(mob, dt) {
    const def = mob.def;
    const p = mob.position;
    const target = this.player.position;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz);

    mob.flash = Math.max(0, mob.flash - dt * 5);
    mob.stun = Math.max(0, mob.stun - dt);
    mob.contactCooldown = Math.max(0, mob.contactCooldown - dt);

    // Decide where to go.
    let dirX = 0;
    let dirZ = 0;
    let speed = def.speed;
    const chasing = dist < CHASE_RANGE;
    if (chasing) {
      if (dist > 0.3) {
        dirX = dx / dist;
        dirZ = dz / dist;
      }
    } else {
      mob.wanderTimer -= dt;
      if (mob.wanderTimer <= 0) {
        mob.wanderTimer = 2 + Math.random() * 3;
        const a = Math.random() * Math.PI * 2;
        mob.wanderDir = Math.random() < 0.35 ? null : [Math.cos(a), Math.sin(a)];
      }
      if (mob.wanderDir) [dirX, dirZ] = mob.wanderDir;
      speed *= 0.45;
    }

    // Steering.
    if (mob.stun > 0) {
      // Knocked back away from the player.
      const len = dist || 1;
      mob.velocity.x = (-dx / len) * 4;
      mob.velocity.z = (-dz / len) * 4;
    } else if (def.hopper) {
      if (mob.onGround) {
        mob.velocity.x = 0;
        mob.velocity.z = 0;
        mob.hopTimer -= dt;
        if (mob.hopTimer <= 0 && (dirX || dirZ)) {
          mob.velocity.y = chasing ? 7.5 : 5.5;
          mob.velocity.x = dirX * speed;
          mob.velocity.z = dirZ * speed;
          mob.hopTimer = chasing ? 0.45 + Math.random() * 0.4 : 1 + Math.random();
        }
      }
    } else {
      mob.velocity.x = dirX * speed;
      mob.velocity.z = dirZ * speed;
      if (mob.hitWall && mob.onGround && (dirX || dirZ)) mob.velocity.y = 8; // hop up a block
    }

    // Gravity, with a bit of float in soda.
    const inSoda = this.world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.3), Math.floor(p.z)) === BlockId.SODA;
    if (inSoda) {
      mob.velocity.y = Math.min(mob.velocity.y + 14 * dt, 2);
      mob.velocity.x *= 0.5;
      mob.velocity.z *= 0.5;
    } else {
      mob.velocity.y = Math.max(mob.velocity.y - GRAVITY * dt, -40);
    }

    // Move with collision, sub-stepped like the player.
    const hw = def.width / 2;
    const maxMove = Math.max(Math.abs(mob.velocity.x), Math.abs(mob.velocity.y), Math.abs(mob.velocity.z)) * dt;
    const steps = Math.max(1, Math.ceil(maxMove / 0.4));
    const sdt = dt / steps;
    mob.onGround = false;
    mob.hitWall = false;
    for (let s = 0; s < steps; s++) {
      if (moveAxis(this.world, p, hw, def.height, 'x', mob.velocity.x * sdt) === 'wall') mob.hitWall = true;
      if (moveAxis(this.world, p, hw, def.height, 'z', mob.velocity.z * sdt) === 'wall') mob.hitWall = true;
      const hit = moveAxis(this.world, p, hw, def.height, 'y', mob.velocity.y * sdt);
      if (hit === 'ground') mob.onGround = true;
      if (hit) mob.velocity.y = 0;
    }
    mob.updateHitBox();

    // Face where we're heading.
    if (dirX || dirZ) {
      const want = Math.atan2(dirX, dirZ);
      let diff = want - mob.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      mob.yaw += diff * Math.min(1, dt * 8);
      mob.walkTime += dt * speed * 3;
    }

    // Touching the player hurts them.
    const pp = this.player.position;
    const touching =
      pp.x + PLAYER_HALF > mob.hitBox.min.x - 0.1 &&
      pp.x - PLAYER_HALF < mob.hitBox.max.x + 0.1 &&
      pp.z + PLAYER_HALF > mob.hitBox.min.z - 0.1 &&
      pp.z - PLAYER_HALF < mob.hitBox.max.z + 0.1 &&
      pp.y + PLAYER_HEIGHT > mob.hitBox.min.y &&
      pp.y < mob.hitBox.max.y;
    if (touching && mob.contactCooldown <= 0 && this.damagePlayer(CONTACT_DAMAGE)) {
      mob.contactCooldown = CONTACT_COOLDOWN;
    }

    // Waddle.
    const moving = (dirX || dirZ) && !def.hopper;
    mob.group.position.set(p.x, p.y + (moving ? Math.abs(Math.sin(mob.walkTime)) * 0.06 : 0), p.z);
    mob.group.rotation.set(0, mob.yaw, moving ? Math.sin(mob.walkTime) * 0.12 : 0);
    if (def.hopper) mob.group.scale.set(1, mob.onGround ? 0.9 : 1.1, 1); // squash and stretch
    applyTint(mob.materials, this.sky.tint, mob.flash);
  }

  killMob(mob) {
    const center = mob.hitBox.getCenter(new THREE.Vector3());
    this.particles.burst(center, { count: 24, colors: BURST_COLORS[mob.type], speed: 4.5, size: 0.13, life: 0.7 });
    this.removeMob(mob);
    this.dropLeaf(new THREE.Vector3(mob.position.x, mob.position.y + 0.35, mob.position.z));
  }

  removeMob(mob) {
    this.scene.remove(mob.group);
  }

  // Remove every veggie (used when starting over).
  clear() {
    for (const mob of this.mobs) this.removeMob(mob);
    this.mobs = [];
  }

  // ---------- Veggie Leaves ----------

  dropLeaf(position) {
    const group = buildLeaf();
    group.position.copy(position);
    this.scene.add(group);
    this.leaves.push({ group, base: position.y, age: Math.random() * 6 });
  }

  updateLeaves(dt) {
    const pp = this.player.position;
    for (let i = this.leaves.length - 1; i >= 0; i--) {
      const leaf = this.leaves[i];
      leaf.age += dt;
      const g = leaf.group;
      g.rotation.y += dt * 2.6;
      g.position.y = leaf.base + Math.sin(leaf.age * 3) * 0.1;

      const near = Math.hypot(g.position.x - pp.x, g.position.z - pp.z) < 0.9;
      if (near && g.position.y > pp.y - 0.5 && g.position.y < pp.y + PLAYER_HEIGHT) {
        this.scene.remove(g);
        this.leaves.splice(i, 1);
        this.particles.burst(g.position.clone().setY(g.position.y + 0.25), {
          count: 10,
          colors: ['#c8ffb0', '#4fd65a', '#ffffff'],
          speed: 2,
          size: 0.06,
          life: 0.5,
          gravity: 2,
        });
        this.leafCount++;
        this.renderCounter();
        this.counterEl.classList.remove('bump');
        void this.counterEl.offsetWidth;
        this.counterEl.classList.add('bump');
        if (this.onLeavesChanged) this.onLeavesChanged(this.leafCount);
      }
    }
  }
}
