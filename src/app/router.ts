export type ScreenName = 'setup' | 'battle' | 'result';

interface HistoryPayload {
  komaScreen: ScreenName;
}

function isScreenName(value: unknown): value is ScreenName {
  return value === 'setup' || value === 'battle' || value === 'result';
}

function getPreservedUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export class ScreenRouter {
  private current: ScreenName = 'setup';
  private canPopToSetup = false;
  private readonly listeners = new Set<(screen: ScreenName) => void>();
  private readonly handlePopState = (event: PopStateEvent): void => {
    const raw = (event.state as Partial<HistoryPayload> | null)?.komaScreen;
    const next: ScreenName = isScreenName(raw) ? raw : 'setup';
    if (next === 'setup') {
      this.canPopToSetup = false;
    }
    if (next === this.current) return;
    this.current = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  };

  constructor() {
    if (typeof window !== 'undefined') {
      const existing = (window.history.state as Partial<HistoryPayload> | null)
        ?.komaScreen;
      if (!isScreenName(existing)) {
        window.history.replaceState(
          { komaScreen: 'setup' } satisfies HistoryPayload,
          '',
          getPreservedUrl(),
        );
      } else if (existing !== 'setup') {
        // Reloaded with stale history state -> reset cleanly to setup while preserving hash
        window.history.replaceState(
          { komaScreen: 'setup' } satisfies HistoryPayload,
          '',
          getPreservedUrl(),
        );
      }
      window.addEventListener('popstate', this.handlePopState);
    }
  }

  get screen(): ScreenName {
    return this.current;
  }

  subscribe(listener: (screen: ScreenName) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  navigate(next: ScreenName, options: { replace?: boolean } = {}): void {
    if (typeof window !== 'undefined') {
      const payload: HistoryPayload = { komaScreen: next };
      const url = getPreservedUrl();
      if (options.replace) {
        window.history.replaceState(payload, '', url);
      } else {
        window.history.pushState(payload, '', url);
        if (this.current === 'setup' && next !== 'setup') {
          this.canPopToSetup = true;
        }
      }
    }
    if (next === 'setup') {
      this.canPopToSetup = false;
    }
    this.current = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  backToSetup(): void {
    if (
      typeof window !== 'undefined' &&
      this.canPopToSetup &&
      this.current !== 'setup'
    ) {
      window.history.back();
      return;
    }
    this.navigate('setup', { replace: true });
  }

  destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('popstate', this.handlePopState);
    }
  }
}
