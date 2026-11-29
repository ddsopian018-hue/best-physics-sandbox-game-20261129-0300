// scenes.js — the five one-click challenges plus the free sandbox starter.
// Each builder fills a World and returns a challenge object the main loop ticks:
//   { kind, title, hint, update(world, dt), result(), metrics() }
// Seeded with the scene RNG so ?shot= renders are reproducible.

import { Particle, Constraint } from './physics.js';

const DECK_Y = 500;
const GAP_LEFT = 560;
const GAP_RIGHT = 720;

function makeTruck(world, x, y) {
  const chassis = world.makeBox(x, y, 110, 34, { color: '#e84118', mass: 6 });
  const w1 = world.makeWheel(x - 34, y + 26, 20, { mass: 3 });
  const w2 = world.makeWheel(x + 34, y + 26, 20, { mass: 3 });
  const c1 = world.addConstraint(new Constraint(chassis.parts[3], w1.center, { kind: 'beam', stiffness: 1, color: '#57606f', width: 5 }));
  const c2 = world.addConstraint(new Constraint(chassis.parts[2], w2.center, { kind: 'beam', stiffness: 1, color: '#57606f', width: 5 }));
  const load = world.makeBox(x, y - 34, 54, 30, { color: '#f5c542', mass: 3 });
  world.addConstraint(new Constraint(chassis.parts[0], load.parts[3], { kind: 'beam', stiffness: 1, color: '#8a6b3d', width: 4 }));
  world.addConstraint(new Constraint(chassis.parts[1], load.parts[2], { kind: 'beam', stiffness: 1, color: '#8a6b3d', width: 4 }));
  return { chassis, wheels: [w1, w2], load, cons: [c1, c2] };
}

function truckCenterX(truck) {
  const ps = truck.chassis.parts;
  return (ps[0].x + ps[1].x + ps[2].x + ps[3].x) / 4;
}

function driveTruck(world, truck, speed) {
  // Push the wheels right; the chassis follows through its axle constraints.
  for (const w of truck.wheels) {
    const c = w.center;
    const vx = c.x - c.px;
    c.px = c.x - Math.min(speed / 60, vx + 2.2);
  }
}
export function buildBridgeLoadTest(world, rng) {
  // Two cliffs with a gap; a plank bridge spans it; a truck must cross.
  world.addSegment(300, DECK_Y, GAP_LEFT, DECK_Y, 12);
  world.addSegment(GAP_RIGHT, DECK_Y, 980, DECK_Y, 12);
  world.addSegment(GAP_LEFT, DECK_Y, GAP_LEFT, world.groundY, 12);
  world.addSegment(GAP_RIGHT, DECK_Y, GAP_RIGHT, world.groundY, 12);
  const bridgeCons = [];
  const span = GAP_RIGHT - GAP_LEFT;
  const planks = 5;
  let prev = null;
  for (let i = 0; i < planks; i++) {
    const x1 = GAP_LEFT + (span / planks) * i;
    const x2 = GAP_LEFT + (span / planks) * (i + 1);
    const pinStart = i === 0;
    const pinEnd = i === planks - 1;
    const a = new Particle(x1, DECK_Y - 4, 7, { kind: 'plank', pinned: pinStart });
    const b = new Particle(x2, DECK_Y - 4, 7, { kind: 'plank', pinned: pinEnd });
    a.color = '#b98a4e'; b.color = '#b98a4e';
    if (prev) { a.x = prev.x; a.y = prev.y; }
    world.addParticle(a); world.addParticle(b);
    const c = world.addConstraint(new Constraint(a, b, {
      kind: 'beam', stiffness: 1, breakable: true, breakStrain: 0.22, color: '#b98a4e', width: 10,
    }));
    bridgeCons.push(c);
    if (prev) {
      // stitch the shared joint so the deck is one chain
      world.addConstraint(new Constraint(a, prev, { kind: 'beam', stiffness: 1, color: '#b98a4e', width: 10 }));
    }
    prev = b;
  }
  const truck = makeTruck(world, 420, DECK_Y - 56);
  const start = performance.now();
  let state = 'running';
  let held = 0;
  let message = '';
  return {
    kind: 'bridge',
    title: 'Bridge Load Test',
    hint: 'The truck is crossing your bridge. Watch the integrity meter — if a plank snaps, it falls.',
    scenery: [
      { type: 'cliff', x1: 300, x2: GAP_LEFT, top: DECK_Y },
      { type: 'cliff', x1: GAP_RIGHT, x2: 980, top: DECK_Y },
      { type: 'sign', x: 400, y: DECK_Y, text: 'LOAD TEST' },
      { type: 'flag', x: 940, y: DECK_Y, text: 'FINISH' },
    ],
    update(w, dt) {
      if (state !== 'running') return;
      driveTruck(w, truck, 75);
      held += dt;
      const broken = bridgeCons.filter((c) => c.broken).length;
      const tx = truckCenterX(truck);
      const truckY = (truck.chassis.parts[0].y + truck.chassis.parts[2].y) / 2;
      if (tx > GAP_RIGHT + 60) {
        state = 'won';
        message = `Bridge held ${held.toFixed(1)}s — truck crossed! Integrity ${Math.round(100 * (1 - broken / bridgeCons.length))}%`;
      } else if (truckY > DECK_Y + 120 || (broken >= 2 && truckY > DECK_Y + 30)) {
        state = 'lost';
        message = `Bridge collapsed after ${held.toFixed(1)}s — ${broken} of ${bridgeCons.length} planks snapped`;
      }
    },
    result() { return state === 'running' ? '' : message; },
    done() { return state !== 'running'; },
    won() { return state === 'won'; },
    metrics() {
      const broken = bridgeCons.filter((c) => c.broken).length;
      return [
        `Integrity ${Math.round(100 * (1 - broken / bridgeCons.length))}%`,
        `Truck ${Math.max(0, Math.round(truckCenterX(truck) - 420))}px across`,
        `Time ${held.toFixed(1)}s`,
      ];
    },
  };
}

export function buildTowerDrop(world, rng) {
  // A block tower; a heavy wrecking ball drops on it. Collapse % is the score.
  const baseX = 600, baseY = world.groundY;
  const tower = [];
  const startPos = [];
  const rows = 4, cols = 3;
  // Box corner particles have radius 9, so a 56x48 box is effectively 74x66:
  // space columns 78 and rows 66 apart, and set the bottom row so its corner
  // particles just touch the ground (centre groundY-33) or the spawn pop
  // launches the whole tower.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = baseX + (c - 1) * 78 + (r % 2 ? 8 : -8);
      const y = baseY - 33 - r * 66;
      const box = world.makeBox(x, y, 56, 48, { color: ['#c96f4a', '#e8b64c', '#6a89cc'][r % 3], breakable: false });
      tower.push(box);
      for (const p of box.parts) startPos.push({ p, x: p.x, y: p.y });
    }
  }
  const weight = world.makeBall(baseX + rng.range(-30, 30), 110, 30, { color: '#2f3542', mass: 22, vx: rng.range(-20, 20) });
  let state = 'running';
  let message = '';
  let timer = 0;
  return {
    kind: 'tower',
    title: 'Tower Drop',
    hint: 'The wrecking ball is falling. How much of the tower survives?',
    scenery: [{ type: 'sign', x: 520, y: world.groundY, text: 'TOWER DROP' }],
    update(w, dt) {
      if (state !== 'running') return;
      timer += dt;
      if (timer > 5) {
        let moved = 0;
        for (const s of startPos) {
          if (Math.hypot(s.p.x - s.x, s.p.y - s.y) > 45) moved++;
        }
        const pct = Math.round((100 * moved) / startPos.length);
        state = 'done';
        message = pct >= 70
          ? `Tower flattened — ${pct}% of blocks knocked loose!`
          : pct >= 35
            ? `Tower half-collapsed — ${pct}% of blocks knocked loose`
            : `Tower stood its ground — only ${pct}% of blocks moved`;
      }
    },
    result() { return state === 'running' ? '' : message; },
    done() { return state !== 'running'; },
    won() { return state === 'done'; },
    metrics() {
      let moved = 0;
      for (const s of startPos) {
        if (Math.hypot(s.p.x - s.x, s.p.y - s.y) > 45) moved++;
      }
      return [`Collapse ${Math.round((100 * moved) / startPos.length)}%`, `Ball speed ${Math.round(weight.speed())} px/s`, `Time ${timer.toFixed(1)}s`];
    },
  };
}

export function buildCatapultLaunch(world, rng) {
  // A pivot arm with a bucket; launch flings the cargo. Distance is the score.
  const pivotX = 250, pivotY = 540;
  world.addSegment(120, world.groundY, 420, world.groundY, 10);
  const pivot = new Particle(pivotX, pivotY, 10, { kind: 'plank', pinned: true });
  pivot.color = '#57606f';
  world.addParticle(pivot);
  const armEnd = new Particle(pivotX + 190, pivotY - 30, 9, { kind: 'plank' });
  armEnd.color = '#b98a4e';
  world.addParticle(armEnd);
  world.addConstraint(new Constraint(pivot, armEnd, { kind: 'beam', stiffness: 1, color: '#b98a4e', width: 10 }));
  const armMid = new Particle(pivotX + 95, pivotY - 15, 7, { kind: 'plank' });
  armMid.color = '#b98a4e';
  world.addParticle(armMid);
  world.addConstraint(new Constraint(pivot, armMid, { kind: 'beam', stiffness: 1, color: '#b98a4e', width: 8 }));
  world.addConstraint(new Constraint(armMid, armEnd, { kind: 'beam', stiffness: 1, color: '#b98a4e', width: 8 }));
  // hold the arm down with a rope anchor until launch
  const anchor = new Particle(pivotX + 150, world.groundY - 6, 7, { kind: 'plank', pinned: true });
  anchor.color = '#57606f';
  world.addParticle(anchor);
  const hold = world.addConstraint(new Constraint(anchor, armEnd, { kind: 'rope', stiffness: 1, color: '#d9c08a', width: 2 }));
  const cargo = world.makeBall(pivotX + 185, pivotY - 52, 15, { color: '#f5c542', mass: 2 });
  let state = 'armed';
  let message = '';
  let launched = false;
  let bestX = cargo.x;
  let flightTime = 0;
  const launch = () => {
    if (launched) return;
    launched = true;
    state = 'flying';
    hold.broken = true;
    // kick the arm end up and over; the cargo rides the arm then flies free
    armEnd.px = armEnd.x - 5;
    armEnd.py = armEnd.y + 14;
    armMid.px = armMid.x - 3;
    armMid.py = armMid.y + 8;
    cargo.px = cargo.x - 6;
    cargo.py = cargo.y + 8;
    world.events.push({ type: 'launch', x: pivotX, y: pivotY, power: 1 });
  };
  return {
    kind: 'catapult',
    title: 'Catapult Launch',
    hint: 'Press LAUNCH (or L) to fire the catapult. Distance is measured in metres.',
    scenery: [
      { type: 'sign', x: 150, y: world.groundY, text: 'CATAPULT RANGE' },
      { type: 'measure', x: 450, y: world.groundY, step: 100 },
      { type: 'flag', x: 1000, y: world.groundY, text: '75m' },
    ],
    launch,
    update(w, dt) {
      if (!launched) return;
      flightTime += dt;
      bestX = Math.max(bestX, cargo.x);
      const metres = Math.max(0, (bestX - pivotX) / 10);
      if (state === 'flying' && cargo.y > w.groundY - cargo.r - 2 && flightTime > 0.4) {
        state = 'done';
        message = metres >= 60
          ? `Cargo launched ${metres.toFixed(0)}m — a record throw!`
          : metres >= 35
            ? `Cargo launched ${metres.toFixed(0)}m — solid shot`
            : `Cargo launched ${metres.toFixed(0)}m — try a heavier counterweight`;
      }
    },
    result() { return state === 'done' ? message : ''; },
    done() { return state === 'done'; },
    won() { return state === 'done'; },
    metrics() {
      const metres = Math.max(0, (bestX - pivotX) / 10);
      return [launched ? `Distance ${metres.toFixed(1)}m` : 'Armed — press LAUNCH', `Cargo speed ${Math.round(cargo.speed())} px/s`, `Flight ${flightTime.toFixed(1)}s`];
    },
  };
}

export function buildPendulumWrecker(world, rng) {
  // A crane holds a wrecking ball on a rope; swing it into a block wall.
  const craneX = 330, craneTop = 150;
  world.addSegment(craneX - 60, world.groundY, craneX + 60, world.groundY, 10);
  world.addSegment(craneX, craneTop, craneX, world.groundY, 14); // mast
  world.addSegment(craneX, craneTop, craneX + 260, craneTop + 10, 10); // jib
  const jibEndX = craneX + 250, jibEndY = craneTop + 10;
  const rope = world.makeRope(jibEndX, jibEndY, jibEndX - 40, jibEndY + 230, 8, { pinStart: true });
  const ball = world.makeBall(jibEndX - 40, jibEndY + 245, 30, { color: '#2f3542', mass: 24 });
  world.addConstraint(new Constraint(rope.parts[rope.parts.length - 1], ball, { kind: 'beam', stiffness: 1, color: '#d9c08a', width: 4 }));
  // pull the ball back so it swings on release (shot mode pre-sim does the rest)
  ball.px = ball.x + 2.4;
  ball.py = ball.y - 1.2;
  // target wall of boxes
  const wall = [];
  const startPos = [];
  const wallX = 880;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 2; c++) {
      const box = world.makeBox(wallX + c * 78, world.groundY - 33 - r * 66, 54, 48, {
        color: ['#e8b64c', '#c96f4a', '#6a89cc', '#58b368'][r % 4],
      });
      wall.push(box);
      for (const p of box.parts) startPos.push({ p, x: p.x, y: p.y });
    }
  }
  let state = 'running';
  let message = '';
  let timer = 0;
  return {
    kind: 'wrecker',
    title: 'Pendulum Wrecker',
    hint: 'The wrecking ball is swinging. Knock the wall flat for a perfect score.',
    scenery: [
      { type: 'crane', x: craneX, top: craneTop },
      { type: 'sign', x: 800, y: world.groundY, text: 'KNOCK IT DOWN' },
    ],
    update(w, dt) {
      if (state !== 'running') return;
      timer += dt;
      if (timer > 6) {
        let down = 0;
        for (const s of startPos) {
          if (Math.hypot(s.p.x - s.x, s.p.y - s.y) > 55) down++;
        }
        const pct = Math.round((100 * down) / startPos.length);
        state = 'done';
        message = pct >= 80
          ? `Wall demolished — ${pct}% of blocks knocked down!`
          : pct >= 40
            ? `Wall half down — ${pct}% of blocks knocked down`
            : `Wall still standing — only ${pct}% of blocks moved`;
      }
    },
    result() { return state === 'running' ? '' : message; },
    done() { return state !== 'running'; },
    won() { return state === 'done'; },
    metrics() {
      let down = 0;
      for (const s of startPos) {
        if (Math.hypot(s.p.x - s.x, s.p.y - s.y) > 55) down++;
      }
      return [`Blocks down ${Math.round((100 * down) / startPos.length)}%`, `Ball speed ${Math.round(ball.speed())} px/s`, `Time ${timer.toFixed(1)}s`];
    },
  };
}

export function buildMarbleRun(world, rng) {
  // Angled ramps guide a marble to the goal flag. Fastest run wins.
  const ramps = [
    [120, 130, 620, 250],
    [620, 250, 300, 400],
    [300, 400, 820, 520],
    [820, 520, 560, 600],
  ];
  for (const [x1, y1, x2, y2] of ramps) world.addSegment(x1, y1, x2, y2, 10);
  const marble = world.makeBall(170, 95, 14, { color: '#e84118', mass: 2 });
  const goal = { x: 1080, y: world.groundY - 60, w: 120, h: 70 };
  let state = 'running';
  let message = '';
  let timer = 0;
  return {
    kind: 'marble',
    title: 'Marble Run',
    hint: 'The marble is rolling. Get it to the goal flag — faster is better.',
    scenery: [
      { type: 'ramp', points: ramps },
      { type: 'flag', x: goal.x + 30, y: world.groundY, text: 'GOAL' },
      { type: 'sign', x: 120, y: world.groundY, text: 'MARBLE RUN' },
    ],
    update(w, dt) {
      if (state !== 'running') return;
      timer += dt;
      if (marble.x > goal.x && marble.y > goal.y - 10) {
        state = 'won';
        message = timer < 4
          ? `Marble reached the goal in ${timer.toFixed(1)}s — lightning run!`
          : `Marble reached the goal in ${timer.toFixed(1)}s`;
      } else if (timer > 12) {
        state = 'lost';
        message = `Marble stalled after ${timer.toFixed(0)}s — nudge it or rebuild the ramps`;
      }
    },
    result() { return state === 'running' ? '' : message; },
    done() { return state !== 'running'; },
    won() { return state === 'won'; },
    metrics() {
      return [`Marble ${Math.round(marble.x)}px along`, `Speed ${Math.round(marble.speed())} px/s`, `Time ${timer.toFixed(1)}s`];
    },
  };
}

export function buildSandboxStarter(world, rng) {
  // Free play starter: a stable box pyramid, a pinned beam with a rope swing,
  // a seesaw, a spring crane, a wheel, a bomb and loose balls — something
  // built, not dumped.
  const gy = world.groundY;
  // Box corner particles have radius 9, so a 60x50 box is effectively 78x68:
  // space the pyramid 80 across and 68 up, bottom row touching the ground
  // (centre gy-34) and the top box resting exactly on the row below (gy-102),
  // or the spawn pop launches the whole pyramid.
  world.makeBox(600, gy - 34, 60, 50, { color: '#c96f4a' });
  world.makeBox(680, gy - 34, 60, 50, { color: '#e8b64c' });
  world.makeBox(640, gy - 102, 60, 50, { color: '#6a89cc' });
  // pinned beam with a rope swing; the ball is tied to the rope's end
  world.makePlank(880, 400, 1080, 400, { pinned: true, color: '#b98a4e' });
  const swing = world.makeRope(980, 400, 980, 500, 5, { pinStart: true });
  const swingBall = world.makeBall(980, 518, 15, { color: '#e84118' });
  world.addConstraint(new Constraint(swing.parts[swing.parts.length - 1], swingBall, { kind: 'beam', stiffness: 1, color: '#d9c08a', width: 4 }));
  // seesaw: a plank whose midpoint particle is pinned, so it can tip freely
  const sawA = new Particle(300, 570, 8, { kind: 'plank' });
  const sawB = new Particle(460, 520, 8, { kind: 'plank' });
  const sawMid = new Particle(380, 545, 8, { kind: 'plank', pinned: true });
  for (const p of [sawA, sawB, sawMid]) { p.color = '#b98a4e'; world.addParticle(p); }
  world.addConstraint(new Constraint(sawA, sawMid, { kind: 'beam', stiffness: 1, color: '#b98a4e', width: 9 }));
  world.addConstraint(new Constraint(sawMid, sawB, { kind: 'beam', stiffness: 1, color: '#b98a4e', width: 9 }));
  world.bodies.push({ kind: 'plank', parts: [sawA, sawMid, sawB], cons: [], color: '#b98a4e' });
  world.makeBall(430, 500, 14, { color: '#f5c542' });
  // spring crane: spring from a pinned point, ball tied to its free end
  const spring = world.makeSpring(540, 400, 540, 480, {});
  spring.a.pinned = true;
  const springBall = world.makeBall(540, 502, 14, { color: '#58b368' });
  world.addConstraint(new Constraint(spring.b, springBall, { kind: 'beam', stiffness: 1, color: '#e2e8f0', width: 3 }));
  // wheel, bomb and loose balls
  world.makeWheel(800, gy - 30, 26, {});
  world.makeBomb(220, gy - 14, { fuse: 3 });
  world.makeBall(180, gy - 60, 18, { color: '#e84118' });
  world.makeBall(1150, 200, 20, { color: '#f5c542' });
  world.makeBall(1100, gy - 60, 14, { color: '#9b59b6' });
  return {
    kind: 'sandbox',
    title: 'Free Sandbox',
    hint: 'Build anything: balls, boxes, planks, springs, ropes, wheels, thrusters and bombs.',
    scenery: [{ type: 'sign', x: 420, y: gy, text: 'TUMBLEWORKS YARD' }],
    update() {},
    result() { return ''; },
    done() { return false; },
    won() { return false; },
    metrics() {
      return [`Parts ${world.particles.length}`, `Links ${world.constraints.length}`, `Gravity ${world.gravityScale.toFixed(1)}x`];
    },
  };
}
