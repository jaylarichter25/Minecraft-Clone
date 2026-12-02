import * as THREE from 'three';
import { BlockId, BLOCK_TYPES } from './blocks.js';
import { showPickup } from './inventory.js';

const REACH = 6;

// Raycasts from the screen center, draws a glowing outline on the targeted
// block or resource node, and handles breaking (left click) and placing (right click).
export class BlockInteraction {
  constructor(scene, camera, world, player, hotbar) {
    this.camera = camera;
    this.world = world;
    this.player = player;
    this.hotbar = hotbar;
    this.target = null;
    this.enabled = false;
    this.direction = new THREE.Vector3();

    this.outline = this.createOutline();
    scene.add(this.outline);

    document.addEventListener('mousedown', (e) => this.onMouseDown(e));
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // A crisp white edge plus a few slightly larger, fainter shells for the glow.
  createOutline() {
    const group = new THREE.Group();
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.glowMaterials = [];

    const layers = [
      { scale: 1.004, opacity: 1.0 },
      { scale: 1.016, opacity: 0.55 },
      { scale: 1.032, opacity: 0.3 },
      { scale: 1.05, opacity: 0.15 },
    ];
    for (const { scale, opacity } of layers) {
      const material = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      material.userData.baseOpacity = opacity;
      this.glowMaterials.push(material);
      const lines = new THREE.LineSegments(edges, material);
      lines.scale.setScalar(scale);
      group.add(lines);
    }

    // Soft white tint over the block's faces.
    const faceMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    faceMaterial.userData.baseOpacity = 0.12;
    this.glowMaterials.push(faceMaterial);
    const faces = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006), faceMaterial);
    group.add(faces);

    group.visible = false;
    group.renderOrder = 1;
    return group;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
  }

  // Set by main.js after everything exists.
  connect({ inventory, resources, portal, combat, notify }) {
    Object.assign(this, { inventory, resources, portal, combat, notify });
  }

  update(time) {
    const weapon = this.hotbar.selectedWeapon;
    this.camera.getWorldDirection(this.direction);
    const eye = this.camera.position;

    // The blaster never mines. The Pixie Stick only whacks resource nodes.
    this.target = weapon ? null : this.world.raycast(eye, this.direction, REACH);
    this.nodeTarget = null;
    if (this.resources && weapon !== 'chocoBlaster') {
      const hit = this.resources.raycast(eye, this.direction, REACH);
      if (hit) {
        const blockDistance = this.target ? this.blockDistance(this.target) : Infinity;
        if (hit.distance < blockDistance) {
          this.nodeTarget = hit.node;
          this.target = null;
        }
      }
    }

    const box = this.nodeTarget ? this.nodeTarget.hitBox : null;
    if ((this.target || box) && this.enabled) {
      this.outline.visible = true;
      if (box) {
        box.getCenter(this.outline.position);
        box.getSize(this.outline.scale);
      } else {
        this.outline.position.set(this.target.x + 0.5, this.target.y + 0.5, this.target.z + 0.5);
        this.outline.scale.set(1, 1, 1);
      }
      const pulse = 0.8 + 0.2 * Math.sin(time * 5);
      for (const m of this.glowMaterials) m.opacity = m.userData.baseOpacity * pulse;
    } else {
      this.outline.visible = false;
    }
  }

  blockDistance({ x, y, z }) {
    this.ray = this.ray || new THREE.Ray();
    this.box = this.box || new THREE.Box3();
    this.ray.set(this.camera.position, this.direction);
    this.box.min.set(x, y, z);
    this.box.max.set(x + 1, y + 1, z + 1);
    const hit = this.ray.intersectBox(this.box, new THREE.Vector3());
    return hit ? hit.distanceTo(this.camera.position) : Infinity;
  }

  onMouseDown(e) {
    if (!this.enabled) return;
    const weapon = this.hotbar.selectedWeapon;

    if (e.button === 0 && this.nodeTarget) {
      if (weapon === 'pixieStick') {
        // Hits land with the swing, so respect its cooldown (combat.js starts the swing).
        if (this.combat.swingTime > 0) return;
        this.resources.hit(this.nodeTarget, 2);
      } else {
        this.resources.hit(this.nodeTarget, 1);
      }
      this.update(performance.now() / 1000);
      return;
    }

    if (weapon || !this.target) return; // combat.js handles weapon clicks
    const { x, y, z, normal, id } = this.target;

    if (e.button === 0) {
      if (this.portal?.isProtected(x, y, z)) {
        this.notify?.("The portal frame can't be broken");
        return;
      }
      if (!this.world.setBlock(x, y, z, BlockId.AIR)) return;
      if (this.inventory.add(id, 1)) showPickup(id, 1);
      this.resources?.onBlockChanged(x, y, z);
    } else if (e.button === 2) {
      const block = this.hotbar.selectedBlock;
      if (block === null) return;
      const px = x + normal[0];
      const py = y + normal[1];
      const pz = z + normal[2];
      if (!this.world.inBounds(px, py, pz)) return;
      const existing = this.world.getBlock(px, py, pz);
      if (existing !== BlockId.AIR && existing !== BlockId.SODA) return;
      if (this.player.intersectsBlock(px, py, pz)) return; // no placing inside yourself
      if (this.portal?.isProtected(px, py, pz) || this.resources?.nodeAt(px, py, pz)) return;
      if (!this.inventory.has(block)) {
        this.notify?.(`Out of ${BLOCK_TYPES[block].name}! Break some to gather more`);
        return;
      }
      if (!this.world.setBlock(px, py, pz, block)) return;
      this.inventory.take(block);
      this.resources?.onBlockChanged(px, py, pz);
    }
    // Refresh the target right away so the outline follows the change.
    this.update(performance.now() / 1000);
  }
}
