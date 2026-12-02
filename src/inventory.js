import { HOTBAR_BLOCKS, BLOCK_TYPES } from './blocks.js';

// What the player is carrying: a count for every hotbar block, plus the
// Pixie Stick (0 or 1, it has to be crafted) and Chocolate Chips (blaster ammo).

const START_BLOCKS = 10;
const START_CHIPS = 20;

export const ITEM_NAMES = {
  pixieStick: 'Pixie Stick',
  chips: 'Chocolate Chips',
};

export function itemName(key) {
  return ITEM_NAMES[key] ?? BLOCK_TYPES[key]?.name ?? String(key);
}

export class Inventory {
  constructor(saved) {
    this.counts = {};
    for (const id of HOTBAR_BLOCKS) this.counts[id] = START_BLOCKS;
    this.counts.pixieStick = 0;
    this.counts.chips = START_CHIPS;
    this.listeners = [];

    if (saved && typeof saved === 'object') {
      for (const key of Object.keys(this.counts)) {
        const n = saved[key];
        if (Number.isInteger(n) && n >= 0) this.counts[key] = n;
      }
    }
  }

  // key: a block id (number) or 'pixieStick' / 'chips'
  get(key) {
    return this.counts[key] ?? 0;
  }

  has(key, amount = 1) {
    return this.get(key) >= amount;
  }

  add(key, amount = 1) {
    if (!(key in this.counts) || amount <= 0) return false;
    this.counts[key] += amount;
    this.changed();
    return true;
  }

  // Takes `amount` if there is enough; returns whether it did.
  take(key, amount = 1) {
    if (!this.has(key, amount)) return false;
    this.counts[key] -= amount;
    this.changed();
    return true;
  }

  onChange(fn) {
    this.listeners.push(fn);
  }

  changed() {
    for (const fn of this.listeners) fn(this);
  }

  toJSON() {
    return { ...this.counts };
  }
}

// "+3 Licorice Wood" popups above the hotbar. Repeated pickups of the same
// thing merge into one popup while it's still showing.
const popups = new Map();

export function showPickup(key, amount) {
  const container = document.getElementById('pickups');
  if (!container) return;
  let popup = popups.get(key);
  if (!popup) {
    const el = document.createElement('div');
    el.className = 'pickup';
    container.appendChild(el);
    popup = { el, amount: 0, timer: null };
    popups.set(key, popup);
  }
  popup.amount += amount;
  popup.el.textContent = `${popup.amount > 0 ? '+' : ''}${popup.amount} ${itemName(key)}`;
  popup.el.classList.remove('bump');
  void popup.el.offsetWidth;
  popup.el.classList.add('bump');
  clearTimeout(popup.timer);
  popup.timer = setTimeout(() => {
    popup.el.classList.add('fade');
    setTimeout(() => popup.el.remove(), 400);
    popups.delete(key);
  }, 1600);
}
