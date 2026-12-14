import { DEFAULT_P1_SPEC, DEFAULT_P2_SPEC } from '../core';
import { buildShareUrl, encodeShareHash } from '../storage';
import {
  type BattleViewHandle,
  mountBattleView,
  mountResultScreen,
  mountSetupScreen,
  openSettingsDialog,
  type SettingsDialogHandle,
  type SetupScreenHandle,
} from '../ui';
import { type ScreenName, ScreenRouter } from './router';
import { AppStore } from './store';

export { type ScreenName, ScreenRouter } from './router';
export { type AppState, AppStore, type SlotIndex } from './store';

export function mountApp(root: HTMLElement): () => void {
  const store = new AppStore();
  const router = new ScreenRouter();

  let setupHandle: SetupScreenHandle | null = null;
  let battleHandle: BattleViewHandle | null = null;
  let settingsDialog: SettingsDialogHandle | null = null;

  const toast = document.createElement('div');
  toast.className = 'toast-banner';
  toast.hidden = true;
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  document.body.append(toast);

  let toastTimer = 0;
  const showToast = (message: string): void => {
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.hidden = true;
    }, 2400);
  };

  const handleShare = async (): Promise<void> => {
    const specs = store.getState().specs;
    const hash = encodeShareHash(specs);
    try {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}${hash}`,
      );
    } catch {
      // Ignore history errors in restricted contexts.
    }

    const url = buildShareUrl(specs);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast('共有URLをコピーしました！');
        return;
      }
    } catch {
      // Fallback when clipboard permission is unavailable (e.g., headless).
    }
    showToast('共有URLをアドレスバーに設定しました');
  };

  const cleanupActiveScreen = (): void => {
    setupHandle?.destroy();
    setupHandle = null;
    battleHandle?.destroy();
    battleHandle = null;
  };

  const renderScreen = (screen: ScreenName): void => {
    settingsDialog?.close();
    settingsDialog = null;
    cleanupActiveScreen();

    const state = store.getState();

    if (screen === 'setup') {
      setupHandle = mountSetupScreen(root, {
        initialState: state,
        onChangeSlot(player, slot, emoji) {
          store.setSlot(player, slot, emoji, true);
        },
        onClearSlot(player, slot) {
          const fallback = player === 0 ? DEFAULT_P1_SPEC : DEFAULT_P2_SPEC;
          const clearedToken = slot === 4 ? fallback.core : fallback.ring[slot];
          // Use '❔' so clear visually empties the slot while keeping TopSpec battle-safe
          if (clearedToken) {
            store.setSlot(player, slot, '❔', false);
          }
        },
        onSetSpec(player, spec) {
          store.setSpec(player, spec);
        },
        onChangeMode(mode) {
          store.setMode(mode);
        },
        onOpenSettings(trigger) {
          if (settingsDialog) return;
          settingsDialog = openSettingsDialog({
            initialSettings: store.getState().settings,
            trigger,
            onUpdateSettings(patch) {
              store.updateSettings(patch);
            },
            onResetRecord() {
              store.resetRecord();
            },
            onClose() {
              settingsDialog = null;
            },
          });
        },
        onShare() {
          void handleShare();
        },
        onStartBattle() {
          router.navigate('battle');
        },
      });
      return;
    }

    if (screen === 'battle') {
      battleHandle = mountBattleView(root, {
        specs: state.specs,
        mode: state.mode,
        settings: state.settings,
        streak: state.record.streak,
        onFinish(result) {
          store.recordMatch(result);
          router.navigate('result', { replace: true });
        },
        onBack() {
          router.backToSetup();
        },
      });
      return;
    }

    // Result screen
    const result = state.lastResult;
    if (!result) {
      router.navigate('setup', { replace: true });
      return;
    }

    mountResultScreen(root, {
      result,
      mode: state.mode,
      specs: state.specs,
      record: state.record,
      onRematch() {
        router.navigate('battle', { replace: true });
      },
      onBackToSetup() {
        router.backToSetup();
      },
      onShare() {
        void handleShare();
      },
    });
  };

  const unsubStore = store.subscribe((nextState) => {
    setupHandle?.update(nextState);
  });

  const unsubRouter = router.subscribe((nextScreen) => {
    renderScreen(nextScreen);
  });

  const onHashChange = (): void => {
    if (store.applyShareHash(window.location.hash)) {
      if (router.screen !== 'setup') {
        router.navigate('setup', { replace: true });
      }
      showToast('共有コマを読み込みました');
    }
  };
  window.addEventListener('hashchange', onHashChange);

  renderScreen(router.screen);

  return () => {
    window.removeEventListener('hashchange', onHashChange);
    unsubStore();
    unsubRouter();
    settingsDialog?.close();
    cleanupActiveScreen();
    router.destroy();
    window.clearTimeout(toastTimer);
    toast.remove();
  };
}
