import React, { useCallback, useEffect, useRef, useState } from 'react';
import { rpc } from './api.js';
import { createInputTracker } from './input.js';
import Renderer from './components/Renderer.jsx';
import SidePanel from './components/SidePanel.jsx';
import Controls from './components/Controls.jsx';
import History from './components/History.jsx';
import Setup from './components/Setup.jsx';

const DEFAULTS = {
  mode: 'vs_ai',
  aiDifficulty: 'pilot',
  aiShip: 'wedge',
  needleDifficulty: 'pilot',
  wedgeDifficulty: 'pilot',
};

function newGameParams(config) {
  return {
    mode: config.mode,
    ai_difficulty: config.aiDifficulty,
    ai_ship: config.aiShip,
    needle_difficulty: config.needleDifficulty,
    wedge_difficulty: config.wedgeDifficulty,
  };
}

export default function App() {
  // 'history' (about) → 'setup' (mode picker) → 'game' (canvas + HUD)
  const [view, setView] = useState('history');
  const [snapshot, setSnapshot] = useState(null);
  const [config, setConfig] = useState(DEFAULTS);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState(null);

  const stateRef = useRef(null);
  const inputRef = useRef(null);
  const rafRef = useRef(null);
  const lastTickAt = useRef(null);
  const inFlight = useRef(false);

  const isMatchOver = snapshot?.match?.winner != null;

  // --- Lifecycle: input tracker exists only while playing.
  useEffect(() => {
    if (view !== 'game') return undefined;
    inputRef.current = createInputTracker();
    return () => {
      inputRef.current?.destroy();
      inputRef.current = null;
    };
  }, [view]);

  // --- Lifecycle: start/stop the tick loop.
  useEffect(() => {
    if (view !== 'game') return undefined;

    let cancelled = false;

    async function start() {
      try {
        const next = await rpc.newGame(newGameParams(config));
        if (cancelled) return;
        stateRef.current = next;
        setSnapshot(next);
        lastTickAt.current = performance.now();
        rafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        setError(err.message ?? String(err));
      }
    }

    async function loop(now) {
      if (cancelled) return;
      if (paused || isMatchOver) {
        lastTickAt.current = now;
        rafRef.current = requestAnimationFrame(loop);
        return;
      }
      if (inFlight.current) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }
      const prev = lastTickAt.current ?? now;
      const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
      lastTickAt.current = now;

      const inputs = inputRef.current?.snapshot() ?? null;
      const shipInputs = mapInputs(inputs, config);

      inFlight.current = true;
      try {
        const next = await rpc.tick({ dt, inputs: shipInputs });
        stateRef.current = next;
        setSnapshot(next);
      } catch (err) {
        setError(err.message ?? String(err));
      } finally {
        inFlight.current = false;
      }
      rafRef.current = requestAnimationFrame(loop);
    }

    start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // --- Pause when the window loses focus.
  useEffect(() => {
    const onBlur = () => setPaused(true);
    const onFocus = () => setPaused(false);
    const onVis = () => setPaused(document.hidden);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // --- Esc pauses; Enter restarts when the match is over.
  useEffect(() => {
    if (view !== 'game') return undefined;
    const onKey = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.code === 'Enter' && isMatchOver) {
        e.preventDefault();
        startNewMatch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, isMatchOver]);

  const startNewMatch = useCallback(async () => {
    setError(null);
    try {
      const next = await rpc.newGame(newGameParams(config));
      stateRef.current = next;
      setSnapshot(next);
      inputRef.current?.clear();
      setPaused(false);
      lastTickAt.current = performance.now();
    } catch (err) {
      setError(err.message ?? String(err));
    }
  }, [config]);

  const onResetScore = useCallback(async () => {
    try {
      const next = await rpc.resetScore();
      stateRef.current = next;
      setSnapshot(next);
    } catch (err) {
      setError(err.message ?? String(err));
    }
  }, []);

  const enterGame = useCallback(() => {
    setSnapshot(null);
    setView('game');
  }, []);

  // --- Derived helpers for the side panels.
  const needle = snapshot?.ships?.find((s) => s.id === 'needle');
  const wedge = snapshot?.ships?.find((s) => s.id === 'wedge');
  const score = snapshot?.match?.score ?? { needle: 0, wedge: 0 };
  const target = snapshot?.match?.target ?? 5;

  const needleIsAi = config.mode === 'cpu_vs_cpu'
    || (config.mode === 'vs_ai' && config.aiShip === 'needle');
  const wedgeIsAi = config.mode === 'cpu_vs_cpu'
    || (config.mode === 'vs_ai' && config.aiShip === 'wedge');
  const needleDiff = config.mode === 'cpu_vs_cpu'
    ? config.needleDifficulty
    : needleIsAi ? config.aiDifficulty : null;
  const wedgeDiff = config.mode === 'cpu_vs_cpu'
    ? config.wedgeDifficulty
    : wedgeIsAi ? config.aiDifficulty : null;

  return (
    <div className={`app app--${view}`}>
      <div className="ambient" aria-hidden />
      <header className="app__header">
        <button
          type="button"
          className="app__home"
          onClick={() => setView('history')}
          aria-label="About Spacewar!"
        >
          <span className="app__title">
            <span className="app__title-word app__title-word--space">Space</span>
            <span className="app__title-word app__title-word--war">war!</span>
          </span>
        </button>
        {view === 'history' && (
          <p className="app__subtitle">
            A modern reinterpretation of Russell’s 1962 PDP-1 original.
          </p>
        )}
      </header>

      <main className="app__main">
        {view === 'history' && (
          <History onPlay={() => setView('setup')} />
        )}

        {view === 'setup' && (
          <Setup
            config={config}
            onChange={setConfig}
            onBegin={enterGame}
          />
        )}

        {view === 'game' && (
          <div className="game">
            <div className="game__row">
              <SidePanel
                ship={needle}
                score={score.needle}
                side="left"
                isAi={needleIsAi}
                difficulty={needleDiff}
              />
              <div className="game__stage">
                <Renderer stateRef={stateRef} />
                {paused && !isMatchOver && (
                  <div className="overlay" role="status">
                    <span className="overlay__title">paused</span>
                    <span className="overlay__hint">press Esc to resume</span>
                  </div>
                )}
              </div>
              <SidePanel
                ship={wedge}
                score={score.wedge}
                side="right"
                isAi={wedgeIsAi}
                difficulty={wedgeDiff}
              />
            </div>
            <Controls
              target={target}
              mode={config.mode}
              aiDifficulty={config.aiDifficulty}
              needleDifficulty={config.needleDifficulty}
              wedgeDifficulty={config.wedgeDifficulty}
              paused={paused}
              matchOver={isMatchOver}
              onRestart={startNewMatch}
              onResetScore={onResetScore}
              onSetup={() => setView('setup')}
            />
            {error && <div className="app__error" role="alert">{error}</div>}
          </div>
        )}
      </main>

      <footer className="app__footer">
        <span>Spacewar! &middot; Russell &amp; co., MIT PDP-1, 1962</span>
      </footer>
    </div>
  );
}

function mapInputs(rawInputs, config) {
  if (!rawInputs) return {};
  if (config.mode === 'cpu_vs_cpu') return {};
  if (config.mode === 'vs_ai') {
    const human = config.aiShip === 'needle' ? 'wedge' : 'needle';
    return { [human]: rawInputs.p1 };
  }
  return { needle: rawInputs.p1, wedge: rawInputs.p2 };
}
