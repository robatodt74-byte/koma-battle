import type { SlotIndex } from '../../app/store';
import type { Emoji, Mode, PlayerId } from '../../contracts';
import { clear, el } from '../dom';
import { SLOT_LABELS } from './emojiSlot';

interface Category {
  id: string;
  label: string;
  emojis: readonly Emoji[];
}

const CATEGORIES: readonly Category[] = [
  { id: 'recent', label: '最近', emojis: [] },
  {
    id: 'classic',
    label: '定番',
    emojis: [
      '👆',
      '👉',
      '👇',
      '👈',
      '🫵',
      '🌀',
      '⭐',
      '🔥',
      '⚡',
      '💎',
      '👊',
      '✊',
    ],
  },
  {
    id: 'arms',
    label: '武器・属性',
    emojis: ['⚔️', '🗡️', '🛡️', '🪓', '🧨', '🌪️', '❄️', '🌊', '☄️', '💣', '🪨', '⚙️'],
  },
  {
    id: 'food',
    label: 'たべもの',
    emojis: [
      '🍣',
      '🍙',
      '🍕',
      '🍌',
      '🌶️',
      '🍩',
      '🍔',
      '🍡',
      '🍎',
      '🍋',
      '🥑',
      '💩',
    ],
  },
  {
    id: 'creatures',
    label: '生き物',
    emojis: [
      '🐉',
      '🐢',
      '🦀',
      '🐟',
      '🐸',
      '🐍',
      '🐱',
      '🦊',
      '🦈',
      '🐝',
      '🦄',
      '👨‍👩‍👧',
    ],
  },
  {
    id: 'cores',
    label: '顔・コア',
    emojis: [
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
      '🌝',
      '👍🏽',
    ],
  },
];

export interface EmojiPickerTarget {
  player: PlayerId;
  slot: SlotIndex;
}

export interface EmojiPickerOptions {
  initialTarget: EmojiPickerTarget;
  initialMode: Mode;
  initialRecent: readonly Emoji[];
  onPick: (emoji: Emoji) => void;
}

export interface EmojiPickerHandle {
  update(target: EmojiPickerTarget, mode: Mode, recent: readonly Emoji[]): void;
}

export function createEmojiPicker(options: EmojiPickerOptions): {
  element: HTMLElement;
  handle: EmojiPickerHandle;
} {
  let activeCategoryId = 'classic';
  let currentTarget = options.initialTarget;
  let currentMode = options.initialMode;
  let currentRecent = [...options.initialRecent];

  const targetPill = el('span', {
    class: 'target-pill',
    'data-player': String(currentTarget.player),
  });
  const targetWrap = el(
    'div',
    { class: 'picker-target' },
    el('span', undefined, '入力先:'),
    targetPill,
  );
  const hint = el(
    'span',
    { class: 'picker-hint' },
    'タップで入力して次のマスへ進みます',
  );
  const header = el('div', { class: 'picker-header' }, targetWrap, hint);

  const tabsRow = el('div', {
    class: 'picker-tabs',
    role: 'tablist',
    'aria-label': '絵文字カテゴリ',
  });
  const grid = el('div', { class: 'picker-grid' });
  const emptyNote = el(
    'p',
    { class: 'picker-empty', hidden: true },
    'まだ使った絵文字はありません。他のタブから選べます。',
  );

  const root = el(
    'section',
    {
      class: 'emoji-picker',
      'aria-label': '絵文字パレット',
      'data-testid': 'emoji-picker',
    },
    header,
    tabsRow,
    grid,
    emptyNote,
  );

  const tabButtons = new Map<string, HTMLButtonElement>();
  for (const cat of CATEGORIES) {
    const btn = el(
      'button',
      {
        type: 'button',
        class: 'picker-tab',
        role: 'tab',
        'aria-selected': cat.id === activeCategoryId ? 'true' : 'false',
        'data-testid': `picker-tab-${cat.id}`,
      },
      cat.label,
    ) as HTMLButtonElement;
    btn.addEventListener('click', () => {
      activeCategoryId = cat.id;
      render();
    });
    tabButtons.set(cat.id, btn);
    tabsRow.append(btn);
  }

  const render = (): void => {
    const pName =
      currentTarget.player === 0
        ? 'P1'
        : currentMode.kind === 'cpu'
          ? 'CPU'
          : 'P2';
    targetPill.dataset.player = String(currentTarget.player);
    targetPill.textContent = `${pName} ・ ${SLOT_LABELS[currentTarget.slot]}`;

    for (const cat of CATEGORIES) {
      const btn = tabButtons.get(cat.id);
      if (btn) {
        btn.setAttribute(
          'aria-selected',
          cat.id === activeCategoryId ? 'true' : 'false',
        );
      }
    }

    const emojis =
      activeCategoryId === 'recent'
        ? currentRecent
        : (CATEGORIES.find((c) => c.id === activeCategoryId)?.emojis ?? []);

    clear(grid);
    if (emojis.length === 0) {
      emptyNote.hidden = false;
      return;
    }
    emptyNote.hidden = true;

    for (const emoji of emojis) {
      const btn = el(
        'button',
        {
          type: 'button',
          class: 'picker-emoji-btn',
          'aria-label': `${emoji} を入力`,
          'data-emoji': emoji,
        },
        emoji,
      );
      btn.addEventListener('click', () => {
        options.onPick(emoji);
      });
      grid.append(btn);
    }
  };

  render();

  return {
    element: root,
    handle: {
      update(target: EmojiPickerTarget, mode: Mode, recent: readonly Emoji[]) {
        currentTarget = target;
        currentMode = mode;
        currentRecent = [...recent];
        render();
      },
    },
  };
}
