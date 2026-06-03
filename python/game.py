"""Game state and physics for Spacewar!.

The world is a square that wraps at the edges, with a heavy star at the
center pulling on both ships with inverse-square gravity. Each ship has
position, velocity, heading, fuel, and a torpedo magazine. Torpedoes
travel in straight lines from the ship's nose (offset by the ship's own
velocity at launch) and live for a short, fixed lifetime.

Coordinates: x grows right, y grows down, angles in radians measured
clockwise from the +x axis (so heading 0 points right; pi/2 points down).
This matches the screen convention used by the renderer.
"""

import math
import random
from dataclasses import dataclass, field
from typing import Dict, List, Optional

# --- World ------------------------------------------------------------

WORLD_W = 1000.0
WORLD_H = 1000.0

# --- Star -------------------------------------------------------------

STAR_X = WORLD_W / 2
STAR_Y = WORLD_H / 2
STAR_RADIUS = 22.0
# Gravitational parameter (mu = G*M). Tuned so that orbits feel weighty
# without being instantly fatal at moderate range.
STAR_MU = 80_000.0
# Below this radius gravity saturates so the well doesn't go singular at r=0.
STAR_MIN_R = 12.0

# --- Ship -------------------------------------------------------------

SHIP_RADIUS = 14.0
SHIP_MAX_SPEED = 280.0
SHIP_THRUST = 200.0          # units / s^2
SHIP_ROT_SPEED = 3.4         # radians / s
SHIP_FUEL_MAX = 100.0
SHIP_THRUST_FUEL = 14.0      # fuel / s while thrusting
SHIP_DRAG = 0.0              # space has no drag; left here for reference

# --- Torpedoes --------------------------------------------------------

TORPEDO_SPEED = 420.0
TORPEDO_LIFETIME = 1.5
TORPEDO_RADIUS = 3.5
TORPEDO_COOLDOWN = 0.32
TORPEDO_CAPACITY = 12

# --- Hyperspace --------------------------------------------------------

HYPER_MALFUNCTION_CHANCE = 0.12
HYPER_COOLDOWN = 4.0
HYPER_CHARGE_TIME = 0.25

# --- Match -------------------------------------------------------------

RESPAWN_DELAY = 1.6
MATCH_TARGET_KILLS = 5

# --- Input schema -----------------------------------------------------

EMPTY_INPUT = {
    "thrust": False,
    "rotate_left": False,
    "rotate_right": False,
    "fire": False,
    "hyperspace": False,
}


def _norm_input(d):
    if not isinstance(d, dict):
        return dict(EMPTY_INPUT)
    out = dict(EMPTY_INPUT)
    for k in EMPTY_INPUT:
        out[k] = bool(d.get(k, False))
    return out


@dataclass
class Torpedo:
    x: float
    y: float
    vx: float
    vy: float
    life: float            # seconds remaining
    owner: str             # ship id that fired it


@dataclass
class Ship:
    id: str                # "needle" or "wedge"
    x: float
    y: float
    vx: float = 0.0
    vy: float = 0.0
    heading: float = 0.0   # radians
    fuel: float = SHIP_FUEL_MAX
    torpedoes: int = TORPEDO_CAPACITY
    cooldown: float = 0.0
    hyper_cooldown: float = 0.0
    alive: bool = True
    respawn_in: float = 0.0
    last_thrust: bool = False
    last_fire: bool = False


@dataclass
class Match:
    score: Dict[str, int] = field(default_factory=lambda: {"needle": 0, "wedge": 0})
    target: int = MATCH_TARGET_KILLS
    winner: Optional[str] = None  # set when one side reaches target


# --- Helpers ----------------------------------------------------------

def wrap_x(x):
    if x < 0:
        return x + WORLD_W
    if x >= WORLD_W:
        return x - WORLD_W
    return x


def wrap_y(y):
    if y < 0:
        return y + WORLD_H
    if y >= WORLD_H:
        return y - WORLD_H
    return y


def wrap_delta(d, span):
    """Shortest signed delta on a wrapped axis of length `span`."""
    half = span / 2
    if d > half:
        return d - span
    if d < -half:
        return d + span
    return d


def safe_random_position(min_r_from_star=180.0, away_from=None, away_min=240.0):
    """Random world position outside the star's gravity well and (optionally)
    far from the other ship."""
    for _ in range(60):
        x = random.uniform(40.0, WORLD_W - 40.0)
        y = random.uniform(40.0, WORLD_H - 40.0)
        dx = wrap_delta(x - STAR_X, WORLD_W)
        dy = wrap_delta(y - STAR_Y, WORLD_H)
        if math.hypot(dx, dy) < min_r_from_star:
            continue
        if away_from is not None:
            ax, ay = away_from
            adx = wrap_delta(x - ax, WORLD_W)
            ady = wrap_delta(y - ay, WORLD_H)
            if math.hypot(adx, ady) < away_min:
                continue
        return x, y
    return 80.0, 80.0  # fallback


# --- World ------------------------------------------------------------

class World:
    def __init__(self):
        self.ships: Dict[str, Ship] = {}
        self.torpedoes: List[Torpedo] = []
        self.explosions: List[Dict] = []   # ephemeral visual events
        self.match = Match()
        self.tick_count = 0
        self.elapsed = 0.0
        self.reset_round(initial=True)

    # --- Round / match management ---

    def reset_round(self, initial=False):
        self.torpedoes = []
        self.explosions = []
        n_x, n_y = 220.0, 220.0
        w_x, w_y = WORLD_W - 220.0, WORLD_H - 220.0
        needle = Ship(
            id="needle",
            x=n_x, y=n_y,
            heading=math.atan2(STAR_Y - n_y, STAR_X - n_x) + math.pi / 2,
            vx=70.0, vy=-30.0,
        )
        wedge = Ship(
            id="wedge",
            x=w_x, y=w_y,
            heading=math.atan2(STAR_Y - w_y, STAR_X - w_x) + math.pi / 2,
            vx=-70.0, vy=30.0,
        )
        self.ships = {"needle": needle, "wedge": wedge}
        if initial:
            self.match = Match()

    def reset_match(self):
        self.match = Match()
        self.reset_round()

    # --- Step ---

    def step(self, dt, inputs):
        """Advance the world by dt seconds with the given per-ship inputs."""
        if self.match.winner is not None:
            # Match is over — freeze world but keep the snapshot fresh.
            self.elapsed += dt
            return

        dt = max(0.0, min(dt, 1.0 / 20.0))  # clamp to avoid huge jumps
        self.tick_count += 1
        self.elapsed += dt

        # 1. Apply controls + gravity to each ship.
        for ship in self.ships.values():
            self._step_ship(ship, _norm_input(inputs.get(ship.id)), dt)

        # 2. Step torpedoes.
        live = []
        for t in self.torpedoes:
            t.life -= dt
            if t.life <= 0:
                continue
            # Torpedoes are unaffected by gravity in the original — they
            # were rigid sprites. We do the same: pure ballistic.
            t.x = wrap_x(t.x + t.vx * dt)
            t.y = wrap_y(t.y + t.vy * dt)
            # Torpedo eaten by the star?
            sdx = wrap_delta(t.x - STAR_X, WORLD_W)
            sdy = wrap_delta(t.y - STAR_Y, WORLD_H)
            if math.hypot(sdx, sdy) < STAR_RADIUS + TORPEDO_RADIUS:
                continue
            live.append(t)
        self.torpedoes = live

        # 3. Collisions.
        self._handle_collisions()

        # 4. Decay ephemeral effects.
        kept = []
        for ex in self.explosions:
            ex["life"] -= dt
            if ex["life"] > 0:
                kept.append(ex)
        self.explosions = kept

    def _step_ship(self, ship, inp, dt):
        # Tick down cooldowns regardless of alive state so the next round
        # starts clean.
        ship.cooldown = max(0.0, ship.cooldown - dt)
        ship.hyper_cooldown = max(0.0, ship.hyper_cooldown - dt)

        if not ship.alive:
            ship.respawn_in -= dt
            if ship.respawn_in <= 0:
                self._respawn(ship)
            ship.last_thrust = False
            ship.last_fire = False
            return

        # Rotation.
        if inp["rotate_left"]:
            ship.heading -= SHIP_ROT_SPEED * dt
        if inp["rotate_right"]:
            ship.heading += SHIP_ROT_SPEED * dt
        # Normalize heading to [-pi, pi).
        ship.heading = (ship.heading + math.pi) % (2 * math.pi) - math.pi

        # Thrust.
        thrusting = inp["thrust"] and ship.fuel > 0.0
        if thrusting:
            ax = math.cos(ship.heading) * SHIP_THRUST
            ay = math.sin(ship.heading) * SHIP_THRUST
            ship.vx += ax * dt
            ship.vy += ay * dt
            ship.fuel = max(0.0, ship.fuel - SHIP_THRUST_FUEL * dt)
        ship.last_thrust = thrusting

        # Gravity from the star.
        dx = wrap_delta(STAR_X - ship.x, WORLD_W)
        dy = wrap_delta(STAR_Y - ship.y, WORLD_H)
        r2 = dx * dx + dy * dy
        r = math.sqrt(r2) if r2 > 0 else 0.001
        soft_r = max(r, STAR_MIN_R)
        a = STAR_MU / (soft_r * soft_r)
        ship.vx += (dx / r) * a * dt
        ship.vy += (dy / r) * a * dt

        # Cap speed.
        sp = math.hypot(ship.vx, ship.vy)
        if sp > SHIP_MAX_SPEED:
            ship.vx *= SHIP_MAX_SPEED / sp
            ship.vy *= SHIP_MAX_SPEED / sp

        # Integrate position.
        ship.x = wrap_x(ship.x + ship.vx * dt)
        ship.y = wrap_y(ship.y + ship.vy * dt)

        # Fire torpedo.
        if inp["fire"] and ship.cooldown <= 0 and ship.torpedoes > 0:
            self._fire(ship)
            ship.last_fire = True
        else:
            ship.last_fire = False

        # Hyperspace.
        if inp["hyperspace"] and ship.hyper_cooldown <= 0:
            self._hyperspace(ship)

    def _fire(self, ship):
        nose_x = ship.x + math.cos(ship.heading) * (SHIP_RADIUS + 2.0)
        nose_y = ship.y + math.sin(ship.heading) * (SHIP_RADIUS + 2.0)
        tvx = ship.vx + math.cos(ship.heading) * TORPEDO_SPEED
        tvy = ship.vy + math.sin(ship.heading) * TORPEDO_SPEED
        self.torpedoes.append(Torpedo(
            x=wrap_x(nose_x), y=wrap_y(nose_y),
            vx=tvx, vy=tvy,
            life=TORPEDO_LIFETIME,
            owner=ship.id,
        ))
        ship.cooldown = TORPEDO_COOLDOWN
        ship.torpedoes -= 1

    def _hyperspace(self, ship):
        # In the original, hyperspace had a real chance of vaporizing the
        # ship. We honor that.
        ship.hyper_cooldown = HYPER_COOLDOWN
        if random.random() < HYPER_MALFUNCTION_CHANCE:
            self._kill_ship(ship, killer=None, cause="hyper_malfunction")
            return
        other = self.ships.get("wedge" if ship.id == "needle" else "needle")
        away = (other.x, other.y) if other else None
        nx, ny = safe_random_position(min_r_from_star=160.0, away_from=away, away_min=180.0)
        ship.x, ship.y = nx, ny
        ship.vx = ship.vy = 0.0
        self.explosions.append({
            "x": nx, "y": ny, "life": 0.25, "max_life": 0.25, "kind": "hyper",
        })

    def _respawn(self, ship):
        other = self.ships.get("wedge" if ship.id == "needle" else "needle")
        away = (other.x, other.y) if other else None
        nx, ny = safe_random_position(away_from=away)
        ship.x, ship.y = nx, ny
        # Heading: tangent to the line from star, so a fresh ship is moving
        # across the well rather than into it.
        dx = wrap_delta(STAR_X - nx, WORLD_W)
        dy = wrap_delta(STAR_Y - ny, WORLD_H)
        ship.heading = math.atan2(dy, dx) + math.pi / 2
        ship.vx = ship.vy = 0.0
        ship.fuel = SHIP_FUEL_MAX
        ship.torpedoes = TORPEDO_CAPACITY
        ship.cooldown = 0.0
        ship.hyper_cooldown = 0.0
        ship.alive = True
        ship.respawn_in = 0.0

    def _handle_collisions(self):
        # Ship vs star.
        for ship in self.ships.values():
            if not ship.alive:
                continue
            sdx = wrap_delta(ship.x - STAR_X, WORLD_W)
            sdy = wrap_delta(ship.y - STAR_Y, WORLD_H)
            if math.hypot(sdx, sdy) < STAR_RADIUS + SHIP_RADIUS * 0.7:
                self._kill_ship(ship, killer=None, cause="star")

        # Torpedo vs ship.
        remaining = []
        for t in self.torpedoes:
            hit = False
            for ship in self.ships.values():
                if not ship.alive:
                    continue
                if t.owner == ship.id:
                    # Allow grace period so a fresh torpedo doesn't kill its
                    # own ship: only count own-ship collision after 0.15s.
                    if TORPEDO_LIFETIME - t.life < 0.15:
                        continue
                dx = wrap_delta(t.x - ship.x, WORLD_W)
                dy = wrap_delta(t.y - ship.y, WORLD_H)
                if math.hypot(dx, dy) < SHIP_RADIUS + TORPEDO_RADIUS:
                    self._kill_ship(ship, killer=t.owner, cause="torpedo")
                    hit = True
                    break
            if not hit:
                remaining.append(t)
        self.torpedoes = remaining

        # Ship vs ship.
        ids = list(self.ships.keys())
        if len(ids) == 2:
            a = self.ships[ids[0]]
            b = self.ships[ids[1]]
            if a.alive and b.alive:
                dx = wrap_delta(a.x - b.x, WORLD_W)
                dy = wrap_delta(a.y - b.y, WORLD_H)
                if math.hypot(dx, dy) < SHIP_RADIUS * 1.8:
                    self._kill_ship(a, killer=b.id, cause="ram")
                    self._kill_ship(b, killer=a.id, cause="ram")

    def _kill_ship(self, ship, killer, cause):
        if not ship.alive:
            return
        ship.alive = False
        ship.respawn_in = RESPAWN_DELAY
        self.explosions.append({
            "x": ship.x, "y": ship.y, "life": 0.7, "max_life": 0.7, "kind": "ship",
        })
        # Award a point if killed by the other ship's torpedo or ram.
        if killer and killer != ship.id and self.match.winner is None:
            self.match.score[killer] = self.match.score.get(killer, 0) + 1
            if self.match.score[killer] >= self.match.target:
                self.match.winner = killer

    # --- Snapshot ---

    def snapshot(self):
        return {
            "world": {"w": WORLD_W, "h": WORLD_H},
            "star": {"x": STAR_X, "y": STAR_Y, "r": STAR_RADIUS},
            "ships": [
                {
                    "id": s.id,
                    "x": s.x, "y": s.y,
                    "vx": s.vx, "vy": s.vy,
                    "heading": s.heading,
                    "fuel": s.fuel, "fuel_max": SHIP_FUEL_MAX,
                    "torpedoes": s.torpedoes, "torpedo_max": TORPEDO_CAPACITY,
                    "cooldown": s.cooldown,
                    "hyper_cooldown": s.hyper_cooldown,
                    "alive": s.alive,
                    "respawn_in": s.respawn_in,
                    "thrusting": s.last_thrust,
                    "firing": s.last_fire,
                }
                for s in self.ships.values()
            ],
            "torpedoes": [
                {"x": t.x, "y": t.y, "vx": t.vx, "vy": t.vy,
                 "life": t.life, "owner": t.owner}
                for t in self.torpedoes
            ],
            "explosions": [dict(e) for e in self.explosions],
            "match": {
                "score": dict(self.match.score),
                "target": self.match.target,
                "winner": self.match.winner,
            },
            "elapsed": self.elapsed,
        }
