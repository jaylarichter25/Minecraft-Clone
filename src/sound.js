// Tiny synthesized sounds (no audio files): a metallic "ping" and a looping sizzle.

let ctx = null;
let sizzle = null;

function audio() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Browsers only allow audio after a click or key press.
window.addEventListener('mousedown', () => audio(), { once: true });

export function playPing() {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1800, t);
  osc.frequency.exponentialRampToValueAtTime(1200, t + 0.15);
  gain.gain.setValueAtTime(0.12, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + 0.26);
}

// Fizzy crackle while standing in a sun beam's heat.
export function setSizzle(on) {
  if (!on && !sizzle) return; // nothing playing yet
  const a = audio();
  if (!a) return;
  if (!sizzle) {
    const buffer = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.3 ? 1 : 0.25);
    const source = a.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = a.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2500;
    const gain = a.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(a.destination);
    source.start();
    sizzle = gain;
  }
  sizzle.gain.setTargetAtTime(on ? 0.08 : 0, a.currentTime, 0.05);
}
