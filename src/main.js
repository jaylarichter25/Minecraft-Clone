import * as THREE from 'three';
import { createAtlas } from './textures.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Hotbar } from './hotbar.js';
import { BlockInteraction } from './interaction.js';
import { Sky } from './sky.js';
import { Particles } from './effects.js';
import { Combat } from './combat.js';
import { Mobs } from './mobs.js';
import { Boss } from './boss.js';
import { Inventory, showPickup } from './inventory.js';
import { Resources } from './resources.js';
import { Crafting } from './crafting.js';
import { Portal, VeggiePatch, Realms, ARENA, ARENA_ATMOSPHERE, LEAVES_TO_OPEN } from './portal.js';
import { setSizzle } from './sound.js';
import { loadSave, writeSave, randomSeed } from './save.js';

const $ = (id) => document.getElementById(id);

// ---------- Renderer, scene, camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 500);

// ---------- Game objects (restored from the save if there is one) ----------
const save = loadSave();
const atlas = createAtlas();
const world = new World(scene, atlas, { seed: save ? save.seed : randomSeed(), edits: save?.edits });
const arena = new VeggiePatch(scene);
const realms = new Realms(world, arena); // routes block lookups to the main world or the arena
const player = new Player(camera, realms, save?.player);
const sky = new Sky(scene, save?.time);
const inventory = new Inventory(save?.inventory);
const hotbar = new Hotbar($('hotbar'), $('block-name'), atlas, inventory);
const interaction = new BlockInteraction(scene, camera, realms, player, hotbar);
const particles = new Particles(scene);
const portal = new Portal({ scene, world, particles, spawnPoint: player.findSpawn(), saved: save?.portal });
const mobs = new Mobs({ scene, world: realms, player, sky, particles, leafGoal: LEAVES_TO_OPEN });
const boss = new Boss({ scene, world: realms, arena, atlas, player, sky, particles, mobs });
const resources = new Resources({ scene, world, player, sky, particles, atlas, inventory });
resources.isReserved = (x, y, z) => portal.isReserved(x, y, z);
resources.populate();
const combat = new Combat({
  scene,
  camera,
  world: realms,
  player,
  hotbar,
  sky,
  particles,
  inventory,
  getTargets: () => [...mobs.list, ...boss.targets],
});
const crafting = new Crafting({ panel: $('craft'), list: $('craft-list'), inventory, atlas });
interaction.connect({ inventory, resources, portal, combat, notify: (m) => toast(m) });
mobs.damagePlayer = (hearts) => combat.damagePlayer(hearts);
boss.damagePlayer = (hearts) => combat.damagePlayer(hearts);
combat.onMessage = (m) => toast(m);

let inArena = false;

// ---------- Saving ----------
let resetting = false; // true while "New World" reloads, so the old world isn't re-saved

function saveGame() {
  if (resetting) return true;
  // In the arena, save the spot outside the portal instead: the fight isn't saved.
  let playerData = player.toJSON();
  if (inArena) {
    const exit = portal.exitPoint();
    playerData = { x: exit.position.x, y: exit.position.y, z: exit.position.z, yaw: exit.yaw, pitch: 0 };
  }
  return writeSave({
    seed: world.seed,
    edits: [...world.edits],
    player: playerData,
    time: sky.time,
    leaves: mobs.leafCount,
    inventory: inventory.toJSON(),
    portal: portal.toJSON(),
  });
}

let saveTimer = null;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveGame, 500);
}
world.onChange = saveSoon;
inventory.onChange(saveSoon);
setInterval(() => {
  if (state === 'playing') saveGame();
}, 5000);
window.addEventListener('pagehide', saveGame);

// ---------- Messages ----------
let toastTimer = null;
function toast(message, duration = 2200) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

let announceTimer = null;
function announce(message) {
  const el = $('announce');
  el.textContent = message;
  el.classList.remove('show');
  void el.offsetWidth; // restart the animation
  el.classList.add('show');
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

// ---------- Screens and pointer lock ----------
let state = 'start'; // 'start' | 'playing' | 'paused' | 'crafting' | 'dead' | 'victory'
document.body.classList.add('paused');
if (save) $('save-note').textContent = 'Continuing your saved kingdom';

function lockPointer(hint = $('pause-hint'), retryText = 'One sec… click Resume again') {
  hint.textContent = '';
  try {
    const request = renderer.domElement.requestPointerLock();
    // Browsers refuse to re-lock for a moment after leaving pointer lock.
    if (request && request.catch) request.catch(() => (hint.textContent = retryText));
  } catch {
    hint.textContent = retryText;
  }
}

$('overlay').addEventListener('click', () => lockPointer());
$('resume').addEventListener('click', () => lockPointer());
$('save-world').addEventListener('click', () => {
  toast(saveGame() ? 'World saved!' : "Couldn't save: browser storage is blocked");
});
$('new-world').addEventListener('click', () => {
  if (!window.confirm('Start a brand new Candy Kingdom? Your current world will be replaced.')) return;
  resetting = true;
  writeSave({ seed: randomSeed(), edits: [], player: null, time: 0.08 });
  window.location.reload();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (locked) {
    state = 'playing';
  } else if (state === 'playing') {
    state = 'paused';
    saveGame();
  }
  showScreens();
  document.body.classList.toggle('paused', !locked);
  player.setEnabled(locked);
  hotbar.setEnabled(locked);
  interaction.setEnabled(locked);
  combat.setEnabled(locked);
  if (!locked) setSizzle(false);
});

function showScreens() {
  $('overlay').classList.toggle('hidden', state !== 'start');
  $('pause').classList.toggle('hidden', state !== 'paused');
  $('death').classList.toggle('hidden', state !== 'dead');
  $('victory').classList.toggle('hidden', state !== 'victory');
  crafting.setOpen(state === 'crafting');
}

// Leaving pointer lock from code: switch state first so it doesn't count as a pause.
function endPlay(newState) {
  state = newState;
  showScreens();
  if (document.pointerLockElement) document.exitPointerLock();
}

// ---------- Keys: crafting and debug ----------
document.addEventListener('keydown', (e) => {
  if (e.code === 'KeyC') {
    if (state === 'playing') endPlay('crafting');
    else if (state === 'crafting') lockPointer($('craft-hint'), 'One sec… press C again');
    return;
  }
  if (state !== 'playing') return;
  if (e.code === 'KeyL') {
    // Debug: 15 Veggie Leaves.
    mobs.setLeafCount(mobs.leafCount + LEAVES_TO_OPEN);
    toast(`Debug: +${LEAVES_TO_OPEN} Veggie Leaves`);
  } else if (e.code === 'KeyN') {
    // Debug: jump to midnight.
    sky.time = 0.75;
    toast('Debug: it is now night');
  }
});
$('craft-close').addEventListener('click', () => lockPointer($('craft-hint'), 'One sec… click Close again'));

// ---------- Leaves and the portal ----------
mobs.onLeavesChanged = (count) => {
  portal.setLeaves(count);
  saveSoon();
};
mobs.setLeafCount(save?.leaves ?? 0);
portal.onMessage = (m) => toast(m, 2600);
portal.onAnnounce = announce;
portal.onEnter = () => enterArena();

// Fade the screen to a color, run `middle` while it's covered, then fade back.
let fading = false;
function fadeThrough(color, middle) {
  if (fading) return;
  fading = true;
  const el = $('fade');
  el.style.background = color;
  el.classList.add('show');
  setTimeout(() => {
    middle();
    setTimeout(() => {
      el.classList.remove('show');
      fading = false;
    }, 250);
  }, 550);
}

function enterArena() {
  if (inArena || fading) return;
  fadeThrough('#3fbf5a', () => {
    // The leaves are spent on the way in; the portal needs 15 more for another try.
    mobs.setLeafCount(0);
    portal.setState('locked');
    mobs.clear();
    mobs.spawning = false;
    inArena = true;
    sky.override = ARENA_ATMOSPHERE;
    arena.group.visible = true;
    $('compass').classList.add('hidden');
    combat.heal();
    const c = arena.center;
    player.teleport(new THREE.Vector3(c.x, c.y, c.z + 10), 0);
    boss.startFight();
    announce('The Veggie Patch');
    saveGame();
  });
}

// Back to the main world: next to the portal after a win, or the spawn point after dying.
function leaveArena(toPortal) {
  boss.endFight();
  mobs.clear();
  mobs.spawning = true;
  inArena = false;
  sky.override = null;
  arena.group.visible = false;
  $('compass').classList.remove('hidden');
  if (toPortal) {
    const exit = portal.exitPoint();
    player.teleport(exit.position, exit.yaw);
  } else {
    player.spawn();
  }
  combat.heal();
  saveGame();
}

// ---------- Death and victory ----------
combat.onDeath = () => {
  saveGame();
  endPlay('dead');
};
$('respawn').addEventListener('click', () => {
  if (inArena) leaveArena(false);
  else {
    player.spawn();
    combat.heal();
  }
  lockPointer($('death-hint'), 'One sec… click Respawn again');
});

boss.onAnnounce = announce;
boss.onHint = (m) => toast(m, 3200);
boss.onDefeated = () => {
  portal.setState('defeated');
  saveGame();
  // Let the explosion play for a moment before the victory screen.
  setTimeout(() => {
    if (state === 'playing' && inArena) endPlay('victory');
  }, 1800);
};
$('keep-playing').addEventListener('click', () => {
  if (inArena) leaveArena(true);
  lockPointer($('victory-hint'), 'One sec… click Keep Playing again');
});

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  combat.resize(camera.aspect);
});

// ---------- Game loop ----------
const clock = new THREE.Clock();
const fpsEl = $('fps');
const compassArrow = $('compass-arrow');
const compassText = $('compass-text');
let fpsFrames = 0;
let fpsTime = 0;

function frame() {
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  const playing = state === 'playing';

  if (playing) {
    player.update(dt);
    if (inArena && player.position.y < ARENA.y - 25) {
      // Fell off the island: back to the middle, minus 2 hearts.
      const c = arena.center;
      player.teleport(new THREE.Vector3(c.x, c.y, c.z), player.yaw);
      toast('You fell off the Veggie Patch!');
      combat.damagePlayer(2, true);
    }
    mobs.update(dt);
    boss.update(dt);
    combat.update(dt);
    if (!inArena) {
      resources.update(dt);
      portal.update(dt, player);
    }
  }
  sky.update(playing ? dt : 0, camera, world);
  particles.update(playing ? dt : 0, sky.tint);
  interaction.update(clock.elapsedTime);
  document.body.classList.toggle('underwater', player.eyeInSoda);

  if (!inArena) {
    const { angle, distance } = portal.bearing(player);
    compassArrow.style.transform = `rotate(${angle}rad)`;
    compassText.textContent = `Portal ${Math.round(distance)}m`;
  }

  renderer.render(scene, camera);
  const walking = playing && player.onGround && Math.hypot(player.velocity.x, player.velocity.z) > 0.1;
  combat.renderViewModel(renderer, playing ? dt : 0, walking);

  fpsFrames++;
  fpsTime += rawDt;
  if (fpsTime >= 0.5) {
    fpsEl.textContent = `${Math.round(fpsFrames / fpsTime)} FPS`;
    fpsFrames = 0;
    fpsTime = 0;
  }
  requestAnimationFrame(frame);
}
frame();
