import { mountBattle } from '../../battle';
import type {
  BattleHandle,
  MatchResult,
  Mode,
  Settings,
  TopSpec,
  WorldState,
} from '../../contracts';
import { el } from '../dom';

export interface BattleViewOptions {
  specs: [TopSpec, TopSpec];
  mode: Mode;
  settings: Settings;
  streak: number;
  onFinish: (result: MatchResult) => void;
  onBack: () => void;
}

export interface BattleViewHandle {
  destroy(): void;
}

function formatSpecLabel(prefix: string, spec: TopSpec): string {
  return `${prefix} ${spec.ring.join('')}${spec.core}`;
}

export function mountBattleView(
  container: HTMLElement,
  options: BattleViewOptions,
): BattleViewHandle {
  const { specs, mode, settings, streak, onFinish, onBack } = options;

  let paused = false;
  let destroyed = false;
  let battleHandle: BattleHandle | null = null;

  const p1Name = el(
    'span',
    { class: 'hud-name' },
    formatSpecLabel('P1', specs[0]),
  );
  const p1Pct = el('span', { class: 'hud-pct tabular' }, '100%');
  const p1Fill = el('div', { class: 'hud-bar-fill' });
  const p1Hud = el(
    'div',
    { class: 'hud-player hud-player--p1' },
    el('div', { class: 'hud-player-head' }, p1Name, p1Pct),
    el('div', { class: 'hud-bar-track' }, p1Fill),
  );

  const p2Prefix = mode.kind === 'cpu' ? 'CPU' : 'P2';
  const p2Name = el(
    'span',
    { class: 'hud-name' },
    formatSpecLabel(p2Prefix, specs[1]),
  );
  const p2Pct = el('span', { class: 'hud-pct tabular' }, '100%');
  const p2Fill = el('div', { class: 'hud-bar-fill' });
  const p2Hud = el(
    'div',
    { class: 'hud-player hud-player--p2' },
    el('div', { class: 'hud-player-head' }, p2Name, p2Pct),
    el('div', { class: 'hud-bar-track' }, p2Fill),
  );

  const streakBadge = el(
    'span',
    {
      class: 'streak-badge tabular',
      hidden: streak <= 0,
      'data-testid': 'battle-streak',
    },
    `${streak}連勝`,
  );

  const pauseBtn = el(
    'button',
    {
      type: 'button',
      class: 'hud-btn',
      'aria-pressed': 'false',
      'aria-label': '対戦を一時停止',
      'data-testid': 'battle-pause',
    },
    '⏸ 一時停止',
  );

  const backBtn = el(
    'button',
    {
      type: 'button',
      class: 'hud-btn',
      'aria-label': 'セットアップ画面に戻る',
      'data-testid': 'battle-back',
    },
    '← 戻る',
  );

  const controls = el(
    'div',
    { class: 'battle-hud-controls' },
    streakBadge,
    pauseBtn,
    backBtn,
  );

  const hud = el(
    'header',
    { class: 'battle-hud', 'aria-label': 'バトルステータス' },
    p1Hud,
    controls,
    p2Hud,
  );

  const mountEl = el('div', {
    class: 'battle-mount',
    'data-testid': 'battle-mount',
  });

  const screen = el(
    'main',
    { class: 'battle-screen', 'data-testid': 'battle-screen' },
    hud,
    mountEl,
  );

  container.replaceChildren(screen);

  const updateHud = (state: Readonly<WorldState>): void => {
    if (destroyed) return;
    const [t0, t1] = state.tops;
    const ratio0 =
      t0.maxSpin > 0 ? Math.max(0, Math.min(1, t0.spin / t0.maxSpin)) : 0;
    const ratio1 =
      t1.maxSpin > 0 ? Math.max(0, Math.min(1, t1.spin / t1.maxSpin)) : 0;

    const pct0 = t0.out ? 0 : Math.round(ratio0 * 100);
    const pct1 = t1.out ? 0 : Math.round(ratio1 * 100);

    p1Fill.style.width = `${pct0}%`;
    p1Pct.textContent = t0.out ? 'OUT' : `${pct0}%`;

    p2Fill.style.width = `${pct1}%`;
    p2Pct.textContent = t1.out ? 'OUT' : `${pct1}%`;
  };

  pauseBtn.addEventListener('click', () => {
    if (destroyed || !battleHandle) return;
    paused = !paused;
    if (paused) {
      battleHandle.pause();
      pauseBtn.textContent = '▶ 再開';
      pauseBtn.setAttribute('aria-pressed', 'true');
      pauseBtn.setAttribute('aria-label', '対戦を再開');
    } else {
      battleHandle.resume();
      pauseBtn.textContent = '⏸ 一時停止';
      pauseBtn.setAttribute('aria-pressed', 'false');
      pauseBtn.setAttribute('aria-label', '対戦を一時停止');
    }
  });

  backBtn.addEventListener('click', () => {
    if (destroyed) return;
    onBack();
  });

  battleHandle = mountBattle({
    container: mountEl,
    config: { mode, specs },
    settings,
    onHud: updateHud,
    onFinish(result) {
      if (destroyed) return;
      onFinish(result);
    },
  });

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      battleHandle?.destroy();
      battleHandle = null;
    },
  };
}
