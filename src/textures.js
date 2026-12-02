import * as THREE from 'three';

// Original 16x16 pixel-art textures, painted pixel by pixel on a canvas
// and packed into a single atlas.

export const TILE = 16;
const COLS = 4;

const TILE_NAMES = [
  'frostingTop',
  'frostingSide',
  'cake',
  'rockCandy',
  'gumdrop',
  'taffy',
  'sugarSand',
  'licoriceSide',
  'licoriceTop',
  'cottonCandy',
  'soda',
  'gummyCrystal',
];

// ---------- Helpers ----------

function mulberry32(seed) {
  return function () {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lighten (amt > 0) or darken (amt < 0) a hex color.
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const target = amt < 0 ? 0 : 255;
  const p = Math.min(1, Math.abs(amt));
  const mix = (c) => Math.round(c + (target - c) * p);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

function px(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(((x % TILE) + TILE) % TILE, ((y % TILE) + TILE) % TILE, 1, 1);
}

function fillNoisy(ctx, base, rand, variance) {
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      px(ctx, x, y, shade(base, (rand() - 0.5) * 2 * variance));
    }
  }
}

function scatter(ctx, rand, count, colors) {
  for (let i = 0; i < count; i++) {
    const c = colors[Math.floor(rand() * colors.length)];
    px(ctx, Math.floor(rand() * TILE), Math.floor(rand() * TILE), c);
  }
}

function sparkleCross(ctx, x, y, arm) {
  px(ctx, x, y, '#ffffff');
  px(ctx, x - 1, y, arm);
  px(ctx, x + 1, y, arm);
  px(ctx, x, y - 1, arm);
  px(ctx, x, y + 1, arm);
}

// ---------- Painters ----------

const CAKE = '#c8a6f5';
const PINK = '#ff3fa8';
const SPRINKLES = ['#ff3b3b', '#ffd23b', '#4dff6e', '#3bc8ff', '#a35bff', '#ffffff'];

function paintCake(ctx, rand) {
  fillNoisy(ctx, CAKE, rand, 0.05);
  scatter(ctx, rand, 18, ['#e9dbff', '#e2d0ff']);
  scatter(ctx, rand, 6, ['#b593e6']);
}

const painters = {
  frostingTop(ctx, rand) {
    fillNoisy(ctx, PINK, rand, 0.06);
    // Little 2-pixel rainbow sprinkles.
    for (let i = 0; i < 11; i++) {
      const x = Math.floor(rand() * TILE);
      const y = Math.floor(rand() * TILE);
      const c = SPRINKLES[Math.floor(rand() * SPRINKLES.length)];
      px(ctx, x, y, c);
      if (rand() < 0.5) px(ctx, x + 1, y, c);
      else px(ctx, x, y + 1, c);
    }
  },

  frostingSide(ctx, rand) {
    paintCake(ctx, rand);
    // Pink frosting band along the top with drips of varying length.
    const depth = new Array(TILE).fill(3);
    let x = 0;
    while (x < TILE) {
      const width = 1 + Math.floor(rand() * 3);
      const drip = rand() < 0.55 ? 1 + Math.floor(rand() * 5) : 0;
      for (let k = 0; k < width && x + k < TILE; k++) depth[x + k] = 3 + drip;
      x += width;
    }
    for (let cx = 0; cx < TILE; cx++) {
      for (let cy = 0; cy < depth[cx]; cy++) {
        let c = shade(PINK, (rand() - 0.5) * 0.1);
        if (cy === 0) c = '#ff86c8'; // glossy top highlight
        if (cy === depth[cx] - 1) c = '#d92a8a'; // shadowed drip edge
        px(ctx, cx, cy, c);
      }
    }
    for (let i = 0; i < 3; i++) {
      px(ctx, Math.floor(rand() * TILE), 1, SPRINKLES[Math.floor(rand() * SPRINKLES.length)]);
    }
  },

  cake(ctx, rand) {
    paintCake(ctx, rand);
  },

  rockCandy(ctx, rand) {
    fillNoisy(ctx, '#5a1e9e', rand, 0.14);
    // Faint crystal facet lines.
    for (let i = 0; i < 3; i++) {
      const sx = Math.floor(rand() * TILE);
      const sy = Math.floor(rand() * TILE);
      const len = 3 + Math.floor(rand() * 4);
      for (let k = 0; k < len; k++) px(ctx, sx + k, sy + k, '#7c40cf');
    }
    scatter(ctx, rand, 6, ['#ffffff', '#e8d4ff']);
    sparkleCross(ctx, 4, 4, '#cfa8ff');
    sparkleCross(ctx, 11, 10, '#cfa8ff');
  },

  gumdrop(ctx, rand) {
    fillNoisy(ctx, '#7dff3a', rand, 0.07);
    scatter(ctx, rand, 30, ['#e8ffd6', '#ffffff', '#c9ff9e']);
    scatter(ctx, rand, 8, ['#5ad61f']);
  },

  taffy(ctx, rand) {
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const k = (x + y) % 8;
        let c;
        if (k < 2) c = '#fff6ec';
        else if (k === 2 || k === 7) c = '#ffc27a';
        else c = shade('#ff9a1f', (rand() - 0.5) * 0.08);
        px(ctx, x, y, c);
      }
    }
  },

  sugarSand(ctx, rand) {
    fillNoisy(ctx, '#fff19a', rand, 0.05);
    scatter(ctx, rand, 30, ['#ffffff', '#fffbe0']);
    scatter(ctx, rand, 10, ['#ecd36a']);
  },

  licoriceSide(ctx, rand) {
    // Twisted rope stripes.
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const k = (x * 2 + y) % 8;
        let c;
        if (k < 3) c = '#8e0a1c';
        else if (k === 3) c = '#b00f24';
        else if (k === 7) c = '#ff4d5e';
        else c = shade('#d4142a', (rand() - 0.5) * 0.08);
        px(ctx, x, y, c);
      }
    }
  },

  licoriceTop(ctx, rand) {
    // Spiral swirl, like a cut licorice wheel.
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const dx = x - 7.5;
        const dy = y - 7.5;
        const r = Math.hypot(dx, dy);
        const a = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5;
        let c;
        if (r > 7.2) c = '#7a0816';
        else if ((a + r / 3.2) % 1 < 0.42) c = '#8e0a1c';
        else c = shade('#d4142a', (rand() - 0.5) * 0.08);
        px(ctx, x, y, c);
      }
    }
    px(ctx, 7, 7, '#ff6b7a');
    px(ctx, 8, 8, '#ff6b7a');
  },

  cottonCandy(ctx, rand) {
    // Smooth value noise decides pink vs blue blotches.
    const G = 6;
    const grid = Array.from({ length: G * G }, () => rand());
    const smooth = (t) => t * t * (3 - 2 * t);
    const sample = (x, y) => {
      const gx = (x / TILE) * (G - 1);
      const gy = (y / TILE) * (G - 1);
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const fx = smooth(gx - ix);
      const fy = smooth(gy - iy);
      const g = (i, j) => grid[Math.min(G - 1, j) * G + Math.min(G - 1, i)];
      const top = g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx;
      const bottom = g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx;
      return top * (1 - fy) + bottom * fy;
    };
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const v = sample(x + 0.5, y + 0.5) + (rand() - 0.5) * 0.08;
        let c;
        if (v > 0.55) c = shade('#ffb3d9', (rand() - 0.5) * 0.08);
        else if (v < 0.45) c = shade('#a6dcff', (rand() - 0.5) * 0.08);
        else c = '#fff0fa'; // fluffy light seam between colors
        px(ctx, x, y, c);
      }
    }
    scatter(ctx, rand, 8, ['#ffffff']);
  },

  soda(ctx, rand) {
    fillNoisy(ctx, '#2fe6d9', rand, 0.05);
    // Fizzy bubbles.
    for (let i = 0; i < 4; i++) {
      const x = Math.floor(rand() * 14);
      const y = Math.floor(rand() * 14);
      px(ctx, x, y, '#c8fffa');
      px(ctx, x + 1, y, '#c8fffa');
      px(ctx, x, y + 1, '#c8fffa');
      px(ctx, x + 1, y + 1, '#7ff5ec');
    }
    scatter(ctx, rand, 6, ['#ffffff']);
  },

  gummyCrystal(ctx, rand) {
    fillNoisy(ctx, '#ff2bd6', rand, 0.08);
    for (let k = 0; k < 16; k++) {
      px(ctx, k, k, '#ff8ff0');
      px(ctx, 15 - k, k, '#ff8ff0');
    }
    // Bright gem in the middle.
    for (let y = 5; y <= 10; y++) {
      for (let x = 5; x <= 10; x++) {
        if (Math.abs(x - 7.5) + Math.abs(y - 7.5) <= 3) px(ctx, x, y, '#ffd0fa');
      }
    }
    sparkleCross(ctx, 3, 12, '#ffb0f5');
    sparkleCross(ctx, 12, 3, '#ffb0f5');
    px(ctx, 7, 7, '#ffffff');
  },
};

// ---------- Atlas ----------

export function createAtlas() {
  const rows = Math.ceil(TILE_NAMES.length / COLS);
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TILE;
  canvas.height = rows * TILE;
  const ctx = canvas.getContext('2d');

  const rects = {};
  TILE_NAMES.forEach((name, i) => {
    const sx = (i % COLS) * TILE;
    const sy = Math.floor(i / COLS) * TILE;
    rects[name] = { sx, sy };
    ctx.save();
    ctx.translate(sx, sy);
    painters[name](ctx, mulberry32(i * 7919 + 17));
    ctx.restore();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;

  const W = canvas.width;
  const H = canvas.height;
  const inset = 0.02; // a hair inside the tile so neighbors never bleed in

  return {
    canvas,
    texture,
    rect: (name) => rects[name],
    // UV bounds for a tile. v0 = bottom, v1 = top (texture is flipped on upload).
    uv(name) {
      const { sx, sy } = rects[name];
      return {
        u0: (sx + inset) / W,
        u1: (sx + TILE - inset) / W,
        v0: 1 - (sy + TILE - inset) / H,
        v1: 1 - (sy + inset) / H,
      };
    },
  };
}

// Draws a little isometric cube of a block, using the atlas tiles.
export function drawBlockIcon(canvas, atlas, type) {
  const ctx = canvas.getContext('2d');
  const k = canvas.width / 64;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const face = (tile, a, b, c, d, e, f, darken) => {
    const { sx, sy } = atlas.rect(tile);
    ctx.setTransform(a * k, b * k, c * k, d * k, e * k, f * k);
    ctx.drawImage(atlas.canvas, sx, sy, TILE, TILE, 0, 0, TILE, TILE);
    if (darken) {
      ctx.fillStyle = `rgba(40, 0, 60, ${darken})`;
      ctx.fillRect(0, 0, TILE, TILE);
    }
  };

  const u = 28 / TILE;
  const h = 14 / TILE;
  const v = 28 / TILE;
  face(type.textures.side, u, h, 0, v, 4, 18, 0.15); // left
  face(type.textures.side, u, -h, 0, v, 32, 32, 0.3); // right
  face(type.textures.top, u, -h, u, h, 4, 18, 0); // top
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
