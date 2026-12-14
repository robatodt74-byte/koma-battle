import type {
  BattleHandle,
  BattleOptions,
  InputIntent,
  MatchConfig,
  MatchResult,
  MountBattle,
  Phase,
  WorldState,
} from '../contracts';
import { createEngine } from '../core';
import { AudioController } from './audio';
import { HapticsController } from './haptics';
import { createBattleInput } from './input';
import { LaunchController, mountLaunchOverlay } from './launch';
import { createBattleLoop } from './loop';
import { renderBattleScene } from './renderer';
import { createViewport } from './renderer/coords';
import { EffectsManager } from './renderer/effects';

const HUD_THROTTLE_MS = 40; // ~25Hz
const FIGHT_BANNER_DURATION_SEC = 0.6;
const FINISH_CLIMAX_DELAY_SEC = 0.7;

function makeSeed(): number {
  const mixed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  return mixed || 1;
}

function getCountdownText(tSec: number): '3' | '2' | '1' {
  if (tSec < 0.73) return '3';
  if (tSec < 1.46) return '2';
  return '1';
}

function getFinishBannerText(result: MatchResult): string {
  switch (result.kind) {
    case 'over':
      return 'オーバーフィニッシュ！';
    case 'spin':
      return 'スピンフィニッシュ！';
    case 'draw':
      return '引き分け！';
    case 'timeout':
      return 'タイムアップ！';
  }
}

export const mountBattle: MountBattle = (opts: BattleOptions): BattleHandle => {
  const { container, config, settings, onHud, onFinish } = opts;

  const seed = makeSeed();
  const baseConfig = (launchPower: [number, number]): MatchConfig => ({
    mode: config.mode,
    specs: config.specs,
    launchPower,
    seed,
  });

  const engine = createEngine(baseConfig([0.85, 0.85]));

  // Self-contained battle DOM inside opts.container
  const root = document.createElement('div');
  root.dataset.testid = 'battle-root';
  root.style.cssText = [
    'position: relative',
    'width: 100%',
    'height: 100%',
    'min-height: 240px',
    'overflow: hidden',
    'background: #14161f',
    'user-select: none',
    '-webkit-user-select: none',
    'touch-action: none',
  ].join(';');

  const canvas = document.createElement('canvas');
  canvas.dataset.testid = 'battle-canvas';
  canvas.style.cssText =
    'width: 100%; height: 100%; display: block; touch-action: none;';

  const banner = document.createElement('div');
  banner.dataset.testid = 'battle-banner';
  banner.setAttribute('aria-live', 'polite');
  banner.style.cssText = [
    'position: absolute',
    'inset: 0',
    'z-index: 15',
    'pointer-events: none',
    'display: none',
    'align-items: center',
    'justify-content: center',
    'text-align: center',
    'padding: 16px',
    'font-family: "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif',
    'font-size: clamp(32px, 8.5vw, 76px)',
    'font-weight: 900',
    'letter-spacing: 0.04em',
    'color: #ffd34d',
    'text-shadow: 0 4px 0 rgba(0, 0, 0, 0.78), 0 0 24px rgba(255, 211, 77, 0.35)',
  ].join(';');

  root.append(canvas, banner);
  container.replaceChildren(root);

  const ctx = canvas.getContext('2d');
  const viewport = createViewport(root, canvas);
  const effects = new EffectsManager();
  const audio = new AudioController(settings.sound);
  const haptics = new HapticsController(settings.haptics);

  let currentPhase: Phase = 'launch';
  let lastEnginePhase: Phase = 'launch';
  let lastCountdownMark: '3' | '2' | '1' | null = null;
  let fightFlashSec = 0;
  let visualTimeSec = 0;
  let lastHudAtMs = 0;

  let finishTriggered = false;
  let finishElapsedSec = 0;
  let pendingResult: MatchResult | null = null;
  let finishReported = false;

  let manualPaused = false;
  let destroyed = false;

  const input = createBattleInput({
    mode: config.mode,
    canvas,
    viewport,
    getPhase: () => currentPhase,
  });

  const launchController = new LaunchController({ mode: config.mode });

  const showBanner = (text: string): void => {
    if (banner.textContent !== text) {
      banner.textContent = text;
    }
    if (banner.style.display !== 'flex') {
      banner.style.display = 'flex';
    }
  };

  const hideBanner = (): void => {
    if (banner.style.display !== 'none') {
      banner.style.display = 'none';
    }
    if (banner.textContent !== '') {
      banner.textContent = '';
    }
  };

  const unlockInteraction = (): void => {
    audio.unlock();
  };

  // Unlock WebAudio cleanly on first pointer/keyboard interaction during fight too
  const onInteractionUnlock = (): void => {
    if (!destroyed && !manualPaused) {
      audio.unlock();
    }
  };
  canvas.addEventListener('pointerdown', onInteractionUnlock);
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onInteractionUnlock);
  }

  let launchOverlay: ReturnType<typeof mountLaunchOverlay>;

  const startCountdownPhase = (powers: [number, number]): void => {
    if (destroyed || currentPhase !== 'launch') return;
    currentPhase = 'countdown';
    launchOverlay.hide();
    audio.unlock();
    haptics.launch();

    engine.reset(baseConfig(powers));
    lastEnginePhase = engine.state.phase;
    lastCountdownMark = null;
    fightFlashSec = 0;
    effects.reset();

    if (engine.state.phase === 'countdown') {
      const mark = getCountdownText(engine.state.t);
      lastCountdownMark = mark;
      showBanner(mark);
      audio.playCountdownTick(Number(mark) as 3 | 2 | 1);
    }

    lastHudAtMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    onHud(engine.state);
  };

  launchOverlay = mountLaunchOverlay({
    parent: root,
    canvas,
    controller: launchController,
    mode: config.mode,
    onUserInteraction: unlockInteraction,
    onComplete: startCountdownPhase,
  });

  const emitLaunchHud = (): void => {
    const launchState: WorldState = {
      t: 0,
      phase: 'launch',
      tops: engine.state.tops,
    };
    onHud(launchState);
  };

  // Notify UI immediately with initial 'launch' state
  emitLaunchHud();

  const renderCurrentScene = (): void => {
    if (!ctx) return;
    const state: WorldState =
      currentPhase === 'launch'
        ? { t: 0, phase: 'launch', tops: engine.state.tops }
        : engine.state;
    renderBattleScene({
      ctx,
      metrics: viewport.metrics,
      state,
      effects,
      pointerGuides: currentPhase === 'fight' ? input.getVisualGuides() : [],
      timeSec: visualTimeSec,
      reducedMotion: settings.reducedMotion,
    });
  };

  const loop = createBattleLoop({
    onStep(dt) {
      if (destroyed || currentPhase === 'launch') return;

      const phase = engine.state.phase;
      const intents: [InputIntent, InputIntent] =
        phase === 'fight'
          ? input.read(engine.state)
          : [
              { x: 0, y: 0 },
              { x: 0, y: 0 },
            ];

      const events = engine.step(dt, intents);
      if (events.length === 0) return;

      const hitStopMs = effects.handleEvents(
        events,
        engine.state,
        settings.reducedMotion,
      );
      if (hitStopMs > 0) {
        loop.triggerHitStop(hitStopMs);
      }

      audio.handleEvents(events);
      haptics.handleEvents(events);

      for (const ev of events) {
        if (ev.type === 'finish' && !finishTriggered) {
          finishTriggered = true;
          pendingResult = ev.result;
          finishElapsedSec = 0;
        }
      }
    },

    onRender(frameDt, hitStopActive) {
      if (destroyed) return;
      visualTimeSec += frameDt;

      if (currentPhase === 'launch') {
        const completed = launchController.tick(frameDt);
        launchOverlay.render();
        if (completed && launchController.result) {
          startCountdownPhase(launchController.result);
        }
        renderCurrentScene();
        return;
      }

      const state = engine.state;
      currentPhase = state.phase;
      effects.update(frameDt, hitStopActive);
      audio.updateSpinHum(state);

      if (state.phase !== lastEnginePhase) {
        if (lastEnginePhase === 'countdown' && state.phase === 'fight') {
          fightFlashSec = FIGHT_BANNER_DURATION_SEC;
          audio.playLaunchChord();
        }
        lastEnginePhase = state.phase;
        lastHudAtMs =
          typeof performance !== 'undefined' ? performance.now() : Date.now();
        onHud(state);
      } else {
        const nowMs =
          typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (nowMs - lastHudAtMs >= HUD_THROTTLE_MS) {
          lastHudAtMs = nowMs;
          onHud(state);
        }
      }

      if (state.phase === 'countdown') {
        const mark = getCountdownText(state.t);
        if (mark !== lastCountdownMark) {
          lastCountdownMark = mark;
          audio.playCountdownTick(Number(mark) as 3 | 2 | 1);
        }
        showBanner(mark);
      } else if (state.phase === 'fight' && fightFlashSec > 0) {
        fightFlashSec = Math.max(0, fightFlashSec - frameDt);
        if (fightFlashSec > 0) {
          showBanner('ゴーシュート！');
        } else {
          hideBanner();
        }
      } else if (finishTriggered && !finishReported && pendingResult) {
        showBanner(getFinishBannerText(pendingResult));
        finishElapsedSec += frameDt;
        if (finishElapsedSec >= FINISH_CLIMAX_DELAY_SEC) {
          finishReported = true;
          hideBanner();
          const finalResult = pendingResult;
          onFinish(finalResult);
          if (destroyed) return;
        }
      } else {
        hideBanner();
      }

      renderCurrentScene();
    },

    onVisibilityChange(hidden) {
      if (destroyed) return;
      if (hidden) {
        launchController.pause();
        audio.pause();
      } else if (!manualPaused) {
        launchController.resume();
        audio.resume();
      }
    },
  });

  // Draw initial stadium frame immediately before first rAF
  renderCurrentScene();
  loop.start();

  return {
    pause() {
      if (destroyed || manualPaused) return;
      manualPaused = true;
      launchController.pause();
      loop.pause();
      audio.pause();
    },
    resume() {
      if (destroyed || !manualPaused) return;
      manualPaused = false;
      launchController.resume();
      loop.resume();
      audio.resume();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      loop.destroy();
      launchOverlay.destroy();
      input.destroy();
      viewport.destroy();
      audio.destroy();
      canvas.removeEventListener('pointerdown', onInteractionUnlock);
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onInteractionUnlock);
      }
      container.replaceChildren();
    },
  };
};
