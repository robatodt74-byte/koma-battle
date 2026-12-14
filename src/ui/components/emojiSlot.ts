import type { SlotIndex } from '../../app/store';
import type { PlayerId, TopSpec } from '../../contracts';
import { firstGrapheme, isValidEmoji } from '../../core';
import { el } from '../dom';

export const SLOT_LABELS: Record<SlotIndex, string> = {
  0: '上',
  1: '右',
  2: '下',
  3: '左',
  4: '中央',
};

const DISPLAY_ORDER: readonly SlotIndex[] = [0, 3, 4, 1, 2];

export interface EmojiSlotGridOptions {
  player: PlayerId;
  initialSpec: TopSpec;
  activeSlot: SlotIndex | null;
  onSelectSlot: (slot: SlotIndex) => void;
  onChangeSlot: (slot: SlotIndex, emoji: string) => void;
  onClearSlot: (slot: SlotIndex) => void;
}

export interface EmojiSlotGridHandle {
  update(spec: TopSpec, activeSlot: SlotIndex | null): void;
  focusSlot(slot: SlotIndex): void;
}

function getSlotValue(spec: TopSpec, slot: SlotIndex): string {
  const val = slot === 4 ? spec.core : spec.ring[slot];
  return val === '❔' ? '' : val;
}

export function createEmojiSlotGrid(options: EmojiSlotGridOptions): {
  element: HTMLElement;
  handle: EmojiSlotGridHandle;
} {
  const {
    player,
    initialSpec,
    activeSlot,
    onSelectSlot,
    onChangeSlot,
    onClearSlot,
  } = options;

  let currentSpec = initialSpec;
  const cells = new Map<SlotIndex, HTMLElement>();
  const inputs = new Map<SlotIndex, HTMLInputElement>();
  const composing = new Map<SlotIndex, boolean>();

  const grid = el('div', {
    class: 'cross-grid',
    role: 'group',
    'aria-label': `プレイヤー${player + 1}の絵文字スロット`,
  });

  const playerLabel = player === 0 ? 'P1' : 'P2';

  for (const slot of DISPLAY_ORDER) {
    const label = SLOT_LABELS[slot];
    const input = el('input', {
      type: 'text',
      class: slot === 4 ? 'slot-input is-core' : 'slot-input',
      maxlength: 16,
      placeholder: '❔',
      value: getSlotValue(initialSpec, slot),
      'aria-label': `${playerLabel} ${label}の絵文字`,
      'data-testid': `slot-input-${player}-${slot}`,
    }) as HTMLInputElement;

    const clearBtn = el(
      'button',
      {
        type: 'button',
        class: 'slot-clear',
        'aria-label': `${playerLabel} ${label}をクリア`,
        'data-testid': `slot-clear-${player}-${slot}`,
      },
      '×',
    );

    const cell = el(
      'div',
      {
        class: 'slot-cell',
        'data-slot': String(slot),
        'data-active': activeSlot === slot ? 'true' : 'false',
      },
      input,
      clearBtn,
    );

    input.addEventListener('focus', () => {
      onSelectSlot(slot);
      input.select();
    });

    input.addEventListener('click', () => {
      onSelectSlot(slot);
    });

    input.addEventListener('compositionstart', () => {
      composing.set(slot, true);
    });

    input.addEventListener('compositionend', () => {
      composing.set(slot, false);
      const g = firstGrapheme(input.value);
      if (g && isValidEmoji(g)) {
        input.value = g;
        onChangeSlot(slot, g);
      }
    });

    input.addEventListener('input', () => {
      if (composing.get(slot)) return;
      const raw = input.value;
      if (!raw.trim()) return;
      const g = firstGrapheme(raw);
      if (g && isValidEmoji(g)) {
        onChangeSlot(slot, g);
      }
    });

    input.addEventListener('blur', () => {
      composing.set(slot, false);
      const raw = input.value;
      const g = firstGrapheme(raw);
      if (g && isValidEmoji(g)) {
        input.value = g;
        onChangeSlot(slot, g);
      } else {
        input.value = getSlotValue(currentSpec, slot);
      }
    });

    clearBtn.addEventListener('click', () => {
      onSelectSlot(slot);
      onClearSlot(slot);
      input.value = '';
    });

    cells.set(slot, cell);
    inputs.set(slot, input);
    grid.append(cell);
  }

  return {
    element: grid,
    handle: {
      update(nextSpec: TopSpec, nextActiveSlot: SlotIndex | null) {
        currentSpec = nextSpec;
        for (const slot of DISPLAY_ORDER) {
          const cell = cells.get(slot);
          const input = inputs.get(slot);
          if (cell) {
            cell.dataset.active = nextActiveSlot === slot ? 'true' : 'false';
          }
          if (input && document.activeElement !== input) {
            input.value = getSlotValue(nextSpec, slot);
          } else if (input && !composing.get(slot)) {
            const expected = getSlotValue(nextSpec, slot);
            if (input.value !== expected && expected !== '') {
              input.value = expected;
            }
          }
        }
      },
      focusSlot(slot: SlotIndex) {
        inputs.get(slot)?.focus();
      },
    },
  };
}
