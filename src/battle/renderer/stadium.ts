import type { WorldState } from '../../contracts';
import { STADIUM_RADIUS, TOP_RADIUS } from '../../core';
import type { ViewportMetrics } from './coords';

const DANGER_RADIUS_RATIO = 0.72;

export function drawStadium(
  ctx: CanvasRenderingContext2D,
  metrics: ViewportMetrics,
  state: Readonly<WorldState>,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const { cx, cy, radius: r } = metrics;
  const stadiumPx = STADIUM_RADIUS * r;
  const rimWidth = Math.max(4, stadiumPx * 0.032);

  ctx.save();

  // Outer ambient drop shadow beneath the stadium bowl
  const shadowGrad = ctx.createRadialGradient(
    cx,
    cy + stadiumPx * 0.03,
    stadiumPx * 0.9,
    cx,
    cy + stadiumPx * 0.03,
    stadiumPx * 1.07,
  );
  shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(cx, cy + stadiumPx * 0.03, stadiumPx * 1.07, 0, Math.PI * 2);
  ctx.fill();

  // Recessed arena dish with off-center studio radial lighting gradient
  const dishGrad = ctx.createRadialGradient(
    cx - stadiumPx * 0.14,
    cy - stadiumPx * 0.16,
    stadiumPx * 0.06,
    cx,
    cy,
    stadiumPx,
  );
  dishGrad.addColorStop(0, '#323b5c');
  dishGrad.addColorStop(0.55, '#222841');
  dishGrad.addColorStop(0.88, '#171b2d');
  dishGrad.addColorStop(1, '#111422');

  ctx.beginPath();
  ctx.arc(cx, cy, stadiumPx, 0, Math.PI * 2);
  ctx.fillStyle = dishGrad;
  ctx.fill();

  // Subtle recessed inner wall shadow along rim edge
  const innerShadow = ctx.createRadialGradient(
    cx,
    cy,
    stadiumPx * 0.8,
    cx,
    cy,
    stadiumPx,
  );
  innerShadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
  innerShadow.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
  ctx.fillStyle = innerShadow;
  ctx.beginPath();
  ctx.arc(cx, cy, stadiumPx, 0, Math.PI * 2);
  ctx.fill();

  // Faint radial axis guidelines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(
      cx + Math.cos(ang) * stadiumPx * 0.14,
      cy + Math.sin(ang) * stadiumPx * 0.14,
    );
    ctx.lineTo(
      cx + Math.cos(ang) * stadiumPx * 0.96,
      cy + Math.sin(ang) * stadiumPx * 0.96,
    );
    ctx.stroke();
  }

  // Concentric bowl rings
  const ringRatios = [0.25, 0.5, DANGER_RADIUS_RATIO, 1 - TOP_RADIUS];
  for (const ratio of ringRatios) {
    ctx.beginPath();
    ctx.arc(cx, cy, stadiumPx * ratio, 0, Math.PI * 2);
    if (ratio === DANGER_RADIUS_RATIO) {
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(255, 190, 120, 0.14)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Center dish emblem dot
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(3, stadiumPx * 0.025), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.fill();

  // Crisp outer bumper ring
  const rimGrad = ctx.createLinearGradient(
    cx - stadiumPx,
    cy - stadiumPx,
    cx + stadiumPx,
    cy + stadiumPx,
  );
  rimGrad.addColorStop(0, '#7280b3');
  rimGrad.addColorStop(0.5, '#4b5478');
  rimGrad.addColorStop(1, '#2b314a');

  ctx.beginPath();
  ctx.arc(cx, cy, stadiumPx, 0, Math.PI * 2);
  ctx.lineWidth = rimWidth;
  ctx.strokeStyle = rimGrad;
  ctx.stroke();

  // Inner metallic lip highlight
  ctx.beginPath();
  ctx.arc(cx, cy, stadiumPx - rimWidth * 0.45, 0, Math.PI * 2);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();

  // Directional top-left specular rim highlight & bottom-right shadow arc
  ctx.beginPath();
  ctx.arc(cx, cy, stadiumPx + rimWidth * 0.1, -Math.PI * 0.85, -Math.PI * 0.15);
  ctx.lineWidth = Math.max(1.5, rimWidth * 0.35);
  ctx.strokeStyle = 'rgba(215, 230, 255, 0.28)';
  ctx.stroke();

  // Subtle danger pulse along rim when any non-out top exceeds 0.72 radius
  const pulse = reducedMotion ? 0.75 : 0.55 + 0.45 * Math.sin(timeSec * 12);
  let maxDanger = 0;

  for (const top of state.tops) {
    if (top.out) continue;
    const dist = Math.hypot(top.pos.x, top.pos.y);
    if (dist <= DANGER_RADIUS_RATIO) continue;

    const danger = Math.min(
      1,
      (dist - DANGER_RADIUS_RATIO) / (1 - DANGER_RADIUS_RATIO),
    );
    maxDanger = Math.max(maxDanger, danger);
    const angle = Math.atan2(top.pos.y, top.pos.x);
    const arcColor =
      top.id === 0
        ? `rgba(255, 86, 92, ${(0.28 + danger * 0.52) * pulse})`
        : `rgba(56, 163, 255, ${(0.28 + danger * 0.52) * pulse})`;

    ctx.beginPath();
    ctx.arc(cx, cy, stadiumPx, angle - 0.48, angle + 0.48);
    ctx.lineWidth = rimWidth * 1.18;
    ctx.lineCap = 'round';
    ctx.strokeStyle = arcColor;
    ctx.stroke();
  }

  if (maxDanger > 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, stadiumPx, 0, Math.PI * 2);
    ctx.lineWidth = rimWidth * 0.5;
    ctx.strokeStyle = `rgba(255, 138, 76, ${0.12 + maxDanger * 0.22 * pulse})`;
    ctx.stroke();
  }

  ctx.restore();
}
