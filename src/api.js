// Bridge to the Python backend via Electron's preload. When previewed in
// a plain browser (`npm run dev:vite` without Electron), `window.spacewar`
// is undefined, so we fall back to a pure-JS simulation that mirrors the
// Python game closely enough to keep the UI inspectable. It is NOT the
// real game logic — the AI is dumber and the constants may drift.

const bridge = typeof window !== 'undefined' ? window.spacewar : undefined;

if (!bridge) {
  console.warn('[spacewar] Electron bridge not present — using browser stub');
}

const stub = createBrowserStub();

export const rpc = {
  newGame: (opts) => (bridge ? bridge.newGame(opts) : stub.newGame(opts)),
  tick: (params) => (bridge ? bridge.tick(params) : stub.tick(params)),
  state: () => (bridge ? bridge.state() : stub.state()),
  resetScore: () => (bridge ? bridge.resetScore() : stub.resetScore()),
};

// --- Browser stub -----------------------------------------------------

function createBrowserStub() {
  const W = 1000, H = 1000;
  const STAR = { x: 500, y: 500, r: 22 };
  const STAR_MU = 80000;
  const STAR_MIN_R = 12;
  const SHIP_R = 14;
  const SHIP_MAX = 280;
  const SHIP_THRUST = 200;
  const SHIP_ROT = 3.4;
  const FUEL_MAX = 100;
  const FUEL_RATE = 14;
  const TORP_SPEED = 420;
  const TORP_LIFE = 1.5;
  const TORP_R = 3.5;
  const TORP_COOLDOWN = 0.32;
  const TORP_CAP = 12;
  const HYPER_FAIL = 0.12;
  const HYPER_COOLDOWN = 4.0;
  const RESPAWN = 1.6;

  const wrap = (v, span) => (v < 0 ? v + span : v >= span ? v - span : v);
  const wrapD = (d, span) => {
    const h = span / 2;
    return d > h ? d - span : d < -h ? d + span : d;
  };

  let state = null;

  function freshShip(id, x, y, vx, vy, heading) {
    return {
      id, x, y, vx, vy, heading,
      fuel: FUEL_MAX, fuel_max: FUEL_MAX,
      torpedoes: TORP_CAP, torpedo_max: TORP_CAP,
      cooldown: 0, hyper_cooldown: 0,
      alive: true, respawn_in: 0,
      thrusting: false, firing: false,
    };
  }

  function fresh() {
    return {
      world: { w: W, h: H },
      star: STAR,
      ships: [
        freshShip('needle', 220, 220, 70, -30, Math.atan2(STAR.y - 220, STAR.x - 220) + Math.PI / 2),
        freshShip('wedge', W - 220, H - 220, -70, 30, Math.atan2(STAR.y - (H - 220), STAR.x - (W - 220)) + Math.PI / 2),
      ],
      torpedoes: [],
      explosions: [],
      match: { score: { needle: 0, wedge: 0 }, target: 5, winner: null },
      elapsed: 0,
      mode: 'two_player',
      ai_ship: null,
      ai_difficulty: 'pilot',
    };
  }

  function stepShip(s, inp, dt) {
    s.cooldown = Math.max(0, s.cooldown - dt);
    s.hyper_cooldown = Math.max(0, s.hyper_cooldown - dt);
    if (!s.alive) {
      s.respawn_in -= dt;
      if (s.respawn_in <= 0) {
        s.x = 80 + Math.random() * (W - 160);
        s.y = 80 + Math.random() * (H - 160);
        s.vx = s.vy = 0;
        s.fuel = FUEL_MAX;
        s.torpedoes = TORP_CAP;
        s.alive = true;
      }
      s.thrusting = false;
      s.firing = false;
      return;
    }
    if (inp.rotate_left) s.heading -= SHIP_ROT * dt;
    if (inp.rotate_right) s.heading += SHIP_ROT * dt;
    const thrust = inp.thrust && s.fuel > 0;
    if (thrust) {
      s.vx += Math.cos(s.heading) * SHIP_THRUST * dt;
      s.vy += Math.sin(s.heading) * SHIP_THRUST * dt;
      s.fuel = Math.max(0, s.fuel - FUEL_RATE * dt);
    }
    s.thrusting = thrust;
    const dx = wrapD(STAR.x - s.x, W);
    const dy = wrapD(STAR.y - s.y, H);
    const r = Math.hypot(dx, dy) || 0.001;
    const sr = Math.max(r, STAR_MIN_R);
    const a = STAR_MU / (sr * sr);
    s.vx += (dx / r) * a * dt;
    s.vy += (dy / r) * a * dt;
    const sp = Math.hypot(s.vx, s.vy);
    if (sp > SHIP_MAX) { s.vx *= SHIP_MAX / sp; s.vy *= SHIP_MAX / sp; }
    s.x = wrap(s.x + s.vx * dt, W);
    s.y = wrap(s.y + s.vy * dt, H);
    if (inp.fire && s.cooldown <= 0 && s.torpedoes > 0) {
      state.torpedoes.push({
        x: wrap(s.x + Math.cos(s.heading) * (SHIP_R + 2), W),
        y: wrap(s.y + Math.sin(s.heading) * (SHIP_R + 2), H),
        vx: s.vx + Math.cos(s.heading) * TORP_SPEED,
        vy: s.vy + Math.sin(s.heading) * TORP_SPEED,
        life: TORP_LIFE, owner: s.id,
      });
      s.cooldown = TORP_COOLDOWN;
      s.torpedoes--;
      s.firing = true;
    } else { s.firing = false; }
    if (inp.hyperspace && s.hyper_cooldown <= 0) {
      s.hyper_cooldown = HYPER_COOLDOWN;
      if (Math.random() < HYPER_FAIL) {
        kill(s, null);
      } else {
        s.x = 80 + Math.random() * (W - 160);
        s.y = 80 + Math.random() * (H - 160);
        s.vx = s.vy = 0;
      }
    }
  }

  function kill(s, killer) {
    if (!s.alive) return;
    s.alive = false;
    s.respawn_in = RESPAWN;
    state.explosions.push({ x: s.x, y: s.y, life: 0.7, max_life: 0.7, kind: 'ship' });
    if (killer && killer !== s.id && state.match.winner === null) {
      state.match.score[killer] = (state.match.score[killer] || 0) + 1;
      if (state.match.score[killer] >= state.match.target) state.match.winner = killer;
    }
  }

  return {
    async newGame(opts = {}) {
      state = fresh();
      state.mode = opts.mode || 'two_player';
      state.ai_ship = state.mode === 'vs_ai' ? (opts.ai_ship || 'wedge') : null;
      state.ai_difficulty = opts.ai_difficulty || 'pilot';
      return JSON.parse(JSON.stringify(state));
    },
    async tick({ dt, inputs } = {}) {
      if (!state) state = fresh();
      dt = Math.max(0, Math.min(dt ?? 0.016, 0.05));
      const inp = inputs || {};
      for (const s of state.ships) {
        stepShip(s, inp[s.id] || {}, dt);
      }
      const live = [];
      for (const t of state.torpedoes) {
        t.life -= dt;
        if (t.life <= 0) continue;
        t.x = wrap(t.x + t.vx * dt, W);
        t.y = wrap(t.y + t.vy * dt, H);
        const sdx = wrapD(t.x - STAR.x, W), sdy = wrapD(t.y - STAR.y, H);
        if (Math.hypot(sdx, sdy) < STAR.r + TORP_R) continue;
        live.push(t);
      }
      state.torpedoes = live;
      // collisions
      for (const s of state.ships) {
        if (!s.alive) continue;
        const sdx = wrapD(s.x - STAR.x, W), sdy = wrapD(s.y - STAR.y, H);
        if (Math.hypot(sdx, sdy) < STAR.r + SHIP_R * 0.7) kill(s, null);
      }
      const remaining = [];
      for (const t of state.torpedoes) {
        let hit = false;
        for (const s of state.ships) {
          if (!s.alive) continue;
          if (t.owner === s.id && TORP_LIFE - t.life < 0.15) continue;
          const dx = wrapD(t.x - s.x, W), dy = wrapD(t.y - s.y, H);
          if (Math.hypot(dx, dy) < SHIP_R + TORP_R) { kill(s, t.owner); hit = true; break; }
        }
        if (!hit) remaining.push(t);
      }
      state.torpedoes = remaining;
      state.explosions = state.explosions
        .map((e) => ({ ...e, life: e.life - dt }))
        .filter((e) => e.life > 0);
      state.elapsed += dt;
      return JSON.parse(JSON.stringify(state));
    },
    async state() {
      if (!state) state = fresh();
      return JSON.parse(JSON.stringify(state));
    },
    async resetScore() {
      if (!state) state = fresh();
      state.match = { score: { needle: 0, wedge: 0 }, target: 5, winner: null };
      return JSON.parse(JSON.stringify(state));
    },
  };
}
