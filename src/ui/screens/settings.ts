import type { Settings } from '../../contracts';
import { el } from '../dom';

export interface SettingsDialogOptions {
  initialSettings: Settings;
  trigger: HTMLElement | null;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onResetRecord: () => void;
  onClose: () => void;
}

export interface SettingsDialogHandle {
  close(): void;
}

export function openSettingsDialog(
  options: SettingsDialogOptions,
): SettingsDialogHandle {
  const { initialSettings, trigger, onUpdateSettings, onResetRecord, onClose } =
    options;

  let closed = false;

  const title = el(
    'h2',
    { id: 'settings-dialog-title', class: 'modal-title' },
    '設定',
  );
  const closeBtn = el(
    'button',
    {
      type: 'button',
      class: 'modal-close',
      'aria-label': '設定を閉じる',
      'data-testid': 'settings-close',
    },
    '✕',
  );

  const makeToggle = (
    id: string,
    label: string,
    desc: string,
    checked: boolean,
    testId: string,
    onChange: (next: boolean) => void,
  ): HTMLElement => {
    const input = el('input', {
      id,
      type: 'checkbox',
      class: 'setting-switch',
      checked,
      'data-testid': testId,
    }) as HTMLInputElement;
    input.checked = checked;
    input.addEventListener('change', () => {
      onChange(input.checked);
    });

    return el(
      'label',
      { class: 'setting-row', for: id },
      el(
        'span',
        { class: 'setting-copy' },
        el('span', { class: 'setting-label' }, label),
        el('span', { class: 'setting-desc' }, desc),
      ),
      input,
    );
  };

  const soundRow = makeToggle(
    'opt-sound',
    '効果音',
    '回転音や衝突音（WebAudio合成）',
    initialSettings.sound,
    'setting-sound',
    (sound) => onUpdateSettings({ sound }),
  );

  const hapticsRow = makeToggle(
    'opt-haptics',
    '振動',
    '対応端末で衝撃時にバイブレーション',
    initialSettings.haptics,
    'setting-haptics',
    (haptics) => onUpdateSettings({ haptics }),
  );

  const reducedMotionRow = makeToggle(
    'opt-reduced-motion',
    '動きを減らす',
    'プレビュー回転・画面揺れ・ヒットストップを抑制',
    initialSettings.reducedMotion,
    'setting-reduced-motion',
    (reducedMotion) => onUpdateSettings({ reducedMotion }),
  );

  const resetBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn-danger-outline',
      'data-testid': 'reset-record-btn',
    },
    '通算戦績をリセット',
  );
  const feedback = el('p', {
    class: 'settings-feedback',
    'aria-live': 'polite',
  });

  resetBtn.addEventListener('click', () => {
    onResetRecord();
    feedback.textContent = '通算戦績をリセットしました';
  });

  const panel = el(
    'div',
    {
      class: 'modal-panel',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'settings-dialog-title',
      'data-testid': 'settings-dialog',
    },
    el('div', { class: 'modal-header' }, title, closeBtn),
    el(
      'div',
      { class: 'settings-list' },
      soundRow,
      hapticsRow,
      reducedMotionRow,
    ),
    el('div', { class: 'settings-danger-zone' }, resetBtn, feedback),
  );

  const backdrop = el('div', { class: 'modal-backdrop' }, panel);

  const doClose = (): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    trigger?.focus();
    onClose();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      doClose();
    }
  };

  closeBtn.addEventListener('click', doClose);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      doClose();
    }
  });
  document.addEventListener('keydown', onKeyDown);

  document.body.append(backdrop);
  closeBtn.focus();

  return { close: doClose };
}
