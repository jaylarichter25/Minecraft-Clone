import * as THREE from 'three';
import { makeBox, collectMaterials, applyTint, blockGeometry } from './effects.js';
import { BlockId, isSolid } from './blocks.js';
import { ARENA } from './portal.js';
import { setSizzle } from './sound.js';

// The Veggie Villain: a giant flying veggie monster fought in The Veggie Patch.
// Sun Beam towers around the arena heal it; only Chocolate Chips can break their
// orbs, and only the Pixie Stick can hurt the Villain (best while it's landed).

export const TOWER_COUNT = 6; // Sun Beam towers per fight

const MAX_HEALTH = 100;
const MELEE_DAMAGE = 3; // per Pixie Stick hit
const CIRCLE_RADIUS = 13;
const CIRCLE_HEIGHT = 9; // above the arena floor
const FLY_SPEED = 9;
const SWOOP_SPEED = 17;
const ENRAGED_SPEEDUP = 1.45;
const SWOOP_DAMAGE = 2; // hearts
const PEA_DAMAGE = 1;
const PEA_SPEED = 13;
const PEA_BLAST_RADIUS = 2.4;
const PEA_INTERVAL = 3; // seconds (faster when angry)
const MINIONS_WHEN_ANGRY = 3;

// How long it flies vs. stays landed, by how many Sun Beams are still up.
const PHASES = {
  allBeams: { fly: 16, land: 4.5 },
  someBeams: { fly: 10, land: 6 },
  noBeams: { fly: 7, land: 9 },
};

const ORB_HITS = 3;
const HEAL_PER_BEAM = 1; // health per second
const DANGER_RADIUS = 4; // around a working orb
const BEAM_TOUCH = 0.65;

const CANDY_COLORS = ['#ff5fb0', '#ffe14d', '#4fc3ff', '#5fe07a', '#b98bff', '#ff9a3c', '#ffffff'];

// ---------- Model (head points +z, about 8 blocks nose to tail) ----------

function buildVillain() {
  const root = new THREE.Group();
  const hitParts = new THREE.Group(); // body + head, used for the hit box
  root.add(hitParts);

  // Eggplant body: a fat purple oval made of slices.
  const slices = [
    [-2.4, 1.5, 1.7],
    [-1.5, 2.1, 2.3],
    [-0.5, 2.5, 2.6],
    [0.5, 2.4, 2.5],
    [1.4, 2.0, 2.1],
  ];
  for (const [z, w, h] of slices) {
    hitParts.add(makeBox(w, h, 1.0, '#5e2a91', 0, 0, z));
    hitParts.add(makeBox(w * 0.5, 0.12, 1.01, '#8a52c9', -w * 0.12, h / 2 - 0.02, z)); // glossy stripe
  }
  hitParts.add(makeBox(0.5, 0.3, 0.8, '#b08ae0', -0.55, 1.0, -0.4)); // shine spot
  // Green eggplant cap at the neck.
  hitParts.add(makeBox(1.7, 1.7, 0.45, '#3f8f3a', 0, 0.1, 2.1));
  for (const [x, y] of [[-0.9, 0], [0.9, 0], [0, 0.9], [0, -0.85]]) {
    hitParts.add(makeBox(0.5, 0.5, 0.8, '#4ea446', x, y, 1.75));
  }

  // Tomato head.
  const head = new THREE.Group();
  head.position.set(0, 0.35, 3.25);
  hitParts.add(head);
  head.add(makeBox(2.1, 1.8, 1.8, '#e8322a'));
  head.add(makeBox(1.7, 2.1, 1.5, '#e8322a'));
  head.add(makeBox(2.35, 1.4, 1.5, '#d92a22'));
  head.add(makeBox(0.4, 0.25, 0.6, '#ff8a7a', -0.55, 0.95, 0.3)); // shine
  // Leafy stem on top.
  head.add(makeBox(0.18, 0.4, 0.18, '#2f7d2a', 0, 1.2, 0));
  for (const [x, z] of [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) head.add(makeBox(0.5, 0.1, 0.5, '#3f9f3a', x * 0.9, 1.07, z * 0.9));
  // Glowing angry eyes.
  for (const side of [-1, 1]) {
    head.add(makeBox(0.5, 0.36, 0.1, '#fff27a', side * 0.5, 0.25, 0.92, { glow: true }));
    head.add(makeBox(0.2, 0.2, 0.12, '#ff3b00', side * 0.42, 0.2, 0.94, { glow: true }));
    const brow = makeBox(0.75, 0.16, 0.14, '#3a0a05', side * 0.5, 0.58, 0.94);
    brow.rotation.z = side * 0.45;
    head.add(brow);
  }
  // Snarling mouth with teeth.
  head.add(makeBox(1.2, 0.36, 0.1, '#3a0a05', 0, -0.4, 0.92));
  for (const x of [-0.4, -0.13, 0.13, 0.4]) head.add(makeBox(0.16, 0.16, 0.12, '#ffffff', x, -0.3, 0.94));

  // Carrot horns.
  for (const side of [-1, 1]) {
    const horn = new THREE.Group();
    horn.position.set(side * 0.7, 0.85, -0.1);
    horn.rotation.set(-0.55, 0, -side * 0.45);
    horn.add(makeBox(0.42, 0.4, 0.42, '#f7922b', 0, 0.2, 0));
    horn.add(makeBox(0.32, 0.4, 0.32, '#f58b26', 0, 0.6, 0));
    horn.add(makeBox(0.2, 0.35, 0.2, '#ee7a1a', 0, 0.95, 0));
    horn.add(makeBox(0.1, 0.25, 0.1, '#e06a12', 0, 1.22, 0));
    horn.add(makeBox(0.43, 0.04, 0.43, '#c8580f', 0, 0.42, 0));
    head.add(horn);
  }

  // Broccoli wings that flap.
  const wings = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(side * 1.1, 0.7, 0.1);
    wing.userData.side = side;
    for (let i = 0; i < 3; i++) {
      wing.add(makeBox(1.1, 0.32, 0.38, '#9ccc5a', side * (0.55 + i * 1.0), i * 0.18, 0)); // stalk
    }
    const florets = [
      [1.2, 0.5, 0.6, 1.0, 0.9],
      [2.1, 0.7, -0.3, 1.0, 1.0],
      [3.1, 0.75, 0.3, 1.2, 1.1],
      [3.4, 0.6, -0.6, 0.9, 0.8],
      [2.5, 0.85, 0.7, 0.8, 0.8],
    ];
    florets.forEach(([x, y, z, w, d], i) => {
      wing.add(makeBox(w, 0.6, d, i % 2 ? '#2f8f3a' : '#3aa845', side * x, y, z));
      wing.add(makeBox(w * 0.55, 0.3, d * 0.55, '#4fbf55', side * x, y + 0.4, z));
    });
    root.add(wing);
    wings.push(wing);
  }

  // Corn-cob tail.
  const tail = new THREE.Group();
  tail.position.set(0, -0.1, -2.9);
  root.add(tail);
  tail.add(makeBox(0.85, 0.85, 2.3, '#ffcf33', 0, 0, -1.15));
  for (let i = 0; i < 5; i++) {
    const z = -0.3 - i * 0.42;
    for (const [x, y] of [[0, 0.44], [-0.44, 0.15], [0.44, 0.15], [-0.44, -0.2], [0.44, -0.2]]) {
      tail.add(makeBox(x === 0 ? 0.5 : 0.08, x === 0 ? 0.08 : 0.24, 0.3, (i + Math.abs(x) * 5) % 2 ? '#ffe98a' : '#ffd84a', x * 1.02, y, z));
    }
  }
  tail.add(makeBox(0.6, 0.6, 0.3, '#ffe98a', 0, 0, -2.4)); // rounded end
  for (const side of [-1, 1]) {
    const husk = makeBox(0.12, 0.6, 1.3, '#7fbf4a', side * 0.5, 0, -0.5);
    husk.rotation.y = -side * 0.25;
    tail.add(husk);
  }

  root.scale.setScalar(0.88);
  root.rotation.order = 'YXZ'; // yaw, then pitch the nose up/down
  return { root, hitParts, wings, tail, head };
}

function buildPea() {
  const g = new THREE.Group();
  g.add(makeBox(0.4, 0.4, 0.4, '#7bd14a', 0, 0, 0, { glow: true }));
  g.add(makeBox(0.28, 0.5, 0.28, '#7bd14a', 0, 0, 0, { glow: true }));
  g.add(makeBox(0.5, 0.28, 0.28, '#6cc23e', 0, 0, 0, { glow: true }));
  g.add(makeBox(0.12, 0.12, 0.12, '#e9ffd0', -0.12, 0.14, 0.15, { glow: true }));
  return g;
}


function buildOrb() {
  const g = new THREE.Group();
  const core = new THREE.Group();
  core.add(makeBox(0.9, 0.9, 0.9, '#ffcf33', 0, 0, 0, { glow: true }));
  const diamond = makeBox(0.85, 0.85, 0.85, '#ff9a3c', 0, 0, 0, { glow: true });
  diamond.rotation.set(Math.PI / 4, Math.PI / 4, 0);
  core.add(diamond);
  core.add(makeBox(0.5, 0.5, 0.5, '#fff7c0', 0, 0, 0.3, { glow: true }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ray = makeBox(0.16, 0.5, 0.16, i % 2 ? '#ffe14d' : '#ffb03a', Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0, { glow: true });
    ray.rotation.z = a - Math.PI / 2;
    core.add(ray);
  }
  g.add(core);
  // Cracks that show up as it takes hits.
  const cracks = [new THREE.Group(), new THREE.Group()];
  cracks[0].add(makeBox(0.06, 0.6, 0.95, '#5a2a05', 0.1, 0.05, 0, { glow: true }));
  cracks[0].add(makeBox(0.95, 0.06, 0.5, '#5a2a05', 0, 0.2, 0.1, { glow: true }));
  cracks[1].add(makeBox(0.06, 0.95, 0.5, '#5a2a05', -0.25, 0, 0.1, { glow: true }));
  cracks[1].add(makeBox(0.7, 0.06, 0.95, '#5a2a05', 0.1, -0.25, 0, { glow: true }));
  cracks[1].add(makeBox(0.95, 0.5, 0.06, '#5a2a05', 0, -0.1, 0.2, { glow: true }));
  for (const c of cracks) {
    c.visible = false;
    core.add(c);
  }
  return { group: g, core, cracks };
}

// A Sun Beam tower: a block pillar with a sun orb on top. The orb is a combat target.
class SunTower {
  constructor(boss, x, z, height) {
    this.boss = boss;
    const arena = boss.arena;
    this.x = x;
    this.z = z;
    this.baseY = arena.topSolidY(x, z) + 1;
    this.height = height;
    this.group = new THREE.Group();
    this.cells = [];

    for (let h = 0; h < height; h++) {
      const id = h % 3 === 2 ? BlockId.TAFFY : BlockId.LICORICE_WOOD;
      const block = new THREE.Mesh(blockGeometry(boss.atlas, id, 1), boss.blockMaterial);
      block.position.set(x + 0.5, this.baseY + h + 0.5, z + 0.5);
      this.group.add(block);
      arena.setCell(x, this.baseY + h, z, 2);
      this.cells.push([x, this.baseY + h, z]);
    }
    // Dark cap that shows once the orb is destroyed.
    this.darkCap = makeBox(0.8, 0.5, 0.8, '#2a2418', x + 0.5, this.baseY + height + 0.25, z + 0.5);
    this.darkCap.visible = false;
    this.group.add(this.darkCap);

    const orb = buildOrb();
    this.orb = orb;
    this.orbCenter = new THREE.Vector3(x + 0.5, this.baseY + height + 1.1, z + 0.5);
    orb.group.position.copy(this.orbCenter);
    this.group.add(orb.group);
    this.materials = collectMaterials(orb.group);

    this.beam = new THREE.Mesh(boss.beamGeometry, boss.beamMaterial);
    this.beamGlow = new THREE.Mesh(boss.beamGeometry, boss.beamGlowMaterial);
    this.beamGlow.scale.set(2.6, 1, 2.6);
    this.beam.add(this.beamGlow);
    this.group.add(this.beam);

    this.hitBox = new THREE.Box3().setFromCenterAndSize(this.orbCenter, new THREE.Vector3(1.5, 1.5, 1.5));
    this.hits = 0;
    this.flash = 0;
    this.alive = true;
    this.spin = Math.random() * 6;
    boss.scene.add(this.group);
  }

  hurt(amount, source) {
    if (!this.alive || source !== 'chip') return 0; // only Chocolate Chips break orbs
    this.hits++;
    this.flash = 1;
    this.orb.cracks.forEach((c, i) => (c.visible = this.hits > i));
    if (this.hits >= ORB_HITS) this.destroy();
    return 1;
  }

  destroy() {
    this.alive = false;
    this.orb.group.visible = false;
    this.beam.visible = false;
    this.darkCap.visible = true;
    this.boss.particles.burst(this.orbCenter, { count: 60, colors: ['#ffe14d', '#fff7c0', '#ffb03a', '#ffffff'], speed: 7, size: 0.14, life: 1.1, gravity: 5 });
    this.boss.onBeamsChanged();
  }

  relight() {
    this.alive = true;
    this.hits = 0;
    this.orb.cracks.forEach((c) => (c.visible = false));
    this.orb.group.visible = true;
    this.darkCap.visible = false;
    this.boss.particles.burst(this.orbCenter, { count: 40, colors: ['#ffe14d', '#ff9a3c'], speed: 5, size: 0.14, life: 0.9 });
  }

  update(dt, target) {
    this.spin += dt * 0.8;
    this.flash = Math.max(0, this.flash - dt * 5);
    this.orb.core.rotation.set(Math.sin(this.spin * 0.7) * 0.3, this.spin, 0);
    this.orb.group.position.y = this.orbCenter.y + Math.sin(this.spin * 2) * 0.1;
    applyTint(this.materials, this.boss.sky.tint, this.flash);

    // Point the beam at the Villain.
    this.beam.visible = this.alive && !!target;
    if (this.beam.visible) {
      const dir = target.clone().sub(this.orbCenter);
      const length = dir.length();
      this.beam.position.copy(this.orbCenter);
      this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      this.beam.scale.set(1, length, 1);
    }
  }

  remove() {
    this.boss.scene.remove(this.group);
    for (const [x, y, z] of this.cells) this.boss.arena.setCell(x, y, z, 0);
  }
}

function distanceToSegment(p, a, b) {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return a.clone().addScaledVector(ab, t).distanceTo(p);
}

export class Boss {
  constructor({ scene, world, arena, atlas, player, sky, particles, mobs }) {
    this.scene = scene;
    this.world = world; // realm router
    this.arena = arena; // The Veggie Patch
    this.atlas = atlas;
    this.player = player;
    this.sky = sky;
    this.particles = particles;
    this.mobs = mobs;
    this.damagePlayer = () => false; // set by main.js
    this.onDefeated = null;
    this.onAnnounce = null;
    this.onHint = null;

    this.active = false;
    this.alive = false;
    this.deflects = true; // chips bounce off with a ping
    this.hitBox = new THREE.Box3();
    this.peas = [];
    this.towers = [];
    this.shownChipHint = false;

    this.blockMaterial = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });
    this.beamGeometry = new THREE.CylinderGeometry(0.1, 0.1, 1, 8, 1, true).translate(0, 0.5, 0);
    this.beamMaterial = new THREE.MeshBasicMaterial({ color: '#ffe680', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.beamGlowMaterial = new THREE.MeshBasicMaterial({ color: '#ffb030', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });

    this.barEl = document.getElementById('boss-bar');
    this.fillEl = document.getElementById('boss-fill');
    this.beamsEl = document.getElementById('boss-beams');
    this.heatEl = document.getElementById('heat');
    this.inDanger = false;
    this.dangerTimer = 0;
  }

  // Every combat target the fight has: the Villain and the working orbs.
  get targets() {
    if (!this.active) return [];
    const list = this.towers.filter((t) => t.alive);
    if (this.alive) list.push(this);
    return list;
  }

  get beamsUp() {
    return this.towers.filter((t) => t.alive).length;
  }

  // ---------- Starting and ending a fight ----------

  startFight() {
    this.endFight();
    const model = buildVillain();
    this.model = model;
    this.materials = collectMaterials(model.root);
    this.headMaterials = collectMaterials(model.head);
    this.scene.add(model.root);

    this.health = MAX_HEALTH;
    this.alive = true;
    this.active = true;
    this.enraged = false;
    this.relit = false;
    this.anger = 0;
    this.flash = 0;
    this.time = 0;
    this.state = 'circle';
    this.stateTime = 0;
    this.flyTime = 0;
    this.swooped = false;
    this.peaTimer = 3;
    this.velocity = new THREE.Vector3();
    this.swoopTarget = new THREE.Vector3();
    this.swoopHit = false;
    this.floorY = ARENA.y + 1;

    const c = this.arena.center;
    this.angle = Math.random() * Math.PI * 2;
    this.position = new THREE.Vector3(c.x + Math.cos(this.angle) * CIRCLE_RADIUS, this.floorY + CIRCLE_HEIGHT + 5, c.z + Math.sin(this.angle) * CIRCLE_RADIUS);
    model.root.position.copy(this.position);
    this.particles.burst(this.position, { count: 60, colors: ['#5e2a91', '#e8322a', '#3aa845', '#ffcf33'], speed: 8, size: 0.3, life: 1.2 });

    // Sun Beam towers, evenly spaced around the edge.
    for (let i = 0; i < TOWER_COUNT; i++) {
      const a = (i / TOWER_COUNT) * Math.PI * 2;
      const r = ARENA.radius - 4;
      const x = Math.floor(ARENA.x + Math.cos(a) * r);
      const z = Math.floor(ARENA.z + Math.sin(a) * r);
      this.towers.push(new SunTower(this, x, z, 6 + Math.floor(Math.random() * 7)));
    }

    this.barEl.classList.add('show');
    this.barEl.classList.remove('enraged');
    this.renderBar();
    this.onBeamsChanged();
  }

  // Clears the Villain, towers and peas (leaving the arena, dying, or winning).
  endFight() {
    if (this.model) this.scene.remove(this.model.root);
    this.model = null;
    for (const t of this.towers) t.remove();
    this.towers = [];
    for (const pea of this.peas) this.scene.remove(pea.mesh);
    this.peas = [];
    this.active = false;
    this.alive = false;
    this.barEl.classList.remove('show', 'enraged');
    this.setDanger(false);
  }

  // ---------- Damage ----------

  hurt(amount, source) {
    if (!this.alive) return 0;
    if (source !== 'melee') {
      if (!this.shownChipHint && this.onHint) {
        this.shownChipHint = true;
        this.onHint("Chips can't hurt it! Destroy the Sun Beams!");
      }
      return 0;
    }
    this.health = Math.max(0, this.health - MELEE_DAMAGE);
    this.flash = 1;
    this.renderBar();
    if (!this.enraged && this.health <= MAX_HEALTH / 2 && this.health > 0) this.enrage();
    if (this.health <= 0) this.alive = false;
    return MELEE_DAMAGE;
  }

  enrage() {
    this.enraged = true;
    this.barEl.classList.add('enraged');
    this.mobs.summonNear('carrot', this.player.position, MINIONS_WHEN_ANGRY);
    this.tryRelight();
    if (this.onAnnounce) this.onAnnounce('The Veggie Villain is furious!');
  }

  // Once per fight, in the angry phase, a destroyed Sun Beam lights back up.
  tryRelight() {
    if (!this.enraged || this.relit) return;
    const dark = this.towers.filter((t) => !t.alive);
    if (dark.length === 0) return; // wait until one is destroyed
    this.relit = true;
    dark[Math.floor(Math.random() * dark.length)].relight();
    this.onBeamsChanged();
    if (this.onAnnounce) this.onAnnounce('A Sun Beam lit back up!');
  }

  onBeamsChanged() {
    this.beamsEl.textContent = `Sun Beams remaining: ${this.beamsUp}`;
    if (this.enraged && !this.relit) setTimeout(() => this.active && this.tryRelight(), 1500);
  }

  renderBar() {
    this.fillEl.style.width = `${(this.health / MAX_HEALTH) * 100}%`;
  }

  // ---------- Per-frame ----------

  phaseTimes() {
    const up = this.beamsUp;
    if (up === 0) return PHASES.noBeams;
    if (up === this.towers.length) return PHASES.allBeams;
    return PHASES.someBeams;
  }

  get speedScale() {
    return this.enraged ? ENRAGED_SPEEDUP : 1;
  }

  eyePosition() {
    const p = this.player.position;
    return new THREE.Vector3(p.x, p.y + 1.1, p.z);
  }

  update(dt) {
    this.updatePeas(dt);
    if (!this.active) return;
    if (!this.alive) {
      this.explode();
      return;
    }

    this.time += dt;
    this.stateTime += dt;
    this.flash = Math.max(0, this.flash - dt * 5);
    if (this.enraged) this.anger = Math.min(0.45, this.anger + dt * 0.5);

    // Working Sun Beams heal it.
    const beams = this.beamsUp;
    if (beams > 0 && this.health < MAX_HEALTH) {
      this.health = Math.min(MAX_HEALTH, this.health + beams * HEAL_PER_BEAM * dt);
      this.renderBar();
    }

    this.think(dt);
    this.move(dt);
    this.animate(dt);
    this.model.root.updateMatrixWorld(true);
    this.hitBox.setFromObject(this.model.hitParts);

    // Beams hit the top of the Villain, so while it's landed they pass over your head.
    const beamTarget = this.hitBox.getCenter(new THREE.Vector3());
    beamTarget.y = this.hitBox.max.y + 0.3;
    for (const t of this.towers) t.update(dt, beamTarget);
    this.updateDanger(dt, beamTarget);
  }

  think(dt) {
    const c = this.arena.center;
    const speed = this.speedScale;
    const phase = this.phaseTimes();
    this.desired = null;
    this.maxSpeed = FLY_SPEED * speed;

    if (this.state !== 'land' && this.state !== 'landed') this.flyTime += dt;

    if (this.state === 'circle') {
      this.angle += dt * 0.45 * speed;
      this.desired = new THREE.Vector3(c.x + Math.cos(this.angle) * CIRCLE_RADIUS, this.floorY + CIRCLE_HEIGHT, c.z + Math.sin(this.angle) * CIRCLE_RADIUS);
      this.peaTimer -= dt;
      if (this.peaTimer <= 0) {
        this.peaTimer = PEA_INTERVAL / speed;
        this.spitPea();
      }
      if (this.flyTime > phase.fly) {
        this.setState('land');
      } else if (!this.swooped && this.flyTime > phase.fly * 0.5) {
        this.swooped = true;
        this.swoopHit = false;
        this.swoopTarget.copy(this.eyePosition());
        this.setState('swoop');
      }
    } else if (this.state === 'swoop') {
      this.swoopTarget.lerp(this.eyePosition(), Math.min(1, dt * 0.8));
      this.desired = this.swoopTarget;
      this.maxSpeed = SWOOP_SPEED * speed;
      if (!this.swoopHit && this.headPosition().distanceTo(this.eyePosition()) < 2.3) {
        this.swoopHit = true;
        this.damagePlayer(SWOOP_DAMAGE);
        this.setState('climb');
      } else if (this.position.distanceTo(this.swoopTarget) < 1.2 || this.stateTime > 3) {
        this.setState('climb');
      }
    } else if (this.state === 'climb') {
      this.angle = Math.atan2(this.position.z - c.z, this.position.x - c.x);
      this.desired = new THREE.Vector3(c.x + Math.cos(this.angle) * CIRCLE_RADIUS, this.floorY + CIRCLE_HEIGHT + 2, c.z + Math.sin(this.angle) * CIRCLE_RADIUS);
      if (this.stateTime > 1.8) this.setState('circle');
    } else if (this.state === 'land') {
      // Glide down to the middle of the arena.
      this.desired = new THREE.Vector3(c.x, this.floorY + 1.4, c.z);
      this.maxSpeed = FLY_SPEED * 0.9 * speed;
      if (this.position.distanceTo(this.desired) < 0.8 || this.stateTime > 6) this.setState('landed');
    } else if (this.state === 'landed') {
      this.desired = new THREE.Vector3(c.x, this.floorY + 1.4, c.z);
      this.maxSpeed = 2;
      if (this.stateTime > phase.land) {
        this.flyTime = 0;
        this.swooped = false;
        this.peaTimer = 1.5;
        this.setState('climb');
      }
    }
  }

  setState(state) {
    this.state = state;
    this.stateTime = 0;
  }

  move(dt) {
    const toward = this.desired.clone().sub(this.position);
    const dist = toward.length();
    const want = dist > 0.01 ? toward.multiplyScalar(Math.min(this.maxSpeed, dist * 2) / dist) : toward.set(0, 0, 0);
    const turn = this.state === 'swoop' ? 4 : 2;
    this.velocity.lerp(want, Math.min(1, dt * turn));
    this.position.addScaledVector(this.velocity, dt);

    // Stay above the island (and the towers) unless landing.
    const top = this.world.topSolidY(Math.floor(this.position.x), Math.floor(this.position.z));
    if (top >= 0) {
      const floor = top + (this.state === 'landed' || this.state === 'land' ? 1.3 : 2.2);
      if (this.position.y < floor) {
        this.position.y = floor;
        if (this.velocity.y < 0) this.velocity.y = 0;
      }
    }
  }

  headPosition() {
    const forward = new THREE.Vector3(0, 0.3, 3.5).applyEuler(this.model.root.rotation);
    return this.position.clone().add(forward);
  }

  animate(dt) {
    const m = this.model;
    const v = this.velocity;
    const landed = this.state === 'landed';
    const flat = Math.hypot(v.x, v.z);

    // Face where it's flying; when landed, turn to face the player.
    let yawTarget = null;
    if (landed) {
      const p = this.player.position;
      yawTarget = Math.atan2(p.x - this.position.x, p.z - this.position.z);
    } else if (flat > 0.5) {
      yawTarget = Math.atan2(v.x, v.z);
    }
    if (yawTarget !== null) {
      let diff = yawTarget - m.root.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      m.root.rotation.y += diff * Math.min(1, dt * (landed ? 1.5 : 4));
    }
    const pitch = landed ? 0 : -Math.atan2(v.y, Math.max(flat, 0.5)) * 0.8;
    m.root.rotation.x += (pitch - m.root.rotation.x) * Math.min(1, dt * 4);

    const flapSpeed = (this.state === 'swoop' ? 4 : landed ? 2 : 7) * this.speedScale;
    for (const wing of m.wings) {
      const side = wing.userData.side;
      const tuck = this.state === 'swoop' ? 0.5 : landed ? -0.6 : 0;
      wing.rotation.z = side * (Math.sin(this.time * flapSpeed) * (landed ? 0.15 : 0.55) - tuck);
    }
    m.tail.rotation.y = Math.sin(this.time * 3) * 0.3;
    m.tail.rotation.x = Math.sin(this.time * 2.3) * 0.1;

    m.root.position.copy(this.position);
    m.root.position.y += landed ? 0 : Math.sin(this.time * 2) * 0.25;
    applyTint(this.materials, this.sky.tint, this.flash, this.anger);

    // While landed, the tomato head glows: hit it now!
    if (landed) {
      const pulse = 0.35 + 0.25 * Math.sin(this.time * 8);
      for (const mat of this.headMaterials) if (!mat.userData.glow) mat.color.lerp(new THREE.Color('#ffe066'), pulse);
    }
  }

  // ---------- Sun Beam danger ----------

  updateDanger(dt, beamTarget) {
    const p = this.player.position;
    const feet = new THREE.Vector3(p.x, p.y + 0.3, p.z);
    const head = new THREE.Vector3(p.x, p.y + 1.5, p.z);
    const body = new THREE.Vector3(p.x, p.y + 0.9, p.z);
    let danger = false;
    for (const t of this.towers) {
      if (!t.alive) continue;
      if (body.distanceTo(t.orbCenter) < DANGER_RADIUS) danger = true;
      else if ([feet, body, head].some((pt) => distanceToSegment(pt, t.orbCenter, beamTarget) < BEAM_TOUCH)) danger = true;
      if (danger) break;
    }
    if (danger) {
      this.dangerTimer += dt;
      if (!this.inDanger) this.dangerTimer = 0.5; // first sizzle comes quickly
      if (this.dangerTimer >= 1) {
        this.dangerTimer = 0;
        this.damagePlayer(1);
      }
    }
    this.setDanger(danger);
  }

  setDanger(on) {
    if (on === this.inDanger) return;
    this.inDanger = on;
    this.heatEl.classList.toggle('show', on);
    setSizzle(on);
  }

  // ---------- Exploding peas ----------

  spitPea() {
    const from = this.headPosition();
    const to = this.eyePosition();
    const mesh = buildPea();
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.peas.push({ mesh, velocity: to.sub(from).normalize().multiplyScalar(PEA_SPEED), age: 0 });
  }

  updatePeas(dt) {
    const target = this.eyePosition().setY(this.player.position.y + 0.9);
    for (let i = this.peas.length - 1; i >= 0; i--) {
      const pea = this.peas[i];
      pea.age += dt;
      pea.mesh.position.addScaledVector(pea.velocity, dt);
      pea.mesh.rotation.x += dt * 6;
      pea.mesh.rotation.z += dt * 4;
      const pos = pea.mesh.position;
      const hitPlayer = pos.distanceTo(target) < 1.0;
      const hitBlock = isSolid(this.world.getBlock(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)));
      if (hitPlayer || hitBlock || pea.age > 5) {
        this.particles.burst(pos, { count: 26, colors: ['#7bd14a', '#b4f27a', '#e9ffd0', '#4e9a2a'], speed: 6, size: 0.15, life: 0.6 });
        if (pos.distanceTo(target) < PEA_BLAST_RADIUS) this.damagePlayer(PEA_DAMAGE);
        this.scene.remove(pea.mesh);
        this.peas.splice(i, 1);
      }
    }
  }

  // ---------- Defeat ----------

  explode() {
    const center = this.position.clone();
    const colors = ['#5e2a91', '#8a52c9', '#e8322a', '#3aa845', '#ffcf33', '#f7922b'];
    for (let i = 0; i < 5; i++) {
      const spot = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 5));
      this.particles.burst(spot, { count: 60, colors, speed: 10, size: 0.3, life: 1.4, gravity: 10, up: 4 });
    }
    this.particles.burst(center, { count: 140, colors: CANDY_COLORS, speed: 12, size: 0.35, life: 2.6, gravity: 9, up: 8 }); // candy rain

    this.scene.remove(this.model.root);
    this.model = null;
    for (const t of this.towers) if (t.alive) t.destroy();
    for (const pea of this.peas) this.scene.remove(pea.mesh);
    this.peas = [];
    this.active = false;
    this.barEl.classList.remove('show', 'enraged');
    this.setDanger(false);
    if (this.onDefeated) this.onDefeated();
  }
}
