import { BlockId, BLOCK_TYPES } from './blocks.js';
import { drawBlockIcon } from './textures.js';
import { WEAPONS } from './combat.js';
import { itemName, showPickup } from './inventory.js';

// The crafting menu (C key).

export const RECIPES = [
  {
    gives: 'pixieStick',
    amount: 1,
    label: 'Pixie Stick',
    needs: [
      [BlockId.LICORICE_WOOD, 4],
      [BlockId.GUMDROP, 2],
    ],
    onlyOne: true,
  },
  {
    gives: 'chips',
    amount: 20,
    label: '20 Chocolate Chips',
    needs: [
      [BlockId.ROCK_CANDY, 3],
      [BlockId.TAFFY, 2],
    ],
  },
];

function icon(atlas, key) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  canvas.className = 'craft-icon';
  if (key === 'pixieStick') WEAPONS.pixieStick.drawIcon(canvas);
  else if (key === 'chips') drawChipIcon(canvas);
  else drawBlockIcon(canvas, atlas, BLOCK_TYPES[key]);
  return canvas;
}

function drawChipIcon(canvas) {
  const ctx = canvas.getContext('2d');
  const k = canvas.width / 64;
  ctx.fillStyle = '#3d2212';
  ctx.beginPath();
  ctx.moveTo(32 * k, 10 * k);
  ctx.quadraticCurveTo(36 * k, 30 * k, 52 * k, 46 * k);
  ctx.quadraticCurveTo(32 * k, 56 * k, 12 * k, 46 * k);
  ctx.quadraticCurveTo(28 * k, 30 * k, 32 * k, 10 * k);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(24 * k, 36 * k, 6 * k, 3 * k);
}

export class Crafting {
  constructor({ panel, list, inventory, atlas }) {
    this.panel = panel;
    this.list = list;
    this.inventory = inventory;
    this.rows = RECIPES.map((recipe) => this.buildRow(recipe, atlas));
    inventory.onChange(() => this.render());
    this.render();
  }

  buildRow(recipe, atlas) {
    const row = document.createElement('div');
    row.className = 'recipe';

    const needs = document.createElement('div');
    needs.className = 'recipe-needs';
    const counts = recipe.needs.map(([id, n], i) => {
      if (i > 0) needs.append(Object.assign(document.createElement('span'), { className: 'plus', textContent: '+' }));
      const item = document.createElement('div');
      item.className = 'recipe-item';
      item.title = itemName(id);
      const count = document.createElement('span');
      count.className = 'recipe-count';
      item.append(icon(atlas, id), count);
      needs.append(item);
      return { id, n, count };
    });

    const arrow = Object.assign(document.createElement('span'), { className: 'arrow', textContent: '→' });
    const result = document.createElement('div');
    result.className = 'recipe-item result';
    result.append(icon(atlas, recipe.gives), Object.assign(document.createElement('span'), { className: 'recipe-name', textContent: recipe.label }));

    const button = document.createElement('button');
    button.className = 'candy-btn mint craft-btn';
    button.textContent = 'Craft';
    button.addEventListener('click', () => this.craft(recipe));

    row.append(needs, arrow, result, button);
    this.list.append(row);
    return { recipe, counts, button };
  }

  canCraft(recipe) {
    if (recipe.onlyOne && this.inventory.has(recipe.gives)) return false;
    return recipe.needs.every(([id, n]) => this.inventory.has(id, n));
  }

  craft(recipe) {
    if (!this.canCraft(recipe)) return;
    for (const [id, n] of recipe.needs) this.inventory.take(id, n);
    this.inventory.add(recipe.gives, recipe.amount);
    showPickup(recipe.gives, recipe.amount);
  }

  render() {
    for (const { recipe, counts, button } of this.rows) {
      for (const { id, n, count } of counts) {
        const have = this.inventory.get(id);
        count.textContent = `${have}/${n}`;
        count.classList.toggle('short', have < n);
      }
      const owned = recipe.onlyOne && this.inventory.has(recipe.gives);
      button.disabled = !this.canCraft(recipe);
      button.textContent = owned ? 'Owned' : 'Craft';
    }
  }

  setOpen(open) {
    this.panel.classList.toggle('hidden', !open);
  }
}
