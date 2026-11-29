// physics.js — Tumbleworks verlet physics engine.
// Particles + distance constraints (beams, springs, ropes) + static segments.
// No libraries: every line below is the game's own engine, written for this entry.

export const GRAVITY = 1500; // px / s^2 at gravity scale 1

let nextParticleId = 1;
let nextConstraintId = 1;

export class Particle {
  constructor(x, y, radius, options = {}) {
    this.id = nextParticleId++;
    this.x = x;
    this.y = y;
    this.px = x - (options.vx || 0) / 60;
    this.py = y - (options.vy || 0) / 60;
    this.r = radius;
    this.pinned = !!options.pinned;
    this.mass = options.mass ?? (radius * radius) / 100;
    this.color = options.color || '#e8b64c';
    this.kind = options.kind || 'ball';
    this.thrust = options.thrust || 0; // thruster power, 0 = none
    this.thrustAngle = options.thrustAngle ?? -Math.PI / 2;
    this.fuse = options.fuse ?? -1; // bomb countdown in seconds, -1 = none
    this.dead = false;
  }
  get invMass() { return this.pinned ? 0 : 1 / this.mass; }
  speed() {
    const dx = this.x - this.px;
    const dy = this.y - this.py;
    return Math.sqrt(dx * dx + dy * dy) * 60;
  }
}

export class Constraint {
  constructor(a, b, options = {}) {
    this.id = nextConstraintId++;
    this.a = a;
    this.b = b;
    this.rest = options.rest ?? Math.hypot(b.x - a.x, b.y - a.y);
    this.kind = options.kind || 'beam'; // beam | spring | rope
    this.stiffness = options.stiffness ?? (this.kind === 'spring' ? 0.25 : 1);
    this.breakable = !!options.breakable;
    this.breakStrain = options.breakStrain ?? 0.35;
    this.color = options.color || '#8a6b3d';
    this.width = options.width ?? 6;
    this.broken = false;
  }
  strain() {
    const dx = this.b.x - this.a.x;
    const dy = this.b.y - this.a.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    return Math.abs(d - this.rest) / this.rest;
  }
}

export class StaticSegment {
  constructor(x1, y1, x2, y2, thickness = 8) {
    this.x1 = x1; this.y1 = y1;
    this.x2 = x2; this.y2 = y2;
    this.thick = thickness;
  }
}

export class Debris {
  constructor(x, y, vx, vy, color, size, life) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.color = color;
    this.size = size;
    this.life = life;
    this.maxLife = life;
  }
}

export class World {
  constructor(width, height, groundY) {
    this.width = width;
    this.height = height;
    this.groundY = groundY;
    this.particles = [];
    this.constraints = [];
    this.bodies = []; // render groups: {kind:'box'|'wheel'|'plank', parts:[...], color}
    this.segments = []; // static collision segments
    this.debris = [];
    this.events = []; // {type:'break'|'boom'|'thud'|'launch', x, y, power}
    this.gravityScale = 1;
    this.wind = 0; // px/s^2 sideways
    this.timeScale = 1;
    this.shake = 0;
    this.brokenCount = 0;
    this.totalBreakable = 0;
    this._addGround();
  }

  _addGround() {
    this.segments.push(new StaticSegment(-200, this.groundY, this.width + 200, this.groundY, 10));
    this.segments.push(new StaticSegment(0, -200, 0, this.height + 200, 10));
    this.segments.push(new StaticSegment(this.width, -200, this.width, this.height + 200, 10));
  }

  addParticle(p) { this.particles.push(p); return p; }
  addConstraint(c) {
    this.constraints.push(c);
    if (c.breakable) this.totalBreakable++;
    return c;
  }
  addSegment(x1, y1, x2, y2, thick = 8) {
    const s = new StaticSegment(x1, y1, x2, y2, thick);
    this.segments.push(s);
    return s;
  }

  makeBall(x, y, r = 16, options = {}) {
    const p = new Particle(x, y, r, { ...options, kind: 'ball' });
    this.addParticle(p);
    return p;
  }

  makeBox(x, y, w, h, options = {}) {
    const hw = w / 2, hh = h / 2;
    const color = options.color || '#c96f4a';
    const parts = [
      new Particle(x - hw, y - hh, 9, { ...options, kind: 'box' }),
      new Particle(x + hw, y - hh, 9, { ...options, kind: 'box' }),
      new Particle(x + hw, y + hh, 9, { ...options, kind: 'box' }),
      new Particle(x - hw, y + hh, 9, { ...options, kind: 'box' }),
    ];
    for (const p of parts) { p.color = color; this.addParticle(p); }
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
    const cons = edges.map(([i, j]) => this.addConstraint(new Constraint(parts[i], parts[j], {
      kind: 'beam', stiffness: 1, breakable: !!options.breakable,
      breakStrain: options.breakStrain ?? 0.4, color: '#a8542f', width: 5,
    })));
    const body = { kind: 'box', parts, cons, color, w, h };
    this.bodies.push(body);
    return body;
  }

  makePlank(x1, y1, x2, y2, options = {}) {
    const a = new Particle(x1, y1, 8, { ...options, kind: 'plank' });
    const b = new Particle(x2, y2, 8, { ...options, kind: 'plank' });
    a.color = options.color || '#b98a4e';
    b.color = options.color || '#b98a4e';
    this.addParticle(a); this.addParticle(b);
    const c = this.addConstraint(new Constraint(a, b, {
      kind: 'beam', stiffness: 1, breakable: !!options.breakable,
      breakStrain: options.breakStrain ?? 0.3, color: options.color || '#b98a4e', width: 9,
    }));
    const body = { kind: 'plank', parts: [a, b], cons: [c], color: options.color || '#b98a4e' };
    this.bodies.push(body);
    return body;
  }

  makeBeam(x1, y1, x2, y2, options = {}) {
    return this.makePlank(x1, y1, x2, y2, { ...options, color: options.color || '#7d8aa0' });
  }

  makeSpring(x1, y1, x2, y2, options = {}) {
    const a = new Particle(x1, y1, 7, { ...options, kind: 'spring' });
    const b = new Particle(x2, y2, 7, { ...options, kind: 'spring' });
    a.color = '#e2e8f0'; b.color = '#e2e8f0';
    this.addParticle(a); this.addParticle(b);
    const c = this.addConstraint(new Constraint(a, b, {
      kind: 'spring', stiffness: 0.22, rest: Math.hypot(x2 - x1, y2 - y1) * 0.92,
      color: '#e2e8f0', width: 3,
    }));
    this.bodies.push({ kind: 'spring', parts: [a, b], cons: [c], color: '#e2e8f0' });
    return { a, b, c };
  }

  makeRope(x1, y1, x2, y2, segments = 6, options = {}) {
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = new Particle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * 14, 5, {
        ...options, kind: 'rope', pinned: (i === 0 && options.pinStart) || (i === segments && options.pinEnd),
      });
      p.color = '#d9c08a';
      this.addParticle(p);
      pts.push(p);
    }
    const cons = [];
    for (let i = 0; i < segments; i++) {
      cons.push(this.addConstraint(new Constraint(pts[i], pts[i + 1], {
        kind: 'rope', stiffness: 1, color: '#d9c08a', width: 2,
      })));
    }
    this.bodies.push({ kind: 'rope', parts: pts, cons, color: '#d9c08a' });
    return { parts: pts, cons };
  }

  makeWheel(x, y, r = 26, options = {}) {
    const center = new Particle(x, y, 8, { ...options, kind: 'wheel' });
    center.color = '#2f3542';
    this.addParticle(center);
    const rim = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = new Particle(x + Math.cos(a) * r, y + Math.sin(a) * r, 7, { ...options, kind: 'wheel' });
      p.color = '#2f3542';
      this.addParticle(p);
      rim.push(p);
    }
    const cons = [];
    for (let i = 0; i < n; i++) {
      cons.push(this.addConstraint(new Constraint(center, rim[i], { kind: 'beam', stiffness: 1, color: '#57606f', width: 4 })));
      cons.push(this.addConstraint(new Constraint(rim[i], rim[(i + 1) % n], { kind: 'beam', stiffness: 1, color: '#2f3542', width: 5 })));
    }
    const body = { kind: 'wheel', parts: [center, ...rim], cons, color: '#2f3542', radius: r, center };
    this.bodies.push(body);
    return body;
  }

  makeBomb(x, y, options = {}) {
    const p = new Particle(x, y, 13, { ...options, kind: 'bomb', fuse: options.fuse ?? 2.0 });
    p.color = '#1e272e';
    this.addParticle(p);
    return p;
  }

  makeThruster(x, y, options = {}) {
    const p = new Particle(x, y, 12, { ...options, kind: 'thruster', thrust: options.thrust ?? 2600 });
    p.color = '#e84118';
    p.thrustAngle = options.angle ?? -Math.PI / 2;
    this.addParticle(p);
    return p;
  }

  removeParticle(p) {
    p.dead = true;
    this.constraints = this.constraints.filter((c) => {
      if (c.a === p || c.b === p) {
        if (c.breakable && !c.broken) this.totalBreakable = Math.max(0, this.totalBreakable - 1);
        return false;
      }
      return true;
    });
    this.bodies = this.bodies.filter((b) => {
      b.parts = b.parts.filter((q) => q !== p);
      b.cons = b.cons.filter((c) => c.a !== p && c.b !== p);
      return b.parts.length > 0;
    });
    this.particles = this.particles.filter((q) => q !== p);
  }

  explode(x, y, radius = 170, power = 900) {
    this.events.push({ type: 'boom', x, y, power });
    this.shake = Math.min(22, this.shake + 14);
    for (const p of this.particles) {
      if (p.pinned) continue;
      const dx = p.x - x, dy = p.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < radius) {
        const f = (1 - d / radius) * power / 60;
        p.px -= (dx / d) * f;
        p.py -= (dy / d) * f;
      }
    }
    for (const c of this.constraints) {
      if (c.breakable && !c.broken) {
        const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
        if (Math.hypot(mx - x, my - y) < radius * 0.8) this._breakConstraint(c, true);
      }
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 320;
      this.debris.push(new Debris(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 80,
        ['#f5c542', '#e84118', '#7f8c8d', '#2f3542'][i % 4], 2 + Math.random() * 4, 0.5 + Math.random() * 0.6));
    }
  }

  _breakConstraint(c, silent = false) {
    c.broken = true;
    this.brokenCount++;
    const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
    if (!silent) this.events.push({ type: 'break', x: mx, y: my, power: 1 });
    for (let i = 0; i < 6; i++) {
      this.debris.push(new Debris(mx, my, (Math.random() - 0.5) * 160, -Math.random() * 120,
        c.color, 2 + Math.random() * 3, 0.4 + Math.random() * 0.4));
    }
  }

  step(dt) {
    const g = GRAVITY * this.gravityScale;
    const dt2 = dt * dt;
    for (const p of this.particles) {
      if (p.pinned || p.dead) continue;
      const vx = (p.x - p.px) * 0.999;
      const vy = (p.y - p.py) * 0.999;
      p.px = p.x; p.py = p.y;
      let ax = this.wind;
      let ay = g;
      if (p.thrust) {
        ax += Math.cos(p.thrustAngle) * p.thrust;
        ay += Math.sin(p.thrustAngle) * p.thrust;
      }
      p.x += vx + ax * dt2;
      p.y += vy + ay * dt2;
      if (p.fuse > 0) {
        p.fuse -= dt;
        if (p.fuse <= 0) {
          this.explode(p.x, p.y, 170, 900);
          this.removeParticle(p);
        }
      }
    }

    for (let iter = 0; iter < 3; iter++) {
      for (const c of this.constraints) {
        if (c.broken) continue;
        const dx = c.b.x - c.a.x, dy = c.b.y - c.a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        if (c.kind === 'rope' && d <= c.rest) continue;
        const diff = (d - c.rest) / d;
        const w1 = c.a.invMass, w2 = c.b.invMass;
        const sum = w1 + w2;
        if (sum === 0) continue;
        const k = c.stiffness * (c.kind === 'spring' ? 0.5 : 1);
        const ox = dx * diff * k, oy = dy * diff * k;
        c.a.x += ox * (w1 / sum); c.a.y += oy * (w1 / sum);
        c.b.x -= ox * (w2 / sum); c.b.y -= oy * (w2 / sum);
      }
      this._collideParticles();
      this._collideSegments();
    }

    // breakable beams snap past their strain limit
    for (const c of [...this.constraints]) {
      if (c.broken || !c.breakable) continue;
      if (c.strain() > c.breakStrain) this._breakConstraint(c);
    }
    this.constraints = this.constraints.filter((c) => !c.broken);

    // debris update
    for (const d of this.debris) {
      d.life -= dt;
      d.vy += GRAVITY * 0.4 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }
    this.debris = this.debris.filter((d) => d.life > 0);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
  }

  // Hand the frame's sound events to the caller, then clear the queue.
  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  _collideParticles() {
    const ps = this.particles;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const overlap = min - d;
        const nx = dx / d, ny = dy / d;
        const w1 = a.invMass, w2 = b.invMass;
        const sum = w1 + w2;
        if (sum === 0) continue;
        a.x -= nx * overlap * (w1 / sum);
        a.y -= ny * overlap * (w1 / sum);
        b.x += nx * overlap * (w2 / sum);
        b.y += ny * overlap * (w2 / sum);
      }
    }
  }

  _collideSegments() {
    for (const p of this.particles) {
      if (p.pinned) continue;
      for (const s of this.segments) {
        const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        const len2 = dx * dx + dy * dy || 1;
        let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const cx = s.x1 + dx * t, cy = s.y1 + dy * t;
        let nx = p.x - cx, ny = p.y - cy;
        const d = Math.hypot(nx, ny);
        const min = p.r + s.thick / 2;
        if (d >= min) continue;
        if (d < 0.001) { nx = 0; ny = -1; } else { nx /= d; ny /= d; }
        const depth = min - d;
        p.x += nx * depth;
        p.y += ny * depth;
        // ground friction: damp the tangential velocity a touch
        const vx = p.x - p.px, vy = p.y - p.py;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          p.px = p.x - vx * 0.92 + nx * vn * 0.55;
          p.py = p.y - vy * 0.92 + ny * vn * 0.55;
        }
      }
    }
  }

  integrity() {
    if (this.totalBreakable === 0) return 1;
    return Math.max(0, 1 - this.brokenCount / this.totalBreakable);
  }

  clearDynamic() {
    // Remove every built part but keep the world's static geometry
    // (ground, walls, cliffs, ramps) so the player rebuilds on the same yard.
    this.particles = [];
    this.constraints = [];
    this.bodies = [];
    this.debris = [];
    this.brokenCount = 0;
    this.totalBreakable = 0;
  }
}
