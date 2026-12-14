import type {
  InputIntent,
  Mode,
  Phase,
  PlayerId,
  Vec,
  WorldState,
} from '../../contracts';
import { TOP_RADIUS } from '../../core';
import type { Viewport } from '../renderer/coords';
import type { Controller, PointerGuide } from './types';

interface PointerTrack {
  pointerId: number;
  playerId: PlayerId;
  startNorm: Vec;
  currentNorm: Vec;
  startedInside: boolean;
  startedDistToTop: number | null;
}

export interface PointerInputOptions {
  canvas: HTMLCanvasElement;
  viewport: Viewport;
  mode: Mode;
  getPhase: () => Phase;
}

export class PointerInputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly viewport: Viewport;
  private readonly mode: Mode;
  private readonly getPhase: () => Phase;
  private readonly tracks = new Map<number, PointerTrack>();
  private readonly latestGuides = new Map<PlayerId, PointerGuide>();
  private destroyed = false;

  private toLocalCanvasPx(e: PointerEvent): Vec {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.destroyed) return;
    if (this.getPhase() === 'launch') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const rect = this.canvas.getBoundingClientRect();
    const localPx = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
    const norm = this.viewport.toNorm(localPx);
    const playerId: PlayerId =
      this.mode.kind === 'cpu' ? 0 : localPx.x < rect.width / 2 ? 0 : 1;

    try {
      this.canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore pointer capture errors for synthetic events.
    }

    this.tracks.set(e.pointerId, {
      pointerId: e.pointerId,
      playerId,
      startNorm: norm,
      currentNorm: norm,
      startedInside: Math.hypot(norm.x, norm.y) <= 1.15,
      startedDistToTop: null,
    });
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const track = this.tracks.get(e.pointerId);
    if (!track) return;
    track.currentNorm = this.viewport.toNorm(this.toLocalCanvasPx(e));
  };

  private readonly onPointerEnd = (e: PointerEvent): void => {
    this.tracks.delete(e.pointerId);
  };

  private readonly onClear = (): void => {
    this.tracks.clear();
    this.latestGuides.clear();
  };

  private readonly onVisibility = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      this.onClear();
    }
  };

  constructor(options: PointerInputOptions) {
    this.canvas = options.canvas;
    this.viewport = options.viewport;
    this.mode = options.mode;
    this.getPhase = options.getPhase;

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerEnd);
    this.canvas.addEventListener('pointercancel', this.onPointerEnd);
    this.canvas.addEventListener('lostpointercapture', this.onPointerEnd);

    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.onClear);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
    }
  }

  readPlayer(id: PlayerId, state: Readonly<WorldState>): InputIntent {
    const top = state.tops[id];
    if (top.out || state.phase !== 'fight') {
      this.latestGuides.delete(id);
      return { x: 0, y: 0 };
    }

    let activeTrack: PointerTrack | null = null;
    for (const track of this.tracks.values()) {
      if (track.playerId === id) {
        activeTrack = track;
      }
    }

    if (!activeTrack) {
      this.latestGuides.delete(id);
      return { x: 0, y: 0 };
    }

    if (activeTrack.startedDistToTop === null) {
      activeTrack.startedDistToTop = Math.hypot(
        activeTrack.startNorm.x - top.pos.x,
        activeTrack.startNorm.y - top.pos.y,
      );
    }

    const deltaX = activeTrack.currentNorm.x - activeTrack.startNorm.x;
    const deltaY = activeTrack.currentNorm.y - activeTrack.startNorm.y;
    const deltaLen = Math.hypot(deltaX, deltaY);

    const startedAway =
      !activeTrack.startedInside ||
      (this.mode.kind === 'local2p' && activeTrack.startedDistToTop > 0.35);

    if (startedAway && deltaLen >= 0.04) {
      const scale = Math.min(1, deltaLen / 0.35);
      this.latestGuides.set(id, {
        playerId: id,
        fromNorm: activeTrack.startNorm,
        toNorm: activeTrack.currentNorm,
        kind: 'delta',
      });
      return {
        x: (deltaX / deltaLen) * scale,
        y: (deltaY / deltaLen) * scale,
      };
    }

    const dx = activeTrack.currentNorm.x - top.pos.x;
    const dy = activeTrack.currentNorm.y - top.pos.y;
    const dist = Math.hypot(dx, dy);

    this.latestGuides.set(id, {
      playerId: id,
      fromNorm: top.pos,
      toNorm: activeTrack.currentNorm,
      kind: 'pull',
    });

    if (dist <= TOP_RADIUS * 0.25) {
      return { x: 0, y: 0 };
    }

    const pullScale = Math.min(1, dist / 0.45);
    return {
      x: (dx / dist) * pullScale,
      y: (dy / dist) * pullScale,
    };
  }

  getVisualGuides(): PointerGuide[] {
    return Array.from(this.latestGuides.values());
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.tracks.clear();
    this.latestGuides.clear();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerEnd);
    this.canvas.removeEventListener('pointercancel', this.onPointerEnd);
    this.canvas.removeEventListener('lostpointercapture', this.onPointerEnd);

    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', this.onClear);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
    }
  }
}

export function createPointerController(
  manager: PointerInputManager,
  id: PlayerId,
): Controller {
  return {
    read(state: Readonly<WorldState>): InputIntent {
      return manager.readPlayer(id, state);
    },
    destroy() {
      // Shared pointer manager lifecycle is managed by the input aggregator.
    },
  };
}
