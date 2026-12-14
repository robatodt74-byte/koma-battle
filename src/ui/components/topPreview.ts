import type { PlayerId, TopSpec } from '../../contracts';

const EMOJI_FONT =
  '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Hiragino Sans", sans-serif';

export interface TopPreviewHandle {
  update(spec: TopSpec, reducedMotion: boolean): void;
  destroy(): void;
}

export function createTopPreview(
  player: PlayerId,
  initialSpec: TopSpec,
  initialReducedMotion: boolean,
): { element: HTMLElement; handle: TopPreviewHandle } {
  const frame = document.createElement('div');
  frame.className = 'top-preview-frame';

  const canvas = document.createElement('canvas');
  canvas.className = 'top-preview-canvas';
  canvas.setAttribute(
    'aria-label',
    player === 0 ? 'プレイヤー1のコマ プレビュー' : '相手のコマ プレビュー',
  );
  frame.append(canvas);

  const ctx = canvas.getContext('2d');
  let spec = initialSpec;
  let reducedMotion = initialReducedMotion;
  let angle = 0;
  let rafId = 0;
  let lastMs = 0;
  let destroyed = false;

  const accent = player === 0 ? '#ff565c' : '#38a3ff';

  const draw = (): void => {
    if (!ctx || destroyed) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = 96;
    const targetPx = Math.round(size * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.4;

    // Outer metallic ring
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.stroke();

    const drawRing = (offsetRad: number): void => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle + offsetRad);
      ctx.fillStyle = '#ffffff';
      ctx.font = `${Math.round(r * 0.56)}px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const coords: readonly [number, number][] = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ];
      const ringDist = r * 0.66;
      for (let i = 0; i < 4; i++) {
        const [ox, oy] = coords[i];
        ctx.fillText(spec.ring[i] || '❔', ox * ringDist, oy * ringDist + 1);
      }
      ctx.restore();
    };

    if (!reducedMotion) {
      ctx.globalAlpha = 0.2;
      drawRing(player === 0 ? -0.32 : 0.32);
      ctx.globalAlpha = 1;
    }
    drawRing(0);

    ctx.fillStyle = '#ffffff';
    ctx.font = `${Math.round(r * 0.66)}px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.core || '❔', cx, cy + 1);
    ctx.restore();
  };

  const tick = (nowMs: number): void => {
    if (destroyed || reducedMotion) {
      rafId = 0;
      return;
    }
    if (lastMs === 0) lastMs = nowMs;
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
    lastMs = nowMs;
    const dir = player === 0 ? 1 : -1;
    angle = (angle + dir * dt * 7.5) % (Math.PI * 2);
    draw();
    rafId = requestAnimationFrame(tick);
  };

  const syncLoop = (): void => {
    if (destroyed) return;
    if (reducedMotion) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastMs = 0;
      draw();
    } else if (!rafId) {
      lastMs = 0;
      draw();
      rafId = requestAnimationFrame(tick);
    }
  };

  syncLoop();

  return {
    element: frame,
    handle: {
      update(nextSpec: TopSpec, nextReducedMotion: boolean) {
        spec = nextSpec;
        reducedMotion = nextReducedMotion;
        syncLoop();
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
    },
  };
}
