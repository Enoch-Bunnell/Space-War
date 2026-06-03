import React from 'react';

export default function History({ onPlay }) {
  return (
    <section className="history">
      <div className="history__card">
        <header className="history__year">
          <span className="history__year-place">MIT · Cambridge</span>
          <span className="history__year-number">1962</span>
        </header>

        <div className="history__body">
          <p>
            <strong>Spacewar!</strong> was written in early 1962 by a group of
            researchers and hackers at the MIT Tech Model Railroad Club, with
            Steve Russell coding the core and Martin Graetz, Wayne Wiitanen,
            Dan Edwards, Peter Samson and Alan Kotok contributing the parts
            that turned a tech demo into a real game — gravity, a starfield,
            and a panic-button hyperspace that could just as easily kill you.
          </p>
          <p>
            It ran on the brand-new <strong>PDP-1</strong> in MIT's
            Kluge Room, drawing on a 1024×1024 Type 30 vector display. Two
            ships — <em>the needle</em> and <em>the wedge</em> — orbit a heavy
            star at the center of the screen, dodging each other's torpedoes
            and the gravity well in between.
          </p>
          <p>
            This isn't an emulation. The hull silhouettes are kept; the dot
            display, the rocker switches, and the assembly-tuned constants
            are replaced with a tight modern simulation. The AI opponent on
            offer here is one piece of software facing another — exactly the
            posture the 1962 game refused to take.
          </p>
        </div>

        <dl className="history__facts">
          <div className="history__fact">
            <dt>Lead</dt>
            <dd>Steve Russell</dd>
          </div>
          <div className="history__fact">
            <dt>Machine</dt>
            <dd>DEC PDP-1</dd>
          </div>
          <div className="history__fact">
            <dt>Display</dt>
            <dd>Type 30 vector CRT</dd>
          </div>
          <div className="history__fact">
            <dt>Input</dt>
            <dd>Rocker switches</dd>
          </div>
        </dl>
      </div>

      <button type="button" className="btn btn--play" onClick={onPlay}>
        Launch
      </button>
    </section>
  );
}
