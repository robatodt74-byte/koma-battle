import type { PlayerId, TopSpec } from '../../contracts';
import { computeStats, describeType, isUniformRing } from '../../core';
import { el } from '../dom';

export interface StatBarsHandle {
  update(spec: TopSpec): void;
}

interface StatRowRefs {
  fill: HTMLElement;
  val: HTMLElement;
}

export function createStatBars(
  player: PlayerId,
  initialSpec: TopSpec,
): { element: HTMLElement; handle: StatBarsHandle } {
  const typeBadge = el('span', {
    class: 'type-badge',
    'data-testid': `type-badge-${player}`,
  });
  const uniformBadge = el(
    'span',
    {
      class: 'uniform-badge',
      hidden: true,
      'data-testid': `uniform-badge-${player}`,
    },
    '★ 4つそろいボーナス',
  );

  const badges = el('div', { class: 'stat-badges' }, typeBadge, uniformBadge);
  const rowsWrap = el('div', { class: 'stat-rows' });

  const makeRow = (label: string): StatRowRefs => {
    const fill = el('div', { class: 'stat-fill' });
    const track = el('div', { class: 'stat-track' }, fill);
    const val = el('span', { class: 'stat-val tabular' });
    const row = el(
      'div',
      { class: 'stat-row' },
      el('span', { class: 'stat-name' }, label),
      track,
      val,
    );
    rowsWrap.append(row);
    return { fill, val };
  };

  const atkRow = makeRow('攻撃');
  const defRow = makeRow('防御');
  const staRow = makeRow('持久');

  const panel = el('div', { class: 'stat-panel' }, badges, rowsWrap);

  const update = (spec: TopSpec): void => {
    const stats = computeStats(spec);
    const label = describeType(stats);
    const uniform = isUniformRing(spec);

    typeBadge.textContent = label;
    uniformBadge.hidden = !uniform;

    const setRow = (row: StatRowRefs, value: number): void => {
      const pct = Math.max(0, Math.min(100, (value / 11) * 100));
      row.fill.style.width = `${pct.toFixed(1)}%`;
      row.val.textContent = value.toFixed(1);
    };

    setRow(atkRow, stats.atk);
    setRow(defRow, stats.def);
    setRow(staRow, stats.sta);
  };

  update(initialSpec);

  return {
    element: panel,
    handle: { update },
  };
}
