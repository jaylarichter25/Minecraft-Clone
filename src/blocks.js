// Block type definitions for Candy Kingdom.
// `textures` names tiles in the procedural atlas (see textures.js).

export const BlockId = Object.freeze({
  AIR: 0,
  FROSTING: 1,
  CAKE: 2,
  ROCK_CANDY: 3,
  GUMDROP: 4,
  TAFFY: 5,
  SUGAR_SAND: 6,
  LICORICE_WOOD: 7,
  COTTON_CANDY: 8,
  SODA: 9,
  GUMMY_CRYSTAL: 10,
});

const all = (tile) => ({ top: tile, side: tile, bottom: tile });

export const BLOCK_TYPES = {
  [BlockId.FROSTING]: {
    name: 'Frosting',
    textures: { top: 'frostingTop', side: 'frostingSide', bottom: 'cake' },
  },
  [BlockId.CAKE]: { name: 'Cake', textures: all('cake') },
  [BlockId.ROCK_CANDY]: { name: 'Rock Candy', textures: all('rockCandy') },
  [BlockId.GUMDROP]: { name: 'Gumdrop', textures: all('gumdrop') },
  [BlockId.TAFFY]: { name: 'Taffy', textures: all('taffy') },
  [BlockId.SUGAR_SAND]: { name: 'Sugar Sand', textures: all('sugarSand') },
  [BlockId.LICORICE_WOOD]: {
    name: 'Licorice Wood',
    textures: { top: 'licoriceTop', side: 'licoriceSide', bottom: 'licoriceTop' },
  },
  [BlockId.COTTON_CANDY]: { name: 'Cotton Candy', textures: all('cottonCandy') },
  // Liquid: not solid, drawn semi-transparent, slows the player down.
  [BlockId.SODA]: { name: 'Soda', textures: all('soda'), liquid: true },
  // Glows: ignores day/night dimming and gets brighter in the dark.
  [BlockId.GUMMY_CRYSTAL]: { name: 'Gummy Crystal', textures: all('gummyCrystal'), glow: true },
};

// Blocks shown in the hotbar, in slot order (keys 1–9).
export const HOTBAR_BLOCKS = [
  BlockId.FROSTING,
  BlockId.CAKE,
  BlockId.ROCK_CANDY,
  BlockId.GUMDROP,
  BlockId.TAFFY,
  BlockId.SUGAR_SAND,
  BlockId.LICORICE_WOOD,
  BlockId.COTTON_CANDY,
  BlockId.GUMMY_CRYSTAL,
];

// Solid = collides, can be targeted, and hides the faces next to it.
export function isSolid(id) {
  return id !== BlockId.AIR && id !== BlockId.SODA;
}

export function isValidBlock(id) {
  return id === BlockId.AIR || id in BLOCK_TYPES;
}
