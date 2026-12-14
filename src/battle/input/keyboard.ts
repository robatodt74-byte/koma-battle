import type { InputIntent, PlayerId, WorldState } from '../../contracts';
import type { Controller } from './types';

const P1_CODES = {
  up: 'KeyW',
  left: 'KeyA',
  down: 'KeyS',
  right: 'KeyD',
} as const;

const P2_CODES = {
  up: 'ArrowUp',
  left: 'ArrowLeft',
  down: 'ArrowDown',
  right: 'ArrowRight',
} as const;

const PREVENT_SCROLL_CODES = new Set<string>([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export class KeyboardTracker {
  private readonly held = new Set<string>();
  private destroyed = false;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.destroyed || isEditableTarget(e.target)) return;
    if (PREVENT_SCROLL_CODES.has(e.code)) {
      e.preventDefault();
    }
    this.held.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private readonly onClear = (): void => {
    this.held.clear();
  };

  private readonly onVisibility = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      this.held.clear();
    }
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onClear);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
    }
  }

  readPlayer(id: PlayerId): InputIntent {
    const map = id === 0 ? P1_CODES : P2_CODES;
    let x = 0;
    let y = 0;
    if (this.held.has(map.left)) x -= 1;
    if (this.held.has(map.right)) x += 1;
    if (this.held.has(map.up)) y -= 1;
    if (this.held.has(map.down)) y += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.held.clear();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onClear);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
    }
  }
}

export function createKeyboardController(
  tracker: KeyboardTracker,
  id: PlayerId,
): Controller {
  return {
    read(_state: Readonly<WorldState>): InputIntent {
      return tracker.readPlayer(id);
    },
    destroy() {
      // Shared tracker lifecycle is managed by the input aggregator.
    },
  };
}
