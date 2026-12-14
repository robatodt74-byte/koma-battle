import type { FinishKind, MatchResult, Mode, TopSpec } from '../../contracts';
import type { MatchRecord } from '../../storage';
import { el } from '../dom';

function finishKindLabel(kind: FinishKind): string {
  switch (kind) {
    case 'over':
      return 'オーバーフィニッシュ！';
    case 'spin':
      return 'スピンフィニッシュ！';
    case 'timeout':
      return 'タイムアウト判定！';
    case 'draw':
      return '引き分け！';
  }
}

function winnerHeadline(result: MatchResult, mode: Mode): string {
  if (result.winner === null) return 'DRAW';
  if (result.winner === 0) return 'PLAYER 1 WIN!';
  return mode.kind === 'cpu' ? 'CPU WIN!' : 'PLAYER 2 WIN!';
}

function formatTopEmojis(spec: TopSpec): string {
  return `${spec.ring.join('')} ${spec.core}`;
}

export interface ResultScreenOptions {
  result: MatchResult;
  mode: Mode;
  specs: [TopSpec, TopSpec];
  record: MatchRecord;
  onRematch: () => void;
  onBackToSetup: () => void;
  onShare: () => void;
}

export function mountResultScreen(
  container: HTMLElement,
  options: ResultScreenOptions,
): void {
  const { result, mode, specs, record, onRematch, onBackToSetup, onShare } =
    options;

  const badge = el(
    'span',
    { class: 'result-finish-badge' },
    finishKindLabel(result.kind),
  );
  const headline = el(
    'h1',
    { class: 'result-headline', 'data-testid': 'result-headline' },
    winnerHeadline(result, mode),
  );

  const liveSummary = el(
    'div',
    {
      role: 'status',
      'aria-live': 'polite',
      style: 'display: contents;',
    },
    badge,
    headline,
  );

  const p2Name = mode.kind === 'cpu' ? 'CPU' : 'PLAYER 2';
  const matchup = el(
    'div',
    { class: 'result-matchup' },
    el(
      'div',
      { class: 'result-top-summary' },
      el('span', { class: 'result-top-label is-p1' }, 'PLAYER 1'),
      el('span', { class: 'result-top-emojis' }, formatTopEmojis(specs[0])),
    ),
    el('span', { class: 'result-vs' }, 'VS'),
    el(
      'div',
      { class: 'result-top-summary' },
      el('span', { class: 'result-top-label is-p2' }, p2Name),
      el('span', { class: 'result-top-emojis' }, formatTopEmojis(specs[1])),
    ),
  );

  const metrics = el(
    'div',
    { class: 'result-metrics' },
    el(
      'div',
      { class: 'result-metric-box' },
      el('span', { class: 'result-metric-label' }, '試合時間'),
      el(
        'span',
        { class: 'result-metric-value tabular' },
        `${result.durationSec.toFixed(1)}秒`,
      ),
    ),
    el(
      'div',
      { class: 'result-metric-box' },
      el('span', { class: 'result-metric-label' }, '通算成績'),
      el(
        'span',
        { class: 'result-metric-value tabular' },
        `${record.wins}勝 ${record.losses}敗 ${record.draws}分（${record.streak}連勝）`,
      ),
    ),
  );

  const rematchBtn = el(
    'button',
    {
      type: 'button',
      class: 'result-primary-btn',
      'data-testid': 'rematch-btn',
    },
    'もう一回',
  );
  rematchBtn.addEventListener('click', onRematch);

  const backBtn = el(
    'button',
    {
      type: 'button',
      class: 'result-secondary-btn',
      'data-testid': 'back-setup-btn',
    },
    'コマを作り直す',
  );
  backBtn.addEventListener('click', onBackToSetup);

  const shareBtn = el(
    'button',
    {
      type: 'button',
      class: 'result-secondary-btn',
      'data-testid': 'result-share-btn',
      'aria-label': 'コマをURLで共有',
    },
    '🔗 共有',
  );
  shareBtn.addEventListener('click', onShare);

  const actions = el(
    'div',
    { class: 'result-actions' },
    rematchBtn,
    el('div', { class: 'result-secondary-row' }, backBtn, shareBtn),
  );

  const card = el(
    'section',
    {
      class: 'result-card',
      'data-winner': result.winner === null ? 'draw' : String(result.winner),
    },
    liveSummary,
    matchup,
    metrics,
    actions,
  );

  const screen = el(
    'main',
    { class: 'result-screen', 'data-testid': 'result-screen' },
    card,
  );
  container.replaceChildren(screen);
  rematchBtn.focus();
}
