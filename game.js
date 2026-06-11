(() => {
  "use strict";

  // ============================================================
  // Constants and utility helpers
  // ============================================================

  const WORLD_W = 960;
  const WORLD_H = 540;
  const TAU = Math.PI * 2;

  const COLORS = {
    bg0: "#050712",
    bg1: "#0a1024",
    cyan: "#36f5ff",
    blue: "#4d8cff",
    pink: "#ff3df2",
    yellow: "#ffe66d",
    green: "#79ff9c",
    red: "#ff5572",
    orange: "#ff9f4d",
    white: "#eef7ff",
    dim: "#7f92b2"
  };

  const DEFAULT_SETTINGS = {
    sound: true,
    particles: "medium",
    shake: true,
    mobile: "auto"
  };

  const STORAGE_KEYS = {
    settings: "oneMoreFloor.settings",
    bestScore: "oneMoreFloor.bestScore",
    bestFloor: "oneMoreFloor.bestFloor",
    tutorialSeen: "oneMoreFloor.tutorialSeen"
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function sqr(value) {
    return value * value;
  }

  function distSq(ax, ay, bx, by) {
    return sqr(ax - bx) + sqr(ay - by);
  }

  function len(x, y) {
    return Math.hypot(x, y);
  }

  function normalize(x, y) {
    const l = Math.hypot(x, y);
    if (l <= 0.0001) return { x: 0, y: 0 };
    return { x: x / l, y: y / l };
  }

  function hashString(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0 || 1;
  }

  function formatNumber(value) {
    return Math.floor(value).toLocaleString("en-US");
  }

  function todaySeedString() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `daily-${y}-${m}-${day}`;
  }

  function circleIntersectsRect(x, y, r, rect) {
    const nx = clamp(x, rect.x, rect.x + rect.w);
    const ny = clamp(y, rect.y, rect.y + rect.h);
    return distSq(x, y, nx, ny) <= r * r;
  }

  function circleIntersectsAnyRect(x, y, r, rects) {
    for (const rect of rects) {
      if (circleIntersectsRect(x, y, r, rect)) return true;
    }
    return false;
  }

  function pointToSegmentDistance(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLen = abx * abx + aby * aby;
    if (abLen <= 0.0001) return Math.hypot(px - ax, py - ay);
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLen, 0, 1);
    return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
  }

  function circleInsideRectBounds(x, y, r, rect) {
    return x - r >= rect.x && y - r >= rect.y && x + r <= rect.x + rect.w && y + r <= rect.y + rect.h;
  }

  function segmentTouchesRect(ax, ay, bx, by, rect, padding = 0) {
    const samples = Math.max(8, Math.ceil(Math.hypot(bx - ax, by - ay) / 9));
    const padded = {
      x: rect.x - padding,
      y: rect.y - padding,
      w: rect.w + padding * 2,
      h: rect.h + padding * 2
    };
    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      const x = lerp(ax, bx, t);
      const y = lerp(ay, by, t);
      if (x >= padded.x && x <= padded.x + padded.w && y >= padded.y && y <= padded.y + padded.h) {
        return true;
      }
    }
    return false;
  }

  function segmentTouchesAnyRect(ax, ay, bx, by, rects, padding = 0) {
    for (const rect of rects) {
      if (segmentTouchesRect(ax, ay, bx, by, rect, padding)) return true;
    }
    return false;
  }

  function hasLineOfSight(from, to, obstacles, padding = 8) {
    return !segmentTouchesAnyRect(from.x, from.y, to.x, to.y, obstacles, padding);
  }

  function buildNavigationGrid(arena, obstacles, cell = 28, clearance = 16) {
    const cols = Math.max(1, Math.floor(arena.w / cell));
    const rows = Math.max(1, Math.floor(arena.h / cell));
    const walkable = new Array(cols * rows).fill(true);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const x = arena.x + c * cell + cell / 2;
        const y = arena.y + r * cell + cell / 2;
        const edgeBlocked = x - clearance < arena.x || y - clearance < arena.y || x + clearance > arena.x + arena.w || y + clearance > arena.y + arena.h;
        walkable[r * cols + c] = !edgeBlocked && !circleIntersectsAnyRect(x, y, clearance, obstacles);
      }
    }
    return { arena: { ...arena }, obstacles, cell, clearance, cols, rows, walkable };
  }

  function navIndex(grid, c, r) {
    return r * grid.cols + c;
  }

  function isWalkableCell(grid, c, r) {
    return c >= 0 && r >= 0 && c < grid.cols && r < grid.rows && grid.walkable[navIndex(grid, c, r)];
  }

  function positionToNavCell(position, grid) {
    return {
      c: clamp(Math.floor((position.x - grid.arena.x) / grid.cell), 0, grid.cols - 1),
      r: clamp(Math.floor((position.y - grid.arena.y) / grid.cell), 0, grid.rows - 1)
    };
  }

  function navCellCenter(cell, grid) {
    return {
      x: grid.arena.x + cell.c * grid.cell + grid.cell / 2,
      y: grid.arena.y + cell.r * grid.cell + grid.cell / 2
    };
  }

  function getNearestWalkableCell(position, grid) {
    const start = positionToNavCell(position, grid);
    if (isWalkableCell(grid, start.c, start.r)) return start;

    const queue = [start];
    const visited = new Set([`${start.c},${start.r}`]);
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1]
    ];

    for (let i = 0; i < queue.length; i += 1) {
      const cur = queue[i];
      for (const [dc, dr] of dirs) {
        const next = { c: cur.c + dc, r: cur.r + dr };
        const key = `${next.c},${next.r}`;
        if (visited.has(key) || next.c < 0 || next.r < 0 || next.c >= grid.cols || next.r >= grid.rows) continue;
        if (isWalkableCell(grid, next.c, next.r)) return next;
        visited.add(key);
        queue.push(next);
      }
    }

    return null;
  }

  function smoothPath(cells, grid) {
    if (cells.length <= 2) return cells.map((cell) => navCellCenter(cell, grid));
    const points = cells.map((cell) => navCellCenter(cell, grid));
    const result = [points[0]];
    let anchor = 0;
    while (anchor < points.length - 1) {
      let next = points.length - 1;
      for (; next > anchor + 1; next -= 1) {
        if (hasLineOfSight(points[anchor], points[next], grid.obstacles, grid.clearance * 0.7)) break;
      }
      result.push(points[next]);
      anchor = next;
    }
    return result;
  }

  // Lightweight floor navigation for Chasers. The grid is cached per floor;
  // Chasers only request new paths periodically, avoiding expensive per-frame searches.
  function findPath(startPosition, goalPosition, grid) {
    if (!grid) return [];
    const start = getNearestWalkableCell(startPosition, grid);
    const goal = getNearestWalkableCell(goalPosition, grid);
    if (!start || !goal) return [];

    const startIndex = navIndex(grid, start.c, start.r);
    const goalIndex = navIndex(grid, goal.c, goal.r);
    const queue = [start];
    const visited = new Set([startIndex]);
    const parent = new Map();
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1]
    ];
    let best = start;
    let bestDist = distSq(start.c, start.r, goal.c, goal.r);
    let found = false;

    for (let i = 0; i < queue.length; i += 1) {
      const cur = queue[i];
      const curIndex = navIndex(grid, cur.c, cur.r);
      const d = distSq(cur.c, cur.r, goal.c, goal.r);
      if (d < bestDist) {
        best = cur;
        bestDist = d;
      }
      if (curIndex === goalIndex) {
        best = cur;
        found = true;
        break;
      }

      for (const [dc, dr] of dirs) {
        const nc = cur.c + dc;
        const nr = cur.r + dr;
        if (!isWalkableCell(grid, nc, nr)) continue;
        if (dc !== 0 && dr !== 0 && (!isWalkableCell(grid, cur.c + dc, cur.r) || !isWalkableCell(grid, cur.c, cur.r + dr))) {
          continue;
        }
        const nextIndex = navIndex(grid, nc, nr);
        if (visited.has(nextIndex)) continue;
        visited.add(nextIndex);
        parent.set(nextIndex, curIndex);
        queue.push({ c: nc, r: nr });
      }
    }

    const target = found ? goal : best;
    const cells = [];
    let cursor = navIndex(grid, target.c, target.r);
    let guard = 0;
    while (guard < grid.walkable.length) {
      const c = cursor % grid.cols;
      const r = Math.floor(cursor / grid.cols);
      cells.push({ c, r });
      if (cursor === startIndex) break;
      cursor = parent.get(cursor);
      if (cursor === undefined) break;
      guard += 1;
    }
    cells.reverse();
    return smoothPath(cells, grid).slice(1);
  }

  function drawCircle(ctx, x, y, r, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawGlowCircle(ctx, x, y, r, color, glow = 18, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = color;
    ctx.shadowBlur = glow;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawDiamond(ctx, x, y, r, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = color;
    ctx.shadowBlur = 15;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.82, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r * 0.82, y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawText(ctx, text, x, y, size, color, align = "center", weight = 800) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // ============================================================
  // Safe localStorage wrapper
  // ============================================================

  class SafeStore {
    getJSON(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
      } catch (_err) {
        return fallback;
      }
    }

    setJSON(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (_err) {
        // localStorage can fail in private windows or embedded browsers.
      }
    }

    getNumber(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        const n = Number(raw);
        return Number.isFinite(n) ? n : fallback;
      } catch (_err) {
        return fallback;
      }
    }

    setNumber(key, value) {
      try {
        window.localStorage.setItem(key, String(value));
      } catch (_err) {
        // Ignored by design.
      }
    }

    getBool(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (raw === "true") return true;
        if (raw === "false") return false;
        return fallback;
      } catch (_err) {
        return fallback;
      }
    }

    setBool(key, value) {
      try {
        window.localStorage.setItem(key, value ? "true" : "false");
      } catch (_err) {
        // Ignored by design.
      }
    }
  }

  // ============================================================
  // Deterministic RNG
  // ============================================================

  class RNG {
    constructor(seed) {
      this.seed = seed >>> 0 || 1;
    }

    next() {
      let t = (this.seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    range(min, max) {
      return min + (max - min) * this.next();
    }

    int(min, maxInclusive) {
      return Math.floor(this.range(min, maxInclusive + 1));
    }

    chance(probability) {
      return this.next() < probability;
    }

    pick(items) {
      return items[this.int(0, items.length - 1)];
    }
  }

  // ============================================================
  // Audio system - synthesized WebAudio only
  // ============================================================

  class AudioSystem {
    constructor(settingsRef) {
      this.settingsRef = settingsRef;
      this.ctx = null;
      this.available = Boolean(window.AudioContext || window.webkitAudioContext);
      this.unlocked = false;
    }

    unlock() {
      if (!this.available || this.unlocked || !this.settingsRef.sound) return;
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        this.ctx = this.ctx || new Ctor();
        if (this.ctx.state === "suspended") {
          this.ctx.resume();
        }
        this.unlocked = true;
      } catch (_err) {
        this.available = false;
      }
    }

    tone(freq, duration, type = "sine", gainValue = 0.06, endFreq = null) {
      if (!this.settingsRef.sound || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    noise(duration, gainValue = 0.05, filterFreq = 900) {
      if (!this.settingsRef.sound || !this.ctx) return;
      const sampleRate = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, Math.max(1, Math.floor(sampleRate * duration)), sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      src.buffer = buffer;
      filter.type = "bandpass";
      filter.frequency.value = filterFreq;
      gain.gain.setValueAtTime(gainValue, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
    }

    collect() {
      this.tone(760, 0.08, "triangle", 0.045, 1180);
    }

    dash() {
      this.tone(180, 0.11, "sawtooth", 0.05, 82);
      this.noise(0.07, 0.028, 1800);
    }

    hit() {
      this.tone(150, 0.17, "square", 0.055, 70);
      this.noise(0.12, 0.035, 520);
    }

    portal() {
      this.tone(420, 0.16, "sine", 0.045, 840);
      setTimeout(() => this.tone(630, 0.14, "sine", 0.04, 1260), 65);
    }

    upgrade() {
      this.tone(360, 0.12, "triangle", 0.04, 720);
      setTimeout(() => this.tone(540, 0.16, "triangle", 0.035, 1080), 70);
    }

    click() {
      this.tone(520, 0.045, "triangle", 0.025, 760);
    }

    combo(power = 1) {
      const lift = clamp(power, 1, 16) * 18;
      this.tone(840 + lift, 0.08, "triangle", 0.04, 1260 + lift);
      setTimeout(() => this.tone(1040 + lift, 0.07, "sine", 0.028, 1540 + lift), 45);
    }

    warning() {
      this.tone(240, 0.06, "square", 0.018, 180);
    }

    gameOver() {
      this.tone(260, 0.2, "sawtooth", 0.045, 130);
      setTimeout(() => this.tone(170, 0.22, "sawtooth", 0.04, 85), 120);
    }
  }

  // ============================================================
  // Input system - keyboard and mobile joystick
  // ============================================================

  class InputSystem {
    constructor(game) {
      this.game = game;
      this.keys = new Set();
      this.dashQueued = false;
      this.pauseQueued = false;
      this.restartQueued = false;
      this.touchVector = { x: 0, y: 0 };
      this.pointerId = null;

      this.stickZone = document.getElementById("stickZone");
      this.stickBase = document.getElementById("stickBase");
      this.stickKnob = document.getElementById("stickKnob");
      this.dashTouch = document.getElementById("dashTouch");

      window.addEventListener("keydown", (event) => this.onKeyDown(event));
      window.addEventListener("keyup", (event) => this.onKeyUp(event));
      window.addEventListener("blur", () => this.reset());

      this.stickZone.addEventListener("pointerdown", (event) => this.onStickDown(event));
      this.stickZone.addEventListener("pointermove", (event) => this.onStickMove(event));
      this.stickZone.addEventListener("pointerup", (event) => this.onStickUp(event));
      this.stickZone.addEventListener("pointercancel", (event) => this.onStickUp(event));
      this.dashTouch.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        this.game.audio.unlock();
        this.queueDash();
      });
    }

    onKeyDown(event) {
      const code = event.code;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
        event.preventDefault();
      }
      this.game.audio.unlock();
      this.keys.add(code);
      if (code === "Space") this.queueDash();
      if (code === "KeyP") this.pauseQueued = true;
      if (code === "KeyR") this.restartQueued = true;
    }

    onKeyUp(event) {
      this.keys.delete(event.code);
    }

    reset() {
      this.keys.clear();
      this.touchVector.x = 0;
      this.touchVector.y = 0;
      this.pointerId = null;
      this.updateStickVisual(0, 0);
    }

    queueDash() {
      this.dashQueued = true;
    }

    consumeDash() {
      const queued = this.dashQueued;
      this.dashQueued = false;
      return queued;
    }

    consumePause() {
      const queued = this.pauseQueued;
      this.pauseQueued = false;
      return queued;
    }

    consumeRestart() {
      const queued = this.restartQueued;
      this.restartQueued = false;
      return queued;
    }

    getMoveVector() {
      let x = 0;
      let y = 0;
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y -= 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y += 1;

      if (Math.abs(this.touchVector.x) > 0.04 || Math.abs(this.touchVector.y) > 0.04) {
        x += this.touchVector.x;
        y += this.touchVector.y;
      }
      return normalize(x, y);
    }

    onStickDown(event) {
      event.preventDefault();
      this.game.audio.unlock();
      if (this.pointerId !== null) return;
      this.pointerId = event.pointerId;
      this.stickZone.setPointerCapture(event.pointerId);
      this.updateTouchVector(event.clientX, event.clientY);
    }

    onStickMove(event) {
      if (event.pointerId !== this.pointerId) return;
      event.preventDefault();
      this.updateTouchVector(event.clientX, event.clientY);
    }

    onStickUp(event) {
      if (event.pointerId !== this.pointerId) return;
      event.preventDefault();
      this.pointerId = null;
      this.touchVector.x = 0;
      this.touchVector.y = 0;
      this.updateStickVisual(0, 0);
    }

    updateTouchVector(clientX, clientY) {
      const rect = this.stickBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = Math.max(32, rect.width * 0.42);
      const dx = clientX - cx;
      const dy = clientY - cy;
      const l = Math.hypot(dx, dy);
      const scale = l > radius ? radius / l : 1;
      const nx = (dx * scale) / radius;
      const ny = (dy * scale) / radius;
      this.touchVector.x = nx;
      this.touchVector.y = ny;
      this.updateStickVisual(nx, ny);
    }

    updateStickVisual(x, y) {
      const width = this.stickBase.getBoundingClientRect().width || 126;
      const radius = Math.max(20, width * 0.31);
      this.stickKnob.style.transform = `translate(calc(-50% + ${x * radius}px), calc(-50% + ${y * radius}px))`;
    }
  }

  // ============================================================
  // Particles and floating text
  // ============================================================

  class ParticleSystem {
    constructor(game) {
      this.game = game;
      this.particles = [];
      this.texts = [];
      this.rings = [];
    }

    densityMultiplier() {
      if (this.game.settings.particles === "low") return 0.45;
      if (this.game.settings.particles === "high") return 1.45;
      return 1;
    }

    burst(x, y, color, count, power = 160, size = 3) {
      const n = Math.max(1, Math.floor(count * this.densityMultiplier()));
      for (let i = 0; i < n; i += 1) {
        const a = Math.random() * TAU;
        const speed = power * (0.35 + Math.random() * 0.85);
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 0.45 + Math.random() * 0.45,
          maxLife: 0.75,
          color,
          size: size * (0.6 + Math.random() * 1.3),
          drag: 0.9
        });
      }
    }

    trail(x, y, color, count = 1) {
      const n = Math.max(0, Math.floor(count * this.densityMultiplier()));
      for (let i = 0; i < n; i += 1) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 10,
          y: y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 35,
          vy: (Math.random() - 0.5) * 35,
          life: 0.22 + Math.random() * 0.16,
          maxLife: 0.36,
          color,
          size: 2 + Math.random() * 2,
          drag: 0.82
        });
      }
    }

    addText(text, x, y, color = COLORS.white) {
      this.texts.push({ text, x, y, vy: -32, life: 0.85, maxLife: 0.85, color });
    }

    ring(x, y, color, radius = 54) {
      this.rings.push({
        x,
        y,
        radius,
        life: 0.5,
        maxLife: 0.5,
        color
      });
    }

    update(dt) {
      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(p.drag, dt * 60);
        p.vy *= Math.pow(p.drag, dt * 60);
        p.life -= dt;
      }
      this.particles = this.particles.filter((p) => p.life > 0);

      for (const t of this.texts) {
        t.y += t.vy * dt;
        t.life -= dt;
      }
      this.texts = this.texts.filter((t) => t.life > 0);

      for (const r of this.rings) {
        r.life -= dt;
      }
      this.rings = this.rings.filter((r) => r.life > 0);
    }

    draw(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const p of this.particles) {
        const a = clamp(p.life / p.maxLife, 0, 1);
        drawGlowCircle(ctx, p.x, p.y, p.size, p.color, 12, a);
      }
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const r of this.rings) {
        const p = 1 - clamp(r.life / r.maxLife, 0, 1);
        ctx.globalAlpha = (1 - p) * 0.72;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 3;
        ctx.shadowColor = r.color;
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.arc(r.x, r.y, lerp(r.radius * 0.35, r.radius, p), 0, TAU);
        ctx.stroke();
      }
      ctx.restore();

      for (const t of this.texts) {
        const a = clamp(t.life / t.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.shadowColor = t.color;
        ctx.shadowBlur = 12;
        drawText(ctx, t.text, t.x, t.y, 18, t.color, "center", 900);
        ctx.restore();
      }
    }
  }

  // ============================================================
  // Collision movement helpers
  // ============================================================

  function hitsArenaBounds(entity, r, arena) {
    return (
      entity.x - r < arena.x ||
      entity.y - r < arena.y ||
      entity.x + r > arena.x + arena.w ||
      entity.y + r > arena.y + arena.h
    );
  }

  function clampToArena(entity, r, arena) {
    entity.x = clamp(entity.x, arena.x + r, arena.x + arena.w - r);
    entity.y = clamp(entity.y, arena.y + r, arena.y + arena.h - r);
  }

  function moveCircleInFloor(entity, r, dx, dy, floor) {
    let hitX = false;
    let hitY = false;

    if (dx !== 0) {
      const oldX = entity.x;
      entity.x += dx;
      if (hitsArenaBounds(entity, r, floor.arena) || circleIntersectsAnyRect(entity.x, entity.y, r, floor.obstacles)) {
        entity.x = oldX;
        hitX = true;
      }
      clampToArena(entity, r, floor.arena);
    }

    if (dy !== 0) {
      const oldY = entity.y;
      entity.y += dy;
      if (hitsArenaBounds(entity, r, floor.arena) || circleIntersectsAnyRect(entity.x, entity.y, r, floor.obstacles)) {
        entity.y = oldY;
        hitY = true;
      }
      clampToArena(entity, r, floor.arena);
    }

    return { hitX, hitY };
  }

  function steerAroundObstacles(entity, desired, floor, radius) {
    let steerX = desired.x;
    let steerY = desired.y;
    const sense = radius + 34;

    for (const rect of floor.obstacles) {
      const nx = clamp(entity.x, rect.x, rect.x + rect.w);
      const ny = clamp(entity.y, rect.y, rect.y + rect.h);
      const dx = entity.x - nx;
      const dy = entity.y - ny;
      const d = Math.max(0.001, Math.hypot(dx, dy));
      if (d >= sense) continue;
      const push = (1 - d / sense) * 0.85;
      steerX += (dx / d) * push;
      steerY += (dy / d) * push;
    }

    if (entity.x - radius < floor.arena.x + 26) steerX += 0.45;
    if (entity.x + radius > floor.arena.x + floor.arena.w - 26) steerX -= 0.45;
    if (entity.y - radius < floor.arena.y + 26) steerY += 0.45;
    if (entity.y + radius > floor.arena.y + floor.arena.h - 26) steerY -= 0.45;
    return normalize(steerX, steerY);
  }

  // ============================================================
  // Player
  // ============================================================

  class Player {
    constructor(game) {
      this.game = game;
      this.x = 0;
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      this.radius = 14;
      this.hp = 3;
      this.maxHealth = 3;
      this.facing = { x: 1, y: 0 };
      this.dashTimer = 0;
      this.dashCooldownTimer = 0;
      this.invulnTimer = 0;
      this.hitFlash = 0;
      this.shield = 0;
      this.movedDuringRun = false;
      this.dashedDuringRun = false;
    }

    get hitRadius() {
      return this.radius;
    }

    resetForRun(spawn) {
      this.maxHealth = this.game.stats.maxHealth;
      this.hp = this.maxHealth;
      this.movedDuringRun = false;
      this.dashedDuringRun = false;
      this.resetForFloor(spawn);
    }

    resetForFloor(spawn) {
      this.x = spawn.x;
      this.y = spawn.y;
      this.maxHealth = this.game.stats.maxHealth;
      this.dashTimer = 0;
      this.dashCooldownTimer = 0;
      this.invulnTimer = 0.8;
      this.hitFlash = 0;
      this.shield = 0;
      this.vx = 0;
      this.vy = 0;
    }

    update(dt, floor, input) {
      const stats = this.game.stats;
      const move = input.getMoveVector();
      if (move.x || move.y) {
        this.facing.x = move.x;
        this.facing.y = move.y;
        this.movedDuringRun = true;
      }

      if (input.consumeDash() && this.dashCooldownTimer <= 0) {
        this.dashTimer = 0.15 + stats.dashDistance * 0.012;
        this.dashCooldownTimer = stats.dashCooldown;
        this.dashedDuringRun = true;
        this.game.audio.dash();
        this.game.addShake(7);
        this.game.particles.burst(this.x, this.y, COLORS.cyan, 10, 170, 2.5);
      }

      this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - dt);
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.hitFlash = Math.max(0, this.hitFlash - dt);

      let vx = move.x * stats.moveSpeed;
      let vy = move.y * stats.moveSpeed;
      if (this.dashTimer > 0) {
        const dashSpeed = 780 + stats.dashDistance * 92;
        vx = this.facing.x * dashSpeed;
        vy = this.facing.y * dashSpeed;
        this.dashTimer = Math.max(0, this.dashTimer - dt);
        this.game.particles.trail(this.x, this.y, COLORS.cyan, 2);
      }

      const beforeX = this.x;
      const beforeY = this.y;
      moveCircleInFloor(this, this.hitRadius, vx * dt, vy * dt, floor);
      this.vx = dt > 0 ? (this.x - beforeX) / dt : 0;
      this.vy = dt > 0 ? (this.y - beforeY) / dt : 0;
    }

    canBeHit() {
      return this.invulnTimer <= 0 && this.dashTimer <= 0.03;
    }

    hit() {
      if (!this.canBeHit()) return false;

      if (this.shield > 0) {
        this.shield -= 1;
        this.invulnTimer = 0.55;
        this.hitFlash = 0.2;
        this.game.particles.burst(this.x, this.y, COLORS.green, 18, 210, 3);
        this.game.audio.hit();
        this.game.addShake(8);
        this.game.particles.addText("SHIELD", this.x, this.y - 24, COLORS.green);
        return true;
      }

      this.hp -= 1;
      this.invulnTimer = 0.95;
      this.hitFlash = 0.26;
      this.game.floorHits += 1;
      this.game.comboTimer = 0;
      this.game.particles.burst(this.x, this.y, COLORS.red, 24, 230, 3.5);
      this.game.audio.hit();
      this.game.addShake(13);
      this.game.particles.addText("-1", this.x, this.y - 26, COLORS.red);
      if (this.hp <= 0) {
        this.game.endRun();
      }
      return true;
    }

    draw(ctx, time) {
      const blink = this.invulnTimer > 0 ? 0.55 + Math.sin(time * 38) * 0.25 : 1;
      const color = this.hitFlash > 0 ? COLORS.white : COLORS.cyan;

      ctx.save();
      ctx.globalAlpha = blink;
      ctx.globalCompositeOperation = "lighter";
      drawGlowCircle(ctx, this.x, this.y, this.radius + 7, "rgba(54,245,255,0.28)", 26, 0.8);
      drawGlowCircle(ctx, this.x, this.y, this.radius, color, 16, 1);
      drawCircle(ctx, this.x + this.facing.x * 5, this.y + this.facing.y * 5, 4.2, COLORS.white, 0.9);

      if (this.dashTimer > 0) {
        ctx.strokeStyle = COLORS.cyan;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 12, 0, TAU);
        ctx.stroke();
      }

      if (this.shield > 0) {
        ctx.strokeStyle = COLORS.green;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.5 + Math.sin(time * 7) * 0.18;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 13, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ============================================================
  // Enemies and hazards
  // ============================================================

  class EnemyBase {
    constructor(x, y, warmup = 1.15) {
      this.x = x;
      this.y = y;
      this.warmup = warmup;
      this.radius = 13;
      this.dead = false;
    }

    updateWarmup(dt) {
      this.warmup = Math.max(0, this.warmup - dt);
    }

    canDamage() {
      return this.warmup <= 0;
    }

    drawSpawnWarning(ctx, time, color = COLORS.pink) {
      if (this.warmup <= 0) return;
      const t = 1 - this.warmup / 1.15;
      ctx.save();
      ctx.globalAlpha = 0.2 + Math.sin(time * 18) * 0.12 + t * 0.28;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 18 + t * 22, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(this.x - 16, this.y);
      ctx.lineTo(this.x + 16, this.y);
      ctx.moveTo(this.x, this.y - 16);
      ctx.lineTo(this.x, this.y + 16);
      ctx.stroke();
      ctx.restore();
    }

    collides(player) {
      return distSq(this.x, this.y, player.x, player.y) <= sqr(this.radius + player.hitRadius);
    }
  }

  class Chaser extends EnemyBase {
    constructor(x, y, floorNumber) {
      super(x, y);
      this.radius = 13;
      this.speed = 72 + floorNumber * 3.35;
      this.path = [];
      this.pathIndex = 0;
      this.pathTimer = 0;
      this.lastGoalKey = "";
      this.repathInterval = 0.34 + ((Math.floor(x + y) % 9) * 0.018);
      this.stuckTimer = 0;
    }

    update(dt, game, floor) {
      this.updateWarmup(dt);
      if (this.warmup > 0) return;
      const speed = this.speed * game.enemySpeedFactor() * (1 + game.stats.chaserAggro);
      const lead = game.chaserPredictionLead();
      const predicted = {
        x: clamp(game.player.x + game.player.vx * lead, floor.arena.x + this.radius, floor.arena.x + floor.arena.w - this.radius),
        y: clamp(game.player.y + game.player.vy * lead, floor.arena.y + this.radius, floor.arena.y + floor.arena.h - this.radius)
      };
      const playerPoint = circleIntersectsAnyRect(predicted.x, predicted.y, this.radius, floor.obstacles)
        ? { x: game.player.x, y: game.player.y }
        : predicted;

      if (hasLineOfSight(this, playerPoint, floor.obstacles, this.radius * 0.75)) {
        this.path = [];
        this.pathIndex = 0;
        this.moveToward(playerPoint, speed, dt, floor);
        return;
      }

      this.pathTimer -= dt;
      const targetCell = floor.navGrid ? positionToNavCell(playerPoint, floor.navGrid) : null;
      const goalKey = targetCell ? `${targetCell.c},${targetCell.r}` : "";
      if (this.pathTimer <= 0 || goalKey !== this.lastGoalKey || !this.path.length) {
        this.path = findPath(this, playerPoint, floor.navGrid);
        this.pathIndex = 0;
        this.pathTimer = this.repathInterval;
        this.lastGoalKey = goalKey;
      }

      const target = this.path[this.pathIndex] || playerPoint;
      if (distSq(this.x, this.y, target.x, target.y) < sqr(12)) {
        this.pathIndex = Math.min(this.pathIndex + 1, this.path.length);
      }
      const next = this.path[this.pathIndex] || target;
      this.moveToward(next, speed, dt, floor);
    }

    moveToward(target, speed, dt, floor) {
      const rawTarget = normalize(target.x - this.x, target.y - this.y);
      const toTarget = steerAroundObstacles(this, rawTarget, floor, this.radius);
      const beforeX = this.x;
      const beforeY = this.y;
      const result = moveCircleInFloor(this, this.radius, toTarget.x * speed * dt, toTarget.y * speed * dt, floor);

      if (result.hitX && result.hitY) {
        const side = normalize(-rawTarget.y, rawTarget.x);
        const slide = moveCircleInFloor(this, this.radius, side.x * speed * 0.52 * dt, side.y * speed * 0.52 * dt, floor);
        if (slide.hitX && slide.hitY) {
          moveCircleInFloor(this, this.radius, -side.x * speed * 0.52 * dt, -side.y * speed * 0.52 * dt, floor);
        }
      }

      const moved = distSq(beforeX, beforeY, this.x, this.y);
      this.stuckTimer = moved < 1.6 ? this.stuckTimer + dt : 0;
      if (this.stuckTimer > 0.42) {
        this.pathTimer = 0;
        this.pathIndex = Math.min(this.pathIndex + 1, this.path.length);
        const escape = normalize(-(target.y - this.y), target.x - this.x);
        moveCircleInFloor(this, this.radius, escape.x * speed * 0.18 * dt, escape.y * speed * 0.18 * dt, floor);
        this.stuckTimer = 0;
      }
    }

    draw(ctx, time) {
      this.drawSpawnWarning(ctx, time, COLORS.red);
      if (this.warmup > 0) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlowCircle(ctx, this.x, this.y, this.radius + 4, COLORS.red, 20, 0.9);
      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius - 3, 0.2, TAU - 0.2);
      ctx.stroke();
      drawCircle(ctx, this.x, this.y, 4, COLORS.white, 0.85);
      ctx.restore();
    }
  }

  class Drifter extends EnemyBase {
    constructor(x, y, angle, floorNumber) {
      super(x, y);
      this.radius = 14;
      const speed = 112 + floorNumber * 3.2;
      this.vx = Math.cos(angle) * speed;
      this.vy = Math.sin(angle) * speed;
    }

    update(dt, game, floor) {
      this.updateWarmup(dt);
      if (this.warmup > 0) return;
      const speedFactor = game.enemySpeedFactor();
      const result = moveCircleInFloor(this, this.radius, this.vx * speedFactor * dt, this.vy * speedFactor * dt, floor);
      if (result.hitX) this.vx *= -1;
      if (result.hitY) this.vy *= -1;
    }

    draw(ctx, time) {
      this.drawSpawnWarning(ctx, time, COLORS.orange);
      if (this.warmup > 0) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(this.x, this.y);
      ctx.rotate(time * 4);
      ctx.shadowColor = COLORS.orange;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = COLORS.orange;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -this.radius);
      ctx.lineTo(this.radius, 0);
      ctx.lineTo(0, this.radius);
      ctx.lineTo(-this.radius, 0);
      ctx.closePath();
      ctx.stroke();
      drawCircle(ctx, 0, 0, 4, COLORS.yellow, 1);
      ctx.restore();
    }
  }

  class Spinner extends EnemyBase {
    constructor(cx, cy, orbit, angle, angularSpeed, floorNumber) {
      super(cx + Math.cos(angle) * orbit, cy + Math.sin(angle) * orbit);
      this.cx = cx;
      this.cy = cy;
      this.orbit = orbit;
      this.angle = angle;
      this.angularSpeed = angularSpeed + floorNumber * 0.025 * Math.sign(angularSpeed);
      this.radius = 12;
    }

    update(dt, game) {
      this.updateWarmup(dt);
      const speedFactor = game.hazardSpeedFactor();
      if (this.warmup <= 0) this.angle += this.angularSpeed * speedFactor * dt;
      this.x = this.cx + Math.cos(this.angle) * this.orbit;
      this.y = this.cy + Math.sin(this.angle) * this.orbit;
    }

    draw(ctx, time) {
      this.drawSpawnWarning(ctx, time, COLORS.pink);
      ctx.save();
      ctx.globalAlpha = this.warmup > 0 ? 0.18 : 0.28;
      ctx.strokeStyle = COLORS.pink;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, this.orbit, 0, TAU);
      ctx.stroke();
      ctx.restore();
      if (this.warmup > 0) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlowCircle(ctx, this.x, this.y, this.radius, COLORS.pink, 20, 1);
      drawCircle(ctx, this.cx, this.cy, 3, COLORS.pink, 0.65);
      ctx.restore();
    }
  }

  class LaserGate extends EnemyBase {
    constructor(ax, ay, bx, by, floorNumber, phase) {
      super((ax + bx) / 2, (ay + by) / 2, 1.25);
      this.ax = ax;
      this.ay = ay;
      this.bx = bx;
      this.by = by;
      this.t = phase;
      this.cycle = Math.max(1.55, 2.65 - floorNumber * 0.035);
      this.activeTime = Math.min(1.08, 0.62 + floorNumber * 0.012);
      this.radius = 8;
    }

    isActive(game = null) {
      if (this.warmup > 0) return false;
      const extraActive = game ? Math.min(0.36, game.floorNumber * 0.006 + game.stats.hazardIntensity * 0.42) : 0;
      return this.t % this.cycle < Math.min(this.cycle * 0.76, this.activeTime + extraActive);
    }

    update(dt, game) {
      this.updateWarmup(dt);
      this.t += dt * game.hazardSpeedFactor();
    }

    collides(player, game = null) {
      if (!this.isActive(game)) return false;
      return pointToSegmentDistance(player.x, player.y, this.ax, this.ay, this.bx, this.by) <= player.hitRadius + 7;
    }

    draw(ctx, time, game = null) {
      const active = this.isActive(game);
      this.drawSpawnWarning(ctx, time, COLORS.cyan);
      ctx.save();
      ctx.lineCap = "round";
      ctx.globalCompositeOperation = "lighter";

      ctx.strokeStyle = "rgba(54,245,255,0.22)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(this.ax, this.ay);
      ctx.lineTo(this.bx, this.by);
      ctx.stroke();

      if (this.warmup <= 0) {
        const pulse = 0.65 + Math.sin(time * 18) * 0.18;
        ctx.strokeStyle = active ? COLORS.cyan : "rgba(54,245,255,0.34)";
        ctx.shadowColor = COLORS.cyan;
        ctx.shadowBlur = active ? 24 : 6;
        ctx.globalAlpha = active ? 0.95 : 0.25 + pulse * 0.2;
        ctx.lineWidth = active ? 10 : 3;
        ctx.beginPath();
        ctx.moveTo(this.ax, this.ay);
        ctx.lineTo(this.bx, this.by);
        ctx.stroke();
      }

      drawGlowCircle(ctx, this.ax, this.ay, 7, COLORS.cyan, 12, 0.8);
      drawGlowCircle(ctx, this.bx, this.by, 7, COLORS.cyan, 12, 0.8);
      ctx.restore();
    }
  }

  class BombNode extends EnemyBase {
    constructor(x, y, floorNumber, phase) {
      super(x, y, 1.15);
      this.radius = 13;
      this.blastRadius = Math.min(95, 62 + floorNumber * 2.2);
      this.cycle = Math.max(2.15, 3.65 - floorNumber * 0.035);
      this.warningTime = 0.82;
      this.explodeTime = 0.28;
      this.t = phase;
    }

    warningDuration(game = null) {
      const pressure = game ? game.floorNumber * 0.011 + game.stats.bombIntensity * 0.22 + game.stats.hazardIntensity * 0.08 : 0;
      return clamp(this.warningTime - pressure, 0.42, this.warningTime);
    }

    state(game = null) {
      if (this.warmup > 0) return "warmup";
      const local = this.t % this.cycle;
      const warningTime = this.warningDuration(game);
      if (local > this.cycle - this.explodeTime) return "explode";
      if (local > this.cycle - this.explodeTime - warningTime) return "warn";
      return "idle";
    }

    update(dt, game) {
      this.updateWarmup(dt);
      this.t += dt * game.hazardSpeedFactor();
    }

    collides(player, game = null) {
      if (this.state(game) !== "explode") return false;
      return distSq(this.x, this.y, player.x, player.y) <= sqr(this.blastRadius + player.hitRadius);
    }

    draw(ctx, time, game = null) {
      const state = this.state(game);
      this.drawSpawnWarning(ctx, time, COLORS.yellow);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      if (state === "warn") {
        const local = this.t % this.cycle;
        const warningTime = this.warningDuration(game);
        const start = this.cycle - this.explodeTime - warningTime;
        const progress = clamp((local - start) / warningTime, 0, 1);
        ctx.globalAlpha = 0.22 + progress * 0.38;
        ctx.strokeStyle = COLORS.yellow;
        ctx.lineWidth = 3;
        ctx.shadowColor = COLORS.yellow;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(this.x, this.y, lerp(18, this.blastRadius, progress), 0, TAU);
        ctx.stroke();
      }

      if (state === "explode") {
        ctx.globalAlpha = 0.48;
        ctx.fillStyle = COLORS.yellow;
        ctx.shadowColor = COLORS.yellow;
        ctx.shadowBlur = 28;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.blastRadius, 0, TAU);
        ctx.fill();
      }

      const core = state === "explode" ? COLORS.white : state === "warn" ? COLORS.yellow : COLORS.orange;
      drawGlowCircle(ctx, this.x, this.y, this.radius, core, 18, 1);
      ctx.strokeStyle = core;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 8 + Math.sin(time * 5) * 2, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  // ============================================================
  // Floor generation
  // ============================================================

  class FloorGenerator {
    constructor() {
      this.arena = { x: 42, y: 62, w: 876, h: 426 };
    }

    generate(floorNumber, seed, stats) {
      const rng = new RNG(hashString(`${seed}:floor:${floorNumber}`));
      let layout = null;

      for (let attempt = 0; attempt < 90; attempt += 1) {
        layout = this.createLayoutAttempt(floorNumber, rng, attempt, stats);
        if (this.isReachable(layout.spawn, layout.portal, layout.obstacles)) break;
      }

      while (layout.obstacles.length && !this.isReachable(layout.spawn, layout.portal, layout.obstacles)) {
        layout.obstacles.pop();
      }

      const duration = clamp(
        31 - Math.min(7.5, floorNumber * 0.18 + stats.runPressure * 0.08) - stats.portalFast,
        19,
        32
      );
      const floor = {
        number: floorNumber,
        milestone: floorNumber % 5 === 0,
        rewardMultiplier: (floorNumber % 5 === 0 ? 1.65 : 1) + (floorNumber % 5 === 0 ? stats.milestoneReward : 0),
        arena: { ...this.arena },
        spawn: layout.spawn,
        portal: { ...layout.portal, r: 28, open: false, justOpened: false },
        obstacles: layout.obstacles,
        navGrid: buildNavigationGrid(this.arena, layout.obstacles),
        shards: [],
        enemies: [],
        allShardsBeforeOpen: false,
        duration,
        timer: duration
      };

      this.placeShards(floor, rng, floorNumber, stats);
      this.placeEnemies(floor, rng, floorNumber, stats);
      return floor;
    }

    createLayoutAttempt(floorNumber, rng, attempt, stats) {
      const arena = this.arena;
      const spawn = {
        x: arena.x + 76,
        y: arena.y + arena.h * rng.range(0.35, 0.65)
      };
      const portal = {
        x: arena.x + arena.w - 74,
        y: arena.y + arena.h * rng.range(0.22, 0.78)
      };
      const obstacles = [];
      const target = clamp(Math.floor(2 + floorNumber * 0.62 + stats.hazardIntensity * 3.5 + stats.runPressure * 0.08), 2, 13);
      let tries = 0;

      while (obstacles.length < target && tries < 220) {
        tries += 1;
        const vertical = rng.chance(0.45);
        const w = vertical ? rng.range(24, 52) : rng.range(64, 146);
        const h = vertical ? rng.range(70, 142) : rng.range(24, 58);
        const rect = {
          x: rng.range(arena.x + 42, arena.x + arena.w - 42 - w),
          y: rng.range(arena.y + 42, arena.y + arena.h - 42 - h),
          w,
          h
        };
        if (!this.canPlaceObstacle(rect, obstacles, spawn, portal)) continue;
        obstacles.push(rect);
        if (attempt > 12 && !this.isReachable(spawn, portal, obstacles)) {
          obstacles.pop();
        }
      }

      return { spawn, portal, obstacles };
    }

    canPlaceObstacle(rect, obstacles, spawn, portal) {
      const padded = { x: rect.x - 12, y: rect.y - 12, w: rect.w + 24, h: rect.h + 24 };
      if (circleIntersectsRect(spawn.x, spawn.y, 82, padded)) return false;
      if (circleIntersectsRect(portal.x, portal.y, 76, padded)) return false;
      for (const other of obstacles) {
        const overlap = !(
          padded.x + padded.w < other.x ||
          padded.x > other.x + other.w ||
          padded.y + padded.h < other.y ||
          padded.y > other.y + other.h
        );
        if (overlap) return false;
      }
      return true;
    }

    isReachable(spawn, portal, obstacles) {
      const arena = this.arena;
      const cell = 22;
      const radius = 18;
      const cols = Math.floor(arena.w / cell);
      const rows = Math.floor(arena.h / cell);

      const toCell = (p) => ({
        c: clamp(Math.floor((p.x - arena.x) / cell), 0, cols - 1),
        r: clamp(Math.floor((p.y - arena.y) / cell), 0, rows - 1)
      });

      const isFree = (c, r) => {
        const x = arena.x + c * cell + cell / 2;
        const y = arena.y + r * cell + cell / 2;
        if (x - radius < arena.x || y - radius < arena.y || x + radius > arena.x + arena.w || y + radius > arena.y + arena.h) {
          return false;
        }
        return !circleIntersectsAnyRect(x, y, radius, obstacles);
      };

      const start = toCell(spawn);
      const goal = toCell(portal);
      if (!isFree(start.c, start.r) || !isFree(goal.c, goal.r)) return false;

      const queue = [start];
      const visited = new Set([`${start.c},${start.r}`]);
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1]
      ];

      for (let i = 0; i < queue.length; i += 1) {
        const cur = queue[i];
        if (cur.c === goal.c && cur.r === goal.r) return true;
        for (const [dc, dr] of dirs) {
          const nc = cur.c + dc;
          const nr = cur.r + dr;
          const key = `${nc},${nr}`;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || visited.has(key)) continue;
          if (!isFree(nc, nr)) continue;
          visited.add(key);
          queue.push({ c: nc, r: nr });
        }
      }
      return false;
    }

    randomFreePoint(floor, rng, margin = 24, avoidSpawn = true) {
      const arena = floor.arena;
      for (let i = 0; i < 160; i += 1) {
        const x = rng.range(arena.x + margin, arena.x + arena.w - margin);
        const y = rng.range(arena.y + margin, arena.y + arena.h - margin);
        if (!this.isPointSafeForEnemy(floor, x, y, margin, avoidSpawn)) continue;
        return { x, y };
      }
      if (floor.navGrid) {
        const fallback = [];
        for (let r = 0; r < floor.navGrid.rows; r += 1) {
          for (let c = 0; c < floor.navGrid.cols; c += 1) {
            if (!isWalkableCell(floor.navGrid, c, r)) continue;
            const p = navCellCenter({ c, r }, floor.navGrid);
            if (this.isPointSafeForEnemy(floor, p.x, p.y, margin, avoidSpawn)) fallback.push(p);
          }
        }
        if (fallback.length) return rng.pick(fallback);
      }
      return {
        x: arena.x + arena.w * 0.5,
        y: arena.y + arena.h * 0.5
      };
    }

    isPointSafeForEnemy(floor, x, y, radius, avoidSpawn = true) {
      if (!circleInsideRectBounds(x, y, radius, floor.arena)) return false;
      if (circleIntersectsAnyRect(x, y, radius, floor.obstacles)) return false;
      if (avoidSpawn && distSq(x, y, floor.spawn.x, floor.spawn.y) < sqr(118)) return false;
      if (distSq(x, y, floor.portal.x, floor.portal.y) < sqr(66)) return false;
      return true;
    }

    isSpinnerPlacementSafe(floor, cx, cy, orbit, radius) {
      const clearance = radius + 7;
      if (!circleInsideRectBounds(cx, cy, clearance, floor.arena)) return false;
      if (circleIntersectsAnyRect(cx, cy, clearance, floor.obstacles)) return false;
      if (distSq(cx, cy, floor.spawn.x, floor.spawn.y) < sqr(112)) return false;
      if (distSq(cx, cy, floor.portal.x, floor.portal.y) < sqr(76)) return false;

      for (let i = 0; i < 32; i += 1) {
        const angle = (i / 32) * TAU;
        const x = cx + Math.cos(angle) * orbit;
        const y = cy + Math.sin(angle) * orbit;
        if (!circleInsideRectBounds(x, y, clearance, floor.arena)) return false;
        if (circleIntersectsAnyRect(x, y, clearance, floor.obstacles)) return false;
      }
      return true;
    }

    createSpinnerEnemy(floor, rng, floorNumber) {
      const radius = 12;
      for (let i = 0; i < 36; i += 1) {
        const orbit = rng.range(34, 76);
        const margin = orbit + radius + 10;
        const cx = rng.range(floor.arena.x + margin, floor.arena.x + floor.arena.w - margin);
        const cy = rng.range(floor.arena.y + margin, floor.arena.y + floor.arena.h - margin);
        if (!this.isSpinnerPlacementSafe(floor, cx, cy, orbit, radius)) continue;
        return new Spinner(cx, cy, orbit, rng.range(0, TAU), rng.chance(0.5) ? 1.7 : -1.7, floorNumber);
      }
      return null;
    }

    isLaserPlacementSafe(floor, ax, ay, bx, by) {
      const beamClearance = 8;
      if (!circleInsideRectBounds(ax, ay, beamClearance, floor.arena)) return false;
      if (!circleInsideRectBounds(bx, by, beamClearance, floor.arena)) return false;
      if (segmentTouchesAnyRect(ax, ay, bx, by, floor.obstacles, beamClearance)) return false;
      if (pointToSegmentDistance(floor.spawn.x, floor.spawn.y, ax, ay, bx, by) < 92) return false;
      if (pointToSegmentDistance(floor.portal.x, floor.portal.y, ax, ay, bx, by) < 56) return false;
      return true;
    }

    createLaserGateEnemy(floor, rng, floorNumber) {
      for (let i = 0; i < 40; i += 1) {
        const horizontal = rng.chance(0.55);
        const lenValue = rng.range(112, 238);
        const half = lenValue / 2;
        let ax;
        let ay;
        let bx;
        let by;
        if (horizontal) {
          const y = rng.range(floor.arena.y + 34, floor.arena.y + floor.arena.h - 34);
          const x = rng.range(floor.arena.x + half + 28, floor.arena.x + floor.arena.w - half - 28);
          ax = x - half;
          ay = y;
          bx = x + half;
          by = y;
        } else {
          const x = rng.range(floor.arena.x + 34, floor.arena.x + floor.arena.w - 34);
          const y = rng.range(floor.arena.y + half + 28, floor.arena.y + floor.arena.h - half - 28);
          ax = x;
          ay = y - half;
          bx = x;
          by = y + half;
        }
        if (!this.isLaserPlacementSafe(floor, ax, ay, bx, by)) continue;
        return new LaserGate(ax, ay, bx, by, floorNumber, rng.range(0, 1.5));
      }
      return null;
    }

    createFallbackEnemy(floor, rng, floorNumber) {
      const p = this.randomFreePoint(floor, rng, 28, true);
      const type = rng.pick(["chaser", "drifter", "bomb"]);
      if (type === "chaser") return new Chaser(p.x, p.y, floorNumber);
      if (type === "drifter") return new Drifter(p.x, p.y, rng.range(0, TAU), floorNumber);
      return new BombNode(p.x, p.y, floorNumber, rng.range(0, 2));
    }

    placeShards(floor, rng, floorNumber, stats) {
      const count = clamp(Math.floor(8 + floorNumber * 1.05) + (floor.milestone ? 3 : 0) + stats.extraShards, 8, 34);
      const valueMultiplier = (floor.milestone ? 1.35 : 1) * (1 + stats.shardValueBoost);
      for (let i = 0; i < count; i += 1) {
        const p = this.randomFreePoint(floor, rng, 18, false);
        floor.shards.push({
          x: p.x,
          y: p.y,
          vx: 0,
          vy: 0,
          r: 7,
          value: Math.floor((10 + floorNumber * 2) * valueMultiplier),
          collected: false,
          phase: rng.range(0, TAU)
        });
      }
    }

    placeEnemies(floor, rng, floorNumber, stats) {
      const count = clamp(Math.floor(1.8 + floorNumber * 0.58 + stats.hazardIntensity * 4 + stats.runPressure * 0.06), 2, 18);
      const typePool = ["chaser", "drifter"];
      if (floorNumber >= 2) typePool.push("spinner");
      if (floorNumber >= 3) typePool.push("laser");
      if (floorNumber >= 4) typePool.push("bomb");
      if (floorNumber >= 8 || stats.chaserAggro > 0.08) typePool.push("chaser");
      if (floorNumber >= 10 || stats.hazardIntensity > 0.14) typePool.push("laser", "bomb");
      if (floor.milestone) typePool.push("spinner", "bomb");

      for (let i = 0; i < count; i += 1) {
        let type = rng.pick(typePool);
        if (floorNumber === 1 && i === 0) type = "chaser";
        if (floorNumber === 1 && i === 1) type = "drifter";
        const p = this.randomFreePoint(floor, rng, 28, true);
        let enemy = null;

        if (type === "chaser") {
          enemy = new Chaser(p.x, p.y, floorNumber);
        } else if (type === "drifter") {
          enemy = new Drifter(p.x, p.y, rng.range(0, TAU), floorNumber);
        } else if (type === "spinner") {
          enemy = this.createSpinnerEnemy(floor, rng, floorNumber);
        } else if (type === "laser") {
          enemy = this.createLaserGateEnemy(floor, rng, floorNumber);
        } else {
          enemy = new BombNode(p.x, p.y, floorNumber, rng.range(0, 2));
        }

        floor.enemies.push(enemy || this.createFallbackEnemy(floor, rng, floorNumber));
      }
    }
  }

  // ============================================================
  // Upgrade system
  // ============================================================

  const UPGRADE_DEFS = [
    {
      id: "strideCircuit",
      title: "Stride Circuit",
      rarity: "common",
      description: "Move faster, but the tower raises enemy pace.",
      apply(game) {
        game.stats.moveSpeed += 22;
        game.stats.enemyHaste += 0.025;
      }
    },
    {
      id: "dashOverdrive",
      title: "Dash Overdrive",
      rarity: "common",
      description: "Dash recharges sooner while bomb timing tightens.",
      canOffer(game) {
        return game.stats.dashCooldown > 0.54;
      },
      apply(game) {
        game.stats.dashCooldown = Math.max(0.52, game.stats.dashCooldown - 0.1);
        game.stats.bombIntensity += 0.045;
      }
    },
    {
      id: "longDashDebt",
      title: "Long Dash Debt",
      rarity: "common",
      description: "Dash farther and score more, but combos decay faster.",
      canOffer(game) {
        return game.stats.comboWindow > 0.86;
      },
      apply(game) {
        game.stats.dashDistance += 1;
        game.stats.scoreBoost += 0.06;
        game.stats.comboWindow = Math.max(0.82, game.stats.comboWindow - 0.08);
      }
    },
    {
      id: "magnetVoltage",
      title: "Magnet Voltage",
      rarity: "common",
      description: "Pull shards from farther away while hazards escalate.",
      apply(game) {
        game.stats.magnet += 34;
        game.stats.hazardIntensity += 0.035;
      }
    },
    {
      id: "shardFutures",
      title: "Shard Futures",
      rarity: "common",
      description: "Shards pay more points, and floors gain pressure.",
      apply(game) {
        game.stats.shardValueBoost += 0.16;
        game.stats.hazardIntensity += 0.045;
      }
    },
    {
      id: "comboBattery",
      title: "Combo Battery",
      rarity: "common",
      description: "Combos last longer and score harder, but hunters speed up.",
      apply(game) {
        game.stats.comboWindow += 0.2;
        game.stats.comboPayout += 0.08;
        game.stats.enemyHaste += 0.03;
      }
    },
    {
      id: "portalContract",
      title: "Portal Contract",
      rarity: "common",
      description: "The portal opens sooner and quick exits pay more. Enemies react faster.",
      canOffer(game) {
        return game.stats.portalFast < 5.4;
      },
      apply(game) {
        game.stats.portalFast = Math.min(5.4, game.stats.portalFast + 0.75);
        game.stats.portalRushBonus += 70;
        game.stats.enemyHaste += 0.04;
      }
    },
    {
      id: "perfectContract",
      title: "Perfect Contract",
      rarity: "rare",
      description: "No-hit floor clears pay a bonus. Chasers get sharper.",
      apply(game) {
        game.stats.perfectBonus += 220;
        game.stats.chaserAggro += 0.055;
      }
    },
    {
      id: "nearMissLedger",
      title: "Near-Miss Ledger",
      rarity: "rare",
      description: "Skimming danger grants score, but enemy pace increases.",
      apply(game) {
        game.stats.nearMissBonus += 18;
        game.stats.enemyHaste += 0.045;
      }
    },
    {
      id: "shardBloom",
      title: "Shard Bloom",
      rarity: "rare",
      description: "Future floors spawn extra shards and extra hazards.",
      apply(game) {
        game.stats.extraShards += 2;
        game.stats.hazardIntensity += 0.085;
      }
    },
    {
      id: "afterburnDash",
      title: "Afterburn Dash",
      rarity: "rare",
      description: "Dashing can sweep nearby shards. Bombs cycle faster.",
      apply(game) {
        game.stats.dashTrailCollects += 1;
        game.stats.dashCooldown = Math.max(0.56, game.stats.dashCooldown - 0.06);
        game.stats.bombIntensity += 0.08;
      }
    },
    {
      id: "neonCrown",
      title: "Neon Crown",
      rarity: "epic",
      description: "Major score and combo payout. The tower adds heavier hazard pressure.",
      apply(game) {
        game.stats.scoreBoost += 0.3;
        game.stats.comboPayout += 0.24;
        game.stats.hazardIntensity += 0.08;
      }
    },
    {
      id: "comboCompression",
      title: "Combo Compression",
      rarity: "epic",
      description: "Combos score much harder but expire quickly.",
      canOffer(game) {
        return game.stats.comboWindow > 0.9;
      },
      apply(game) {
        game.stats.comboPayout += 0.55;
        game.stats.comboWindow = Math.max(0.84, game.stats.comboWindow - 0.25);
        game.stats.enemyHaste += 0.04;
      }
    },
    {
      id: "milestoneDividend",
      title: "Milestone Dividend",
      rarity: "epic",
      description: "Milestone floors pay better and carry more shards, with denser layouts.",
      apply(game) {
        game.stats.milestoneReward += 0.35;
        game.stats.extraShards += 1;
        game.stats.hazardIntensity += 0.06;
      }
    },
    {
      id: "redlineTower",
      title: "Redline Tower",
      rarity: "overclocked",
      description: "Huge score potential. Chasers and hazards surge immediately.",
      apply(game) {
        game.stats.scoreBoost += 0.55;
        game.stats.comboPayout += 0.18;
        game.stats.enemyHaste += 0.12;
        game.stats.chaserAggro += 0.08;
        game.stats.hazardIntensity += 0.14;
      }
    },
    {
      id: "allShardMandate",
      title: "All-Shard Mandate",
      rarity: "overclocked",
      description: "Clearing every shard before escape pays big. Bombs and lasers intensify.",
      apply(game) {
        game.stats.allShardBonus += 420;
        game.stats.shardValueBoost += 0.14;
        game.stats.bombIntensity += 0.1;
        game.stats.hazardIntensity += 0.12;
      }
    }
  ];

  function createBaseStats() {
    return {
      maxHealth: 3,
      moveSpeed: 220,
      dashCooldown: 1.15,
      dashDistance: 1,
      magnet: 76,
      scoreBoost: 0,
      comboWindow: 1.55,
      comboPayout: 0,
      shardValueBoost: 0,
      enemyHaste: 0,
      hazardIntensity: 0,
      bombIntensity: 0,
      portalFast: 0,
      runPressure: 0,
      extraShards: 0,
      perfectBonus: 0,
      allShardBonus: 0,
      portalRushBonus: 0,
      nearMissBonus: 0,
      milestoneReward: 0,
      chaserAggro: 0,
      dashTrailCollects: 0
    };
  }

  // ============================================================
  // Game
  // ============================================================

  class Game {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas.getContext("2d");
      this.hud = document.getElementById("hud");
      this.screen = document.getElementById("screenLayer");
      this.tutorial = document.getElementById("tutorial");
      this.mobileControls = document.getElementById("mobileControls");
      this.healthPips = document.getElementById("healthPips");
      this.hudFloor = document.getElementById("hudFloor");
      this.hudScore = document.getElementById("hudScore");
      this.hudTimer = document.getElementById("hudTimer");
      this.dashMeter = document.getElementById("dashMeter");
      this.comboMeter = document.getElementById("comboMeter");
      this.hudMulti = document.getElementById("hudMulti");
      this.fullscreenBtn = document.getElementById("fullscreenBtn");

      this.store = new SafeStore();
      this.settings = {
        ...DEFAULT_SETTINGS,
        ...this.store.getJSON(STORAGE_KEYS.settings, {})
      };
      this.bestScore = this.store.getNumber(STORAGE_KEYS.bestScore, 0);
      this.bestFloor = this.store.getNumber(STORAGE_KEYS.bestFloor, 0);
      this.tutorialSeen = this.store.getBool(STORAGE_KEYS.tutorialSeen, false);

      this.audio = new AudioSystem(this.settings);
      this.input = new InputSystem(this);
      this.particles = new ParticleSystem(this);
      this.generator = new FloorGenerator();
      this.player = new Player(this);

      this.state = "title";
      this.mode = "main";
      this.seed = "";
      this.floorNumber = 1;
      this.floor = null;
      this.score = 0;
      this.scoreEnabled = true;
      this.stats = createBaseStats();
      this.pendingUpgrades = [];
      this.comboCount = 0;
      this.comboTimer = 0;
      this.comboMultiplier = 1;
      this.runTime = 0;
      this.shardsCollectedRun = 0;
      this.highestCombo = 0;
      this.chosenUpgrades = [];
      this.floorHits = 0;
      this.portalOpenAge = 0;
      this.nearMissCooldown = 0;
      this.banner = null;
      this.lastFrame = performance.now();
      this.time = 0;
      this.shake = 0;
      this.cssW = 1;
      this.cssH = 1;
      this.dpr = 1;
      this.viewScale = 1;
      this.viewX = 0;
      this.viewY = 0;
      this.previousScreenState = "title";
      this.lastMode = "main";

      this.screen.addEventListener("click", (event) => this.onScreenClick(event));
      this.fullscreenBtn?.addEventListener("click", () => {
        this.audio.unlock();
        this.audio.click();
        this.toggleFullscreen();
      });
      document.addEventListener("fullscreenchange", () => this.updateFullscreenButton());
      window.addEventListener("resize", () => this.resize());
      document.addEventListener("visibilitychange", () => {
        if (document.hidden && this.state === "playing") this.setState("paused");
      });

      this.resize();
      this.renderScreen();
      this.syncOverlays();
      this.updateFullscreenButton();
      this.autoStartFromUrlMode();
      requestAnimationFrame((now) => this.loop(now));
    }

    autoStartFromUrlMode() {
      const params = new URLSearchParams(window.location.search);
      if (!params.has("mode")) return;
      const requested = params.get("mode");
      const mode = requested === "daily" || requested === "practice" ? requested : "main";
      this.startRun(mode, { unlockAudio: false });
    }

    resize() {
      this.cssW = window.innerWidth;
      this.cssH = window.innerHeight;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.max(1, Math.floor(this.cssW * this.dpr));
      this.canvas.height = Math.max(1, Math.floor(this.cssH * this.dpr));
      this.canvas.style.width = `${this.cssW}px`;
      this.canvas.style.height = `${this.cssH}px`;
      this.viewScale = Math.min(this.cssW / WORLD_W, this.cssH / WORLD_H);
      this.viewX = (this.cssW - WORLD_W * this.viewScale) / 2;
      this.viewY = (this.cssH - WORLD_H * this.viewScale) / 2;
      if (this.cssW <= 720 && this.cssH > this.cssW * 1.1) {
        this.viewY = Math.max(38, Math.min(this.viewY, this.cssH * 0.065));
      }
    }

    loop(now) {
      const dt = clamp((now - this.lastFrame) / 1000, 0, 0.05);
      this.lastFrame = now;
      this.time += dt;
      this.handleQueuedInput();
      this.update(dt);
      this.draw();
      requestAnimationFrame((next) => this.loop(next));
    }

    handleQueuedInput() {
      if (this.input.consumePause()) {
        if (this.state === "playing") this.setState("paused");
        else if (this.state === "paused") this.setState("playing");
      }
      if (this.input.consumeRestart() && this.state === "gameover") {
        this.startRun(this.lastMode);
      }
    }

    startRun(mode, options = {}) {
      if (options.unlockAudio !== false) this.audio.unlock();
      this.mode = mode;
      this.lastMode = mode;
      this.scoreEnabled = mode !== "practice";
      this.seed =
        mode === "daily"
          ? todaySeedString()
          : mode === "practice"
            ? `practice-${Date.now()}`
            : `main-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
      this.floorNumber = 1;
      this.score = 0;
      this.stats = createBaseStats();
      this.player = new Player(this);
      this.particles = new ParticleSystem(this);
      this.comboCount = 0;
      this.comboTimer = 0;
      this.comboMultiplier = 1;
      this.runTime = 0;
      this.shardsCollectedRun = 0;
      this.highestCombo = 0;
      this.chosenUpgrades = [];
      this.floorHits = 0;
      this.portalOpenAge = 0;
      this.nearMissCooldown = 0;
      this.banner = null;
      this.createFloor();
      this.player.resetForRun(this.floor.spawn);
      this.setState("playing");
      this.audio.portal();
    }

    createFloor() {
      this.floor = this.generator.generate(this.floorNumber, this.seed, this.stats);
      if (this.player) {
        this.player.resetForFloor(this.floor.spawn);
      }
      this.comboTimer = 0;
      this.comboCount = 0;
      this.floorHits = 0;
      this.portalOpenAge = 0;
      if (this.floor.milestone) {
        this.showBanner("MILESTONE FLOOR", COLORS.yellow, 1.35);
      } else if (this.floorNumber === 1) {
        this.showBanner("FLOOR 1", COLORS.cyan, 1.05);
      }
    }

    completeFloor() {
      if (this.state !== "playing") return;
      const baseFloorBonus = Math.floor((85 + this.floorNumber * 24) * this.floor.rewardMultiplier * this.currentScoreMultiplier());
      let extraBonus = 0;
      const bonusNotes = [];
      if (this.floorHits === 0 && this.stats.perfectBonus > 0) {
        const value = Math.floor(this.stats.perfectBonus * this.floor.rewardMultiplier);
        extraBonus += value;
        bonusNotes.push("PERFECT");
      }
      if (this.floor.allShardsBeforeOpen && this.stats.allShardBonus > 0) {
        const value = Math.floor(this.stats.allShardBonus * this.floor.rewardMultiplier);
        extraBonus += value;
        bonusNotes.push("ALL SHARDS");
      }
      if (this.portalOpenAge > 0 && this.portalOpenAge < 4 && this.stats.portalRushBonus > 0) {
        extraBonus += Math.floor(this.stats.portalRushBonus);
        bonusNotes.push("FAST EXIT");
      }
      const floorBonus = baseFloorBonus + extraBonus;
      if (this.scoreEnabled) {
        this.score += floorBonus;
        this.particles.addText(`+${floorBonus}`, this.player.x, this.player.y - 42, COLORS.yellow);
        if (bonusNotes.length) {
          this.particles.addText(bonusNotes.join(" + "), this.player.x, this.player.y - 66, COLORS.green);
        }
      }
      this.particles.burst(this.player.x, this.player.y, COLORS.green, 34, 260, 4);
      this.particles.ring(this.player.x, this.player.y, COLORS.green, 98);
      this.audio.portal();
      this.addShake(10);
      this.stats.runPressure += 1;
      this.pendingUpgrades = this.rollUpgrades();
      this.setState("upgrades");
    }

    endRun() {
      if (this.state === "gameover") return;
      if (this.scoreEnabled) {
        if (this.score > this.bestScore) {
          this.bestScore = this.score;
          this.store.setNumber(STORAGE_KEYS.bestScore, this.bestScore);
        }
        if (this.floorNumber > this.bestFloor) {
          this.bestFloor = this.floorNumber;
          this.store.setNumber(STORAGE_KEYS.bestFloor, this.bestFloor);
        }
      }
      this.audio.gameOver();
      this.addShake(18);
      this.setState("gameover");
    }

    setState(state) {
      this.state = state;
      this.renderScreen();
      this.syncOverlays();
      this.updateHUD();
    }

    addShake(amount) {
      if (!this.settings.shake) return;
      this.shake = Math.max(this.shake, amount);
    }

    showBanner(text, color = COLORS.white, duration = 1.05) {
      this.banner = { text, color, life: duration, maxLife: duration };
    }

    enemySpeedFactor() {
      return 1 + clamp(this.floorNumber * 0.026 + this.stats.runPressure * 0.018 + this.stats.enemyHaste, 0, 0.9);
    }

    hazardSpeedFactor() {
      return 1 + clamp(this.floorNumber * 0.018 + this.stats.runPressure * 0.014 + this.stats.hazardIntensity + this.stats.bombIntensity * 0.35, 0, 0.82);
    }

    chaserPredictionLead() {
      return clamp((this.floorNumber - 3) * 0.018 + this.stats.chaserAggro * 0.55, 0, 0.42);
    }

    currentScoreMultiplier() {
      return 1 + this.stats.scoreBoost + Math.min(4.4, this.comboCount * 0.1 * (1 + this.stats.comboPayout));
    }

    toggleFullscreen() {
      if (!document.fullscreenEnabled) {
        this.showBanner("FULLSCREEN UNAVAILABLE", COLORS.dim, 0.95);
        return;
      }
      if (document.fullscreenElement) {
        document.exitFullscreen?.();
      } else {
        document.documentElement.requestFullscreen?.().catch(() => {
          this.showBanner("FULLSCREEN BLOCKED", COLORS.dim, 0.95);
        });
      }
    }

    updateFullscreenButton() {
      if (!this.fullscreenBtn) return;
      this.fullscreenBtn.textContent = document.fullscreenElement ? "Exit Fullscreen" : "Fullscreen";
    }

    rollUpgrades() {
      const rng = new RNG(hashString(`${this.seed}:upgrade:${this.floorNumber}:${this.score}:${this.player.hp}`));
      let candidates = UPGRADE_DEFS.filter((u) => !u.canOffer || u.canOffer(this));
      if (candidates.length < 3) candidates = UPGRADE_DEFS.slice();
      const picks = [];
      while (picks.length < 3 && candidates.length) {
        const totalWeight = candidates.reduce((sum, upgrade) => {
          const rarity = upgrade.rarity || "common";
          if (rarity === "overclocked") return sum + 0.055;
          if (rarity === "epic") return sum + 0.14;
          if (rarity === "rare") return sum + 0.36;
          return sum + 1;
        }, 0);
        let roll = rng.range(0, totalWeight);
        let idx = 0;
        for (let i = 0; i < candidates.length; i += 1) {
          const rarity = candidates[i].rarity || "common";
          const weight = rarity === "overclocked" ? 0.055 : rarity === "epic" ? 0.14 : rarity === "rare" ? 0.36 : 1;
          roll -= weight;
          if (roll <= 0) {
            idx = i;
            break;
          }
        }
        picks.push(candidates.splice(idx, 1)[0]);
      }
      return picks;
    }

    chooseUpgrade(id) {
      const upgrade = this.pendingUpgrades.find((u) => u.id === id);
      if (!upgrade) return;
      upgrade.apply(this);
      this.chosenUpgrades.push({
        title: upgrade.title,
        rarity: upgrade.rarity || "common"
      });
      this.audio.upgrade();
      this.floorNumber += 1;
      this.createFloor();
      this.setState("playing");
    }

    update(dt) {
      this.shake = Math.max(0, this.shake - dt * 18);
      if (this.banner) {
        this.banner.life -= dt;
        if (this.banner.life <= 0) this.banner = null;
      }
      if (this.state === "playing") {
        this.runTime += dt;
        this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
        this.floor.timer = Math.max(0, this.floor.timer - dt);
        if (this.floor.timer <= 0 && !this.floor.portal.open) {
          this.floor.portal.open = true;
          this.floor.portal.justOpened = true;
          this.floor.allShardsBeforeOpen = this.floor.shards.every((shard) => shard.collected);
          this.portalOpenAge = 0;
          this.audio.portal();
          this.addShake(8);
          this.showBanner("PORTAL OPEN", COLORS.green, 1.2);
          this.particles.burst(this.floor.portal.x, this.floor.portal.y, COLORS.green, 38, 260, 4);
          this.particles.ring(this.floor.portal.x, this.floor.portal.y, COLORS.green, 110);
          this.particles.addText("PORTAL OPEN", this.floor.portal.x, this.floor.portal.y - 42, COLORS.green);
        }
        if (this.floor.portal.open) this.portalOpenAge += dt;

        this.player.update(dt, this.floor, this.input);
        this.updateShards(dt);
        this.updateEnemies(dt);
        this.checkPortal();
        this.updateTutorial();
        this.updateHUD();
      }

      if (this.state === "playing" || this.state === "gameover") {
        this.particles.update(dt);
      }

      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0 && this.comboCount > 0) {
        this.comboCount = 0;
      }
      this.comboMultiplier = this.currentScoreMultiplier();
    }

    updateShards(dt) {
      const player = this.player;
      const magnetR = this.stats.magnet;
      for (const shard of this.floor.shards) {
        if (shard.collected) continue;
        const d2 = distSq(shard.x, shard.y, player.x, player.y);
        if (d2 < sqr(magnetR)) {
          const d = Math.max(1, Math.sqrt(d2));
          const pull = (1 - d / magnetR) * 520;
          shard.vx += ((player.x - shard.x) / d) * pull * dt;
          shard.vy += ((player.y - shard.y) / d) * pull * dt;
        }
        shard.vx *= Math.pow(0.9, dt * 60);
        shard.vy *= Math.pow(0.9, dt * 60);
        shard.x += shard.vx * dt;
        shard.y += shard.vy * dt;

        const sweep = this.stats.dashTrailCollects > 0 && player.dashTimer > 0 ? 34 + this.stats.dashTrailCollects * 6 : 0;
        if (distSq(shard.x, shard.y, player.x, player.y) <= sqr(player.radius + shard.r + 4 + sweep)) {
          this.collectShard(shard);
        }
      }
    }

    collectShard(shard) {
      shard.collected = true;
      this.comboCount = this.comboTimer > 0 ? this.comboCount + 1 : 1;
      this.comboTimer = this.stats.comboWindow;
      this.comboMultiplier = this.currentScoreMultiplier();
      this.highestCombo = Math.max(this.highestCombo, this.comboCount);
      this.shardsCollectedRun += 1;
      const points = Math.floor(shard.value * this.comboMultiplier);
      if (this.scoreEnabled) this.score += points;
      const comboPower = clamp(this.comboCount, 1, 12);
      this.particles.burst(shard.x, shard.y, COLORS.yellow, 10 + comboPower, 160 + comboPower * 12, 2.5 + comboPower * 0.08);
      this.particles.addText(this.scoreEnabled ? `+${points}` : "SHARD", shard.x, shard.y - 18, COLORS.yellow);
      if (this.comboCount >= 3) {
        const comboColor = this.comboCount >= 8 ? COLORS.pink : COLORS.cyan;
        this.particles.burst(this.player.x, this.player.y, comboColor, 5 + Math.floor(comboPower / 2), 140 + comboPower * 8, 2.2);
        this.particles.ring(this.player.x, this.player.y, comboColor, 34 + comboPower * 5);
        this.addShake(Math.min(5.5, 1.2 + this.comboCount * 0.25));
        if (this.comboCount === 3 || this.comboCount % 5 === 0) {
          this.particles.addText(`COMBO x${this.comboCount}`, this.player.x, this.player.y - 38, comboColor);
        }
        if (this.comboCount === 4 || this.comboCount % 6 === 0) {
          this.audio.combo(this.comboCount);
        }
      }
      this.audio.collect();
    }

    updateEnemies(dt) {
      for (const enemy of this.floor.enemies) {
        enemy.update(dt, this, this.floor);
        if (enemy.canDamage() && enemy.collides(this.player, this)) {
          this.player.hit();
        } else if (enemy.canDamage()) {
          this.tryNearMiss(enemy);
        }
      }
    }

    tryNearMiss(enemy) {
      if (this.stats.nearMissBonus <= 0 || this.nearMissCooldown > 0 || !this.scoreEnabled) return;
      let distance;
      if (enemy instanceof LaserGate && enemy.isActive(this)) {
        distance = pointToSegmentDistance(this.player.x, this.player.y, enemy.ax, enemy.ay, enemy.bx, enemy.by) - this.player.hitRadius;
      } else if (enemy instanceof BombNode && enemy.state(this) === "explode") {
        distance = Math.hypot(this.player.x - enemy.x, this.player.y - enemy.y) - enemy.blastRadius - this.player.hitRadius;
      } else {
        distance = Math.hypot(this.player.x - enemy.x, this.player.y - enemy.y) - (enemy.radius + this.player.hitRadius);
      }
      if (distance > 0 && distance < 18) {
        const points = Math.floor(this.stats.nearMissBonus * this.currentScoreMultiplier());
        this.score += points;
        this.nearMissCooldown = 0.42;
        this.particles.addText(`NEAR +${points}`, this.player.x, this.player.y - 34, COLORS.cyan);
        this.particles.trail(this.player.x, this.player.y, COLORS.cyan, 4);
      }
    }

    checkPortal() {
      const portal = this.floor.portal;
      if (!portal.open) return;
      if (distSq(this.player.x, this.player.y, portal.x, portal.y) <= sqr(portal.r + this.player.hitRadius)) {
        this.completeFloor();
      }
    }

    updateTutorial() {
      if (this.tutorialSeen || this.mode !== "main") {
        this.tutorial.classList.add("hidden");
        return;
      }

      let text = "Move with WASD, arrow keys, or the left stick.";
      if (this.player.movedDuringRun && this.shardsCollectedRun === 0) {
        text = "Collect yellow shards quickly to build your combo.";
      } else if (this.shardsCollectedRun > 0 && !this.player.dashedDuringRun) {
        text = "Dash with Space or DASH. Dashing can slip through danger.";
      } else if (this.floor.timer > 0) {
        text = "Survive until the timer ends. The green portal opens next.";
      } else {
        text = "The portal is open. Enter it to choose an upgrade.";
      }
      this.tutorial.textContent = text;
      this.tutorial.classList.remove("hidden");

      if (this.floorNumber > 1 || this.runTime > 60) {
        this.tutorialSeen = true;
        this.store.setBool(STORAGE_KEYS.tutorialSeen, true);
        this.tutorial.classList.add("hidden");
      }
    }

    updateHUD() {
      const showHud = this.floor && ["playing", "paused", "upgrades"].includes(this.state);
      this.hud.classList.toggle("hidden", !showHud);
      if (!showHud) return;

      this.healthPips.innerHTML = "";
      for (let i = 0; i < this.stats.maxHealth; i += 1) {
        const heart = document.createElement("i");
        heart.className = `heart${i < this.player.hp ? " full" : ""}`;
        this.healthPips.appendChild(heart);
      }
      this.hudFloor.textContent = String(this.floorNumber);
      this.hudScore.textContent = this.scoreEnabled ? formatNumber(this.score) : "OFF";
      this.hudTimer.textContent = this.floor.portal.open ? "OPEN" : this.floor.timer.toFixed(1);
      const dashReady = 1 - clamp(this.player.dashCooldownTimer / this.stats.dashCooldown, 0, 1);
      this.dashMeter.style.width = `${Math.floor(dashReady * 100)}%`;
      this.comboMeter.style.width = `${Math.floor(clamp(this.comboTimer / this.stats.comboWindow, 0, 1) * 100)}%`;
      this.hudMulti.textContent = this.currentScoreMultiplier().toFixed(1);
    }

    syncOverlays() {
      const coarse =
        window.matchMedia?.("(pointer: coarse)").matches ||
        "ontouchstart" in window ||
        navigator.maxTouchPoints > 0;
      const mobileSetting = this.settings.mobile;
      const showMobile = this.state === "playing" && (mobileSetting === "on" || (mobileSetting === "auto" && coarse));
      this.mobileControls.classList.toggle("hidden", !showMobile);
      if (this.state !== "playing") this.tutorial.classList.add("hidden");
    }

    saveSettings() {
      this.store.setJSON(STORAGE_KEYS.settings, this.settings);
      this.syncOverlays();
    }

    onScreenClick(event) {
      const button = event.target.closest("button");
      if (!button) return;
      this.audio.unlock();
      this.audio.click();

      const action = button.dataset.action;
      const upgrade = button.dataset.upgrade;
      const setting = button.dataset.setting;

      if (upgrade) {
        this.chooseUpgrade(upgrade);
        return;
      }

      if (setting) {
        this.cycleSetting(setting);
        return;
      }

      if (action === "start-main") this.startRun("main");
      else if (action === "start-daily") this.startRun("daily");
      else if (action === "start-practice") this.startRun("practice");
      else if (action === "settings") {
        this.previousScreenState = this.state;
        this.state = "settings";
        this.renderScreen();
        this.syncOverlays();
      } else if (action === "back") {
        this.setState(this.previousScreenState === "settings" ? "title" : this.previousScreenState);
      } else if (action === "resume") this.setState("playing");
      else if (action === "title") this.goToTitle();
      else if (action === "home") window.location.href = "index.html";
      else if (action === "restart") this.startRun(this.lastMode);
      else if (action === "copy-daily") this.copyDailyResult(button);
    }

    goToTitle() {
      this.floor = null;
      this.pendingUpgrades = [];
      this.input.reset();
      this.setState("title");
    }

    cycleSetting(setting) {
      if (setting === "sound") {
        this.settings.sound = !this.settings.sound;
        if (this.settings.sound) this.audio.unlock();
      } else if (setting === "particles") {
        const options = ["low", "medium", "high"];
        this.settings.particles = options[(options.indexOf(this.settings.particles) + 1) % options.length];
      } else if (setting === "shake") {
        this.settings.shake = !this.settings.shake;
      } else if (setting === "mobile") {
        const options = ["auto", "on", "off"];
        this.settings.mobile = options[(options.indexOf(this.settings.mobile) + 1) % options.length];
      }
      this.saveSettings();
      this.renderScreen();
    }

    dailyResultText() {
      const date = this.seed.startsWith("daily-") ? this.seed.replace("daily-", "") : todaySeedString().replace("daily-", "");
      return [
        `ONE MORE FLOOR Daily ${date}`,
        `Score: ${this.scoreEnabled ? formatNumber(this.score) : "Practice"}`,
        `Floor: ${this.floorNumber}`,
        `Floors cleared: ${Math.max(0, this.floorNumber - 1)}`,
        `Shards: ${this.shardsCollectedRun}`,
        `Highest combo: x${this.highestCombo}`,
        `Seed: ${this.seed}`,
        "Play: https://javiersanchz.github.io/one-more-floor/"
      ].join("\n");
    }

    copyDailyResult(button) {
      const text = this.dailyResultText();
      const done = () => {
        button.textContent = "Copied";
        this.showBanner("RESULT COPIED", COLORS.green, 0.9);
      };
      const fail = () => {
        button.textContent = "Copy Failed";
        this.showBanner("COPY FAILED", COLORS.red, 0.9);
      };

      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => this.copyDailyResultFallback(text, done, fail));
      } else {
        this.copyDailyResultFallback(text, done, fail);
      }
    }

    copyDailyResultFallback(text, done, fail) {
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        if (ok) done();
        else fail();
      } catch (_err) {
        fail();
      }
    }

    renderScreen() {
      if (this.state === "title") {
        this.screen.innerHTML = this.titleMarkup();
      } else if (this.state === "settings") {
        this.screen.innerHTML = this.settingsMarkup();
      } else if (this.state === "paused") {
        this.screen.innerHTML = this.pauseMarkup();
      } else if (this.state === "upgrades") {
        this.screen.innerHTML = this.upgradeMarkup();
      } else if (this.state === "gameover") {
        this.screen.innerHTML = this.gameOverMarkup();
      } else {
        this.screen.innerHTML = "";
      }
    }

    titleMarkup() {
      const daily = todaySeedString().replace("daily-", "");
      return `
        <section class="panel title-panel">
          <p class="eyebrow">Neon tower roguelite</p>
          <h1>ONE MORE FLOOR</h1>
          <p class="lead">Clear compact arenas, grab shards, dodge the tower's security grid, and pick an upgrade after every portal. The next floor is always waiting.</p>
          <div class="stats-line">
            <div class="stat-box"><span>Best Score</span><strong>${formatNumber(this.bestScore)}</strong></div>
            <div class="stat-box"><span>Best Floor</span><strong>${formatNumber(this.bestFloor)}</strong></div>
            <div class="stat-box"><span>Daily Seed</span><strong>${daily}</strong></div>
          </div>
          <div class="button-grid">
            <button class="btn primary" data-action="start-main" type="button">Start Run</button>
            <button class="btn" data-action="start-daily" type="button">Daily Seed</button>
            <button class="btn" data-action="start-practice" type="button">Practice</button>
            <button class="btn" data-action="settings" type="button">Settings</button>
          </div>
          <p class="hint">WASD or arrows to move. Space to dash. P pauses. R restarts after game over.</p>
        </section>
      `;
    }

    settingsMarkup() {
      const boolText = (value) => (value ? "On" : "Off");
      return `
        <section class="panel">
          <p class="eyebrow">Settings</p>
          <h2>Tune the climb</h2>
          <div class="settings-list">
            <div class="setting">
              <div><strong>Sound</strong><small>WebAudio effects after your first input.</small></div>
              <button class="btn" data-setting="sound" type="button">${boolText(this.settings.sound)}</button>
            </div>
            <div class="setting">
              <div><strong>Particles</strong><small>Lower this on older phones.</small></div>
              <button class="btn" data-setting="particles" type="button">${this.settings.particles.toUpperCase()}</button>
            </div>
            <div class="setting">
              <div><strong>Screen Shake</strong><small>Dash and damage feedback.</small></div>
              <button class="btn" data-setting="shake" type="button">${boolText(this.settings.shake)}</button>
            </div>
            <div class="setting">
              <div><strong>Mobile Controls</strong><small>Auto shows controls on touch devices.</small></div>
              <button class="btn" data-setting="mobile" type="button">${this.settings.mobile.toUpperCase()}</button>
            </div>
          </div>
          <div class="button-row">
            <button class="btn primary" data-action="back" type="button">Back</button>
          </div>
        </section>
      `;
    }

    pauseMarkup() {
      return `
        <section class="panel">
          <p class="eyebrow">Paused</p>
          <h2>Floor ${this.floorNumber}</h2>
          <p class="lead">Score ${this.scoreEnabled ? formatNumber(this.score) : "disabled"} - ${this.floor.portal.open ? "portal open" : `${this.floor.timer.toFixed(1)}s until portal`}.</p>
          <div class="button-grid">
            <button class="btn primary" data-action="resume" type="button">Resume</button>
            <button class="btn" data-action="settings" type="button">Settings</button>
            <button class="btn danger" data-action="restart" type="button">Restart Run</button>
            <button class="btn" data-action="home" type="button">Home</button>
          </div>
        </section>
      `;
    }

    upgradeMarkup() {
      const cards = this.pendingUpgrades
        .map((upgrade) => {
          const rarity = upgrade.rarity || "common";
          const rarityLabel = rarity === "overclocked" ? "Overclocked" : rarity.charAt(0).toUpperCase() + rarity.slice(1);
          return `
          <button class="upgrade-card ${rarity}" data-upgrade="${upgrade.id}" type="button">
            <em class="rarity ${rarity}">${rarityLabel}</em>
            <strong>${upgrade.title}</strong>
            <span>${upgrade.description}</span>
          </button>`;
        })
        .join("");
      return `
        <section class="panel">
          <p class="eyebrow">Floor ${this.floorNumber} cleared</p>
          <h2>Choose one upgrade</h2>
          <p class="lead">The next arena gets sharper. So do you.</p>
          <div class="upgrade-grid">${cards}</div>
        </section>
      `;
    }

    gameOverMarkup() {
      const scoreText = this.scoreEnabled ? formatNumber(this.score) : "Practice";
      const floorsCleared = Math.max(0, this.floorNumber - 1);
      const dailyButton = this.mode === "daily" ? '<button class="btn" data-action="copy-daily" type="button">Copy Daily Result</button>' : "";
      const chosen = this.chosenUpgrades.length
        ? this.chosenUpgrades
            .map((upgrade) => {
              const label = upgrade.rarity === "overclocked" ? "OVERCLOCKED" : upgrade.rarity.toUpperCase();
              return `${upgrade.title} (${label})`;
            })
            .join(", ")
        : "None";
      return `
        <section class="panel">
          <p class="eyebrow">Run ended</p>
          <h2>Game Over</h2>
          <div class="stats-line">
            <div class="stat-box"><span>Final Score</span><strong>${scoreText}</strong></div>
            <div class="stat-box"><span>Floor Reached</span><strong>${this.floorNumber}</strong></div>
            <div class="stat-box"><span>Best Score</span><strong>${formatNumber(this.bestScore)}</strong></div>
          </div>
          <div class="summary-grid">
            <div class="summary-item"><span>Shards Collected</span><strong>${formatNumber(this.shardsCollectedRun)}</strong></div>
            <div class="summary-item"><span>Highest Combo</span><strong>x${formatNumber(this.highestCombo)}</strong></div>
            <div class="summary-item"><span>Floors Cleared</span><strong>${formatNumber(floorsCleared)}</strong></div>
            <div class="summary-item"><span>Best Floor</span><strong>${formatNumber(this.bestFloor)}</strong></div>
            <div class="summary-item"><span>Mode</span><strong>${this.mode.toUpperCase()}</strong></div>
            <div class="summary-item"><span>Seed</span><strong>${this.seed}</strong></div>
          </div>
          <div class="upgrade-list">
            <span>Chosen Upgrades</span>
            <p>${chosen}</p>
          </div>
          <div class="button-grid">
            <button class="btn primary" data-action="restart" type="button">Play Again</button>
            <button class="btn" data-action="start-main" type="button">New Main Run</button>
            <button class="btn" data-action="start-daily" type="button">Daily Seed</button>
            ${dailyButton}
            <button class="btn" data-action="home" type="button">Home</button>
          </div>
          <p class="hint">Press R to restart this mode.</p>
        </section>
      `;
    }

    draw() {
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.cssW, this.cssH);
      this.drawViewportBackground(ctx);

      ctx.save();
      ctx.translate(this.viewX, this.viewY);
      ctx.scale(this.viewScale, this.viewScale);
      if (this.settings.shake && this.shake > 0) {
        const amount = this.shake;
        ctx.translate((Math.random() - 0.5) * amount, (Math.random() - 0.5) * amount);
      }

      if (this.floor) {
        this.drawArena(ctx);
        this.drawFloor(ctx);
        this.drawBanner(ctx);
      } else {
        this.drawTitleScene(ctx);
      }

      ctx.restore();
    }

    drawViewportBackground(ctx) {
      const g = ctx.createRadialGradient(this.cssW * 0.5, this.cssH * 0.1, 20, this.cssW * 0.5, this.cssH * 0.5, Math.max(this.cssW, this.cssH));
      g.addColorStop(0, "#111a36");
      g.addColorStop(0.5, COLORS.bg0);
      g.addColorStop(1, "#02030a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
    }

    drawTitleScene(ctx) {
      this.drawNeonGrid(ctx, { x: 40, y: 62, w: 880, h: 426 }, 0.55);
      for (let i = 0; i < 16; i += 1) {
        const x = 90 + ((i * 97 + this.time * 26) % 780);
        const y = 108 + ((i * 61 + Math.sin(this.time + i) * 18) % 320);
        const r = 5 + (i % 4) * 2;
        drawDiamond(ctx, x, y, r, i % 2 ? COLORS.pink : COLORS.cyan, 0.18);
      }
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        const y = 92 + i * 48 + Math.sin(this.time * 1.4 + i) * 6;
        ctx.beginPath();
        ctx.moveTo(160, y);
        ctx.lineTo(800, y + Math.sin(i) * 22);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawArena(ctx) {
      const a = this.floor.arena;
      this.drawNeonGrid(ctx, a, 1);
      ctx.save();
      ctx.strokeStyle = "rgba(54,245,255,0.52)";
      ctx.lineWidth = 2;
      ctx.shadowColor = COLORS.cyan;
      ctx.shadowBlur = 18;
      ctx.strokeRect(a.x, a.y, a.w, a.h);
      if (this.floor.milestone) {
        const pulse = 0.45 + Math.sin(this.time * 5) * 0.18;
        ctx.strokeStyle = COLORS.yellow;
        ctx.shadowColor = COLORS.yellow;
        ctx.shadowBlur = 22;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 3;
        ctx.strokeRect(a.x + 5, a.y + 5, a.w - 10, a.h - 10);
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = COLORS.yellow;
        ctx.fillRect(a.x, a.y, a.w, a.h);
      }
      ctx.restore();
    }

    drawNeonGrid(ctx, a, alpha) {
      ctx.save();
      const bg = ctx.createLinearGradient(a.x, a.y, a.x + a.w, a.y + a.h);
      bg.addColorStop(0, "rgba(5,9,24,0.98)");
      bg.addColorStop(0.55, "rgba(8,13,34,0.96)");
      bg.addColorStop(1, "rgba(14,8,32,0.98)");
      ctx.fillStyle = bg;
      ctx.fillRect(a.x, a.y, a.w, a.h);

      ctx.beginPath();
      ctx.rect(a.x, a.y, a.w, a.h);
      ctx.clip();
      ctx.globalAlpha = 0.22 * alpha;
      ctx.lineWidth = 1;
      ctx.strokeStyle = COLORS.cyan;
      const spacing = 36;
      const drift = (this.time * 18) % spacing;
      for (let x = a.x - spacing + drift; x < a.x + a.w + spacing; x += spacing) {
        ctx.beginPath();
        ctx.moveTo(x, a.y);
        ctx.lineTo(x - 70, a.y + a.h);
        ctx.stroke();
      }
      ctx.strokeStyle = COLORS.pink;
      ctx.globalAlpha = 0.12 * alpha;
      for (let y = a.y + ((this.time * 12) % spacing); y < a.y + a.h + spacing; y += spacing) {
        ctx.beginPath();
        ctx.moveTo(a.x, y);
        ctx.lineTo(a.x + a.w, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawFloor(ctx) {
      for (const rect of this.floor.obstacles) {
        this.drawObstacle(ctx, rect);
      }

      for (const shard of this.floor.shards) {
        if (!shard.collected) this.drawShard(ctx, shard);
      }

      this.drawPortal(ctx);

      for (const enemy of this.floor.enemies) {
        enemy.draw(ctx, this.time, this);
      }

      this.player.draw(ctx, this.time);
      this.particles.draw(ctx);

      if (this.floor.milestone) {
        ctx.save();
        ctx.globalAlpha = 0.48 + Math.sin(this.time * 4) * 0.12;
        ctx.shadowColor = COLORS.yellow;
        ctx.shadowBlur = 14;
        drawText(ctx, "MILESTONE", WORLD_W / 2, this.floor.arena.y + 24, 15, COLORS.yellow, "center", 900);
        ctx.restore();
      }
    }

    drawBanner(ctx) {
      if (!this.banner) return;
      const t = clamp(this.banner.life / this.banner.maxLife, 0, 1);
      const scale = 1 + (1 - t) * 0.22;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.7);
      ctx.translate(WORLD_W / 2, 118);
      ctx.scale(scale, scale);
      ctx.shadowColor = this.banner.color;
      ctx.shadowBlur = 24;
      drawText(ctx, this.banner.text, 0, 0, 34, this.banner.color, "center", 1000);
      ctx.globalAlpha *= 0.45;
      ctx.strokeStyle = this.banner.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-170, 26);
      ctx.lineTo(170, 26);
      ctx.stroke();
      ctx.restore();
    }

    drawObstacle(ctx, rect) {
      ctx.save();
      const g = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
      g.addColorStop(0, "rgba(13,23,48,0.98)");
      g.addColorStop(1, "rgba(25,13,42,0.98)");
      ctx.fillStyle = g;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = "rgba(54,245,255,0.55)";
      ctx.lineWidth = 1.5;
      ctx.shadowColor = COLORS.cyan;
      ctx.shadowBlur = 10;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
      ctx.restore();
    }

    drawShard(ctx, shard) {
      const bob = Math.sin(this.time * 5 + shard.phase) * 3;
      drawDiamond(ctx, shard.x, shard.y + bob, shard.r + 2, COLORS.yellow, 0.95);
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = COLORS.yellow;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(shard.x, shard.y + bob, shard.r + 8 + Math.sin(this.time * 4 + shard.phase) * 2, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    drawPortal(ctx) {
      const p = this.floor.portal;
      const open = p.open;
      const color = open ? COLORS.green : COLORS.dim;
      const pulse = 0.5 + Math.sin(this.time * (open ? 7 : 3)) * 0.5;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(p.x, p.y);
      ctx.rotate(this.time * (open ? 1.5 : 0.4));
      ctx.strokeStyle = color;
      ctx.lineWidth = open ? 5 : 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = open ? 28 : 8;
      ctx.globalAlpha = open ? 0.9 : 0.34;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(0, 0, p.r + i * 10 + pulse * 4, i * 0.9, TAU - i * 0.7);
        ctx.stroke();
      }
      if (open) {
        ctx.fillStyle = "rgba(121,255,156,0.22)";
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 0.9, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      if (open) {
        drawText(ctx, "EXIT", p.x, p.y + p.r + 28, 13, COLORS.green, "center", 900);
      }
    }
  }

  window.addEventListener("load", () => {
    const game = new Game();
    if (new URLSearchParams(window.location.search).get("debug") === "1") {
      window.__ONE_MORE_FLOOR_DEBUG__ = game;
    }
  });
})();
