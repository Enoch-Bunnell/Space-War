import React from 'react';

// One side panel for one ship. Two of these flank the canvas — needle on
// the left (blue), wedge on the right (orange). Score is at the top; ship
// status (fuel, torpedoes, hyperspace) is below.

export default function SidePanel({ ship, score, side, isAi, difficulty }) {
  if (!ship) {
    return <aside className={`side-panel side-panel--${side}`} aria-hidden />;
  }
  const fuelPct = (ship.fuel / ship.fuel_max) * 100;
  const torpPct = (ship.torpedoes / ship.torpedo_max) * 100;
  const hyperReady = ship.hyper_cooldown <= 0.001;
  const role = isAi
    ? difficulty ? `EDSAC · ${difficulty}` : 'EDSAC'
    : side === 'left' ? 'P1' : 'P2';

  return (
    <aside className={`side-panel side-panel--${side} side-panel--${ship.id}`}>
      <div className="side-panel__score">{score}</div>

      <div className="side-panel__head">
        <span className="side-panel__glyph">
          <ShipGlyph kind={ship.id} />
        </span>
        <div className="side-panel__title">
          <span className="side-panel__name">{ship.id}</span>
          <span className="side-panel__role">{role}</span>
        </div>
      </div>

      <div className="side-panel__bars">
        <Meter label="FUEL" pct={fuelPct} kind={ship.id} dimmed={!ship.alive} />
        <Meter
          label="TORPEDOES"
          pct={torpPct}
          kind={ship.id}
          value={ship.torpedoes}
          dimmed={!ship.alive}
        />
        <div className={`side-panel__hyper ${hyperReady ? 'is-ready' : ''}`}>
          <span className="side-panel__hyper-dot" />
          <span>HYPER{hyperReady ? ' READY' : ` ${ship.hyper_cooldown.toFixed(1)}s`}</span>
        </div>
      </div>

      {!ship.alive && (
        <div className="side-panel__respawn">
          <span>RESPAWN</span>
          <span>{ship.respawn_in.toFixed(1)}s</span>
        </div>
      )}
    </aside>
  );
}

function Meter({ label, pct, kind, value, dimmed }) {
  return (
    <div className={`meter meter--${kind} ${dimmed ? 'is-dim' : ''}`}>
      <div className="meter__row">
        <span className="meter__label">{label}</span>
        {value != null && <span className="meter__value">{value}</span>}
      </div>
      <div className="meter__track">
        <div
          className="meter__fill"
          style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        />
      </div>
    </div>
  );
}

function ShipGlyph({ kind }) {
  if (kind === 'needle') {
    return (
      <svg viewBox="-1.6 -1 3 2" width="28" height="18" aria-hidden>
        <path
          d="M 1.3 0 L -0.6 -0.4 L -0.35 0 L -0.6 0.4 Z"
          fill="rgba(15, 18, 28, 0.6)"
          stroke="#7aa2ff"
          strokeWidth="0.16"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="-1.4 -1.2 2.8 2.4" width="28" height="22" aria-hidden>
      <path
        d="M 1.1 0 L -0.7 -0.75 L -0.45 0 L -0.7 0.75 Z"
        fill="rgba(15, 18, 28, 0.6)"
        stroke="#ffb27a"
        strokeWidth="0.16"
        strokeLinejoin="round"
      />
    </svg>
  );
}
