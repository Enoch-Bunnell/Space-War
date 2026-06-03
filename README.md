# Spacewar!

A stylized modern take on **Spacewar!**, the 1962 game by Steve Russell and a small group of MIT hackers — widely cited as the first widely-played video game and the spiritual ancestor of every space shooter that followed. The original ran on a one-off DEC PDP-1 in Cambridge, drawing the two ships, a heavy central star, and the torpedoes on a Type 30 vector CRT.

This isn't an emulation. The 1024×1024 dot display, the hand-tuned assembly code, and the panel of rocker switches are replaced with a tight modern simulation rendered on HTML canvas. The two ship silhouettes — *the needle* and *the wedge* — are kept because they're the lasting visual idea the game gave the world.

## Design

- **Modern, not retro.** Deep neutral space with a soft starfield and a warm glowing star at the center. Hulls are stroked in cool blue (needle) and warm orange (wedge); torpedoes glow in the firing ship's color.
- **Honest physics.** Inverse-square gravity from the star pulls on both ships. Torpedoes are ballistic. The world wraps. Hyperspace has a real chance of vaporizing you, just like the original.
- **Honest AI.** The opponent is a Python program flying the wedge (or the needle) with the same five inputs as a human. Three difficulties: *Cadet*, *Pilot*, *Ace*.
- **No CRT effects.** No scanlines, no green phosphor. Contemporary product design instead of a costume of its history.

## Stack

- **Electron** — desktop shell
- **React + Vite** — renderer
- **HTML canvas** — the actual game view, drawn at 60fps
- **Python (stdlib only)** — physics, world state, and AI pilot, run as a long-running subprocess
- **stdio JSON-RPC** — bridge between Electron's main process and Python; no localhost ports, no network surface

```
space_war/
├── electron/      # main.cjs spawns Python; preload.cjs exposes window.spacewar
├── python/        # game.py (physics), ai.py (pilot), spacewar_server.py (the JSON-RPC loop)
└── src/           # React app — App.jsx, components/, styles.css; canvas in Renderer.jsx
```

## Modes

- **P1 vs P2** — local two-player. WASD vs arrow keys, one keyboard.
- **vs EDSAC** — single player against an AI pilot at *Cadet*, *Pilot*, or *Ace*. Choose whether the AI flies the needle or the wedge.
- **EDSAC vs EDSAC** — sit back and watch two AI pilots fight. Each ship gets its own difficulty, so you can pit a *Cadet* against an *Ace* and see how the math shakes out.

## Controls

| Action      | Player 1 | Player 2 (two-player) |
| ----------- | -------- | --------------------- |
| Thrust      | W        | ↑                     |
| Rotate left | A        | ←                     |
| Rotate right| D        | →                     |
| Fire        | S        | ↓                     |
| Hyperspace  | Q        | /                     |
| Pause       | Esc      | Esc                   |

When playing vs. EDSAC you can pick which ship the AI flies (the unused P2 keys are simply inert). In EDSAC-vs-EDSAC the keyboard is ignored entirely.

## Run

```bash
npm install
npm run dev
```

`npm run dev` launches Vite on an open port and then Electron once Vite is up. Electron spawns the Python subprocess automatically — make sure `py` (Windows) or `python3` (macOS/Linux) is on your PATH. The Python side has zero pip dependencies; it uses only the standard library.

For a production build:

```bash
npm start
```

## About the original

- **Lead:** Steve Russell, with Martin Graetz, Wayne Wiitanen, Dan Edwards, Peter Samson, Alan Kotok
- **Year:** 1962
- **Machine:** DEC PDP-1, MIT Kluge Room
- **Display:** Type 30 vector CRT, 1024×1024
- **Input:** rocker switches (later: a pair of custom control boxes by Kotok and Saunders — the first true game controllers)
- **Heritage:** the first widely distributed video game; bundled with every PDP-1 DEC shipped

## License

MIT.
