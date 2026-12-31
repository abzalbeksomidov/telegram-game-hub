import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, getRng } from '../utils/rng.js';

export interface PenaltyKickMove {
  type: 'kick';
  aimX: number;  // [-1, 1] left-right of goal
  aimY: number;  // [0, 1] ground-crossbar
  power: number; // [0.4, 1.0]
  spin: number;  // [-1, 1] curve (Magnus effect)
}
export interface PenaltySaveMove {
  type: 'dive';
  diveX: number; // [-1, 1]
  diveY: number; // [0, 1]
}
export type PenaltyMove = PenaltyKickMove | PenaltySaveMove;

export interface ShotRecord {
  round: number;
  shooterSeat: 0 | 1;
  aimX: number;
  aimY: number;
  finalX: number;
  finalY: number;
  diveX: number;
  result: 'goal' | 'saved' | 'miss';
  trajectory: Array<{ x: number; y: number; z: number }>;
}

export interface PenaltyState {
  players: [PlayerInfo, PlayerInfo];
  scores: [number, number];
  kicksTaken: [number, number];
  shooter: 0 | 1;
  pendingKick: PenaltyKickMove | null;
  history: ShotRecord[];
  winnerId: string | null;
  seed?: number;
}

export interface PenaltyView {
  players: [PlayerInfo, PlayerInfo];
  scores: [number, number];
  kicksTaken: [number, number];
  shooter: 0 | 1;
  awaitingKeeper: boolean;
  lastShot: ShotRecord | null;
  history: ShotRecord[];
  mySeat: 0 | 1 | null;
  status: GameOverResult;
}

// Simulate real 3D projectile with gravity, air drag & Magnus force (dt fixed 1/60s)
export function simulatePenaltyBall(kick: PenaltyKickMove): { finalX: number; finalY: number; trajectory: Array<{ x: number; y: number; z: number }> } {
  const dt = 1 / 60;
  let x = 0, y = 0.11, z = 11.0; // penalty spot 11m from goal (z=0)
  const speed = 15 + kick.power * 16; // m/s
  let vx = kick.aimX * 4.4;
  let vy = 1.6 + kick.aimY * 4.2 + (1 - kick.power) * 1.4;
  let vz = -speed;
  const omegaY = kick.spin * 18; // rad/s spin for Magnus curve
  const traj: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < 180 && z > 0; i++) {
    const vMag = Math.hypot(vx, vy, vz);
    const drag = 0.015 * vMag;
    // Magnus acceleration perpendicular to velocity around Y spin axis
    const ax = -drag * vx + 0.011 * omegaY * (-vz);
    const ay = -9.81 - drag * vy;
    const az = -drag * vz;
    vx += ax * dt;
    vy += ay * dt;
    vz += az * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    if (y < 0.11) { y = 0.11; vy = -vy * 0.55; }
    if (i % 2 === 0 || z <= 0) traj.push({ x: +x.toFixed(3), y: +y.toFixed(3), z: +Math.max(0, z).toFixed(3) });
  }
  return { finalX: x, finalY: y, trajectory: traj };
}

function checkWinner(scores: [number, number], kicks: [number, number], players: [PlayerInfo, PlayerInfo]): string | null {
  const rem0 = Math.max(0, 5 - kicks[0]);
  const rem1 = Math.max(0, 5 - kicks[1]);
  if (kicks[0] <= 5 && kicks[1] <= 5) {
    if (scores[0] > scores[1] + rem1) return players[0].id;
    if (scores[1] > scores[0] + rem0) return players[1].id;
  }
  if (kicks[0] >= 5 && kicks[1] >= 5 && kicks[0] === kicks[1] && scores[0] !== scores[1]) {
    return scores[0] > scores[1] ? players[0].id : players[1].id;
  }
  return null;
}

export const penaltyGame: GameModule<PenaltyState, PenaltyMove, PenaltyView> = {
  id: 'penalty',
  meta: GAME_MAP.penalty,

  init(options: GameInitOptions): PenaltyState {
    return {
      players: options.players,
      scores: [0, 0],
      kicksTaken: [0, 0],
      shooter: 0,
      pendingKick: null,
      history: [],
      winnerId: null,
      seed: options.seed,
    };
  },

  applyMove(state: PenaltyState, move: PenaltyMove, playerId: string): MoveResult<PenaltyState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    const keeper: 0 | 1 = state.shooter === 0 ? 1 : 0;

    if (!state.pendingKick) {
      if (state.players[state.shooter].id !== playerId) return { ok: false, state, error: 'Not shooter turn' };
      if (move.type !== 'kick') return { ok: false, state, error: 'Expected kick move' };
      const clamped: PenaltyKickMove = {
        type: 'kick',
        aimX: Math.max(-1.2, Math.min(1.2, move.aimX)),
        aimY: Math.max(0, Math.min(1.2, move.aimY)),
        power: Math.max(0.4, Math.min(1, move.power)),
        spin: Math.max(-1, Math.min(1, move.spin)),
      };
      return { ok: true, state: { ...state, pendingKick: clamped }, soundEvent: 'kick', haptic: 'medium' };
    }

    if (state.players[keeper].id !== playerId) return { ok: false, state, error: 'Not keeper turn' };
    if (move.type !== 'dive') return { ok: false, state, error: 'Expected dive move' };

    const sim = simulatePenaltyBall(state.pendingKick);
    const goalHalfW = 3.66;
    const goalH = 2.44;
    const inGoal = Math.abs(sim.finalX) <= goalHalfW && sim.finalY >= 0 && sim.finalY <= goalH;
    const diveTargetX = Math.max(-1, Math.min(1, move.diveX)) * 3.1;
    const diveTargetY = Math.max(0.3, Math.min(1, move.diveY)) * 2.1;
    const reach = 1.05;
    const saved = inGoal && Math.hypot(sim.finalX - diveTargetX, sim.finalY - diveTargetY) <= reach;
    const result: ShotRecord['result'] = !inGoal ? 'miss' : saved ? 'saved' : 'goal';

    const scores: [number, number] = [...state.scores];
    const kicksTaken: [number, number] = [...state.kicksTaken];
    kicksTaken[state.shooter]++;
    if (result === 'goal') scores[state.shooter]++;

    const record: ShotRecord = {
      round: kicksTaken[state.shooter],
      shooterSeat: state.shooter,
      aimX: state.pendingKick.aimX,
      aimY: state.pendingKick.aimY,
      finalX: sim.finalX,
      finalY: sim.finalY,
      diveX: move.diveX,
      result,
      trajectory: sim.trajectory,
    };

    const winnerId = checkWinner(scores, kicksTaken, state.players);
    return {
      ok: true,
      state: {
        ...state,
        scores,
        kicksTaken,
        shooter: keeper,
        pendingKick: null,
        history: [...state.history, record],
        winnerId,
      },
      soundEvent: winnerId ? 'win' : result === 'goal' ? 'goal' : result === 'saved' ? 'capture' : 'foul',
      haptic: result === 'goal' ? 'success' : 'medium',
    };
  },

  getView(state: PenaltyState, playerId: string): PenaltyView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return {
      players: state.players,
      scores: state.scores,
      kicksTaken: state.kicksTaken,
      shooter: state.shooter,
      awaitingKeeper: state.pendingKick !== null,
      lastShot: state.history[state.history.length - 1] ?? null,
      history: state.history,
      mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null,
      status: penaltyGame.isOver(state),
    };
  },

  isOver(state: PenaltyState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return {
      over: true,
      winnerId: state.winnerId,
      reason: 'shootout',
      scores: { [state.players[0].id]: state.scores[0], [state.players[1].id]: state.scores[1] },
    };
  },

  botMove(state: PenaltyState, difficulty: BotDifficulty, botId: string): PenaltyMove | null {
    const rng = state.seed !== undefined ? getRng(state.seed + state.history.length * 17) : createCryptoRng();
    if (!state.pendingKick) {
      if (state.players[state.shooter].id !== botId) return null;
      const spread = difficulty === 'hard' ? 0.85 : difficulty === 'medium' ? 0.65 : 0.45;
      return {
        type: 'kick',
        aimX: (rng.next() * 2 - 1) * spread,
        aimY: 0.25 + rng.next() * (difficulty === 'hard' ? 0.62 : 0.45),
        power: 0.68 + rng.next() * 0.28,
        spin: (rng.next() * 2 - 1) * (difficulty === 'hard' ? 0.65 : 0.25),
      };
    }
    const keeper: 0 | 1 = state.shooter === 0 ? 1 : 0;
    if (state.players[keeper].id !== botId) return null;
    // Keeper reacts probabilistically based on difficulty (does NOT guarantee knowing spin outcome)
    const guessChance = difficulty === 'hard' ? 0.55 : difficulty === 'medium' ? 0.35 : 0.15;
    const diveX = rng.next() < guessChance ? state.pendingKick.aimX : (rng.next() * 2 - 1) * 0.9;
    return { type: 'dive', diveX: Math.max(-1, Math.min(1, diveX)), diveY: 0.4 + rng.next() * 0.4 };
  },

  destroy() {},
};
