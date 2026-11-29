// ui.js — the DOM chrome around the canvas: tool toolbar, world controls,
// challenge bar and the result panel. All buttons are real DOM so the toolbar
// reads clearly in screenshots; the canvas itself is pure simulation.

export const TOOLS = [
  { id: 'ball', key: '1', label: 'Ball', hint: 'Click to drop a ball' },
  { id: 'box', key: '2', label: 'Box', hint: 'Click to drop a box' },
  { id: 'plank', key: '3', label: 'Plank', hint: 'Drag between two points' },
  { id: 'beam', key: '4', label: 'Beam', hint: 'Drag a steel beam' },
  { id: 'spring', key: '5', label: 'Spring', hint: 'Drag a bouncy spring' },
  { id: 'rope', key: '6', label: 'Rope', hint: 'Drag a rope (sags)' },
  { id: 'wheel', key: '7', label: 'Wheel', hint: 'Click to drop a wheel' },
  { id: 'thruster', key: '8', label: 'Thruster', hint: 'Click to place a rocket' },
  { id: 'bomb', key: '9', label: 'Bomb', hint: 'Click to place — fuse 2s' },
  { id: 'pin', key: '0', label: 'Pin', hint: 'Click a part to pin / unpin it' },
  { id: 'eraser', key: 'X', label: 'Eraser', hint: 'Click a part to remove it' },
  { id: 'grab', key: 'G', label: 'Grab', hint: 'Drag any part around' },
];

export const CHALLENGES = [
  { id: 'bridge', label: 'Bridge Load Test' },
  { id: 'tower', label: 'Tower Drop' },
  { id: 'catapult', label: 'Catapult Launch' },
  { id: 'wrecker', label: 'Pendulum Wrecker' },
  { id: 'marble', label: 'Marble Run' },
  { id: 'sandbox', label: 'Free Sandbox' },
];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function buildUI(callbacks) {
  const root = document.getElementById('ui');

  // --- top toolbar: tools ---
  const bar = el('div', 'toolbar');
  const title = el('div', 'game-title', 'TUMBLEWORKS');
  const subtitle = el('div', 'game-sub', 'Gravity Yard');
  const titleWrap = el('div', 'title-wrap');
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  bar.appendChild(titleWrap);
  const toolBtns = {};
  for (const t of TOOLS) {
    const b = el('button', 'tool', `${t.label}`);
    b.dataset.tool = t.id;
    b.title = `${t.label} [${t.key}] — ${t.hint}`;
    b.addEventListener('click', () => callbacks.onTool(t.id));
    bar.appendChild(b);
    toolBtns[t.id] = b;
  }
  root.appendChild(bar);

  // --- challenge bar ---
  const challenges = el('div', 'challenge-bar');
  const chLabel = el('span', 'ch-label', 'CHALLENGES:');
  challenges.appendChild(chLabel);
  const chBtns = {};
  for (const c of CHALLENGES) {
    const b = el('button', 'challenge', c.label);
    b.dataset.challenge = c.id;
    b.addEventListener('click', () => callbacks.onChallenge(c.id));
    challenges.appendChild(b);
    chBtns[c.id] = b;
  }
  root.appendChild(challenges);

  // --- right side panel: world controls + live metrics ---
  const panel = el('div', 'panel');
  const panelTitle = el('div', 'panel-title', 'WORLD');
  panel.appendChild(panelTitle);

  const gravityRow = el('div', 'row');
  gravityRow.appendChild(el('label', '', 'Gravity'));
  const gravity = el('input');
  gravity.type = 'range'; gravity.min = '-1'; gravity.max = '1'; gravity.step = '0.1'; gravity.value = '1';
  gravity.addEventListener('input', () => callbacks.onGravity(parseFloat(gravity.value)));
  gravityRow.appendChild(gravity);
  const gravityVal = el('span', 'val', '1.0x');
  gravityRow.appendChild(gravityVal);
  panel.appendChild(gravityRow);

  const windRow = el('div', 'row');
  windRow.appendChild(el('label', '', 'Wind'));
  const wind = el('input');
  wind.type = 'range'; wind.min = '-400'; wind.max = '400'; wind.step = '20'; wind.value = '0';
  wind.addEventListener('input', () => callbacks.onWind(parseInt(wind.value, 10)));
  windRow.appendChild(wind);
  const windVal = el('span', 'val', '0');
  windRow.appendChild(windVal);
  panel.appendChild(windRow);

  const btnRow = el('div', 'btn-row');
  const mkBtn = (label, fn, cls = 'ctl') => {
    const b = el('button', cls, label);
    b.addEventListener('click', fn);
    btnRow.appendChild(b);
    return b;
  };
  const pauseBtn = mkBtn('Pause', () => callbacks.onPause());
  const slowBtn = mkBtn('Slow-mo', () => callbacks.onSlowMo());
  const flipBtn = mkBtn('Flip gravity', () => callbacks.onFlip());
  const resetBtn = mkBtn('Reset', () => callbacks.onReset());
  const clearBtn = mkBtn('Clear', () => callbacks.onClear());
  const launchBtn = mkBtn('LAUNCH', () => callbacks.onLaunch(), 'ctl launch');
  const soundBtn = mkBtn('Sound: on', () => callbacks.onSound());
  panel.appendChild(btnRow);

  const metrics = el('div', 'metrics');
  panel.appendChild(metrics);
  const hint = el('div', 'hint', 'Pick a tool, then click or drag on the yard.');
  panel.appendChild(hint);
  root.appendChild(panel);

  // --- result banner (top centre) ---
  const banner = el('div', 'banner hidden');
  root.appendChild(banner);

  // --- title overlay ---
  const overlay = el('div', 'overlay');
  const ovCard = el('div', 'ov-card');
  ovCard.appendChild(el('h1', '', 'TUMBLEWORKS'));
  ovCard.appendChild(el('h2', '', 'Gravity Yard — a physics sandbox'));
  const ovList = el('ul', 'ov-list');
  const lines = [
    '12 tools: balls, boxes, planks, beams, springs, ropes, wheels, thrusters, bombs, pins, eraser, grab.',
    '5 challenges: Bridge Load Test, Tower Drop, Catapult Launch, Pendulum Wrecker, Marble Run.',
    'Build it, break it, improve it — every collapse is scored.',
    'Keys: 1–9 tools, G grab, Space pause, L launch, R reset, C clear.',
  ];
  for (const line of lines) {
    const li = document.createElement('li');
    li.textContent = line;
    ovList.appendChild(li);
  }
  ovCard.appendChild(ovList);
  const startBtn = el('button', 'start', 'START BUILDING');
  startBtn.addEventListener('click', () => callbacks.onStart());
  ovCard.appendChild(startBtn);
  overlay.appendChild(ovCard);
  root.appendChild(overlay);

  return {
    toolBtns, chBtns, banner, overlay, metrics, hint,
    gravity, gravityVal, wind, windVal,
    pauseBtn, slowBtn, launchBtn, soundBtn,
    setTool(id) {
      for (const [k, b] of Object.entries(toolBtns)) b.classList.toggle('active', k === id);
      const t = TOOLS.find((x) => x.id === id);
      if (t) hint.textContent = `${t.label}: ${t.hint}`;
    },
    setChallenge(id) {
      for (const [k, b] of Object.entries(chBtns)) b.classList.toggle('active', k === id);
    },
    showResult(text, good) {
      banner.textContent = text;
      banner.classList.remove('hidden');
      banner.classList.toggle('good', !!good);
      banner.classList.toggle('bad', !good);
    },
    hideResult() { banner.classList.add('hidden'); },
    setMetrics(lines) {
      metrics.innerHTML = '';
      for (const line of lines) {
        const d = el('div', 'metric', line);
        metrics.appendChild(d);
      }
    },
    setPaused(paused) { pauseBtn.textContent = paused ? 'Resume' : 'Pause'; },
    setSlow(slow) { slowBtn.classList.toggle('active', slow); },
    setSound(on) { soundBtn.textContent = on ? 'Sound: on' : 'Sound: off'; },
    hideOverlay() { overlay.classList.add('hidden'); },
    showOverlay() { overlay.classList.remove('hidden'); },
  };
}
