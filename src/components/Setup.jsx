import React from 'react';

const MODES = [
  {
    id: 'two_player',
    title: 'Player vs Player',
    subtitle: 'Two pilots, one keyboard',
    detail: 'WASD against the arrow keys.',
  },
  {
    id: 'vs_ai',
    title: 'Player vs EDSAC',
    subtitle: 'Solo against the computer',
    detail: 'Three difficulties to choose from.',
  },
  {
    id: 'cpu_vs_cpu',
    title: 'EDSAC vs EDSAC',
    subtitle: 'Watch two AIs duel',
    detail: 'Set each pilot independently.',
  },
];

const DIFFICULTIES = [
  { id: 'cadet', label: 'Cadet' },
  { id: 'pilot', label: 'Pilot' },
  { id: 'ace', label: 'Ace' },
];

const AI_SHIPS = [
  { id: 'wedge', label: 'P1 flies the Needle' },
  { id: 'needle', label: 'P1 flies the Wedge' },
];

export default function Setup({ config, onChange, onBegin, onBack }) {
  const change = (patch) => onChange((c) => ({ ...c, ...patch }));
  return (
    <div className="setup">
      <header className="setup__head">
        <h2 className="setup__title">Choose your match</h2>
        <p className="setup__subtitle">First to five kills.</p>
      </header>

      <div className="setup__modes">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`mode-card ${config.mode === m.id ? 'mode-card--active' : ''}`}
            onClick={() => change({ mode: m.id })}
          >
            <span className="mode-card__title">{m.title}</span>
            <span className="mode-card__subtitle">{m.subtitle}</span>
            <span className="mode-card__detail">{m.detail}</span>
          </button>
        ))}
      </div>

      <div className="setup__options">
        {config.mode === 'vs_ai' && (
          <>
            <Row label="Difficulty">
              <Group>
                {DIFFICULTIES.map((d) => (
                  <Chip
                    key={d.id}
                    active={config.aiDifficulty === d.id}
                    onClick={() => change({ aiDifficulty: d.id })}
                  >
                    {d.label}
                  </Chip>
                ))}
              </Group>
            </Row>
            <Row label="Ships">
              <Group>
                {AI_SHIPS.map((s) => (
                  <Chip
                    key={s.id}
                    active={config.aiShip === s.id}
                    onClick={() => change({ aiShip: s.id })}
                  >
                    {s.label}
                  </Chip>
                ))}
              </Group>
            </Row>
          </>
        )}

        {config.mode === 'cpu_vs_cpu' && (
          <>
            <Row label={<span className="setup__label setup__label--needle">Needle</span>}>
              <Group>
                {DIFFICULTIES.map((d) => (
                  <Chip
                    key={d.id}
                    active={config.needleDifficulty === d.id}
                    onClick={() => change({ needleDifficulty: d.id })}
                  >
                    {d.label}
                  </Chip>
                ))}
              </Group>
            </Row>
            <Row label={<span className="setup__label setup__label--wedge">Wedge</span>}>
              <Group>
                {DIFFICULTIES.map((d) => (
                  <Chip
                    key={d.id}
                    active={config.wedgeDifficulty === d.id}
                    onClick={() => change({ wedgeDifficulty: d.id })}
                  >
                    {d.label}
                  </Chip>
                ))}
              </Group>
            </Row>
          </>
        )}
      </div>

      <div className="setup__actions">
        {onBack && (
          <button type="button" className="btn btn--ghost" onClick={onBack}>
            Back
          </button>
        )}
        <button type="button" className="btn btn--play" onClick={onBegin}>
          Begin
        </button>
      </div>
    </div>
  );
}

function Row({ label, children }) {
  return (
    <div className="setup__row">
      <span className="setup__row-label">{label}</span>
      {children}
    </div>
  );
}

function Group({ children }) {
  return <div className="controls__group">{children}</div>;
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      className={`chip ${active ? 'chip--active' : ''}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
