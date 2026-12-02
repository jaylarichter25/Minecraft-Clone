import * as THREE from 'three';

export const DAY_LENGTH = 600; // seconds for a full day/night loop (10 minutes)
const SKY_DISTANCE = 300;

const DAY_SKY = new THREE.Color('#4fc3ff');
const NIGHT_SKY = new THREE.Color('#000000');
const SUNSET = new THREE.Color('#ff9fc8');
const DAY_FOG = new THREE.Color('#ffd9f2');
const NIGHT_FOG = new THREE.Color('#07040d');
const DAY_TINT = new THREE.Color(1, 1, 1);
const NIGHT_TINT = new THREE.Color(0.34, 0.32, 0.46); // dimmer, but colors survive

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glow(ctx, size, color) {
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, size * 0.22, c, c, c);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

// A glossy yellow candy drop with a smiling face.
function makeSunTexture() {
  return canvasTexture(128, (ctx) => {
    glow(ctx, 128, 'rgba(255, 236, 120, 0.65)');

    const body = ctx.createRadialGradient(54, 50, 4, 64, 64, 36);
    body.addColorStop(0, '#fffbd0');
    body.addColorStop(0.45, '#ffe23a');
    body.addColorStop(1, '#ffb800');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(64, 64, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#f59e00';
    ctx.stroke();

    // Candy shine.
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(50, 45, 11, 6, -0.6, 0, Math.PI * 2);
    ctx.fill();

    // Face.
    ctx.fillStyle = '#5a2a12';
    for (const ex of [52, 76]) {
      ctx.beginPath();
      ctx.ellipse(ex, 62, 3.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(52, 58, 2, 2);
    ctx.fillRect(76, 58, 2, 2);
    ctx.fillStyle = 'rgba(255, 120, 170, 0.7)';
    for (const cx of [43, 85]) {
      ctx.beginPath();
      ctx.arc(cx, 73, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#5a2a12';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(64, 68, 13, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  });
}

function makeMoonTexture() {
  return canvasTexture(128, (ctx) => {
    glow(ctx, 128, 'rgba(255, 190, 220, 0.45)');
    const body = ctx.createRadialGradient(56, 54, 4, 64, 64, 30);
    body.addColorStop(0, '#fff3f8');
    body.addColorStop(1, '#ffc6dc');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(64, 64, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(232, 150, 190, 0.55)';
    for (const [x, y, r] of [[54, 56, 6], [74, 70, 8], [68, 50, 3.5], [56, 76, 4]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeStars(count) {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // Uniform direction on a sphere.
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    positions.set([s * Math.cos(a) * 380, u * 380, s * Math.sin(a) * 380], i * 3);
    sizes[i] = 1.5 + Math.random() * 2.5;
    phases[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      opacity: { value: 0 },
      pixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float size;
      attribute float phase;
      uniform float time;
      uniform float pixelRatio;
      varying float vTwinkle;
      void main() {
        vTwinkle = 0.55 + 0.45 * sin(time * (1.5 + phase * 2.0) + phase * 6.2831);
        gl_PointSize = size * pixelRatio * (0.8 + 0.4 * vTwinkle);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float opacity;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(1.0, 0.97, 1.0, a * opacity * vTwinkle);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
}

export class Sky {
  constructor(scene, time = 0.08) {
    this.scene = scene;
    this.time = time; // 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight
    this.elapsed = 0;

    scene.background = new THREE.Color();
    scene.fog = new THREE.Fog(new THREE.Color(), 35, 100);

    // Everything in the sky follows the camera so it feels infinitely far away.
    this.group = new THREE.Group();
    this.celestial = new THREE.Group(); // rotates with the time of day
    this.group.add(this.celestial);

    const spriteMaterial = (map) =>
      new THREE.SpriteMaterial({ map, fog: false, depthWrite: false, transparent: true });
    this.sun = new THREE.Sprite(spriteMaterial(makeSunTexture()));
    this.sun.scale.setScalar(70);
    this.sun.position.set(SKY_DISTANCE, 0, 0);
    this.moon = new THREE.Sprite(spriteMaterial(makeMoonTexture()));
    this.moon.scale.setScalar(50);
    this.moon.position.set(-SKY_DISTANCE, 0, 0);
    this.stars = makeStars(700);
    this.celestial.add(this.sun, this.moon, this.stars);
    this.celestial.rotation.y = 0.3; // tilt the path a little off due east/west
    scene.add(this.group);

    this.tint = new THREE.Color();
    this.daylight = 1; // 0 = full night, 1 = full day
    this.override = null; // { sky, fog, tint, daylight } while in the boss arena
    this.flash = 0;
  }

  update(dt, camera, world) {
    this.time = (this.time + dt / DAY_LENGTH) % 1;
    this.elapsed += dt;

    const angle = this.time * Math.PI * 2;
    const sunHeight = Math.sin(angle);
    const daylight = smoothstep(-0.12, 0.2, sunHeight);
    this.daylight = daylight;
    const sunset = Math.max(0, 1 - Math.abs(sunHeight) / 0.28);

    this.group.position.copy(camera.position);
    // Sun moves east -> overhead -> west; the moon is always opposite.
    this.celestial.rotation.z = angle;

    this.scene.background.copy(NIGHT_SKY).lerp(DAY_SKY, daylight).lerp(SUNSET, sunset * 0.45 * daylight);
    this.scene.fog.color.copy(NIGHT_FOG).lerp(DAY_FOG, daylight).lerp(SUNSET, sunset * 0.3 * daylight);

    this.sun.material.opacity = smoothstep(-0.25, 0.02, sunHeight);
    this.moon.material.opacity = smoothstep(-0.25, 0.02, -sunHeight);
    this.stars.material.uniforms.opacity.value = 1 - smoothstep(-0.2, 0.1, sunHeight);
    this.stars.material.uniforms.time.value = this.elapsed;

    this.tint.copy(NIGHT_TINT).lerp(DAY_TINT, daylight);
    const night = 1 - daylight;
    world.setLighting(this.tint, 1 + night * 0.9, 0.25 + night * 0.6);

    // The arena has its own stormy sky, whatever the time of day.
    const o = this.override;
    this.group.visible = !o;
    if (o) {
      this.flash = Math.max(0, this.flash - dt * 3);
      if (Math.random() < dt * 0.08) this.flash = 1; // distant lightning
      this.scene.background.copy(o.sky).lerp(new THREE.Color('#9fffb0'), this.flash * 0.25);
      this.scene.fog.color.copy(o.fog);
      this.tint.copy(o.tint);
      this.daylight = o.daylight;
    }
  }
}
