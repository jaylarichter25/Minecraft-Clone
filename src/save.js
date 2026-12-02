// Save/load to localStorage. The world is rebuilt from its seed, then the
// player's block edits are applied on top, so saves stay small.

const KEY = 'candy-kingdom-save';
const VERSION = 1;

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data.version !== VERSION || !Number.isInteger(data.seed)) return null;
    return {
      seed: data.seed,
      edits: Array.isArray(data.edits) ? data.edits : [],
      player: data.player || null,
      time: Number.isFinite(data.time) ? data.time : undefined,
      leaves: Number.isInteger(data.leaves) && data.leaves >= 0 ? data.leaves : 0,
      inventory: data.inventory && typeof data.inventory === 'object' ? data.inventory : null,
      portal: data.portal && typeof data.portal === 'object' ? data.portal : null, // { x, y, z, axis, state }
    };
  } catch {
    return null;
  }
}

export function writeSave({ seed, edits, player, time, leaves = 0, inventory = null, portal = null }) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: VERSION, seed, edits, player, time, leaves, inventory, portal }),
    );
    return true;
  } catch {
    return false;
  }
}

export function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}
