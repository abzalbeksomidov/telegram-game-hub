import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng } from '../utils/rng.js';

export interface BasketballMove {
  type: 'shoot';
  aimX: number;  // [-1, 1]
  power: number; // [0.4, 1.0]
  arc: number;   // [0.3, 1.0]
}
export interface ShotOut {
  outcome: 'swish' | 'bank' | 'miss';
  points: number;
  traj: Array<{ x: number; y: number; z: number }>;
}
export interface BasketballState {
  players: [PlayerInfo, PlayerInfo];
  scores: [number, number];
  shotsTaken: [number, number];
  streaks: [number, number];
  turn: 0 | 1;
  hoopX: number; // shifts on later shots
  lastShot: ShotOut | null;
  winnerId: string | null;
}
export type BasketballView = BasketballState & { mySeat: 0 | 1 | null; status: GameOverResult };

export function simulateShot(hoopX: number, move: BasketballMove): ShotOut {
  const dt = 1 / 60;
  let x = 0, y = 2.0, z = 4.6;
  const speed = 5.4 + move.power * 3.8;
  let vx = move.aimX * 1.45;
  let vy = 4.1 + move.arc * 2.8;
  let vz = -speed;
  const traj: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < 160; i++) {
    vy -= 9.81 * dt;
    x += vx * dt; y += vy * dt; z += vz * dt;
    if (i % 2 === 0) traj.push({ x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3) });
    if (z <= 0.05 && y <= 3.15 && y >= 2.95) {
      const dist = Math.abs(x - hoopX);
      if (dist <= 0.19) return { outcome: 'swish', points: 3, traj };
      if (dist <= 0.34) return { outcome: 'bank', points: 2, traj };
      break;
    }
    if (y < 0 || z < -0.5) break;
  }
  return { outcome: 'miss', points: 0, traj };
}

export const basketballGame: GameModule<BasketballState, BasketballMove, BasketballView> = {
  id: 'basketball',
  meta: GAME_MAP.basketball,

  init(options: GameInitOptions): BasketballState {
    return { players: options.players, scores: [0, 0], shotsTaken: [0, 0], streaks: [0, 0], turn: 0, hoopX: 0, lastShot: null, winnerId: null };
  },

  applyMove(state: BasketballState, move: BasketballMove, playerId: string): MoveResult<BasketballState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const seat = state.turn;
    const out = simulateShot(state.hoopX, move);
    const scores: [number, number] = [...state.scores];
    const shotsTaken: [number, number] = [...state.shotsTaken];
    const streaks: [number, number] = [...state.streaks];
    shotsTaken[seat]++;
    if (out.points > 0) {
      streaks[seat]++;
      scores[seat] += out.points + (streaks[seat] >= 3 ? 1 : 0);
    } else {
      streaks[seat] = 0;
    }

    const total = shotsTaken[0] + shotsTaken[1];
    const hoopX = total >= 10 ? Math.sin(total * 1.1) * 0.45 : 0;
    let winnerId: string | null = null;
    if (shotsTaken[0] >= 10 && shotsTaken[1] >= 10) {
      winnerId = scores[0] === scores[1] ? 'DRAW' : scores[0] > scores[1] ? state.players[0].id : state.players[1].id;
    }

    return {
      ok: true,
      state: { ...state, scores, shotsTaken, streaks, turn: seat === 0 ? 1 : 0, hoopX, lastShot: out, winnerId },
      soundEvent: winnerId ? 'win' : out.outcome === 'swish' ? 'swish' : out.points > 0 ? 'goal' : 'bounce',
      haptic: out.points > 0 ? 'success' : 'light',
    };
  },

  getView(state: BasketballState, playerId: string): BasketballView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return { ...state, mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null, status: basketballGame.isOver(state) };
  },

  isOver(state: BasketballState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return {
      over: true,
      winnerId: state.winnerId === 'DRAW' ? null : state.winnerId,
      isDraw: state.winnerId === 'DRAW',
      reason: 'shots_complete',
      scores: { [state.players[0].id]: state.scores[0], [state.players[1].id]: state.scores[1] },
    };
  },

  botMove(state: BasketballState, difficulty: BotDifficulty, botId: string): BasketballMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const rng = createCryptoRng();
    const err = difficulty === 'hard' ? 0.08 : difficulty === 'medium' ? 0.2 : 0.36;
    return {
      type: 'shoot',
      aimX: state.hoopX / 1.45 + (rng.next() * 2 - 1) * err,
      power: 0.65 + (rng.next() * 2 - 1) * err * 0.4,
      arc: 0.62 + (rng.next() * 2 - 1) * err * 0.4,
    };
  },

  destroy() {},
};
