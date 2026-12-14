import type { InputIntent, Mode, Phase, WorldState } from '../../contracts';
import type { Viewport } from '../renderer/coords';
import { createCpuController } from './cpu';
import { createGamepadController } from './gamepad';
import { createKeyboardController, KeyboardTracker } from './keyboard';
import { createPointerController, PointerInputManager } from './pointer';
import type { Controller, PointerGuide } from './types';

export type { Controller, PointerGuide } from './types';

export function clampIntent(intent: InputIntent): InputIntent {
  const x = Number.isFinite(intent.x) ? intent.x : 0;
  const y = Number.isFinite(intent.y) ? intent.y : 0;
  const len = Math.hypot(x, y);
  if (len === 0) return { x: 0, y: 0 };
  if (len > 1) return { x: x / len, y: y / len };
  return { x, y };
}

export function combineIntents(intents: readonly InputIntent[]): InputIntent {
  let x = 0;
  let y = 0;
  for (const intent of intents) {
    if (Number.isFinite(intent.x)) x += intent.x;
    if (Number.isFinite(intent.y)) y += intent.y;
  }
  return clampIntent({ x, y });
}

export interface BattleInputOptions {
  mode: Mode;
  canvas: HTMLCanvasElement;
  viewport: Viewport;
  getPhase: () => Phase;
}

export interface BattleInput {
  read(state: Readonly<WorldState>): [InputIntent, InputIntent];
  getVisualGuides(): PointerGuide[];
  destroy(): void;
}

export function createBattleInput(options: BattleInputOptions): BattleInput {
  const keyboard = new KeyboardTracker();
  const pointer = new PointerInputManager({
    canvas: options.canvas,
    viewport: options.viewport,
    mode: options.mode,
    getPhase: options.getPhase,
  });

  const p1Controllers: Controller[] = [
    createKeyboardController(keyboard, 0),
    createPointerController(pointer, 0),
    createGamepadController(0),
  ];

  const p2Controllers: Controller[] =
    options.mode.kind === 'cpu'
      ? [createCpuController(1, options.mode.difficulty)]
      : [
          createKeyboardController(keyboard, 1),
          createPointerController(pointer, 1),
          createGamepadController(1),
        ];

  return {
    read(state: Readonly<WorldState>): [InputIntent, InputIntent] {
      const p1 = combineIntents(p1Controllers.map((c) => c.read(state)));
      const p2 = combineIntents(p2Controllers.map((c) => c.read(state)));
      return [p1, p2];
    },
    getVisualGuides(): PointerGuide[] {
      return pointer.getVisualGuides();
    },
    destroy() {
      for (const c of p1Controllers) c.destroy();
      for (const c of p2Controllers) c.destroy();
      keyboard.destroy();
      pointer.destroy();
    },
  };
}
