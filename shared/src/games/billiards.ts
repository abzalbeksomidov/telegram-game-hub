import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng } from '../utils/rng.js';

export interface PoolBall {
  id: number; // 0=cue, 1..7=solid, 8=eight, 9..15=stripe
  x: number;
  y: number;
  vx: number;
  vy: number;
  pocketed: boolean;
}
export interface BilliardsMove {
  type: 'shot';
  angle: number; // radians
  power: number; // [0.15, 1.0]
}
export interface BilliardsState {
  players: [PlayerInfo, PlayerInfo];
  balls: PoolBall[];
  turn: 0 | 1;
  assignments: [null | 'solid' | 'stripe', null | 'solid' | 'stripe'];
  winnerId: string | null;
  lastFoul: boolean;
}
export type BilliardsView = BilliardsState & { mySeat: 0 | 1 | null; status: GameOverResult };

const TW = 100, TH = 190, R = 3.2;
const POCKETS = [
  { x: 2, y: 2 }, { x: TW - 2, y: 2 },
  { x: 1, y: TH / 2 }, { x: TW - 1, y: TH / 2 },
  { x: 2, y: TH - 2 }, { x: TW - 2, y: TH - 2 },
];

function rackBalls(): PoolBall[] {
  const balls: PoolBall[] = [{ id: 0, x: TW / 2, y: TH * 0.78, vx: 0, vy: 0, pocketed: false }];
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
  let idx = 0;
  const startY = TH * 0.28;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      balls.push({
        id: order[idx++],
        x: TW / 2 + (col - row / 2) * (R * 2.08),
        y: startY - row * (R * 1.82),
        vx: 0,
        vy: 0,
        pocketed: false,
      });
    }
  }
  return balls;
}

function solveShot(ballsIn: PoolBall[], angle: number, power: number): { balls: PoolBall[]; pocketedIds: number[] } {
  const balls = ballsIn.map((b) => ({ ...b }));
  const cue = balls.find((b) => b.id === 0)!;
  const speed = 28 + power * 95;
  cue.vx = Math.cos(angle) * speed;
  cue.vy = Math.sin(angle) * speed;
  cue.pocketed = false;

  const pocketedIds: number[] = [];
  const dt = 1 / 60;

  for (let step = 0; step < 300; step++) {
    let maxV = 0;
    for (let sub = 0; sub < 3; sub++) {
      const sDt = dt / 3;
      for (const b of balls) {
        if (b.pocketed) continue;
        b.x += b.vx * sDt;
        b.y += b.vy * sDt;
        b.vx *= Math.pow(0.55, sDt);
        b.vy *= Math.pow(0.55, sDt);
        if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * 0.85; }
        if (b.x > TW - R) { b.x = TW - R; b.vx = -Math.abs(b.vx) * 0.85; }
        if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy) * 0.85; }
        if (b.y > TH - R) { b.y = TH - R; b.vy = -Math.abs(b.vy) * 0.85; }
        for (const p of POCKETS) {
          if (Math.hypot(b.x - p.x, b.y - p.y) < R * 1.95) {
            b.pocketed = true; b.vx = 0; b.vy = 0;
            pocketedIds.push(b.id);
            break;
          }
        }
      }
      // Ball-ball elastic collisions
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].pocketed) continue;
        for (let j = i + 1; j < balls.length; j++) {
          if (balls[j].pocketed) continue;
          const a = balls[i], b = balls[j];
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 0 && d < R * 2) {
            const nx = dx / d, ny = dy / d;
            const overlap = (R * 2 - d) / 2;
            a.x -= nx * overlap; a.y -= ny * overlap;
            b.x += nx * overlap; b.y += ny * overlap;
            const dvx = b.vx - a.vx, dvy = b.vy - a.vy;
            const vn = dvx * nx + dvy * ny;
            if (vn < 0) {
              const imp = -0.96 * vn;
              a.vx -= nx * imp; a.vy -= ny * imp;
              b.vx += nx * imp; b.vy += ny * imp;
            }
          }
        }
      }
    }
    for (const b of balls) maxV = Math.max(maxV, Math.hypot(b.vx, b.vy));
    if (maxV < 0.7) break;
  }
  return { balls, pocketedIds };
}

export const billiardsGame: GameModule<BilliardsState, BilliardsMove, BilliardsView> = {
  id: 'billiards',
  meta: GAME_MAP.billiards,

  init(options: GameInitOptions): BilliardsState {
    return {
      players: options.players,
      balls: rackBalls(),
      turn: 0,
      assignments: [null, null],
      winnerId: null,
      lastFoul: false,
    };
  },

  applyMove(state: BilliardsState, move: BilliardsMove, playerId: string): MoveResult<BilliardsState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const { balls, pocketedIds } = solveShot(state.balls, move.angle, Math.max(0.15, Math.min(1, move.power)));
    const seat = state.turn;
    const opp: 0 | 1 = seat === 0 ? 1 : 0;
    const assignments: BilliardsState['assignments'] = [...state.assignments];
    let winnerId: string | null = null;
    let foul = false;

    const cueScratch = pocketedIds.includes(0);
    if (cueScratch) {
      foul = true;
      const cue = balls.find((b) => b.id === 0)!;
      cue.pocketed = false; cue.x = TW / 2; cue.y = TH * 0.78;
    }

    const objPocketed = pocketedIds.filter((id) => id !== 0 && id !== 8);
    if (!assignments[0] && objPocketed.length > 0) {
      const firstType = objPocketed[0] < 8 ? 'solid' : 'stripe';
      assignments[seat] = firstType;
      assignments[opp] = firstType === 'solid' ? 'stripe' : 'solid';
    }

    if (pocketedIds.includes(8)) {
      const myType = assignments[seat];
      const remainingMine = myType
        ? balls.filter((b) => !b.pocketed && (myType === 'solid' ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15)).length
        : 1;
      winnerId = remainingMine === 0 && !cueScratch ? state.players[seat].id : state.players[opp].id;
    }

    const keepTurn = !foul && objPocketed.length > 0 && !winnerId;
    return {
      ok: true,
      state: { ...state, balls, assignments, winnerId, turn: keepTurn ? seat : opp, lastFoul: foul },
      soundEvent: winnerId ? 'win' : foul ? 'foul' : objPocketed.length > 0 ? 'sink' : 'hit',
      haptic: objPocketed.length > 0 ? 'medium' : 'light',
    };
  },

  getView(state: BilliardsState, playerId: string): BilliardsView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return { ...state, mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null, status: billiardsGame.isOver(state) };
  },

  isOver(state: BilliardsState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return { over: true, winnerId: state.winnerId, reason: 'eight_ball' };
  },

  botMove(state: BilliardsState, difficulty: BotDifficulty, botId: string): BilliardsMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const cue = state.balls.find((b) => b.id === 0)!;
    const myType = state.assignments[state.turn];
    const targets = state.balls.filter(
      (b) => !b.pocketed && b.id !== 0 && (myType ? (myType === 'solid' ? b.id <= 7 : b.id >= 9) : b.id !== 8),
    );
    const target = targets[0] ?? state.balls.find((b) => b.id === 8)!;
    const baseAngle = Math.atan2(target.y - cue.y, target.x - cue.x);
    const rng = createCryptoRng();
    const jitter = difficulty === 'hard' ? 0.04 : difficulty === 'medium' ? 0.14 : 0.3;
    return { type: 'shot', angle: baseAngle + (rng.next() * 2 - 1) * jitter, power: 0.65 + rng.next() * 0.25 };
  },

  destroy() {},
};
