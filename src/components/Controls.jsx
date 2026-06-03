import React from 'react';

// In-game controls strip below the canvas. Mode/difficulty selection lives
// on the Setup screen now — the in-game row is just actions and a small
// meta line for the current match.

export default function Controls({
  target,
  mode, aiDifficulty,
  needleDifficulty, wedgeDifficulty,
  paused,
  matchOver,
  onRestart, onResetScore, onSetup,
}) {
  return (
    <div className="game-controls">
      <div className="game-controls__meta">
        <span className="game-controls__target">first to {target}</span>
        <ModeChip
          mode={mode}
          aiDifficulty={aiDifficulty}
          needleDifficulty={needleDifficulty}
          wedgeDifficulty={wedgeDifficulty}
        />
        {paused && (
          <span className="status__chip status__chip--paused">paused</span>
        )}
      </div>
      <div className="game-controls__actions">
        <button
          type="button"
          className={`btn ${matchOver ? 'btn--primary' : ''}`}
          onClick={onRestart}
        >
          {matchOver ? 'New match' : 'Restart match'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onResetScore}>
          Reset score
        </button>
        <button type="button" className="btn btn--ghost" onClick={onSetup}>
          Change setup
        </button>
      </div>
    </div>
  );
}

function ModeChip({ mode, aiDifficulty, needleDifficulty, wedgeDifficulty }) {
  if (mode === 'two_player') return <span className="status__chip">two players</span>;
  if (mode === 'vs_ai') return <span className="status__chip">vs EDSAC · {aiDifficulty}</span>;
  return (
    <span className="status__chip">
      EDSAC ({needleDifficulty}) vs EDSAC ({wedgeDifficulty})
    </span>
  );
}
