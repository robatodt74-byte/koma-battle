import type { Difficulty, Mode, PlayerId } from '../contracts';

export const LAUNCH_MIN_POWER = 0.7;
export const LAUNCH_MAX_POWER = 1.0;
export const LAUNCH_TIMEOUT_POWER = 0.75;
export const LAUNCH_TIMEOUT_SEC = 3.0;
export const LAUNCH_PERIOD_SEC = 1.1;

const CPU_POWER_RANGES: Record<Difficulty, readonly [number, number]> = {
  easy: [0.74, 0.84],
  normal: [0.83, 0.93],
  hard: [0.9, 0.99],
};

export function oscillatePower(elapsedSec: number): number {
  const safeT = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0);
  const halfPeriod = LAUNCH_PERIOD_SEC / 2;
  const phase = (safeT / halfPeriod) % 2;
  const triangle = Math.max(0, Math.min(1, 1 - Math.abs(phase - 1)));
  return LAUNCH_MIN_POWER + (LAUNCH_MAX_POWER - LAUNCH_MIN_POWER) * triangle;
}

export function computeCpuLaunchPower(
  difficulty: Difficulty,
  rng: () => number = Math.random,
): number {
  const [min, max] = CPU_POWER_RANGES[difficulty];
  const raw = rng();
  const t = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.5;
  return min + (max - min) * t;
}

export interface LaunchControllerOptions {
  mode: Mode;
  rng?: () => number;
}

/**
 * Pure launch gauge state machine handling 70%–100% oscillation,
 * 1P/2P locking, CPU difficulty power selection, pause/resume, and 3s auto-lock.
 */
export class LaunchController {
  private readonly mode: Mode;
  private readonly rng: () => number;
  private elapsed = 0;
  private paused = false;
  private completed = false;
  private locked: [number | null, number | null] = [null, null];

  constructor(options: LaunchControllerOptions) {
    this.mode = options.mode;
    this.rng = options.rng ?? Math.random;
  }

  get elapsedSec(): number {
    return this.elapsed;
  }

  get remainingSec(): number {
    return Math.max(0, LAUNCH_TIMEOUT_SEC - this.elapsed);
  }

  get currentPower(): number {
    return oscillatePower(this.elapsed);
  }

  get powers(): readonly [number | null, number | null] {
    return [this.locked[0], this.locked[1]];
  }

  get isCompleted(): boolean {
    return this.completed;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get result(): [number, number] | null {
    if (!this.completed || this.locked[0] === null || this.locked[1] === null) {
      return null;
    }
    return [this.locked[0], this.locked[1]];
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  private tryComplete(): boolean {
    if (this.completed) return false;
    if (this.locked[0] !== null && this.locked[1] !== null) {
      this.completed = true;
      return true;
    }
    return false;
  }

  lockPlayer(id: PlayerId): boolean {
    if (this.paused || this.completed) return false;
    if (this.mode.kind === 'cpu' && id === 1) return false;

    if (this.locked[id] === null) {
      this.locked[id] = this.currentPower;
    }

    if (this.mode.kind === 'cpu' && this.locked[1] === null) {
      this.locked[1] = computeCpuLaunchPower(this.mode.difficulty, this.rng);
    }

    return this.tryComplete();
  }

  lockAll(): boolean {
    if (this.paused || this.completed) return false;
    const power = this.currentPower;

    if (this.locked[0] === null) {
      this.locked[0] = power;
    }

    if (this.mode.kind === 'cpu') {
      if (this.locked[1] === null) {
        this.locked[1] = computeCpuLaunchPower(this.mode.difficulty, this.rng);
      }
    } else if (this.locked[1] === null) {
      this.locked[1] = power;
    }

    return this.tryComplete();
  }

  tick(dtSec: number): boolean {
    if (this.paused || this.completed) return false;
    const safeDt = Math.max(0, Number.isFinite(dtSec) ? dtSec : 0);
    this.elapsed = Math.min(LAUNCH_TIMEOUT_SEC, this.elapsed + safeDt);

    if (this.elapsed >= LAUNCH_TIMEOUT_SEC) {
      if (this.locked[0] === null) {
        this.locked[0] = LAUNCH_TIMEOUT_POWER;
      }
      if (this.locked[1] === null) {
        this.locked[1] =
          this.mode.kind === 'cpu'
            ? computeCpuLaunchPower(this.mode.difficulty, this.rng)
            : LAUNCH_TIMEOUT_POWER;
      }
      return this.tryComplete();
    }

    return false;
  }
}

export interface LaunchOverlayOptions {
  parent: HTMLElement;
  canvas: HTMLCanvasElement;
  controller: LaunchController;
  mode: Mode;
  onUserInteraction?: () => void;
  onComplete: (powers: [number, number]) => void;
}

export interface LaunchOverlayHandle {
  render(): void;
  hide(): void;
  destroy(): void;
}

export function mountLaunchOverlay(
  options: LaunchOverlayOptions,
): LaunchOverlayHandle {
  const { parent, canvas, controller, mode, onUserInteraction, onComplete } =
    options;

  let destroyed = false;
  let completionDispatched = false;

  const overlay = document.createElement('div');
  overlay.dataset.testid = 'launch-overlay';
  overlay.style.cssText = [
    'position: absolute',
    'inset: 0',
    'z-index: 20',
    'display: flex',
    'align-items: center',
    'justify-content: center',
    'padding: 16px',
    'background: rgba(12, 14, 22, 0.56)',
    'backdrop-filter: blur(4px)',
    '-webkit-backdrop-filter: blur(4px)',
    'touch-action: manipulation',
  ].join(';');

  const panel = document.createElement('div');
  panel.style.cssText = [
    'width: min(92vw, 380px)',
    'background: rgba(24, 28, 44, 0.94)',
    'border: 1px solid rgba(255, 255, 255, 0.14)',
    'border-radius: 18px',
    'padding: 18px 20px',
    'box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5)',
    'color: #f3f4f8',
    'font-family: "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif',
    'display: flex',
    'flex-direction: column',
    'gap: 12px',
    'text-align: center',
  ].join(';');

  const headerRow = document.createElement('div');
  headerRow.style.cssText =
    'display: flex; align-items: baseline; justify-content: space-between; gap: 10px;';

  const titleEl = document.createElement('div');
  titleEl.textContent = 'シュートパワー';
  titleEl.style.cssText =
    'font-size: 16px; font-weight: 800; letter-spacing: 0.04em; color: #f3f4f8;';

  const timerEl = document.createElement('div');
  timerEl.style.cssText =
    'font-size: 15px; font-weight: 800; color: #ffd34d; font-variant-numeric: tabular-nums;';

  headerRow.append(titleEl, timerEl);

  const meterRow = document.createElement('div');
  meterRow.style.cssText = 'display: flex; flex-direction: column; gap: 6px;';

  const powerValueEl = document.createElement('div');
  powerValueEl.style.cssText =
    'font-size: 28px; font-weight: 900; color: #ffd34d; font-variant-numeric: tabular-nums; line-height: 1.1;';

  const trackEl = document.createElement('div');
  trackEl.style.cssText = [
    'position: relative',
    'height: 18px',
    'border-radius: 999px',
    'background: #101320',
    'border: 1px solid rgba(255, 255, 255, 0.14)',
    'overflow: hidden',
  ].join(';');

  const fillEl = document.createElement('div');
  fillEl.style.cssText = [
    'height: 100%',
    'width: 0%',
    'border-radius: 999px',
    'background: linear-gradient(90deg, #ff7c5c 0%, #ffd34d 65%, #fff099 100%)',
    'box-shadow: 0 0 14px rgba(255, 211, 77, 0.45)',
  ].join(';');

  trackEl.append(fillEl);

  const scaleEl = document.createElement('div');
  scaleEl.style.cssText =
    'display: flex; justify-content: space-between; font-size: 11px; color: #9aa0b4;';
  const minLabel = document.createElement('span');
  minLabel.textContent = '70%';
  const maxLabel = document.createElement('span');
  maxLabel.textContent = '100% MAX';
  scaleEl.append(minLabel, maxLabel);

  meterRow.append(powerValueEl, trackEl, scaleEl);

  const statusRow = document.createElement('div');
  statusRow.style.cssText =
    'display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; font-size: 12px;';

  const p1Badge = document.createElement('span');
  p1Badge.style.cssText = [
    'padding: 4px 10px',
    'border-radius: 999px',
    'background: rgba(255, 86, 92, 0.16)',
    'border: 1px solid rgba(255, 86, 92, 0.45)',
    'color: #ffb3b6',
    'font-weight: 700',
  ].join(';');

  const p2Badge = document.createElement('span');
  p2Badge.style.cssText = [
    'padding: 4px 10px',
    'border-radius: 999px',
    'background: rgba(56, 163, 255, 0.16)',
    'border: 1px solid rgba(56, 163, 255, 0.45)',
    'color: #a6d8ff',
    'font-weight: 700',
  ].join(';');

  if (mode.kind === 'local2p') {
    statusRow.append(p1Badge, p2Badge);
  }

  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.dataset.testid = 'launch-trigger';
  triggerBtn.textContent = 'GO SHOOT!';
  triggerBtn.style.cssText = [
    'width: 100%',
    'padding: 13px 20px',
    'border: 0',
    'border-radius: 999px',
    'background: #ffd34d',
    'color: #161822',
    'font-size: 18px',
    'font-weight: 900',
    'letter-spacing: 0.06em',
    'cursor: pointer',
    'box-shadow: 0 5px 0 #b08b1b',
  ].join(';');

  const hintEl = document.createElement('div');
  hintEl.style.cssText = 'font-size: 12px; color: #9aa0b4; line-height: 1.45;';
  hintEl.textContent =
    mode.kind === 'cpu'
      ? 'タップ / Space / Enter でシュート！'
      : 'P1: Space・W・左タップ ／ P2: Enter・↑・右タップ';

  if (mode.kind === 'local2p') {
    panel.append(headerRow, meterRow, statusRow, triggerBtn, hintEl);
  } else {
    panel.append(headerRow, meterRow, triggerBtn, hintEl);
  }
  overlay.append(panel);
  parent.append(overlay);

  const emitIfComplete = (): void => {
    if (destroyed || completionDispatched) return;
    if (controller.isCompleted && controller.result) {
      completionDispatched = true;
      onComplete(controller.result);
    }
  };

  const render = (): void => {
    if (destroyed) return;
    const power = controller.currentPower;
    const pct = Math.round(power * 100);
    const fillRatio =
      (power - LAUNCH_MIN_POWER) / (LAUNCH_MAX_POWER - LAUNCH_MIN_POWER);

    powerValueEl.textContent = `${pct}%`;
    fillEl.style.width = `${Math.max(0, Math.min(100, fillRatio * 100)).toFixed(1)}%`;
    timerEl.textContent = `${Math.ceil(controller.remainingSec)}s`;

    if (mode.kind === 'local2p') {
      const [p1, p2] = controller.powers;
      p1Badge.textContent =
        p1 === null ? 'P1: 待機中' : `P1: ${Math.round(p1 * 100)}%`;
      p2Badge.textContent =
        p2 === null ? 'P2: 待機中' : `P2: ${Math.round(p2 * 100)}%`;
    }
  };

  const handleSurfacePointer = (clientX: number, rectSource: DOMRect): void => {
    if (destroyed || controller.isPaused || controller.isCompleted) return;
    onUserInteraction?.();
    if (mode.kind === 'cpu') {
      controller.lockPlayer(0);
    } else {
      const id: PlayerId =
        clientX < rectSource.left + rectSource.width / 2 ? 0 : 1;
      controller.lockPlayer(id);
    }
    render();
    emitIfComplete();
  };

  const onTriggerPointerDown = (e: PointerEvent): void => {
    e.stopPropagation();
  };

  const onTriggerClick = (e: MouseEvent): void => {
    e.stopPropagation();
    if (destroyed || controller.isPaused || controller.isCompleted) return;
    onUserInteraction?.();
    controller.lockAll();
    render();
    emitIfComplete();
  };

  const onOverlayPointerDown = (e: PointerEvent): void => {
    if (
      e.target === triggerBtn ||
      (e.target instanceof Node && triggerBtn.contains(e.target))
    ) {
      return;
    }
    handleSurfacePointer(e.clientX, overlay.getBoundingClientRect());
  };

  const onCanvasPointerDown = (e: PointerEvent): void => {
    handleSurfacePointer(e.clientX, canvas.getBoundingClientRect());
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (destroyed || controller.isPaused || controller.isCompleted) return;
    if (e.repeat) return;

    if (mode.kind === 'cpu') {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        onUserInteraction?.();
        controller.lockPlayer(0);
        render();
        emitIfComplete();
      }
      return;
    }

    if (e.code === 'Space' || e.code === 'KeyW') {
      e.preventDefault();
      onUserInteraction?.();
      controller.lockPlayer(0);
      render();
      emitIfComplete();
    } else if (e.code === 'Enter' || e.code === 'ArrowUp') {
      e.preventDefault();
      onUserInteraction?.();
      controller.lockPlayer(1);
      render();
      emitIfComplete();
    }
  };

  triggerBtn.addEventListener('pointerdown', onTriggerPointerDown);
  triggerBtn.addEventListener('click', onTriggerClick);
  overlay.addEventListener('pointerdown', onOverlayPointerDown);
  canvas.addEventListener('pointerdown', onCanvasPointerDown);

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
  }

  render();

  const cleanupListeners = (): void => {
    triggerBtn.removeEventListener('pointerdown', onTriggerPointerDown);
    triggerBtn.removeEventListener('click', onTriggerClick);
    overlay.removeEventListener('pointerdown', onOverlayPointerDown);
    canvas.removeEventListener('pointerdown', onCanvasPointerDown);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown);
    }
  };

  return {
    render,
    hide() {
      cleanupListeners();
      overlay.style.display = 'none';
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cleanupListeners();
      overlay.remove();
    },
  };
}
