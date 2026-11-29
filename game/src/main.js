// main.js — Tumbleworks boot, game loop, input, rendering and ?shot= scenes.
// Own code, written fresh for this entry. No libraries, no network requests.

import { World } from './physics.js';
import { SoundFX } from './audio.js';
import { makeRng } from './random.js';
import {
  buildBridgeLoadTest, buildTowerDrop, buildCatapultLaunch,
  buildPendulumWrecker, buildMarbleRun, buildSandboxStarter,
} from './scenes.js';
import { buildUI, TOOLS } from './ui.js';

window.addEventListener('error', (e) => {
  document.body.dataset.error = String(e.message || e.error || 'unknown error');
});

const BUILDERS = {
  bridge: buildBridgeLoadTest,
  tower: buildTowerDrop,
  catapult: buildCatapultLaunch,
  wrecker: buildPendulumWrecker,
  marble: buildMarbleRun,
  sandbox: buildSandboxStarter,
};

// Deterministic demo shots: scene + pre-simulated steps so the first frame
// already shows the game mid-action (used for the entry's screenshots).
const SHOTS = {
  cover: { scene: 'bridge', steps: 220, launchAt: -1 },
  collapse: { scene: 'tower', steps: 85, launchAt: -1 },
  launch: { scene: 'catapult', steps: 48, launchAt: 12 },
  build: { scene: 'sandbox', steps: 40, launchAt: -1 },
};

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const rng = makeRng(seed);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sfx = new SoundFX();

let W = 0, H = 0, groundY = 0;
let world = null;
let scene = null;
let sceneKind = 'sandbox';
let tool = 'ball';
let paused = false;
let slowMo = false;
let soundOn = true;
let resultShown = false;
let lastSnapSound = 0;

let mouse = { x: 0, y: 0, down: false };
let dragStart = null;
let grabConstraint = null;
let grabParticle = null;
let mouseParticle = null;

const ui = buildUI({
  onTool: (id) => setTool(id),
  onChallenge: (id) => loadScene(id),
  onGravity: (v) => { if (world) world.gravityScale = v; ui.gravityVal.textContent = `${v.toFixed(1)}x`; },
  onWind: (v) => { if (world) world.wind = v; ui.windVal.textContent = String(v); },
  onPause: () => setPaused(!paused),
  onSlowMo: () => { slowMo = !slowMo; ui.setSlow(slowMo); },
  onFlip: () => {
    if (!world) return;
    world.gravityScale = -world.gravityScale;
    ui.gravity.value = String(world.gravityScale);
    ui.gravityVal.textContent = `${world.gravityScale.toFixed(1)}x`;
  },
  onReset: () => loadScene(sceneKind),
  onClear: () => { if (world) world.clearDynamic(); },
  onLaunch: () => { if (scene && scene.launch) { sfx.ensure(); scene.launch(); sfx.launch(); } },
  onSound: () => { soundOn = !soundOn; sfx.muted = !soundOn; ui.setSound(soundOn); },
  onStart: () => { sfx.ensure(); sfx.click(); ui.hideOverlay(); },
});

function setTool(id) {
  tool = id;
  ui.setTool(id);
}

function setPaused(p) {
  paused = p;
  ui.setPaused(p);
}

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  groundY = H - 90;
  canvas.width = W;
  canvas.height = H;
}

function loadScene(kind) {
  sceneKind = kind;
  world = new World(W, H, groundY);
  world.gravityScale = parseFloat(ui.gravity.value);
  world.wind = parseInt(ui.wind.value, 10);
  scene = BUILDERS[kind](world, rng);
  resultShown = false;
  ui.hideResult();
  ui.setChallenge(kind);
  ui.setMetrics(scene.metrics());
  ui.launchBtn.style.display = kind === 'catapult' ? '' : 'none';
  setPaused(false);
}

function preSimulate(shot) {
  for (let i = 0; i < shot.steps; i++) {
    if (shot.launchAt >= 0 && i === shot.launchAt && scene.launch) scene.launch();
    world.step(1 / 60);
    scene.update(world, 1 / 60);
  }
  setPaused(true); // freeze the frame at its most dramatic moment
  ui.setMetrics(scene.metrics());
  const r = scene.result();
  if (r) { ui.showResult(r, scene.won()); resultShown = true; }
}

// ---------- input ----------

function nearestParticle(x, y, maxDist = 34) {
  let best = null, bestD = maxDist;
  for (const p of world.particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener('mousedown', (e) => {
  sfx.ensure();
  if (e.button !== 0 || !world) return;
  const { x, y } = canvasPos(e);
  mouse.x = x; mouse.y = y; mouse.down = true;
  if (tool === 'ball') { world.makeBall(x, y, 16, { color: pickBallColor() }); sfx.place(); }
  else if (tool === 'box') { world.makeBox(x, y, 56, 48, { color: pickBoxColor() }); sfx.place(); }
  else if (tool === 'wheel') { world.makeWheel(x, y, 26, {}); sfx.place(); }
  else if (tool === 'thruster') { world.makeThruster(x, y, {}); sfx.place(); }
  else if (tool === 'bomb') { world.makeBomb(x, y, {}); sfx.place(); }
  else if (tool === 'pin') {
    const p = nearestParticle(x, y, 40);
    if (p) { p.pinned = !p.pinned; p.userPinned = p.pinned; sfx.click(); }
  } else if (tool === 'eraser') {
    const p = nearestParticle(x, y, 40);
    if (p) { world.removeParticle(p); sfx.pop(); }
  } else if (tool === 'grab') {
    const p = nearestParticle(x, y, 40);
    if (p) {
      grabParticle = p;
      mouseParticle = { x, y, px: x, py: y };
    }
  } else if (tool === 'plank' || tool === 'beam' || tool === 'spring' || tool === 'rope') {
    dragStart = { x, y };
  }
});

canvas.addEventListener('mousemove', (e) => {
  const { x, y } = canvasPos(e);
  mouse.x = x; mouse.y = y;
  if (grabParticle && mouseParticle) {
    mouseParticle.px = mouseParticle.x; mouseParticle.py = mouseParticle.y;
    mouseParticle.x = x; mouseParticle.y = y;
    // pull the grabbed particle toward the mouse
    const p = grabParticle;
    const dx = x - p.x, dy = y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const pull = Math.min(d, 26);
    p.px = p.x - (dx / d) * pull * 0.4;
    p.py = p.y - (dy / d) * pull * 0.4;
  }
});

window.addEventListener('mouseup', (e) => {
  mouse.down = false;
  if (grabParticle) { grabParticle = null; grabConstraint = null; mouseParticle = null; }
  if (dragStart && world) {
    const { x, y } = canvasPos(e);
    const len = Math.hypot(x - dragStart.x, y - dragStart.y);
    if (len > 22) {
      if (tool === 'plank') world.makePlank(dragStart.x, dragStart.y, x, y, { breakable: true });
      else if (tool === 'beam') world.makeBeam(dragStart.x, dragStart.y, x, y, { breakable: true });
      else if (tool === 'spring') world.makeSpring(dragStart.x, dragStart.y, x, y, {});
      else if (tool === 'rope') {
        const nearPinned = nearestParticle(dragStart.x, dragStart.y, 30);
        world.makeRope(dragStart.x, dragStart.y, x, y, 6, { pinStart: !!(nearPinned && nearPinned.pinned) });
      }
      sfx.place();
    }
    dragStart = null;
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const k = e.key.toLowerCase();
  const byKey = TOOLS.find((t) => t.key.toLowerCase() === k);
  if (byKey) { setTool(byKey.id); return; }
  if (e.code === 'Space') { e.preventDefault(); setPaused(!paused); }
  else if (k === 'l') { if (scene && scene.launch) { scene.launch(); sfx.launch(); } }
  else if (k === 'r') loadScene(sceneKind);
  else if (k === 'c') { if (world) world.clearDynamic(); }
  else if (k === 'm') { soundOn = !soundOn; sfx.muted = !soundOn; ui.setSound(soundOn); }
});

const BALL_COLORS = ['#e84118', '#f5c542', '#58b368', '#6a89cc', '#e8b64c', '#9b59b6'];
const BOX_COLORS = ['#c96f4a', '#e8b64c', '#6a89cc', '#58b368'];
let colorIdx = 0;
function pickBallColor() { return BALL_COLORS[(colorIdx++) % BALL_COLORS.length]; }
function pickBoxColor() { return BOX_COLORS[(colorIdx++) % BOX_COLORS.length]; }

// ---------- rendering ----------

let cloudT = 0;

function drawBackground(t) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#6fb7e8');
  sky.addColorStop(0.55, '#a5d8f0');
  sky.addColorStop(1, '#d8f0e3');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sun (kept clear of the right-hand world panel)
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(W - 330, 130, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.25)';
  ctx.beginPath(); ctx.arc(W - 330, 130, 62, 0, Math.PI * 2); ctx.fill();
  // clouds drift slowly
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 280 + t * 6) % (W + 260)) - 130;
    const cy = 60 + i * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 17, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy + 6, 38, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // distant hills
  ctx.fillStyle = '#8ecb8f';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, groundY - 60 - Math.sin(x * 0.006 + 2) * 34);
  ctx.lineTo(W, groundY); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6db87a';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, groundY - 26 - Math.sin(x * 0.01 + 5) * 20);
  ctx.lineTo(W, groundY); ctx.closePath(); ctx.fill();
  // ground
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(0, groundY, W, H - groundY);
  ctx.fillStyle = '#5d9c4a';
  ctx.fillRect(0, groundY, W, 14);
  ctx.fillStyle = '#4a7d3a';
  for (let x = 20; x < W; x += 46) {
    ctx.fillRect(x, groundY + 2, 4, 10);
    ctx.fillRect(x + 22, groundY + 5, 3, 7);
  }
  // dirt speckles
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let x = 12; x < W; x += 74) ctx.fillRect(x, groundY + 34, 10, 5);
}

function drawSegments() {
  for (const s of world.segments) {
    if (s.y1 === groundY && s.y2 === groundY) continue; // ground is drawn above
    if (s.x1 === 0 || s.x2 === W) continue; // walls are invisible
    ctx.strokeStyle = '#8a6b3d';
    ctx.lineWidth = s.thick + 4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    ctx.strokeStyle = '#a8845a';
    ctx.lineWidth = s.thick;
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  }
}

function drawScenery() {
  for (const s of scene.scenery || []) {
    if (s.type === 'cliff') {
      ctx.fillStyle = '#8a6b3d';
      ctx.fillRect(s.x1, s.top, s.x2 - s.x1, groundY - s.top);
      ctx.fillStyle = '#5d9c4a';
      ctx.fillRect(s.x1, s.top, s.x2 - s.x1, 12);
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      for (let x = s.x1 + 14; x < s.x2; x += 52) ctx.fillRect(x, s.top + 30, 8, 26);
    } else if (s.type === 'sign') {
      ctx.fillStyle = '#6b4f2a';
      ctx.fillRect(s.x - 3, s.y - 58, 6, 58);
      ctx.fillStyle = '#e8d5a8';
      ctx.strokeStyle = '#6b4f2a';
      ctx.lineWidth = 3;
      const w = ctx.measureText(s.text).width + 24;
      ctx.beginPath(); ctx.rect(s.x - w / 2, s.y - 92, w, 34); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3a2a12';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.text, s.x, s.y - 75);
    } else if (s.type === 'flag') {
      ctx.strokeStyle = '#3a2a12';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x, s.y - 72); ctx.stroke();
      ctx.fillStyle = '#e84118';
      ctx.beginPath(); ctx.moveTo(s.x, s.y - 72); ctx.lineTo(s.x + 42, s.y - 60); ctx.lineTo(s.x, s.y - 48); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a2a12';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(s.text, s.x + 50, s.y - 60);
    } else if (s.type === 'measure') {
      ctx.fillStyle = '#3a2a12';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let x = s.x; x < W - 60; x += s.step) {
        ctx.fillRect(x, s.y - 18, 2, 12);
        ctx.fillText(`${Math.round((x - 250) / 10)}m`, x, s.y - 44);
      }
    } else if (s.type === 'crane') {
      ctx.strokeStyle = '#e84118';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(s.x, s.top); ctx.lineTo(s.x, groundY); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s.x, s.top); ctx.lineTo(s.x + 260, s.top + 10); ctx.stroke();
      ctx.fillStyle = '#f5c542';
      ctx.fillRect(s.x - 22, s.top - 18, 44, 36);
    }
  }
}

function drawConstraint(c) {
  const { a, b } = c;
  if (c.kind === 'spring') {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;
    ctx.strokeStyle = c.color;
    ctx.lineWidth = c.width;
    ctx.beginPath();
    const coils = 7;
    for (let i = 0; i <= coils * 2; i++) {
      const t = i / (coils * 2);
      const off = (i % 2 === 0 ? 0 : (i === coils * 2 ? 0 : 9));
      const px = a.x + dx * t + nx * off;
      const py = a.y + dy * t + ny * off;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    return;
  }
  ctx.strokeStyle = c.color;
  ctx.lineWidth = c.width;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  if (c.kind === 'beam') {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - c.width / 4); ctx.lineTo(b.x, b.y - c.width / 4); ctx.stroke();
  }
}

function drawBodies() {
  for (const body of world.bodies) {
    if (body.kind === 'box') {
      const [p0, p1, p2, p3] = body.parts;
      if (!p0 || !p1 || !p2 || !p3) continue;
      ctx.fillStyle = body.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
      ctx.lineTo((p1.x + p2.x) / 2, (p1.y + p2.y) / 2); ctx.lineTo((p0.x + p3.x) / 2, (p0.y + p3.y) / 2);
      ctx.closePath(); ctx.fill();
    } else if (body.kind === 'wheel') {
      const c = body.center;
      ctx.fillStyle = body.color;
      ctx.beginPath(); ctx.arc(c.x, c.y, body.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f5c542';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(c.x, c.y, body.radius - 4, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#dfe6e9';
      ctx.lineWidth = 3;
      for (const p of body.parts.slice(1)) {
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      ctx.fillStyle = '#f5c542';
      ctx.beginPath(); ctx.arc(c.x, c.y, 5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawParticles() {
  for (const p of world.particles) {
    const inBody = world.bodies.some((b) => b.parts.includes(p) && (b.kind === 'box' || b.kind === 'wheel'));
    if (inBody) continue;
    if (p.kind === 'bomb') {
      ctx.fillStyle = '#1e272e';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f5c542';
      ctx.beginPath(); ctx.arc(p.x - 4, p.y - 4, 3, 0, Math.PI * 2); ctx.fill();
      if (p.fuse > 0) {
        const blink = Math.sin(performance.now() / 60) > 0;
        ctx.fillStyle = blink ? '#ffd32a' : '#ff6b6b';
        ctx.beginPath(); ctx.arc(p.x + p.r * 0.6, p.y - p.r * 0.7, 4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (p.kind === 'thruster') {
      ctx.fillStyle = '#e84118';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f5c542';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.55, 0, Math.PI * 2); ctx.fill();
      // flame
      const fl = 14 + Math.sin(performance.now() / 40) * 5;
      ctx.fillStyle = 'rgba(255, 140, 40, 0.85)';
      ctx.beginPath();
      ctx.moveTo(p.x - 7, p.y + p.r * 0.4);
      ctx.lineTo(p.x, p.y + p.r + fl);
      ctx.lineTo(p.x + 7, p.y + p.r * 0.4);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.35, p.r * 0.32, 0, Math.PI * 2); ctx.fill();
    }
    if (p.userPinned) {
      ctx.strokeStyle = '#e84118';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y - 8); ctx.lineTo(p.x + 8, p.y + 8);
      ctx.moveTo(p.x + 8, p.y - 8); ctx.lineTo(p.x - 8, p.y + 8);
      ctx.stroke();
    }
  }
  for (const d of world.debris) {
    ctx.globalAlpha = Math.max(0, d.life / d.maxLife);
    ctx.fillStyle = d.color;
    ctx.fillRect(d.x - d.size / 2, d.y - d.size / 2, d.size, d.size);
  }
  ctx.globalAlpha = 1;
}

function drawDragPreview() {
  if (!dragStart || !mouse.down) return;
  const len = Math.hypot(mouse.x - dragStart.x, mouse.y - dragStart.y);
  if (len < 4) return;
  ctx.strokeStyle = 'rgba(58,42,18,0.7)';
  ctx.lineWidth = tool === 'rope' ? 2 : 8;
  ctx.setLineDash([8, 6]);
  ctx.beginPath(); ctx.moveTo(dragStart.x, dragStart.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
  ctx.setLineDash([]);
  if (grabParticle) {
    ctx.strokeStyle = 'rgba(232,65,24,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mouse.x, mouse.y); ctx.lineTo(grabParticle.x, grabParticle.y); ctx.stroke();
  }
}

function drawHud() {
  ctx.font = 'bold 19px sans-serif';
  const titleW = ctx.measureText(`TUMBLEWORKS — ${scene.title}`).width;
  ctx.font = '14px sans-serif';
  const hintW = ctx.measureText(scene.hint).width;
  ctx.fillStyle = 'rgba(20, 30, 40, 0.72)';
  ctx.fillRect(14, 108, Math.max(titleW, hintW) + 28, 56);
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`TUMBLEWORKS — ${scene.title}`, 28, 126);
  ctx.fillStyle = '#ffffff';
  ctx.font = '14px sans-serif';
  ctx.fillText(scene.hint, 28, 150);
}

function render(t) {
  ctx.save();
  if (world.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
  }
  drawBackground(t / 1000);
  drawScenery();
  drawSegments();
  for (const c of world.constraints) drawConstraint(c);
  drawBodies();
  drawParticles();
  drawDragPreview();
  ctx.restore();
  drawHud();
}

// ---------- loop ----------

let lastT = performance.now();
let acc = 0;
let metricsTimer = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  cloudT += dt;
  if (world && !paused) {
    acc += dt * (slowMo ? 0.35 : 1);
    const stepDt = 1 / 60;
    let n = 0;
    while (acc >= stepDt && n < 4) {
      world.step(stepDt);
      scene.update(world, stepDt);
      acc -= stepDt;
      n++;
    }
    if (n === 4) acc = 0;
    const events = world.drainEvents();
    for (const ev of events) {
      if (ev.type === 'boom') sfx.boom();
      else if (ev.type === 'launch') sfx.launch();
      else if (ev.type === 'break') {
        if (now - lastSnapSound > 90) { sfx.snap(); lastSnapSound = now; }
      }
    }
    const r = scene.result();
    if (r && !resultShown) {
      resultShown = true;
      ui.showResult(r, scene.won());
      if (scene.won()) sfx.success(); else sfx.fail();
    }
    metricsTimer += dt;
    if (metricsTimer > 0.25) {
      metricsTimer = 0;
      ui.setMetrics(scene.metrics());
    }
  }
  if (world) render(now);
  requestAnimationFrame(frame);
}

// ---------- boot ----------

resize();
window.addEventListener('resize', () => {
  resize();
  if (world) loadScene(sceneKind);
});
setTool('ball');
if (shotName && SHOTS[shotName]) {
  const shot = SHOTS[shotName];
  loadScene(shot.scene);
  ui.hideOverlay();
  preSimulate(shot);
} else if (params.get('scene') && BUILDERS[params.get('scene')]) {
  loadScene(params.get('scene'));
  ui.hideOverlay();
} else {
  loadScene('sandbox');
}
requestAnimationFrame(frame);
