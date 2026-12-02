import * as THREE from 'three';
import { makeBox, collectMaterials, applyTint } from './effects.js';
import { isSolid } from './blocks.js';
import { playPing } from './sound.js';

// Player health, the two candy weapons, projectiles and damage numbers.
//
// Anything that can be hit (mobs, the boss, sun orbs) is a "target" with:
//   alive: boolean, hitBox: THREE.Box3 (kept up to date by its owner),
//   hurt(amount, source): number  -- source is 'melee' or 'chip'; returns damage dealt
//   deflects: optional boolean    -- chips that do no damage bounce off with a ping

export const MAX_HEALTH = 10; // hearts

const MELEE_RANGE = 3;
const MELEE_DAMAGE = 2;
const SWING_TIME = 0.3;

const SHOT_DAMAGE = 1;
const SHOT_RANGE = 40;
const SHOT_SPEED = 34;
const SHOT_COOLDOWN = 0.35;

const HURT_GRACE = 0.6; // seconds you can't be hurt again after a hit
const REGEN_DELAY = 8; // seconds without damage before hearts refill
const REGEN_INTERVAL = 4;

const RAINBOW = ['#ff4f6d', '#ff9a3c', '#ffe14d', '#5fe07a', '#4fc3ff', '#9b6bff'];

// ---------- Weapons (hotbar items) ----------

export const WEAPONS = {
  pixieStick: { name: 'Pixie Stick', drawIcon: drawPixieStickIcon },
  chocoBlaster: { name: 'Chocolate Chip Blaster', drawIcon: drawBlasterIcon },
};

function drawPixieStickIcon(canvas) {
  const ctx = canvas.getContext('2d');
  const s = canvas.width;
  ctx.clearRect(0, 0, s, s);
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.rotate(Math.PI / 4);
  const w = s * 0.16;
  const len = s * 0.62;
  const seg = len / RAINBOW.length;
  RAINBOW.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(-w / 2, -len / 2 + i * seg, w, seg);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-w / 2, -len / 2 + i * seg + seg - 2, w, 2);
  });
  // Crimped paper ends.
  ctx.fillStyle = '#fff4fb';
  ctx.fillRect(-w * 0.7, -len / 2 - s * 0.1, w * 1.4, s * 0.1);
  ctx.fillRect(-w * 0.7, len / 2, w * 1.4, s * 0.1);
  ctx.strokeStyle = 'rgba(120, 40, 120, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-w / 2, -len / 2, w, len);
  ctx.restore();
}

function drawBlasterIcon(canvas) {
  const ctx = canvas.getContext('2d');
  const s = canvas.width / 64;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const rect = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * s, y * s, w * s, h * s);
  };
  rect('#5a3520', 6, 22, 40, 16); // body
  rect('#7a4a2a', 6, 22, 40, 6);
  rect('#3d2212', 44, 25, 14, 9); // barrel
  rect('#ff7ac2', 56, 24, 4, 11); // pink muzzle
  rect('#5a3520', 12, 38, 11, 18); // handle
  rect('#ff7ac2', 23, 38, 10, 4); // trigger guard
  rect('#fff4fb', 10, 30, 30, 2); // icing drizzle
  rect('#2b170b', 20, 12, 14, 6); // chocolate chip on top
  rect('#2b170b', 23, 8, 8, 4);
  rect('#2b170b', 25, 5, 4, 3);
}

// ---------- 3D weapon models (first person) ----------

function buildPixieStick() {
  const group = new THREE.Group();
  const w = 0.09;
  let y = 0;
  RAINBOW.forEach((color) => {
    group.add(makeBox(w, 0.17, w, color, 0, y + 0.085, 0));
    group.add(makeBox(w * 1.04, 0.035, w * 1.04, '#ffffff', 0, y + 0.17 + 0.0175, 0));
    y += 0.205;
  });
  // Crimped paper ends: flat and wide.
  group.add(makeBox(w * 1.5, 0.09, w * 0.45, '#fff4fb', 0, y + 0.045, 0));
  group.add(makeBox(w * 1.5, 0.09, w * 0.45, '#fff4fb', 0, -0.045, 0));
  // The handle is the bottom of the stick, so shift it down into the hand.
  group.children.forEach((c) => (c.position.y -= 0.25));
  return group;
}

function buildBlaster() {
  const group = new THREE.Group();
  group.add(makeBox(0.2, 0.18, 0.5, '#6b3f22', 0, 0, 0)); // body
  group.add(makeBox(0.205, 0.04, 0.4, '#fff4fb', 0, 0.035, 0.02)); // icing drizzle
  group.add(makeBox(0.11, 0.11, 0.32, '#3d2212', 0, 0.01, -0.38)); // barrel
  group.add(makeBox(0.14, 0.14, 0.04, '#ff7ac2', 0, 0.01, -0.55)); // pink muzzle
  const handle = makeBox(0.12, 0.26, 0.13, '#5a3520', 0, -0.2, 0.13);
  handle.rotation.x = 0.3;
  group.add(handle);
  group.add(makeBox(0.04, 0.1, 0.12, '#ff7ac2', 0, -0.12, -0.02)); // trigger guard
  // A big chocolate chip on top.
  group.add(makeBox(0.16, 0.05, 0.16, '#2b170b', 0, 0.115, 0.05));
  group.add(makeBox(0.1, 0.05, 0.1, '#2b170b', 0, 0.16, 0.05));
  group.add(makeBox(0.04, 0.04, 0.04, '#2b170b', 0, 0.2, 0.05));
  return group;
}

const HEART_PATH =
  'M12 21.2s-7.6-4.7-9.7-9.5C.8 8.3 2.9 4.4 6.7 4.4c2.2 0 3.7 1.2 5.3 3 1.6-1.8 3.1-3 5.3-3 3.8 0 5.9 3.9 4.4 7.3-2.1 4.8-9.7 9.5-9.7 9.5z';

export class Combat {
  constructor({ scene, camera, world, player, hotbar, sky, particles, inventory, getTargets }) {
    this.inventory = inventory;
    this.onMessage = null;
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.player = player;
    this.hotbar = hotbar;
    this.sky = sky;
    this.particles = particles;
    this.getTargets = getTargets;
    this.enabled = false;
    this.onDeath = null;

    this.health = MAX_HEALTH;
    this.dead = false;
    this.grace = 0;
    this.sinceHurt = 0;
    this.regenTimer = 0;

    this.swingTime = 0; // counts down while swinging
    this.shotCooldown = 0;
    this.recoil = 0;
    this.equipAnim = 0;
    this.equipped = null;
    this.elapsed = 0;

    this.projectiles = [];
    this.damageNumbers = [];
    this.direction = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();

    // Weapons are drawn in their own scene on top of the world, so they never
    // poke into walls.
    this.vmScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 10);
    this.pixieStick = buildPixieStick();
    this.blaster = buildBlaster();
    this.blaster.scale.setScalar(0.75);
    this.vmScene.add(this.pixieStick, this.blaster);
    this.vmMaterials = [...collectMaterials(this.pixieStick), ...collectMaterials(this.blaster)];
    this.vmTint = new THREE.Color();

    this.chipGeometry = new THREE.BoxGeometry(0.14, 0.1, 0.14);
    this.chipMaterial = new THREE.MeshBasicMaterial({ color: '#4a2a14' });

    this.heartsEl = document.getElementById('hearts');
    this.hurtEl = document.getElementById('hurt-flash');
    this.numbersEl = document.getElementById('damage-numbers');
    this.buildHearts();

    document.addEventListener('mousedown', (e) => this.onMouseDown(e));
  }

  setEnabled(enabled) {
    this.enabled = enabled;
  }

  resize(aspect) {
    this.vmCamera.aspect = aspect;
    this.vmCamera.updateProjectionMatrix();
  }

  // ---------- Hearts HUD ----------

  buildHearts() {
    this.hearts = [];
    for (let i = 0; i < MAX_HEALTH; i++) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.classList.add('heart');
      svg.innerHTML = `
        <path class="heart-body" d="${HEART_PATH}" />
        <ellipse class="heart-shine" cx="7.6" cy="8.6" rx="2.3" ry="1.4" transform="rotate(-35 7.6 8.6)" />`;
      this.heartsEl.appendChild(svg);
      this.hearts.push(svg);
    }
    this.renderHearts();
  }

  renderHearts() {
    this.hearts.forEach((heart, i) => heart.classList.toggle('empty', i >= this.health));
    this.heartsEl.classList.toggle('low', this.health <= 3);
  }

  // ---------- Taking damage ----------

  // Returns true if the hit landed.
  // `force` ignores the short invulnerability after a hit (used for falling off the arena).
  damagePlayer(hearts, force = false) {
    if (this.dead || !this.enabled || (this.grace > 0 && !force)) return false;
    this.health = Math.max(0, this.health - hearts);
    this.grace = HURT_GRACE;
    this.sinceHurt = 0;
    this.renderHearts();
    this.hurtEl.classList.remove('show');
    void this.hurtEl.offsetWidth; // restart the CSS animation
    this.hurtEl.classList.add('show');
    this.heartsEl.classList.remove('shake');
    void this.heartsEl.offsetWidth;
    this.heartsEl.classList.add('shake');
    if (this.player.onGround) this.player.velocity.y = 5; // little knockback hop

    if (this.health <= 0) {
      this.dead = true;
      if (this.onDeath) this.onDeath();
    }
    return true;
  }

  heal() {
    this.health = MAX_HEALTH;
    this.dead = false;
    this.grace = 1.5;
    this.renderHearts();
  }

  // ---------- Attacking ----------

  onMouseDown(e) {
    if (!this.enabled || this.dead) return;
    const weapon = this.hotbar.selectedWeapon;
    if (!weapon || (e.button !== 0 && e.button !== 2)) return;
    if (weapon === 'pixieStick') this.swing();
    else if (weapon === 'chocoBlaster') this.shoot();
  }

  swing() {
    if (this.swingTime > 0) return;
    this.swingTime = SWING_TIME;

    const eye = this.camera.position;
    this.camera.getWorldDirection(this.direction);
    for (const target of this.getTargets()) {
      if (!target.alive) continue;
      const closest = target.hitBox.clampPoint(eye, this.tmp);
      const toTarget = this.tmp2.subVectors(closest, eye);
      const dist = toTarget.length();
      if (dist > MELEE_RANGE) continue;
      if (dist > 0.3) {
        toTarget.divideScalar(dist);
        if (toTarget.dot(this.direction) < 0.45) continue; // not in front of us
        if (this.world.raycast(eye, toTarget, dist - 0.05)) continue; // wall in the way
      }
      this.hitTarget(target, MELEE_DAMAGE, 'melee');
    }
  }

  shoot() {
    if (this.shotCooldown > 0) return;
    if (!this.inventory.take('chips')) {
      this.shotCooldown = SHOT_COOLDOWN;
      if (this.onMessage) this.onMessage('Out of Chocolate Chips! Craft more with C');
      return;
    }
    this.shotCooldown = SHOT_COOLDOWN;
    this.recoil = 1;

    this.camera.getWorldDirection(this.direction);
    const mesh = new THREE.Mesh(this.chipGeometry, this.chipMaterial);
    mesh.position.copy(this.camera.position).addScaledVector(this.direction, 0.4);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      velocity: this.direction.clone().multiplyScalar(SHOT_SPEED),
      traveled: 0,
    });
  }

  // Returns the damage actually dealt.
  hitTarget(target, amount, source) {
    const dealt = target.hurt(amount, source) ?? amount;
    if (dealt > 0) {
      const box = target.hitBox;
      const anchor = box.getCenter(new THREE.Vector3());
      anchor.y = box.max.y + 0.2;
      this.showDamage(anchor, `-${dealt}`);
    }
    return dealt;
  }

  showDamage(position, text, className = '') {
    const el = document.createElement('div');
    el.className = `damage-number ${className}`;
    el.textContent = text;
    this.numbersEl.appendChild(el);
    this.damageNumbers.push({
      el,
      pos: position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)),
      age: 0,
    });
  }

  // ---------- Per-frame ----------

  update(dt) {
    this.elapsed += dt;
    this.grace = Math.max(0, this.grace - dt);
    this.swingTime = Math.max(0, this.swingTime - dt);
    this.shotCooldown = Math.max(0, this.shotCooldown - dt);
    this.recoil = Math.max(0, this.recoil - dt * 6);

    // Slowly refill hearts after staying out of trouble for a while.
    this.sinceHurt += dt;
    if (!this.dead && this.health < MAX_HEALTH && this.sinceHurt > REGEN_DELAY) {
      this.regenTimer += dt;
      if (this.regenTimer >= REGEN_INTERVAL) {
        this.regenTimer = 0;
        this.health++;
        this.renderHearts();
      }
    } else {
      this.regenTimer = 0;
    }

    this.updateProjectiles(dt);
  }

  updateProjectiles(dt) {
    const targets = this.getTargets();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const shot = this.projectiles[i];
      const move = SHOT_SPEED * dt;
      const steps = Math.max(1, Math.ceil(move / 0.2));
      let done = false;
      for (let s = 0; s < steps && !done; s++) {
        shot.mesh.position.addScaledVector(shot.velocity, dt / steps);
        shot.traveled += move / steps;
        const p = shot.mesh.position;

        for (const target of targets) {
          if (target.alive && target.hitBox.distanceToPoint(p) < 0.12) {
            const dealt = this.hitTarget(target, SHOT_DAMAGE, 'chip');
            if (dealt === 0 && target.deflects) {
              // Bounces off: a bright ping instead of damage.
              this.particles.burst(p, { count: 10, colors: ['#ffffff', '#fff27a', '#c0c0d0'], speed: 4, size: 0.06, life: 0.35 });
              this.showDamage(p, 'ping!', 'ping');
              playPing();
            } else {
              this.particles.burst(p, { count: 6, colors: ['#4a2a14', '#7a4a2a'], speed: 2, size: 0.07, life: 0.4 });
            }
            done = true;
            break;
          }
        }
        if (done) break;

        if (isSolid(this.world.getBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)))) {
          this.particles.burst(p, { count: 5, colors: ['#4a2a14', '#7a4a2a'], speed: 1.5, size: 0.06, life: 0.35 });
          done = true;
        } else if (shot.traveled >= SHOT_RANGE) {
          done = true;
        }
      }
      shot.mesh.rotation.x += dt * 15;
      shot.mesh.rotation.y += dt * 11;
      if (done) {
        this.scene.remove(shot.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  // Damage numbers float up and fade. Runs even while paused so they stay put.
  updateDamageNumbers(dt) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const n = this.damageNumbers[i];
      n.age += dt;
      if (n.age > 0.9) {
        n.el.remove();
        this.damageNumbers.splice(i, 1);
        continue;
      }
      n.pos.y += dt * 1.3;
      const v = this.tmp.copy(n.pos).project(this.camera);
      if (v.z > 1) {
        n.el.style.opacity = '0';
        continue;
      }
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      const pop = n.age < 0.12 ? 0.6 + (n.age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (n.age - 0.12) * 0.5);
      n.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${pop})`;
      n.el.style.opacity = String(Math.min(1, (0.9 - n.age) / 0.3));
    }
  }

  // Positions and animates the held weapon, then draws it over the world.
  renderViewModel(renderer, dt, walking) {
    this.updateDamageNumbers(dt);

    const weapon = this.hotbar.selectedWeapon;
    if (weapon !== this.equipped) {
      this.equipped = weapon;
      this.equipAnim = 1;
    }
    this.equipAnim = Math.max(0, this.equipAnim - dt * 5);
    this.pixieStick.visible = weapon === 'pixieStick';
    this.blaster.visible = weapon === 'chocoBlaster';
    if (!weapon) return;

    const bob = walking ? Math.sin(this.elapsed * 9) * 0.02 : Math.sin(this.elapsed * 2) * 0.006;
    const lower = -0.35 * this.equipAnim * this.equipAnim;

    if (weapon === 'pixieStick') {
      const t = 1 - this.swingTime / SWING_TIME; // 0 -> 1 through the swing
      const arc = this.swingTime > 0 ? Math.sin(t * Math.PI) : 0;
      const sweep = this.swingTime > 0 ? Math.sin(t * Math.PI * 0.5 + Math.PI * 0.25) : 0;
      const m = this.pixieStick;
      m.position.set(0.5 - 0.35 * arc, -0.48 + bob + lower + 0.1 * arc, -0.85 - 0.2 * arc);
      m.rotation.set(-0.55 - 1.15 * arc, 0.1, 0.35 + 0.9 * arc * sweep, 'XYZ');
    } else {
      const m = this.blaster;
      m.position.set(0.5, -0.42 + bob + lower + this.recoil * 0.03, -1.05 + this.recoil * 0.1);
      m.rotation.set(this.recoil * 0.25, 0.06, 0);
    }

    // Held items dim a bit at night, but stay readable.
    this.vmTint.copy(this.sky.tint).lerp(new THREE.Color(1, 1, 1), 0.35);
    applyTint(this.vmMaterials, this.vmTint);

    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.vmScene, this.vmCamera);
    renderer.autoClear = true;
  }
}
