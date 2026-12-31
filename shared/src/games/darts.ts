import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng } from '../utils/rng.js';

export interface DartsMove { type: 'throw'; x: number; y: number; } // normalized board coords [-1..1]
export interface DartHit { x: number; y: number; label: string; score: number; }
export interface DartsState {
  players: [PlayerInfo, PlayerInfo];
  remaining: [number, number];
  turnStartScore: number;
  dartsLeft: number;
  turn: 0 | 1;
  history: DartHit[];
  winnerId: string | null;
}
export type DartsView = DartsState & { mySeat: 0 | 1 | null; status: GameOverResult };

const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export function scoreDart(x: number, y: number): DartHit {
  const r = Math.hypot(x, y);
  if (r <= 0.06) return { x, y, label: 'BULL 50', score: 50 };
  if (r <= 0.13) return { x, y, label: 'OUTER 25', score: 25 };
  if (r > 1.0) return { x, y, label: 'MISS', score: 0 };
  // Angle clockwise from 12 o'clock (-y axis)
  let deg = (Math.atan2(x, -y) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const idx = Math.floor(((deg + 9) % 360) / 18);
  const base = SECTORS[idx];
  if (r >= 0.54 && r <= 0.63) return { x, y, label: `T${base}`, score: base * 3 };
  if (r >= 0.91 && r <= 1.0) return { x, y, label: `D${base}`, score: base * 2 };
  return { x, y, label: `${base}`, score: base };
}

export const dartsGame: GameModule<DartsState, DartsMove, DartsView> = {
  id: 'darts',
  meta: GAME_MAP.darts,

  init(options: GameInitOptions): DartsState {
    return {
      players: options.players,
      remaining: [301, 301],
      turnStartScore: 301,
      dartsLeft: 3,
      turn: 0,
      history: [],
      winnerId: null,
    };
  },

  applyMove(state: DartsState, move: DartsMove, playerId: string): MoveResult<DartsState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const seat = state.turn;
    const hit = scoreDart(move.x, move.y);
    const remaining: [number, number] = [...state.remaining];
    let dartsLeft = state.dartsLeft - 1;
    let turn: 0 | 1 = seat;
    let turnStart = state.turnStartScore;
    let winnerId: string | null = null;
    let sound: MoveResult<DartsState>['soundEvent'] = 'dart';

    const after = remaining[seat] - hit.score;
    if (after < 0) {
      // Bust: revert to start of turn
      remaining[seat] = state.turnStartScore;
      dartsLeft = 0;
      sound = 'foul';
    } else if (after === 0) {
      remaining[seat] = 0;
      winnerId = playerId;
      sound = 'win';
    } else {
      remaining[seat] = after;
    }

    if (!winnerId && dartsLeft === 0) {
      turn = seat === 0 ? 1 : 0;
      dartsLeft = 3;
      turnStart = remaining[turn];
    }

    return {
      ok: true,
      state: { ...state, remaining, turnStartScore: turnStart, dartsLeft, turn, history: [...state.history.slice(-11), hit], winnerId },
      soundEvent: sound,
      haptic: hit.score >= 50 ? 'heavy' : 'light',
    };
  },

  getView(state: DartsState, playerId: string): DartsView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return { ...state, mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null, status: dartsGame.isOver(state) };
  },

  isOver(state: DartsState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return { over: true, winnerId: state.winnerId, reason: 'checkout_301' };
  },

  botMove(state: DartsState, difficulty: BotDifficulty, botId: string): DartsMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const rng = createCryptoRng();
    const wobble = difficulty === 'hard' ? 0.05 : difficulty === 'medium' ? 0.12 : 0.25;
    // Aim at triple 20 (x=0, y=-0.58) unless close to checkout
    let tx = 0, ty = -0.58;
    const rem = state.remaining[state.turn];
    if (rem <= 50 && rem === 50) { tx = 0; ty = 0; }
    else if (rem <= 20) { const idx = SECTORS.indexOf(rem); if (idx >= 0) { const a = (idx * 18 * Math.PI) / 180; tx = Math.sin(a) * 0.4; ty = -Math.cos(a) * 0.4; } }
    return { type: 'throw', x: tx + (rng.next() * 2 - 1) * wobble, y: ty + (rng.next() * 2 - 1) * wobble };
  },

  destroy() {},
};
