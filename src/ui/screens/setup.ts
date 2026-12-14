import type { AppState, SlotIndex } from '../../app/store';
import type {
  Difficulty,
  Emoji,
  Mode,
  PlayerId,
  TopSpec,
} from '../../contracts';
import {
  createEmojiPicker,
  type EmojiPickerTarget,
} from '../components/emojiPicker';
import {
  createEmojiSlotGrid,
  type EmojiSlotGridHandle,
} from '../components/emojiSlot';
import { createStatBars, type StatBarsHandle } from '../components/statBars';
import {
  createTopPreview,
  type TopPreviewHandle,
} from '../components/topPreview';
import { el } from '../dom';

interface PresetItem {
  id: string;
  label: string;
  spec: TopSpec;
}

const PRESETS: readonly PresetItem[] = [
  {
    id: 'classic',
    label: '元祖風車',
    spec: { ring: ['👆', '👉', '👇', '👈'], core: '😁' },
  },
  {
    id: 'flame',
    label: '炎の鬼',
    spec: { ring: ['🔥', '🔥', '🔥', '🔥'], core: '😈' },
  },
  {
    id: 'thunder',
    label: '雷忍者',
    spec: { ring: ['⚡', '🗡️', '⚡', '🗡️'], core: '🥷' },
  },
  {
    id: 'fortress',
    label: '鉄壁亀',
    spec: { ring: ['🛡️', '🪨', '🛡️', '🪨'], core: '🐢' },
  },
];

const RANDOM_RING_POOL: readonly Emoji[] = [
  '👆',
  '👉',
  '👇',
  '👈',
  '🔥',
  '⚡',
  '⚔️',
  '🗡️',
  '🛡️',
  '🌀',
  '⭐',
  '💎',
  '🌪️',
  '🍣',
  '🍙',
  '🍕',
  '🍌',
  '🐉',
  '🐢',
  '🦀',
  '🦈',
  '🧨',
  '🪨',
  '❄️',
];

const RANDOM_CORE_POOL: readonly Emoji[] = [
  '😁',
  '😈',
  '🤖',
  '👹',
  '🥷',
  '😎',
  '🤡',
  '👻',
  '💀',
  '🗿',
  '🐸',
  '🦊',
];

const DIFFICULTIES: readonly { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'かんたん' },
  { id: 'normal', label: 'ふつう' },
  { id: 'hard', label: 'むずかしい' },
];

function randomFrom<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function makeRandomSpec(): TopSpec {
  return {
    ring: [
      randomFrom(RANDOM_RING_POOL),
      randomFrom(RANDOM_RING_POOL),
      randomFrom(RANDOM_RING_POOL),
      randomFrom(RANDOM_RING_POOL),
    ],
    core: randomFrom(RANDOM_CORE_POOL),
  };
}

export interface SetupScreenOptions {
  initialState: Readonly<AppState>;
  onChangeSlot: (player: PlayerId, slot: SlotIndex, emoji: string) => void;
  onClearSlot: (player: PlayerId, slot: SlotIndex) => void;
  onSetSpec: (player: PlayerId, spec: TopSpec) => void;
  onChangeMode: (mode: Mode) => void;
  onOpenSettings: (trigger: HTMLElement) => void;
  onShare: () => void;
  onStartBattle: () => void;
}

export interface SetupScreenHandle {
  update(state: Readonly<AppState>): void;
  destroy(): void;
}

export function mountSetupScreen(
  container: HTMLElement,
  options: SetupScreenOptions,
): SetupScreenHandle {
  let currentState = options.initialState;
  let target: EmojiPickerTarget = { player: 0, slot: 0 };

  const shareBtn = el(
    'button',
    {
      type: 'button',
      class: 'console-btn',
      'aria-label': 'コマをURLで共有',
      'data-testid': 'share-btn',
    },
    '🔗 URL共有',
  );
  shareBtn.addEventListener('click', options.onShare);

  const settingsBtn = el(
    'button',
    {
      type: 'button',
      class: 'console-btn',
      'aria-label': '設定を開く',
      'data-testid': 'settings-btn',
    },
    '⚙️ 設定',
  );
  settingsBtn.addEventListener('click', () => {
    options.onOpenSettings(settingsBtn);
  });

  const brandMark = el(
    'div',
    { class: 'brand-mark', 'aria-hidden': 'true' },
    el('img', { src: '/favicon.svg', alt: '' }),
  );
  const title = el(
    'h1',
    { class: 'setup-title' },
    '風車',
    el('span', { class: 'setup-title-accent' }, 'ベーゴマ'),
    'バトル',
  );
  const header = el(
    'header',
    { class: 'setup-header' },
    el('div', { class: 'brand-lockup' }, brandMark, title),
    el('div', { class: 'header-actions' }, shareBtn, settingsBtn),
  );

  // Mode & Difficulty selector
  const cpuBtn = el(
    'button',
    {
      type: 'button',
      class: 'mode-btn',
      'data-testid': 'mode-cpu',
      'aria-pressed': currentState.mode.kind === 'cpu' ? 'true' : 'false',
    },
    '1P vs CPU',
  );
  const local2pBtn = el(
    'button',
    {
      type: 'button',
      class: 'mode-btn',
      'data-testid': 'mode-2p',
      'aria-pressed': currentState.mode.kind === 'local2p' ? 'true' : 'false',
    },
    '2P 対戦',
  );

  cpuBtn.addEventListener('click', () => {
    const difficulty =
      currentState.mode.kind === 'cpu'
        ? currentState.mode.difficulty
        : 'normal';
    options.onChangeMode({ kind: 'cpu', difficulty });
  });
  local2pBtn.addEventListener('click', () => {
    options.onChangeMode({ kind: 'local2p' });
  });

  const diffGroup = el(
    'div',
    {
      class: 'difficulty-group',
      role: 'group',
      'aria-label': 'CPUの強さ',
    },
    el('span', { class: 'difficulty-label' }, 'CPU強さ:'),
  );
  const diffButtons = new Map<Difficulty, HTMLButtonElement>();
  for (const d of DIFFICULTIES) {
    const btn = el(
      'button',
      {
        type: 'button',
        class: 'diff-btn',
        'data-testid': `diff-${d.id}`,
        'aria-pressed': 'false',
      },
      d.label,
    ) as HTMLButtonElement;
    btn.addEventListener('click', () => {
      options.onChangeMode({ kind: 'cpu', difficulty: d.id });
    });
    diffButtons.set(d.id, btn);
    diffGroup.append(btn);
  }

  const modeBar = el(
    'div',
    { class: 'mode-bar' },
    el(
      'div',
      { class: 'segmented-group', role: 'group', 'aria-label': '対戦モード' },
      cpuBtn,
      local2pBtn,
    ),
    diffGroup,
  );

  // Player cards
  interface CardRefs {
    tagLabel: HTMLElement;
    preview: TopPreviewHandle;
    slots: EmojiSlotGridHandle;
    stats: StatBarsHandle;
  }
  const cardRefs = new Map<PlayerId, CardRefs>();
  const workshopGrid = el('div', { class: 'workshop-grid' });

  for (const player of [0, 1] as const) {
    const spec = currentState.specs[player];
    const tagLabel = el('span', undefined, player === 0 ? 'PLAYER 1' : 'CPU');
    const cardHeader = el(
      'div',
      { class: 'card-header' },
      el(
        'div',
        { class: 'player-tag' },
        el('span', { class: 'player-dot', 'aria-hidden': 'true' }),
        tagLabel,
      ),
      el('span', { class: 'card-subhint' }, '周り4つ＋中心1つ'),
    );

    const preview = createTopPreview(
      player,
      spec,
      currentState.settings.reducedMotion,
    );
    const slots = createEmojiSlotGrid({
      player,
      initialSpec: spec,
      activeSlot: target.player === player ? target.slot : null,
      onSelectSlot(slot) {
        target = { player, slot };
        syncViews();
      },
      onChangeSlot(slot, emoji) {
        target = { player, slot };
        options.onChangeSlot(player, slot, emoji);
      },
      onClearSlot(slot) {
        target = { player, slot };
        options.onClearSlot(player, slot);
      },
    });

    const bench = el(
      'div',
      { class: 'workshop-bench' },
      preview.element,
      slots.element,
    );
    const stats = createStatBars(player, spec);

    const randBtn = el(
      'button',
      {
        type: 'button',
        class: 'chip-btn is-random',
        'data-testid': `random-${player}`,
        'aria-label': `${player === 0 ? 'P1' : '相手'}のコマをランダム作成`,
      },
      '🎲 ランダム',
    );
    randBtn.addEventListener('click', () => {
      options.onSetSpec(player, makeRandomSpec());
    });

    const actions = el('div', { class: 'card-actions' }, randBtn);
    for (const preset of PRESETS) {
      const pBtn = el(
        'button',
        {
          type: 'button',
          class: 'chip-btn',
          'data-testid': `preset-${player}-${preset.id}`,
          'aria-label': `${player === 0 ? 'P1' : '相手'}に${preset.label}をセット`,
        },
        preset.label,
      );
      pBtn.addEventListener('click', () => {
        options.onSetSpec(player, {
          ring: [...preset.spec.ring],
          core: preset.spec.core,
        });
      });
      actions.append(pBtn);
    }

    const card = el(
      'section',
      {
        class: 'player-card',
        'data-player': String(player),
        'data-testid': `player-card-${player}`,
      },
      cardHeader,
      bench,
      stats.element,
      actions,
    );

    cardRefs.set(player, {
      tagLabel,
      preview: preview.handle,
      slots: slots.handle,
      stats: stats.handle,
    });
    workshopGrid.append(card);
  }

  // Shared Emoji Picker
  const picker = createEmojiPicker({
    initialTarget: target,
    initialMode: currentState.mode,
    initialRecent: currentState.recentEmojis,
    onPick(emoji) {
      const currentTarget = target;
      options.onChangeSlot(currentTarget.player, currentTarget.slot, emoji);
      const nextSlot = ((currentTarget.slot + 1) % 5) as SlotIndex;
      target = { player: currentTarget.player, slot: nextSlot };
      syncViews();
    },
  });

  // Launch dock
  const startBtn = el(
    'button',
    {
      type: 'button',
      id: 'go',
      class: 'btn-launch',
      'data-testid': 'start-battle',
    },
    'ゴーシュート！',
  );
  startBtn.addEventListener('click', options.onStartBattle);

  const recordPill = el('span', { class: 'record-pill tabular' });
  const controlHint = el('span', undefined);
  const launchDock = el(
    'div',
    { class: 'launch-dock' },
    startBtn,
    el('div', { class: 'launch-meta' }, recordPill, controlHint),
  );

  const screen = el(
    'main',
    { class: 'setup-screen', 'data-testid': 'setup-screen' },
    header,
    modeBar,
    workshopGrid,
    picker.element,
    launchDock,
  );
  container.replaceChildren(screen);

  const syncViews = (): void => {
    const isCpu = currentState.mode.kind === 'cpu';
    cpuBtn.setAttribute('aria-pressed', isCpu ? 'true' : 'false');
    local2pBtn.setAttribute('aria-pressed', isCpu ? 'false' : 'true');
    diffGroup.hidden = !isCpu;

    const activeDiff =
      currentState.mode.kind === 'cpu'
        ? currentState.mode.difficulty
        : 'normal';
    for (const [id, btn] of diffButtons) {
      btn.setAttribute(
        'aria-pressed',
        isCpu && id === activeDiff ? 'true' : 'false',
      );
    }

    for (const player of [0, 1] as const) {
      const ref = cardRefs.get(player);
      if (!ref) continue;
      if (player === 1) {
        ref.tagLabel.textContent = isCpu ? 'CPU' : 'PLAYER 2';
      }
      const spec = currentState.specs[player];
      ref.preview.update(spec, currentState.settings.reducedMotion);
      ref.slots.update(spec, target.player === player ? target.slot : null);
      ref.stats.update(spec);
    }

    picker.handle.update(target, currentState.mode, currentState.recentEmojis);

    const rec = currentState.record;
    const streakSuffix = rec.streak > 1 ? `（${rec.streak}連勝中）` : '';
    recordPill.textContent = `通算 ${rec.wins}勝 ${rec.losses}敗 ${rec.draws}分${streakSuffix}`;
    controlHint.textContent = isCpu
      ? '操作: ドラッグ／タッチ・WASD・ゲームパッド'
      : '操作: P1(WASD / 左半分タッチ) ／ P2(矢印 / 右半分タッチ)';
  };

  syncViews();

  return {
    update(nextState: Readonly<AppState>) {
      currentState = nextState;
      syncViews();
    },
    destroy() {
      for (const ref of cardRefs.values()) {
        ref.preview.destroy();
      }
    },
  };
}
