"""AI pilot for the wedge (or needle, when a human takes the wedge).

The AI doesn't see across the IPC fence — it runs inside the same Python
process as the simulation, on a fresh snapshot every tick. It chooses one
of the standard input actions (rotate, thrust, fire, hyperspace) and the
world processes it identically to a human keypress.

Three difficulties:

    cadet       — slow reactions, sloppy aim, rarely uses hyperspace
    pilot       — competent; the default match opponent
    ace         — fast reactions, leads its shots, panic-hyperspaces

The AI plans against three concerns, in priority order:

    1. survive — don't fall into the star, dodge incoming torpedoes
    2. orient  — keep the enemy in the firing arc
    3. attack  — close enough? clear shot? fire.
"""

import math
import random

from game import (
    WORLD_W, WORLD_H,
    STAR_X, STAR_Y, STAR_RADIUS,
    SHIP_RADIUS, SHIP_MAX_SPEED, TORPEDO_SPEED, TORPEDO_LIFETIME,
    wrap_delta,
)


PROFILES = {
    "cadet": {
        "aim_jitter": 0.30,         # radians of noise on the target angle
        "fire_arc": 0.18,           # radians; tighter = less spammy fire
        "fire_range": 360.0,        # only fire when enemy is closer than this
        "reaction": 0.18,           # seconds between re-evaluations
        "danger_radius": 130.0,     # how close to star before fleeing
        "hyper_threshold": 0.08,    # roll vs panic each tick under threat
        "lead_factor": 0.4,         # how much to lead the target
    },
    "pilot": {
        "aim_jitter": 0.10,
        "fire_arc": 0.13,
        "fire_range": 520.0,
        "reaction": 0.09,
        "danger_radius": 160.0,
        "hyper_threshold": 0.20,
        "lead_factor": 0.85,
    },
    "ace": {
        "aim_jitter": 0.035,
        "fire_arc": 0.10,
        "fire_range": 700.0,
        "reaction": 0.05,
        "danger_radius": 175.0,
        "hyper_threshold": 0.35,
        "lead_factor": 1.0,
    },
}


def _angle_to(from_x, from_y, to_x, to_y):
    dx = wrap_delta(to_x - from_x, WORLD_W)
    dy = wrap_delta(to_y - from_y, WORLD_H)
    return math.atan2(dy, dx), math.hypot(dx, dy)


def _shortest_angle_diff(target, current):
    d = target - current
    while d > math.pi:
        d -= 2 * math.pi
    while d < -math.pi:
        d += 2 * math.pi
    return d


def _star_blocks_shot(shooter_x, shooter_y, target_x, target_y):
    """Crude line-of-sight test: is the star roughly between us?"""
    dx = wrap_delta(target_x - shooter_x, WORLD_W)
    dy = wrap_delta(target_y - shooter_y, WORLD_H)
    seg_len2 = dx * dx + dy * dy
    if seg_len2 < 1e-3:
        return False
    sx = wrap_delta(STAR_X - shooter_x, WORLD_W)
    sy = wrap_delta(STAR_Y - shooter_y, WORLD_H)
    t = max(0.0, min(1.0, (sx * dx + sy * dy) / seg_len2))
    cx = sx - t * dx
    cy = sy - t * dy
    return (cx * cx + cy * cy) ** 0.5 < STAR_RADIUS + 8.0


class Pilot:
    """Stateful AI controller for a single ship."""

    def __init__(self, ship_id, difficulty="pilot"):
        self.ship_id = ship_id
        self.difficulty = difficulty
        self.profile = PROFILES.get(difficulty, PROFILES["pilot"])
        self._last_decision_at = -1.0
        self._intent = {
            "thrust": False, "rotate_left": False, "rotate_right": False,
            "fire": False, "hyperspace": False,
        }

    def set_difficulty(self, difficulty):
        self.difficulty = difficulty
        self.profile = PROFILES.get(difficulty, PROFILES["pilot"])
        self._last_decision_at = -1.0

    def decide(self, world):
        """Return the input dict for this ship for the current tick."""
        me = world.ships.get(self.ship_id)
        if me is None or not me.alive:
            return {"thrust": False, "rotate_left": False, "rotate_right": False,
                    "fire": False, "hyperspace": False}

        # Throttle deeper re-evaluation to reaction time, but always
        # service rotation/thrust based on current intent.
        if world.elapsed - self._last_decision_at >= self.profile["reaction"]:
            self._intent = self._plan(world, me)
            self._last_decision_at = world.elapsed

        intent = dict(self._intent)

        # Continuous correction: re-evaluate rotation against the live
        # target every tick so the ship tracks smoothly.
        target_angle = self._intent.get("_target_angle")
        if target_angle is not None:
            diff = _shortest_angle_diff(target_angle, me.heading)
            tol = 0.04
            if diff > tol:
                intent["rotate_right"] = True
                intent["rotate_left"] = False
            elif diff < -tol:
                intent["rotate_left"] = True
                intent["rotate_right"] = False
            else:
                intent["rotate_left"] = False
                intent["rotate_right"] = False

            # Fire if cleanly inside the firing arc and within range.
            enemy = self._enemy(world)
            if enemy is not None and enemy.alive:
                _, range_to_enemy = _angle_to(me.x, me.y, enemy.x, enemy.y)
                if (abs(diff) < self.profile["fire_arc"]
                        and range_to_enemy < self.profile["fire_range"]
                        and not _star_blocks_shot(me.x, me.y, enemy.x, enemy.y)
                        and me.torpedoes > 0
                        and me.cooldown <= 0):
                    intent["fire"] = True

        return {k: v for k, v in intent.items() if not k.startswith("_")}

    # --- Planner ---

    def _enemy(self, world):
        for s in world.ships.values():
            if s.id != self.ship_id:
                return s
        return None

    def _plan(self, world, me):
        enemy = self._enemy(world)
        prof = self.profile

        # 1. Avoid the star.
        sa, sr = _angle_to(me.x, me.y, STAR_X, STAR_Y)
        if sr < prof["danger_radius"]:
            # Aim away from the star and burn.
            target_angle = sa + math.pi
            return {
                "thrust": True,
                "rotate_left": False, "rotate_right": False,
                "fire": False, "hyperspace": False,
                "_target_angle": target_angle,
            }

        if enemy is None or not enemy.alive:
            # Hold a slow drift if there's no target.
            return {
                "thrust": False,
                "rotate_left": False, "rotate_right": False,
                "fire": False, "hyperspace": False,
                "_target_angle": me.heading,
            }

        # 2. Aim at where the enemy will be.
        # Project enemy forward by (distance / torpedo_speed) seconds.
        _, dist = _angle_to(me.x, me.y, enemy.x, enemy.y)
        lead_t = (dist / TORPEDO_SPEED) * prof["lead_factor"]
        # Clamp lead so we don't aim past the enemy when they're stationary.
        lead_t = min(lead_t, TORPEDO_LIFETIME * 0.9)
        px = enemy.x + enemy.vx * lead_t
        py = enemy.y + enemy.vy * lead_t
        target_angle, _ = _angle_to(me.x, me.y, px, py)
        target_angle += random.uniform(-prof["aim_jitter"], prof["aim_jitter"])

        # 3. Thrust decision.
        # If we're far and moving slowly, close the gap.
        sp = (me.vx * me.vx + me.vy * me.vy) ** 0.5
        far = dist > 360.0
        slow = sp < SHIP_MAX_SPEED * 0.45
        want_thrust = far and slow and me.fuel > 5.0
        # Cap thrust to not waste fuel if facing very wrong direction.
        diff = _shortest_angle_diff(target_angle, me.heading)
        if abs(diff) > 0.9:
            want_thrust = False

        # 4. Panic hyperspace?
        hyper = False
        if me.hyper_cooldown <= 0 and self._under_threat(world, me):
            hyper = random.random() < prof["hyper_threshold"]

        return {
            "thrust": want_thrust,
            "rotate_left": False, "rotate_right": False,
            "fire": False,
            "hyperspace": hyper,
            "_target_angle": target_angle,
        }

    def _under_threat(self, world, me):
        # Any torpedo from the enemy heading roughly at us within ~0.6s?
        for t in world.torpedoes:
            if t.owner == me.id:
                continue
            dx = wrap_delta(me.x - t.x, WORLD_W)
            dy = wrap_delta(me.y - t.y, WORLD_H)
            r = math.hypot(dx, dy)
            if r < 14.0:
                return True
            # Closing speed along the line from torpedo to us.
            if r > 0:
                ux, uy = dx / r, dy / r
                closing = t.vx * ux + t.vy * uy
                if closing > 0 and r / max(closing, 1.0) < 0.6:
                    return True
        return False
