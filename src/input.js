// Keyboard input tracker. We collect raw key state in a Set and translate
// it to per-ship input dicts on demand. Hyperspace and Fire are tracked as
// "pressed this frame" events rather than held state so the player can't
// accidentally chain-fire torpedoes by holding the key — but actually
// holding is fine here because the simulation enforces cooldowns. We
// intentionally also let "fire" be a held state.

const KEYMAP = {
  // Player 1 — left ship (default: needle)
  KeyA: ['p1', 'rotate_left'],
  KeyD: ['p1', 'rotate_right'],
  KeyW: ['p1', 'thrust'],
  KeyS: ['p1', 'fire'],
  KeyQ: ['p1', 'hyperspace'],

  // Player 2 — right ship (default: wedge)
  ArrowLeft: ['p2', 'rotate_left'],
  ArrowRight: ['p2', 'rotate_right'],
  ArrowUp: ['p2', 'thrust'],
  ArrowDown: ['p2', 'fire'],
  Slash: ['p2', 'hyperspace'],   // ? key on US layouts
};

function emptyInputs() {
  const blank = {
    thrust: false, rotate_left: false, rotate_right: false,
    fire: false, hyperspace: false,
  };
  return { p1: { ...blank }, p2: { ...blank } };
}

export function createInputTracker() {
  const pressed = new Set();
  // hyperspace is "edge-triggered": only true on the frame the key went down.
  const justPressed = new Set();

  const onKeyDown = (e) => {
    if (KEYMAP[e.code]) {
      e.preventDefault();
      if (!pressed.has(e.code)) justPressed.add(e.code);
      pressed.add(e.code);
    }
  };
  const onKeyUp = (e) => {
    if (KEYMAP[e.code]) {
      e.preventDefault();
      pressed.delete(e.code);
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    snapshot() {
      const out = emptyInputs();
      for (const code of pressed) {
        const m = KEYMAP[code];
        if (!m) continue;
        const [slot, field] = m;
        if (field === 'hyperspace') {
          // edge only
          out[slot][field] = justPressed.has(code);
        } else {
          out[slot][field] = true;
        }
      }
      justPressed.clear();
      return out;
    },
    clear() {
      pressed.clear();
      justPressed.clear();
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    },
  };
}
