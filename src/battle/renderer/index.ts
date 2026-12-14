import type { WorldState } from '../../contracts';
import type { PointerGuide } from '../input/types';
import type { ViewportMetrics } from './coords';
import type { EffectsManager } from './effects';
import { drawStadium } from './stadium';
import { drawPointerGuide, drawTop } from './top';

export interface RenderSceneParams {
  ctx: CanvasRenderingContext2D;
  metrics: ViewportMetrics;
  state: Readonly<WorldState>;
  effects: EffectsManager;
  pointerGuides: readonly PointerGuide[];
  timeSec: number;
  reducedMotion: boolean;
}

export function renderBattleScene(params: RenderSceneParams): void {
  const {
    ctx,
    metrics,
    state,
    effects,
    pointerGuides,
    timeSec,
    reducedMotion,
  } = params;
  const { width, height, cx, cy, radius } = metrics;

  ctx.save();
  ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // Subtle arena backdrop vignette
  const bg = ctx.createRadialGradient(
    cx,
    cy,
    radius * 0.2,
    cx,
    cy,
    Math.max(width, height) * 0.78,
  );
  bg.addColorStop(0, '#1d2233');
  bg.addColorStop(1, '#10121b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const shake = effects.getShakeOffset(metrics, reducedMotion);
  if (shake.x !== 0 || shake.y !== 0) {
    ctx.translate(shake.x, shake.y);
  }

  drawStadium(ctx, metrics, state, timeSec, reducedMotion);

  for (const guide of pointerGuides) {
    const top = state.tops[guide.playerId];
    if (!top.out) {
      drawPointerGuide(ctx, metrics, guide);
    }
  }

  // Draw out-of-bounds falling tops underneath live tops so live clashes stay crisp
  for (const top of state.tops) {
    if (top.out) {
      drawTop(
        ctx,
        metrics,
        top,
        effects.getFlash(top.id),
        timeSec,
        reducedMotion,
      );
    }
  }
  for (const top of state.tops) {
    if (!top.out) {
      drawTop(
        ctx,
        metrics,
        top,
        effects.getFlash(top.id),
        timeSec,
        reducedMotion,
      );
    }
  }

  effects.draw(ctx, metrics);
  ctx.restore();
}
