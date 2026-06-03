"""Long-running stdio JSON-RPC server spawned by Electron main.

Each line on stdin is a JSON-RPC request; each line on stdout is a response.
This mirrors the OXO server pattern, but the game is real-time so the
primary method is `tick(dt, inputs)` called from the renderer's
requestAnimationFrame loop.

Methods:
    new_game(mode, ai_difficulty, ai_ship,
             needle_difficulty, wedge_difficulty)         -> state
        mode: "vs_ai" | "two_player" | "cpu_vs_cpu"
        ai_difficulty: "cadet" | "pilot" | "ace"  (when mode == vs_ai)
        ai_ship: "needle" | "wedge"  (which ship the AI flies in vs_ai)
        needle_difficulty / wedge_difficulty: per-ship difficulty
            (when mode == cpu_vs_cpu; defaults to ai_difficulty)
    tick(dt, inputs)                                      -> state
        dt: float seconds since last tick
        inputs: {ship_id: {thrust, rotate_left, rotate_right, fire, hyperspace}}
    state()                                               -> state
    reset_score()                                         -> state
"""

import json
import sys
import traceback

from game import World
from ai import Pilot

VALID_MODES = ("vs_ai", "two_player", "cpu_vs_cpu")


class Session:
    def __init__(self):
        self.world = World()
        self.mode = "vs_ai"
        self.ai_ship = "wedge"
        self.ai_difficulty = "pilot"
        self.needle_difficulty = "pilot"
        self.wedge_difficulty = "pilot"
        self.pilots = {self.ai_ship: Pilot(self.ai_ship, self.ai_difficulty)}

    def new_game(self, mode="vs_ai", ai_difficulty="pilot", ai_ship="wedge",
                 needle_difficulty=None, wedge_difficulty=None):
        if mode not in VALID_MODES:
            raise ValueError(f"unknown mode {mode!r}")
        if ai_ship not in ("needle", "wedge"):
            raise ValueError(f"ai_ship must be needle or wedge, got {ai_ship!r}")
        self.mode = mode
        self.ai_ship = ai_ship
        self.ai_difficulty = ai_difficulty
        self.needle_difficulty = needle_difficulty or ai_difficulty
        self.wedge_difficulty = wedge_difficulty or ai_difficulty
        self.pilots = self._build_pilots()
        self.world = World()
        return self.state()

    def _build_pilots(self):
        if self.mode == "vs_ai":
            return {self.ai_ship: Pilot(self.ai_ship, self.ai_difficulty)}
        if self.mode == "cpu_vs_cpu":
            return {
                "needle": Pilot("needle", self.needle_difficulty),
                "wedge": Pilot("wedge", self.wedge_difficulty),
            }
        return {}

    def tick(self, dt, inputs=None):
        merged = dict(inputs or {})
        for ship_id, pilot in self.pilots.items():
            merged[ship_id] = pilot.decide(self.world)
        self.world.step(float(dt), merged)
        return self.state()

    def reset_score(self):
        self.world.reset_match()
        return self.state()

    def state(self):
        snap = self.world.snapshot()
        snap["mode"] = self.mode
        snap["ai_ship"] = self.ai_ship if self.mode == "vs_ai" else None
        snap["ai_difficulty"] = self.ai_difficulty
        snap["needle_difficulty"] = (
            self.needle_difficulty if self.mode == "cpu_vs_cpu" else None
        )
        snap["wedge_difficulty"] = (
            self.wedge_difficulty if self.mode == "cpu_vs_cpu" else None
        )
        return snap


def main():
    session = Session()
    methods = {
        "new_game": session.new_game,
        "tick": session.tick,
        "state": session.state,
        "reset_score": session.reset_score,
    }
    out = sys.stdout
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            method = req.get("method")
            params = req.get("params") or {}
            fn = methods.get(method)
            if fn is None:
                raise ValueError(f"unknown method {method!r}")
            result = fn(**params) if isinstance(params, dict) else fn(*params)
            response = {"jsonrpc": "2.0", "id": req.get("id"), "result": result}
        except Exception as exc:
            response = {
                "jsonrpc": "2.0",
                "id": req.get("id") if isinstance(req, dict) else None,
                "error": {"message": str(exc), "trace": traceback.format_exc()},
            }
        out.write(json.dumps(response) + "\n")
        out.flush()


if __name__ == "__main__":
    main()
