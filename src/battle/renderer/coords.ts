import type { Vec } from '../../contracts';

export const HUD_TOP_MARGIN = 16;
export const HINT_BOTTOM_MARGIN = 16;
export const MAX_DPR = 2;

export interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  cx: number;
  cy: number;
  radius: number;
  topMargin: number;
  bottomMargin: number;
}

export function computeViewportMetrics(
  width: number,
  height: number,
  devicePixelRatio = 1,
): ViewportMetrics {
  const safeW = Math.max(1, Number.isFinite(width) ? width : 1);
  const safeH = Math.max(1, Number.isFinite(height) ? height : 1);
  const rawDpr = Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1;
  const dpr = Math.min(MAX_DPR, Math.max(1, rawDpr));

  const topMargin = Math.min(HUD_TOP_MARGIN, safeH * 0.25);
  const bottomMargin = Math.min(HINT_BOTTOM_MARGIN, safeH * 0.15);
  const sideMargin = Math.min(12, safeW * 0.04);

  const availW = Math.max(1, safeW - sideMargin * 2);
  const availH = Math.max(1, safeH - topMargin - bottomMargin);
  const radius = Math.max(1, Math.min(availW, availH) * 0.48);

  return {
    width: safeW,
    height: safeH,
    dpr,
    cx: safeW / 2,
    cy: topMargin + availH / 2,
    radius,
    topMargin,
    bottomMargin,
  };
}

export function toPx(metrics: ViewportMetrics, norm: Vec): Vec {
  return {
    x: metrics.cx + norm.x * metrics.radius,
    y: metrics.cy + norm.y * metrics.radius,
  };
}

export function toNorm(metrics: ViewportMetrics, px: Vec): Vec {
  const r = metrics.radius > 0 ? metrics.radius : 1;
  return {
    x: (px.x - metrics.cx) / r,
    y: (px.y - metrics.cy) / r,
  };
}

export class Viewport {
  private current: ViewportMetrics;
  private resizeObserver: ResizeObserver | null = null;
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly onResize?: (metrics: ViewportMetrics) => void;
  private readonly handleWindowResize = (): void => {
    this.refresh();
  };

  constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    onResize?: (metrics: ViewportMetrics) => void,
  ) {
    this.container = container;
    this.canvas = canvas;
    this.onResize = onResize;
    this.current = this.measure();
    this.syncCanvasSize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.refresh();
      });
      this.resizeObserver.observe(this.container);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleWindowResize);
    }
  }

  get metrics(): ViewportMetrics {
    return this.current;
  }

  private measure(): ViewportMetrics {
    const rect = this.container.getBoundingClientRect();
    const width =
      rect.width ||
      this.container.clientWidth ||
      (typeof window !== 'undefined' ? window.innerWidth : 320) ||
      320;
    const height =
      rect.height ||
      this.container.clientHeight ||
      (typeof window !== 'undefined' ? window.innerHeight : 480) ||
      480;
    const dpr =
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    return computeViewportMetrics(width, height, dpr);
  }

  private syncCanvasSize(): void {
    const targetW = Math.max(
      1,
      Math.round(this.current.width * this.current.dpr),
    );
    const targetH = Math.max(
      1,
      Math.round(this.current.height * this.current.dpr),
    );
    if (this.canvas.width !== targetW) {
      this.canvas.width = targetW;
    }
    if (this.canvas.height !== targetH) {
      this.canvas.height = targetH;
    }
  }

  refresh(): void {
    this.current = this.measure();
    this.syncCanvasSize();
    this.onResize?.(this.current);
  }

  applyTransform(ctx: CanvasRenderingContext2D): void {
    const { dpr } = this.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  toPx(norm: Vec): Vec {
    return toPx(this.current, norm);
  }

  toNorm(px: Vec): Vec {
    return toNorm(this.current, px);
  }

  destroy(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleWindowResize);
    }
  }
}

export function createViewport(
  container: HTMLElement,
  canvas: HTMLCanvasElement,
  onResize?: (metrics: ViewportMetrics) => void,
): Viewport {
  return new Viewport(container, canvas, onResize);
}
