import type { PlayerId, TopState } from '../../contracts';
import { TOP_RADIUS } from '../../core';
import type { PointerGuide } from '../input/types';
import type { ViewportMetrics } from './coords';

const PLAYER_COLORS: Record<PlayerId, string> = {
  0: '#ff565c',
  1: '#38a3ff',
};

const EMOJI_FONT_FAMILY =
  '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const LOW_SPIN_THRESHOLD = 0.45;

function drawRingEmojis(
  ctx: CanvasRenderingContext2D,
  top: TopState,
  rPx: number,
  angleOffset: number,
): void {
  ctx.save();
  ctx.rotate(top.angle + angleOffset);
  ctx.fillStyle = '#ffffff';
  const fontSize = Math.max(10, rPx * 0.58);
  ctx.font = `${fontSize}px ${EMOJI_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Top, Right, Bottom, Left (matching windwheel layout)
  const offsets: readonly [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const dist = rPx * 0.66;
  const yBias = rPx * 0.03;

  for (let i = 0; i < 4; i++) {
    const [ox, oy] = offsets[i];
    const emoji = top.spec.ring[i] ?? '';
    if (emoji) {
      ctx.fillText(emoji, ox * dist, oy * dist + yBias);
    }
  }
  ctx.restore();
}

export function drawTop(
  ctx: CanvasRenderingContext2D,
  metrics: ViewportMetrics,
  top: TopState,
  flash: number,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const fallProgress = top.out ? Math.min(1, Math.max(0, top.fallT)) : 0;
  const fallScale = top.out ? Math.max(0, 1 - fallProgress) : 1;
  const fallAlpha = top.out ? Math.max(0, 1 - fallProgress * 0.92) : 1;
  if (fallScale <= 0.01 || fallAlpha <= 0.01) return;

  const rPx = TOP_RADIUS * metrics.radius;
  const px = metrics.cx + top.pos.x * metrics.radius;
  const py = metrics.cy + top.pos.y * metrics.radius;
  const spinRatio =
    top.maxSpin > 0 ? Math.max(0, Math.min(1, top.spin / top.maxSpin)) : 0;
  const color = PLAYER_COLORS[top.id];

  // Low-spin tilt/wobble when spin / maxSpin < 0.45
  let tiltOffsetX = 0;
  let tiltOffsetY = 0;
  let wobbleAngle = 0;
  let ellipseScaleX = 1;
  let ellipseScaleY = 1;

  if (!top.out && spinRatio < LOW_SPIN_THRESHOLD) {
    const strength = (LOW_SPIN_THRESHOLD - spinRatio) / LOW_SPIN_THRESHOLD;
    if (reducedMotion) {
      ellipseScaleY = 1 - 0.14 * strength;
    } else {
      const wobblePhase = timeSec * 14 + top.id * 2.1;
      tiltOffsetX = Math.cos(wobblePhase) * rPx * 0.12 * strength;
      tiltOffsetY = Math.sin(wobblePhase * 1.15) * rPx * 0.12 * strength;
      wobbleAngle = wobblePhase * 0.55;
      ellipseScaleX = 1 - 0.06 * strength;
      ellipseScaleY = 1 - 0.22 * strength;
    }
  }

  ctx.save();
  ctx.globalAlpha = fallAlpha;
  ctx.translate(px + tiltOffsetX, py + tiltOffsetY);
  ctx.scale(fallScale, fallScale);

  // Ground drop shadow (expands away slightly during ring-out fall)
  const shadowOffsetX = rPx * (0.16 + fallProgress * 0.45);
  const shadowOffsetY = rPx * (0.24 + fallProgress * 0.65);
  ctx.save();
  ctx.translate(shadowOffsetX, shadowOffsetY);
  if (wobbleAngle !== 0) ctx.rotate(wobbleAngle);
  ctx.scale(ellipseScaleX, ellipseScaleY);
  ctx.beginPath();
  ctx.arc(0, 0, rPx * 1.03, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.42 * (1 - fallProgress * 0.5)})`;
  ctx.fill();
  ctx.restore();

  // Apply low-spin tilt ellipse to top body
  ctx.save();
  if (wobbleAngle !== 0) ctx.rotate(wobbleAngle);
  ctx.scale(ellipseScaleX, ellipseScaleY);
  if (wobbleAngle !== 0) ctx.rotate(-wobbleAngle);

  // Spin-proportional afterimages (skip when reducedMotion is enabled)
  if (!reducedMotion && !top.out && spinRatio > 0.1) {
    const ghostCount = spinRatio > 0.55 ? 3 : 2;
    for (let g = 1; g <= ghostCount; g++) {
      ctx.save();
      ctx.globalAlpha = fallAlpha * (0.2 / g) * spinRatio;
      const trailOffset = -top.spinDir * g * (0.24 + 0.18 * spinRatio);
      drawRingEmojis(ctx, top, rPx, trailOffset);
      ctx.restore();
    }
  }

  // Disc base & hit flash fill
  const discGrad = ctx.createRadialGradient(
    -rPx * 0.24,
    -rPx * 0.24,
    rPx * 0.08,
    0,
    0,
    rPx * 1.02,
  );
  discGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  discGrad.addColorStop(0.7, 'rgba(255, 255, 255, 0.1)');
  discGrad.addColorStop(1, 'rgba(18, 22, 36, 0.35)');

  ctx.beginPath();
  ctx.arc(0, 0, rPx * 1.01, 0, Math.PI * 2);
  ctx.fillStyle = discGrad;
  ctx.fill();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, rPx * 1.01, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.72, flash * 0.65)})`;
    ctx.fill();
  }

  // Metallic ring outline
  const ringWidth = Math.max(2.5, rPx * 0.13);
  ctx.beginPath();
  ctx.arc(0, 0, rPx * 1.01, 0, Math.PI * 2);
  ctx.lineWidth = ringWidth;
  ctx.strokeStyle = color;
  ctx.stroke();

  // Crisp inner metallic sheen ring
  ctx.beginPath();
  ctx.arc(0, 0, rPx * 1.01 - ringWidth * 0.42, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.stroke();

  // 4 rotating ring emojis
  drawRingEmojis(ctx, top, rPx, 0);

  // Center core emoji
  const coreFont = Math.max(12, rPx * 0.72);
  ctx.fillStyle = '#ffffff';
  ctx.font = `${coreFont}px ${EMOJI_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(top.spec.core, 0, rPx * 0.04);

  ctx.restore();
  ctx.restore();
}

export function drawPointerGuide(
  ctx: CanvasRenderingContext2D,
  metrics: ViewportMetrics,
  guide: PointerGuide,
): void {
  const fromPx = {
    x: metrics.cx + guide.fromNorm.x * metrics.radius,
    y: metrics.cy + guide.fromNorm.y * metrics.radius,
  };
  const toPx = {
    x: metrics.cx + guide.toNorm.x * metrics.radius,
    y: metrics.cy + guide.toNorm.y * metrics.radius,
  };
  const dx = toPx.x - fromPx.x;
  const dy = toPx.y - fromPx.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;

  const color = guide.playerId === 0 ? '#ff565c' : '#38a3ff';
  const fillGlow =
    guide.playerId === 0
      ? 'rgba(255, 86, 92, 0.22)'
      : 'rgba(56, 163, 255, 0.22)';

  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(fromPx.x, fromPx.y);
  ctx.lineTo(toPx.x, toPx.y);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = fillGlow;
  ctx.beginPath();
  ctx.arc(toPx.x, toPx.y, Math.max(8, metrics.radius * 0.045), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}
