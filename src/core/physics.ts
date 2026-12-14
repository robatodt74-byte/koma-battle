import type { GameEvent, InputIntent, TopState } from '../contracts';
import { MAX_SPIN, PHYSICS_CONFIG, TOP_RADIUS, WALL_LIMIT } from './config';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function normalizeIntent(intent: InputIntent): InputIntent {
  const x = Number.isFinite(intent.x) ? intent.x : 0;
  const y = Number.isFinite(intent.y) ? intent.y : 0;
  const len = Math.hypot(x, y);
  if (len === 0) return { x: 0, y: 0 };
  if (len > 1) return { x: x / len, y: y / len };
  return { x, y };
}

export interface PhysicsStepParams {
  dt: number;
  timeSec: number;
  live: boolean;
  tops: [TopState, TopState];
  intents: readonly [InputIntent, InputIntent];
  wobblePhases: [number, number];
}

/**
 * Advances both tops by a single fixed timestep `dt` in normalized stadium coordinates (R = 1).
 */
export function stepPhysics(params: PhysicsStepParams): GameEvent[] {
  const { dt, timeSec, live, tops, intents, wobblePhases } = params;
  const events: GameEvent[] = [];
  const cfg = PHYSICS_CONFIG;

  for (let i = 0; i < 2; i++) {
    const top = tops[i];
    if (top.out) {
      const outDamp = cfg.outDampingBase ** dt;
      top.vel.x *= outDamp;
      top.vel.y *= outDamp;
      top.pos.x += top.vel.x * dt;
      top.pos.y += top.vel.y * dt;
      top.fallT += dt;
      continue;
    }

    const spinK = top.maxSpin > 0 ? clamp01(top.spin / top.maxSpin) : 0;
    const px = top.pos.x;
    const py = top.pos.y;
    const dist = Math.hypot(px, py);

    // Bowl slope pulls back toward center (stronger near outer rim)
    let ax = -px * cfg.bowlSlope * (0.9 + 0.25 * dist);
    let ay = -py * cfg.bowlSlope * (0.9 + 0.25 * dist);

    // Rotational orbital swirl around the stadium dish
    if (dist > 1e-4) {
      const tx = -py / dist;
      const ty = px / dist;
      const swirl = cfg.swirlForce * spinK;
      ax += tx * top.spinDir * swirl;
      ay += ty * top.spinDir * swirl;
    }

    // Player / CPU steering force (or gentle orbit during countdown)
    if (live) {
      const dir = normalizeIntent(intents[i]);
      const steerPower =
        cfg.steerForce *
        (cfg.steerMinSpinFactor + (1 - cfg.steerMinSpinFactor) * spinK);
      ax += dir.x * steerPower;
      ay += dir.y * steerPower;
    } else if (dist > 1e-4) {
      // During countdown, lightly swirl inward so tops settle around mid-ring
      const orbitPulse = Math.sin(timeSec * 4 + i * Math.PI) * 0.12;
      ax += (-py / dist) * top.spinDir * 0.35 + (px / dist) * orbitPulse;
      ay += (px / dist) * top.spinDir * 0.35 + (py / dist) * orbitPulse;
    }

    // Low-spin wobble instability
    wobblePhases[i] += dt * cfg.wobbleFreq;
    const lowSpinInstability = (1 - spinK) * (1 - spinK);
    ax += Math.cos(wobblePhases[i] * 1.7) * cfg.wobbleAmp * lowSpinInstability;
    ay += Math.sin(wobblePhases[i] * 1.3) * cfg.wobbleAmp * lowSpinInstability;

    // Velocity integration & exponential friction
    top.vel.x += ax * dt;
    top.vel.y += ay * dt;
    const friction = cfg.frictionBase ** dt;
    top.vel.x *= friction;
    top.vel.y *= friction;

    const speed = Math.hypot(top.vel.x, top.vel.y);
    if (speed > cfg.maxSpeed) {
      const capScale = cfg.maxSpeed / speed;
      top.vel.x *= capScale;
      top.vel.y *= capScale;
    }

    top.pos.x += top.vel.x * dt;
    top.pos.y += top.vel.y * dt;

    // Spin angle and passive stamina decay
    top.angle +=
      top.spinDir * dt * (cfg.minAngularVel + cfg.spinAngularVel * spinK);
    if (live) {
      const drain =
        cfg.baseSpinDrain +
        cfg.staDrainPerMissingPoint * Math.max(0, 12 - top.stats.sta);
      top.spin -= drain * dt;
    }

    // Stadium rim boundary check
    const newDist = Math.hypot(top.pos.x, top.pos.y);
    if (newDist > WALL_LIMIT) {
      const nx = top.pos.x / newDist;
      const ny = top.pos.y / newDist;
      const vn = top.vel.x * nx + top.vel.y * ny;

      if (live && vn > cfg.wallRingOutVn) {
        top.out = true;
        top.vel.x *= cfg.wallOutBoost;
        top.vel.y *= cfg.wallOutBoost;
        events.push({ type: 'ringOut', id: top.id });
      } else {
        top.pos.x = nx * WALL_LIMIT;
        top.pos.y = ny * WALL_LIMIT;
        if (vn > 0) {
          const bounce = 1 + cfg.wallRestitution;
          top.vel.x -= bounce * vn * nx;
          top.vel.y -= bounce * vn * ny;
          if (live) {
            top.spin -=
              (vn * cfg.wallSpinScrape) / (0.65 + top.stats.def * 0.08);
          }
          events.push({
            type: 'wall',
            id: top.id,
            at: { x: nx * WALL_LIMIT, y: ny * WALL_LIMIT },
            strength: clamp01(vn / cfg.wallRingOutVn),
          });
        }
      }
    }
  }

  // Top-vs-top clash
  const [a, b] = tops;
  if (!a.out && !b.out) {
    const dx = b.pos.x - a.pos.x;
    const dy = b.pos.y - a.pos.y;
    const dist = Math.hypot(dx, dy);
    const minDist = TOP_RADIUS * 2;

    if (dist < minDist) {
      const nx = dist > 1e-6 ? dx / dist : 1;
      const ny = dist > 1e-6 ? dy / dist : 0;
      const overlap = minDist - dist;

      // Separate penetrations evenly
      a.pos.x -= nx * (overlap * 0.5);
      a.pos.y -= ny * (overlap * 0.5);
      b.pos.x += nx * (overlap * 0.5);
      b.pos.y += ny * (overlap * 0.5);

      const relVn = (a.vel.x - b.vel.x) * nx + (a.vel.y - b.vel.y) * ny;
      const impact =
        Math.max(0, relVn) * cfg.clashRelWeight + cfg.clashBaseImpact;

      const ka = a.maxSpin > 0 ? clamp01(a.spin / a.maxSpin) : 0;
      const kb = b.maxSpin > 0 ? clamp01(b.spin / b.maxSpin) : 0;

      // Symmetric exponential stat scaling centered at equal ATK vs DEF
      const atkDefEdgeA = Math.exp((b.stats.atk - a.stats.def) * 0.1);
      const atkDefEdgeB = Math.exp((a.stats.atk - b.stats.def) * 0.1);
      const defMassA = Math.exp((6.67 - a.stats.def) * 0.055);
      const defMassB = Math.exp((6.67 - b.stats.def) * 0.055);

      const kickA =
        impact *
        1.12 *
        Math.exp((b.stats.atk - a.stats.def) * 0.065) *
        defMassA *
        (0.62 + 0.55 * kb) *
        (1 + cfg.clashLowSpinVulnerableWeight * (1 - ka));
      const kickB =
        impact *
        1.12 *
        Math.exp((a.stats.atk - b.stats.def) * 0.065) *
        defMassB *
        (0.62 + 0.55 * ka) *
        (1 + cfg.clashLowSpinVulnerableWeight * (1 - kb));

      a.vel.x -= nx * kickA;
      a.vel.y -= ny * kickA;
      b.vel.x += nx * kickB;
      b.vel.y += ny * kickB;

      // Tangential spin-rubbing deflection
      const tx = -ny;
      const ty = nx;
      a.vel.x += tx * cfg.clashTangentialSlip * a.spinDir * kb;
      a.vel.y += ty * cfg.clashTangentialSlip * a.spinDir * kb;
      b.vel.x -= tx * cfg.clashTangentialSlip * b.spinDir * ka;
      b.vel.y -= ty * cfg.clashTangentialSlip * b.spinDir * ka;

      if (live) {
        const damageBase = impact * cfg.clashDamageScale * 3.4;
        a.spin -= damageBase * atkDefEdgeA;
        b.spin -= damageBase * atkDefEdgeB;
      }

      events.push({
        type: 'hit',
        at: {
          x: (a.pos.x + b.pos.x) * 0.5,
          y: (a.pos.y + b.pos.y) * 0.5,
        },
        strength: clamp01((impact - 0.25) / 1.4),
      });
    }
  }

  for (const top of tops) {
    top.spin = Math.max(0, Math.min(MAX_SPIN, top.spin));
  }

  return events;
}
