import type { BattleOptions, MountBattle } from '../contracts';
import { createEngine } from '../core';

export const mountBattle: MountBattle = (opts: BattleOptions) => {
  const engine = createEngine({
    mode: opts.config.mode,
    specs: opts.config.specs,
    launchPower: [0.85, 0.85],
    seed: 1,
  });

  const placeholder = document.createElement('div');
  placeholder.textContent = 'Battle stub';
  opts.container.replaceChildren(placeholder);
  opts.onHud(engine.state);

  return {
    pause() {},
    resume() {},
    destroy() {
      opts.container.replaceChildren();
    },
  };
};
