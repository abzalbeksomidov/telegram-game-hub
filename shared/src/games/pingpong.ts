import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng } from '../utils/rng.js';

export interface PingPongMove {
  type: 'strike';
  aimX: number;  // [-1, 1] across table width
  power: number; // [0.4, 1.0]
  spin: number;  // [-1 backspin .. +1 topspin]
}
export interface PingPongState {
  players: [PlayerInfo, PlayerInfo];
  scores: [number, number];
  turn: 0 | 1; // who hits next
  server: 0 | 1;
  pointsPlayed: number;
  rallyCount: number;
  ballX: number;
  ballZ: number;
  lastShot?: { from: 0 | 1; aimX: number; spin: number; power: number; traj: Array<{ x: number; y: number; z: number }> };
  winnerId: string | null;
}
export type PingPongView = PingPongState & { mySeat: 0 | 1 | null; status: GameOverResult };

export function simulatePingPongArc(from: 0 | 1, aimX: number, power: number, spin: number) {
  const dt = 1 / 60;
  const dir = from === 0 ? -1 : 1;
  let x = 0, y = 0.25, z = from === 0 ? 1.3 : -1.3;
  let vx = aimX * 1.15;
  let vy = 1.9 + (1 - power) * 1.1 - spin * 0.45;
  let vz = dir * (2.6 + power * 2.4);
  const traj: Array<{ x: number; y: number; z: number }> = [];
  let bounced = false;
  let hitNet = false;

  for (let i = 0; i < 140; i++) {
    const prevZ = z;
    // Magnus lift (topspin pulls ball down faster!)
    const ay = -9.81 - spin * 2.8;
    vx *= 0.996;
    vy += ay * dt;
    vz *= 0.997;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    if (Math.sign(prevZ) !== Math.sign(z) && y < 0.155) { hitNet = true; break; }
    if (y <= 0.02 && !bounced && Math.abs(x) <= 0.76 && Math.abs(z) <= 1.37) {
      y = 0.02; vy = Math.abs(vy) * 0.85; bounced = true;
    }
    if (i % 2 === 0) traj.push({ x: +x.toFixed(3), y: +Math.max(0, y).toFixed(3), z: +z.toFixed(3) });
    if (Math.abs(z) > 1.45) break;
  }
  const landOnTarget = !hitNet && bounced && Math.abs(x) <= 0.8;
  return { landOnTarget, hitNet, finalX: x, finalZ: z, traj };
}

function awardPoint(state: PingPongState, scorer: 0 | 1): void {
  state.scores[scorer]++;
  state.pointsPlayed++;
  state.rallyCount = 0;
  // Switch serve every 2 points (every 1 at deuce 10-10)
  const deuce = state.scores[0] >= 10 && state.scores[1] >= 10;
  if (deuce || state.pointsPlayed % 2 === 0) state.server = state.server === 0 ? 1 : 0;
  state.turn = state.server;
  const [a, b] = state.scores;
  if ((a >= 11 || b >= 11) && Math.abs(a - b) >= 2) {
    state.winnerId = a > b ? state.players[0].id : state.players[1].id;
  }
}

export const pingPongGame: GameModule<PingPongState, PingPongMove, PingPongView> = {
  id: 'pingpong',
  meta: GAME_MAP.pingpong,

  init(options: GameInitOptions): PingPongState {
    return {
      players: options.players,
      scores: [0, 0],
      turn: 0,
      server: 0,
      pointsPlayed: 0,
      rallyCount: 0,
      ballX: 0,
      ballZ: 1.3,
      winnerId: null,
    };
  },

  applyMove(state: PingPongState, move: PingPongMove, playerId: string): MoveResult<PingPongState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const next: PingPongState = { ...state, scores: [...state.scores] };
    const sim = simulatePingPongArc(state.turn, Math.max(-1, Math.min(1, move.aimX)), Math.max(0.4, Math.min(1, move.power)), Math.max(-1, Math.min(1, move.spin)));
    next.lastShot = { from: state.turn, aimX: move.aimX, spin: move.spin, power: move.power, traj: sim.traj };
    next.ballX = sim.finalX;
    next.ballZ = sim.finalZ;

    const opp: 0 | 1 = state.turn === 0 ? 1 : 0;
    if (!sim.landOnTarget) {
      awardPoint(next, opp);
      return { ok: true, state: next, soundEvent: next.winnerId ? 'win' : 'foul', haptic: 'medium' };
    }
    // Check if returning player missed due to high spin+speed rally fatigue
    next.rallyCount++;
    if (Math.abs(move.aimX) > 0.92 && move.power > 0.92 && next.rallyCount >= 3 && Math.abs(move.spin) > 0.7) {
      awardPoint(next, state.turn);
      return { ok: true, state: next, soundEvent: next.winnerId ? 'win' : 'goal', haptic: 'success' };
    }
    next.turn = opp;
    return { ok: true, state: next, soundEvent: 'hit', haptic: 'light' };
  },

  getView(state: PingPongState, playerId: string): PingPongView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return { ...state, mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null, status: pingPongGame.isOver(state) };
  },

  isOver(state: PingPongState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return { over: true, winnerId: state.winnerId, reason: 'score_11', scores: { [state.players[0].id]: state.scores[0], [state.players[1].id]: state.scores[1] } };
  },

  botMove(state: PingPongState, difficulty: BotDifficulty, botId: string): PingPongMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const rng = createCryptoRng();
    const missChance = difficulty === 'easy' ? 0.34 : difficulty === 'medium' ? 0.16 : 0.05;
    if (rng.next() < missChance) {
      return { type: 'strike', aimX: 1.0, power: 0.98, spin: -0.9 }; // hits net/out
    }
    return {
      type: 'strike',
      aimX: (rng.next() * 2 - 1) * (difficulty === 'hard' ? 0.72 : 0.5),
      power: 0.58 + rng.next() * (difficulty === 'hard' ? 0.32 : 0.2),
      spin: difficulty === 'hard' ? 0.45 + rng.next() * 0.4 : (rng.next() * 2 - 1) * 0.3,
    };
  },

  destroy() {},
};
