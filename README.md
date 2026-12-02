# Candy Kingdom

A candy-themed voxel sandbox you play in the browser, built with [Three.js](https://threejs.org/) and [Vite](https://vitejs.dev/).

Explore rolling frosting hills, swim in fizzy soda lakes, dig into rock candy caves full of glowing gummy crystals, and build with nine kinds of candy blocks while the candy-drop sun and the pink moon cross the sky.

## Running the game

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173) and click to play.

To make a production build, run `npm run build`. The output goes to `dist/`, and `npm run preview` serves it locally.

## Controls

| Action | Control |
| --- | --- |
| Look around | Mouse |
| Move | W A S D |
| Jump | Space |
| Swim up in soda | Hold Space |
| Break a block / hit a resource node | Left click |
| Place the selected block | Right click |
| Pick a hotbar item | 1–9 (blocks), 0 (Pixie Stick), − (Chocolate Chip Blaster), or the mouse wheel |
| Swing the Pixie Stick | Left or right click |
| Shoot the Chocolate Chip Blaster | Left or right click |
| Crafting menu | C |
| Pause menu | Esc |
| Debug: +15 Veggie Leaves | L |
| Debug: jump to night | N |

The pause menu has **Resume**, **Save World** and **New World**.

## Blocks

| # | Block | Notes |
| --- | --- | --- |
| 1 | Frosting | Pink sprinkled top layer of the hills |
| 2 | Cake | Lavender layer under the frosting |
| 3 | Rock Candy | Sparkly violet deep layer and cave walls |
| 4 | Gumdrop | Sugary lime green |
| 5 | Taffy | Orange with white swirl stripes |
| 6 | Sugar Sand | Pastel yellow beaches around the lakes |
| 7 | Licorice Wood | Lollipop tree trunks |
| 8 | Cotton Candy | Fluffy pink and blue tree tops |
| 9 | Gummy Crystal | Glowing magenta; found in caves and brighter at night |

Soda is a liquid found in lakes. You can walk and swim through it, but it slows you down.

## Gathering and crafting

Blocks are no longer unlimited. You start with 10 of each, and the small number in each hotbar slot shows how many you have. Placing a block uses one, and breaking a terrain block gives you one.

Resource nodes are small candy decorations scattered around the world. Hit one a few times (the Pixie Stick does double damage) and it pops into mini blocks you collect by walking over them. A broken node grows back somewhere else after 3 minutes.

| Node | Drops | Found |
| --- | --- | --- |
| Licorice Bush | 3–5 Licorice Wood | Frosting hills |
| Licorice Rock | 4–6 Licorice Wood | Hillsides and caves |
| Frosting Swirl | 4–6 Frosting | Open fields |
| Cake Stump | 4–6 Cake | High hills |
| Rock Candy Geode | 3–5 Rock Candy | Caves and the bottom of hills |
| Gumdrop Pile | 3–5 Gumdrop | Fields |
| Taffy Twist | 3–5 Taffy | Near soda lakes |
| Sugar Dune Mound | 5–8 Sugar Sand | Lake shores |
| Cotton Candy Cloud Bush | 3–5 Cotton Candy | Near lollipop trees |
| Gummy Crystal Spike | 1–2 Gummy Crystal | Caves only (rare, glows at night) |

Press **C** to craft:

- 4 Licorice Wood + 2 Gumdrop → **Pixie Stick** (you need to craft it before you can use it)
- 3 Rock Candy + 2 Taffy → **20 Chocolate Chips** (blaster ammo; you start with 20)

## Combat

You have 10 hearts, shown above the hotbar. They slowly refill when you stay out of trouble.

- **Pixie Stick**: a melee swing that hits anything within 3 blocks in front of you for 2 damage.
- **Chocolate Chip Blaster**: fires a chocolate chip straight from the crosshair (1 damage, 40 block range). Each shot uses one Chocolate Chip.

## Mini veggies

At night, vegetables come out 15–30 blocks away (up to 10 at a time) and chase you once you're within 16 blocks. Touching one costs a heart. When day comes they shrink away.

| Veggie | Health | Notes |
| --- | --- | --- |
| Carrot Grunt | 3 | Walks toward you |
| Broccoli Brute | 6 | Bigger and slower |
| Pea Pod Hopper | 2 | Hops at you |

Every veggie drops a glowing Veggie Leaf when it pops.

## The Veggie Portal and the Veggie Villain

A portal of Licorice Wood and Gummy Crystal stands about 40 blocks from your spawn point; the compass at the top of the screen points to it. Its frame can't be broken. Collect **15 Veggie Leaves** to open it, then walk in to travel to **The Veggie Patch**, a floating island under a stormy green sky.

The Veggie Villain has 100 health. Six **Sun Beam towers** heal it while their orbs are lit:

- Only **Chocolate Chips** can break the sun orbs (3 hits each). Chips bounce off the Villain itself.
- Only the **Pixie Stick** can hurt the Villain (3 damage per hit). It circles, swoops and spits exploding peas, then lands in the middle with its head glowing. That's your chance to hit it. With fewer beams up, it lands more often and stays down longer.
- Standing within 4 blocks of a lit orb, or touching a beam, burns you for a heart per second.
- At half health it turns red, speeds up, summons 3 Carrot Grunts and relights one broken Sun Beam.

Win and the portal turns gold as a trophy. If you die in the arena you go back to your spawn point and need 15 new leaves to try again. Fall off the island and you land back in the middle, 2 hearts poorer.

## Saving

Your world saves itself to the browser's `localStorage` as you play: every block you change, where you are standing, the time of day, your inventory, your Veggie Leaves and the portal's state. A fight in The Veggie Patch isn't saved: reloading mid-fight puts you back outside the portal and the leaves are spent. A page refresh brings you back to the same spot. **Save World** saves immediately, and **New World** throws the current world away and generates a fresh one.

Saves live in this browser only. Clearing site data, or playing in a private window, starts a new world.

## Project layout

```
index.html          Start screen, menus and HUD markup
src/main.js         Renderer, game loop, menus, saving, wiring everything together
src/world.js        Terrain, caves, lakes, trees, chunk meshing, raycasting
src/player.js       First-person movement, gravity, collision, swimming
src/blocks.js       Block type definitions
src/textures.js     Procedural 16x16 pixel-art textures and the texture atlas
src/sky.js          Day/night cycle, sun, moon, stars (and the arena's stormy sky)
src/interaction.js  Block/node outline, breaking and placing
src/hotbar.js       Hotbar UI with item counts
src/inventory.js    Block, weapon and ammo counts; pickup popups
src/resources.js    Resource nodes and dropped block items
src/crafting.js     Crafting menu and recipes
src/combat.js       Hearts, weapons, projectiles, damage numbers
src/mobs.js         Mini veggie enemies and Veggie Leaves
src/boss.js         The Veggie Villain and the Sun Beam towers
src/portal.js       The Veggie Portal, The Veggie Patch arena, world routing
src/effects.js      Shared shaded boxes, tinting and particles
src/sound.js        Synthesized ping and sizzle sounds
src/save.js         localStorage save/load
src/style.css       Candy-themed UI styles
```
