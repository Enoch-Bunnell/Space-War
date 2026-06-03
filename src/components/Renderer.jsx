import React, { useEffect, useRef } from 'react';

// Canvas renderer for the live game state. Re-rendered every animation
// frame from the parent via a ref-passed setState; the component itself
// only owns the canvas element and its drawing.

const NEEDLE_COLOR = '#7aa2ff';
const NEEDLE_GLOW = 'rgba(122, 162, 255, 0.55)';
const WEDGE_COLOR = '#ffb27a';
const WEDGE_GLOW = 'rgba(255, 178, 122, 0.55)';
const STAR_CORE = '#ffe9b0';
const STAR_HALO = 'rgba(255, 220, 150, 0.18)';

const STAR_FIELD = generateStars(160);

function generateStars(n) {
  // Deterministic-ish starfield seeded from a simple LCG.
  let seed = 13_592_001;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: rand(),
      y: rand(),
      a: 0.15 + rand() * 0.55,
      r: 0.4 + rand() * 1.1,
    });
  }
  return out;
}

export default function Renderer({ stateRef }) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    function fit() {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    function draw() {
      rafRef.current = requestAnimationFrame(draw);
      const state = stateRef.current;
      if (!state) return;

      const rect = canvas.getBoundingClientRect();
      const W = rect.width;
      const H = rect.height;
      const worldW = state.world.w;
      const worldH = state.world.h;
      const scale = Math.min(W / worldW, H / worldH);
      const offX = (W - worldW * scale) / 2;
      const offY = (H - worldH * scale) / 2;

      // Background
      ctx.fillStyle = '#05060a';
      ctx.fillRect(0, 0, W, H);

      // Soft radial vignette and ambient glows
      const grad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
      grad.addColorStop(0, 'rgba(60, 70, 110, 0.18)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Starfield (constrained to the play area).
      ctx.save();
      ctx.beginPath();
      ctx.rect(offX, offY, worldW * scale, worldH * scale);
      ctx.clip();
      for (const s of STAR_FIELD) {
        const x = offX + s.x * worldW * scale;
        const y = offY + s.y * worldH * scale;
        ctx.globalAlpha = s.a;
        ctx.fillStyle = '#cad2ff';
        ctx.fillRect(x, y, s.r, s.r);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // Play-area frame (subtle).
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(offX + 0.5, offY + 0.5, worldW * scale - 1, worldH * scale - 1);
      ctx.restore();

      // --- Star ---
      drawStar(ctx, offX + state.star.x * scale, offY + state.star.y * scale, state.star.r * scale);

      // --- Gravity well rings (faint) ---
      drawGravityRings(ctx, offX + state.star.x * scale, offY + state.star.y * scale, scale);

      // --- Torpedoes ---
      for (const t of state.torpedoes) {
        const color = t.owner === 'needle' ? NEEDLE_COLOR : WEDGE_COLOR;
        const glow = t.owner === 'needle' ? NEEDLE_GLOW : WEDGE_GLOW;
        drawTorpedo(ctx, offX + t.x * scale, offY + t.y * scale, color, glow, scale);
      }

      // --- Ships ---
      for (const s of state.ships) {
        if (!s.alive) continue;
        const isNeedle = s.id === 'needle';
        drawShip(
          ctx,
          offX + s.x * scale,
          offY + s.y * scale,
          s.heading,
          14 * scale,
          isNeedle ? 'needle' : 'wedge',
          isNeedle ? NEEDLE_COLOR : WEDGE_COLOR,
          isNeedle ? NEEDLE_GLOW : WEDGE_GLOW,
          s.thrusting,
        );
      }

      // --- Explosions ---
      for (const ex of state.explosions) {
        const t = 1 - ex.life / ex.max_life;
        drawExplosion(ctx, offX + ex.x * scale, offY + ex.y * scale, t, ex.kind, scale);
      }

      // Match-over banner
      if (state.match.winner) {
        drawWinnerBanner(ctx, W, H, state.match.winner);
      }
    }

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
    };
  }, [stateRef]);

  return <canvas ref={canvasRef} className="game-canvas" />;
}

// --- Drawing primitives ----------------------------------------------

function drawStar(ctx, x, y, r) {
  // Outer halo
  const halo = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 6.5);
  halo.addColorStop(0, 'rgba(255, 220, 150, 0.40)');
  halo.addColorStop(0.4, 'rgba(255, 180, 100, 0.10)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Core
  const core = ctx.createRadialGradient(x, y, 0, x, y, r);
  core.addColorStop(0, '#fff5d2');
  core.addColorStop(0.5, STAR_CORE);
  core.addColorStop(1, '#f4b46a');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Bright highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.25, 0, Math.PI * 2);
  ctx.fill();
}

function drawGravityRings(ctx, x, y, scale) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 200, 130, 0.05)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(x, y, 60 * i * scale, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawShip(ctx, x, y, heading, size, kind, color, glow, thrusting) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);

  // Thrust flame
  if (thrusting) {
    const flameLen = size * (1.4 + Math.random() * 0.4);
    const flameW = size * 0.55;
    const flame = ctx.createLinearGradient(-size * 0.6, 0, -size * 0.6 - flameLen, 0);
    flame.addColorStop(0, color);
    flame.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
    flame.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-size * 0.6, -flameW * 0.5);
    ctx.lineTo(-size * 0.6 - flameLen, 0);
    ctx.lineTo(-size * 0.6, flameW * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  // Glow under hull
  ctx.shadowColor = glow;
  ctx.shadowBlur = size * 1.4;

  // Hull
  ctx.strokeStyle = color;
  ctx.fillStyle = 'rgba(15, 18, 28, 0.95)';
  ctx.lineWidth = Math.max(1.4, size * 0.13);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  if (kind === 'needle') {
    // Long, thin silhouette pointing forward.
    ctx.moveTo(size * 1.3, 0);
    ctx.lineTo(-size * 0.6, -size * 0.4);
    ctx.lineTo(-size * 0.35, 0);
    ctx.lineTo(-size * 0.6, size * 0.4);
    ctx.closePath();
  } else {
    // Broad wedge.
    ctx.moveTo(size * 1.1, 0);
    ctx.lineTo(-size * 0.7, -size * 0.75);
    ctx.lineTo(-size * 0.45, 0);
    ctx.lineTo(-size * 0.7, size * 0.75);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawTorpedo(ctx, x, y, color, glow, scale) {
  ctx.save();
  ctx.shadowColor = glow;
  ctx.shadowBlur = 8 * scale;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 2.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawExplosion(ctx, x, y, t, kind, scale) {
  const radius = (kind === 'hyper' ? 22 : 38) * scale * (0.5 + t);
  const alpha = 1 - t;
  ctx.save();
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, `rgba(255, 240, 200, ${alpha * 0.9})`);
  grad.addColorStop(0.4, `rgba(255, 160, 90, ${alpha * 0.55})`);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWinnerBanner(ctx, W, H, winner) {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillRect(0, H / 2 - 80, W, 160);

  const color = winner === 'needle' ? NEEDLE_COLOR : WEDGE_COLOR;
  ctx.fillStyle = color;
  ctx.shadowColor = winner === 'needle' ? NEEDLE_GLOW : WEDGE_GLOW;
  ctx.shadowBlur = 18;
  ctx.font = '600 14px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(winner === 'needle' ? 'NEEDLE' : 'WEDGE', W / 2, H / 2 - 22);

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e7e9f0';
  ctx.font = '500 36px "Space Grotesk", sans-serif';
  ctx.fillText('takes the match', W / 2, H / 2 + 14);

  ctx.fillStyle = 'rgba(231, 233, 240, 0.6)';
  ctx.font = '500 11px Inter, sans-serif';
  ctx.fillText('press NEW MATCH below', W / 2, H / 2 + 48);
  ctx.restore();
}
