import { BLOCK_TYPES, HOTBAR_BLOCKS } from './blocks.js';
import { drawBlockIcon } from './textures.js';
import { WEAPONS } from './combat.js';

// Nine blocks (keys 1–9) followed by the two weapons (keys 0 and -).
const ITEMS = [
  ...HOTBAR_BLOCKS.map((id, i) => ({ kind: 'block', id, key: String(i + 1) })),
  { kind: 'weapon', id: 'pixieStick', key: '0' },
  { kind: 'weapon', id: 'chocoBlaster', key: '-' },
];
const KEY_CODES = { Digit0: 9, Minus: 10 };

export class Hotbar {
  constructor(element, nameElement, atlas, inventory) {
    this.element = element;
    this.inventory = inventory;
    this.counts = [];
    this.nameElement = nameElement;
    this.selected = 0;
    this.slots = [];
    this.nameTimer = null;
    this.enabled = false;

    ITEMS.forEach((item, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      if (item.kind === 'weapon' && i === HOTBAR_BLOCKS.length) slot.classList.add('first-weapon');
      slot.title = this.itemName(item);

      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = item.key;

      const icon = document.createElement('canvas');
      icon.className = 'icon';
      icon.width = icon.height = 64;
      if (item.kind === 'block') {
        drawBlockIcon(icon, atlas, BLOCK_TYPES[item.id]); // same atlas tiles the world uses
      } else {
        WEAPONS[item.id].drawIcon(icon);
      }

      // Small count in the corner: blocks held, or chips for the blaster.
      const count = document.createElement('span');
      count.className = 'count';

      slot.append(icon, key, count);
      element.appendChild(slot);
      this.slots.push(slot);
      this.counts.push(count);
    });

    inventory.onChange(() => this.renderCounts());
    this.renderCounts();

    document.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const match = /^Digit([1-9])$/.exec(e.code);
      if (match) this.select(Number(match[1]) - 1);
      else if (e.code in KEY_CODES) this.select(KEY_CODES[e.code]);
    });

    document.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled || e.deltaY === 0) return;
        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        this.select((this.selected + dir + this.slots.length) % this.slots.length);
      },
      { passive: false },
    );

    this.select(0, false);
  }

  renderCounts() {
    ITEMS.forEach((item, i) => {
      const slot = this.slots[i];
      const count = this.counts[i];
      if (item.kind === 'block') {
        const n = this.inventory.get(item.id);
        count.textContent = String(n);
        slot.classList.toggle('empty', n === 0);
      } else if (item.id === 'chocoBlaster') {
        const n = this.inventory.get('chips');
        count.textContent = String(n);
        slot.classList.toggle('empty', n === 0);
      } else {
        // The Pixie Stick has to be crafted before you can use it.
        const owned = this.inventory.has('pixieStick');
        count.textContent = owned ? '' : 'C';
        slot.classList.toggle('locked', !owned);
      }
    });
  }

  itemName(item) {
    return item.kind === 'block' ? BLOCK_TYPES[item.id].name : WEAPONS[item.id].name;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
  }

  select(index, showName = true) {
    this.slots[this.selected].classList.remove('selected');
    this.selected = index;
    this.slots[index].classList.add('selected');

    if (showName) {
      const item = ITEMS[index];
      const locked = item.kind === 'weapon' && item.id === 'pixieStick' && !this.inventory.has('pixieStick');
      this.nameElement.textContent = this.itemName(item) + (locked ? ' (craft it with C)' : '');
      this.nameElement.classList.add('show');
      clearTimeout(this.nameTimer);
      this.nameTimer = setTimeout(() => this.nameElement.classList.remove('show'), 1200);
    }
  }

  // The selected block id, or null when a weapon is selected.
  get selectedBlock() {
    const item = ITEMS[this.selected];
    return item.kind === 'block' ? item.id : null;
  }

  // 'pixieStick' | 'chocoBlaster' | null. An uncrafted Pixie Stick slot is just an empty hand.
  get selectedWeapon() {
    const item = ITEMS[this.selected];
    if (item.kind !== 'weapon') return null;
    if (item.id === 'pixieStick' && !this.inventory.has('pixieStick')) return null;
    return item.id;
  }

  // True when the selected slot is the Pixie Stick you haven't crafted yet.
  get selectedLockedWeapon() {
    const item = ITEMS[this.selected];
    return item.kind === 'weapon' && this.selectedWeapon === null;
  }
}
