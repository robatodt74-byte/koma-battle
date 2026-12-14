import type { GameEvent, PlayerId, Vec, WorldState } from '../../contracts';
import type { ViewportMetrics } from './coords';

const MAX_SPARKS = 180;
const MAX_SHOCKWAVES = 16;
const STRONG_CLASH_THRESHOLD = 0.45;

interface Spark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Shockwave {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export class EffectsManager {
  private readonly sparks: Spark[];
  private readonly shockwaves: Shockwave[];
  private sparkCursor = 0;
  private shockwaveCursor = 0;
  private shakeMagnitude = 0;
  private readonly hitFlashes: [number, number] = [0, 0];

  constructor() {
    this.sparks = Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 1,
      color: '#ffd34d',
    }));

    this.shockwaves = Array.from({ length: MAX_SHOCKWAVES }, () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 0,
      maxRadius: 0.4,
      life: 0,
      maxLife: 0.4,
      color: '#ffffff',
      lineWidth: 2,
    }));
  }

  get shake(): number {
    return this.shakeMagnitude;
  }

  getFlash(id: PlayerId): number {
    return this.hitFlashes[id];
  }

  getActiveCounts(): { sparks: number; shockwaves: number } {
    let sparks = 0;
    for (const s of this.sparks) {
      if (s.active) sparks++;
    }
    let shockwaves = 0;
    for (const w of this.shockwaves) {
      if (w.active) shockwaves++;
    }
    return { sparks, shockwaves };
  }

  private spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
  ): void {
    const slot = this.sparks[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.life = life;
    slot.maxLife = life;
    slot.size = size;
    slot.color = color;
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    life: number,
    color: string,
    lineWidth: number,
  ): void {
    const slot = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_SHOCKWAVES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = 0.02;
    slot.maxRadius = maxRadius;
    slot.life = life;
    slot.maxLife = life;
    slot.color = color;
    slot.lineWidth = lineWidth;
  }

  private burstSparks(
    at: Vec,
    count: number,
    colors: readonly string[],
    speedMin: number,
    speedMax: number,
    baseAngle?: number,
    spreadAngle = Math.PI * 2,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle =
        baseAngle === undefined
          ? Math.random() * Math.PI * 2
          : baseAngle + (Math.random() - 0.5) * spreadAngle;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const life = 0.22 + Math.random() * 0.28;
      const size = 0.8 + Math.random() * 1.1;
      const color = colors[i % colors.length] ?? '#ffd34d';
      this.spawnSpark(
        at.x,
        at.y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        life,
        size,
        color,
      );
    }
  }

  /**
   * Process simulation events into sparks, shockwaves, hit flashes, screen shake,
   * and returns the hit-stop duration in ms (0 when disabled or below threshold).
   */
  handleEvents(
    events: readonly GameEvent[],
    state: Readonly<WorldState>,
    reducedMotion: boolean,
  ): number {
    let hitStopMs = 0;

    for (const ev of events) {
      switch (ev.type) {
        case 'hit': {
          const s = clamp01(ev.strength);
          const sparkCount = Math.round(10 + s * 22);
          this.burstSparks(
            ev.at,
            sparkCount,
            ['#ffd34d', '#fff0a6', '#ff9f43'],
            0.6 + s * 0.4,
            1.6 + s * 1.8,
          );
          this.hitFlashes[0] = Math.max(this.hitFlashes[0], 0.45 + s * 0.55);
          this.hitFlashes[1] = Math.max(this.hitFlashes[1], 0.45 + s * 0.55);

          if (s >= STRONG_CLASH_THRESHOLD) {
            this.spawnShockwave(
              ev.at.x,
              ev.at.y,
              0.24 + s * 0.24,
              0.24 + s * 0.1,
              '#ffd34d',
              2.5 + s * 1.5,
            );
            if (!reducedMotion) {
              const duration =
                60 +
                ((s - STRONG_CLASH_THRESHOLD) / (1 - STRONG_CLASH_THRESHOLD)) *
                  40;
              hitStopMs = Math.max(hitStopMs, Math.round(duration));
            }
          }

          if (!reducedMotion) {
            this.shakeMagnitude = Math.min(
              18,
              Math.max(this.shakeMagnitude, 3 + s * 12),
            );
          }
          break;
        }

        case 'wall': {
          const s = clamp01(ev.strength);
          const inwardAngle = Math.atan2(-ev.at.y, -ev.at.x);
          const sparkCount = Math.round(6 + s * 12);
          this.burstSparks(
            ev.at,
            sparkCount,
            ['#e6f0ff', '#9ec5ff', '#ffffff'],
            0.5 + s * 0.3,
            1.4 + s * 1.2,
            inwardAngle,
            Math.PI * 0.85,
          );
          this.hitFlashes[ev.id] = Math.max(
            this.hitFlashes[ev.id],
            0.3 + s * 0.5,
          );
          if (!reducedMotion && s >= 0.25) {
            this.shakeMagnitude = Math.min(
              14,
              Math.max(this.shakeMagnitude, 2 + s * 6),
            );
          }
          break;
        }

        case 'ringOut': {
          const outTop = state.tops[ev.id];
          const pos = outTop ? outTop.pos : { x: 0, y: 0 };
          const accent = ev.id === 0 ? '#ff7c80' : '#6cbaff';
          this.burstSparks(pos, 30, ['#ffffff', accent, '#ffd34d'], 0.7, 2.6);
          this.spawnShockwave(pos.x, pos.y, 0.56, 0.45, '#ffffff', 3.5);
          this.hitFlashes[ev.id] = 1;
          if (!reducedMotion) {
            this.shakeMagnitude = Math.max(this.shakeMagnitude, 15);
            hitStopMs = Math.max(hitStopMs, 85);
          }
          break;
        }

        case 'finish': {
          const { winner } = ev.result;
          const center =
            winner !== null ? state.tops[winner].pos : { x: 0, y: 0 };
          const palette =
            winner === 0
              ? ['#ffd34d', '#ff565c', '#ffffff']
              : winner === 1
                ? ['#ffd34d', '#38a3ff', '#ffffff']
                : ['#ffd34d', '#e6e8f0', '#ffffff'];
          this.burstSparks(center, 36, palette, 0.6, 2.8);
          this.spawnShockwave(center.x, center.y, 0.85, 0.62, '#ffd34d', 4);
          if (!reducedMotion) {
            this.shakeMagnitude = Math.max(this.shakeMagnitude, 11);
          }
          break;
        }
      }
    }

    if (reducedMotion) {
      this.shakeMagnitude = 0;
    }

    return hitStopMs;
  }

  update(dt: number, freezeParticles = false): void {
    const safeDt = Math.max(0, dt);

    const shakeDecay = 0.008 ** safeDt;
    this.shakeMagnitude *= shakeDecay;
    if (this.shakeMagnitude < 0.08) {
      this.shakeMagnitude = 0;
    }

    this.hitFlashes[0] = Math.max(0, this.hitFlashes[0] - safeDt * 5);
    this.hitFlashes[1] = Math.max(0, this.hitFlashes[1] - safeDt * 5);

    if (freezeParticles) return;

    const drag = 0.12 ** safeDt;
    for (const spark of this.sparks) {
      if (!spark.active) continue;
      spark.x += spark.vx * safeDt;
      spark.y += spark.vy * safeDt;
      spark.vx *= drag;
      spark.vy *= drag;
      spark.life -= safeDt;
      if (spark.life <= 0) {
        spark.active = false;
      }
    }

    for (const wave of this.shockwaves) {
      if (!wave.active) continue;
      wave.life -= safeDt;
      if (wave.life <= 0) {
        wave.active = false;
        continue;
      }
      const progress = 1 - wave.life / wave.maxLife;
      const eased = 1 - (1 - progress) * (1 - progress);
      wave.radius = eased * wave.maxRadius;
    }
  }

  getShakeOffset(metrics: ViewportMetrics, reducedMotion: boolean): Vec {
    if (reducedMotion || this.shakeMagnitude <= 0.1) {
      return { x: 0, y: 0 };
    }
    const scale = Math.max(0.55, Math.min(1.3, metrics.radius / 260));
    const amp = this.shakeMagnitude * scale;
    return {
      x: (Math.random() - 0.5) * 2 * amp,
      y: (Math.random() - 0.5) * 2 * amp,
    };
  }

  draw(ctx: CanvasRenderingContext2D, metrics: ViewportMetrics): void {
    ctx.save();

    for (const wave of this.shockwaves) {
      if (!wave.active) continue;
      const alpha = clamp01(wave.life / wave.maxLife);
      const cx = metrics.cx + wave.x * metrics.radius;
      const cy = metrics.cy + wave.y * metrics.radius;
      const rPx = Math.max(1, wave.radius * metrics.radius);

      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = wave.color;
      ctx.lineWidth = Math.max(1, wave.lineWidth * (0.4 + alpha * 0.6));
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const spark of this.sparks) {
      if (!spark.active) continue;
      const t = clamp01(spark.life / spark.maxLife);
      const px = metrics.cx + spark.x * metrics.radius;
      const py = metrics.cy + spark.y * metrics.radius;
      const tailLen = Math.min(
        14,
        Math.hypot(spark.vx, spark.vy) * metrics.radius * 0.025,
      );
      const angle = Math.atan2(spark.vy, spark.vx);

      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.strokeStyle = spark.color;
      ctx.fillStyle = spark.color;
      ctx.lineWidth = Math.max(1.4, spark.size * 1.8 * t);
      ctx.lineCap = 'round';

      if (tailLen > 1.5) {
        ctx.beginPath();
        ctx.moveTo(
          px - Math.cos(angle) * tailLen,
          py - Math.sin(angle) * tailLen,
        );
        ctx.lineTo(px, py);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1, spark.size * 1.4 * t), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  reset(): void {
    this.shakeMagnitude = 0;
    this.hitFlashes[0] = 0;
    this.hitFlashes[1] = 0;
    for (const s of this.sparks) s.active = false;
    for (const w of this.shockwaves) w.active = false;
  }
}
