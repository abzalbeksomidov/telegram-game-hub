import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { getRng, pickWeightedError, createCryptoRng } from '../utils/rng.js';

export interface BackgammonMove {
  type: 'roll' | 'move';
  from?: number; // -1 for bar
  to?: number;   // 24 or -1 for bear off
  die?: number;
}

export interface BackgammonState {
  // points[0..23]: positive = seat 0 (moves 23 -> 0, off -1), negative = seat 1 (moves 0 -> 23, off 24)
  points: number[];
  bar: [number, number];
  off: [number, number];
  turn: 0 | 1;
  dice: number[];
  usedDice: number[];
  players: [PlayerInfo, PlayerInfo];
  seed?: number;
  rollCount: number;
  history: string[];
}

export interface BackgammonView {
  points: number[];
  bar: [number, number];
  off: [number, number];
  turn: 0 | 1;
  dice: number[];
  remainingDice: number[];
  legalMoves: BackgammonMove[];
  players: [PlayerInfo, PlayerInfo];
  mySeat: 0 | 1 | null;
  history: string[];
  status: GameOverResult;
}

function canBearOff(state: BackgammonState, seat: 0 | 1): boolean {
  if (state.bar[seat] > 0) return false;
  if (seat === 0) {
    for (let i = 6; i < 24; i++) if (state.points[i] > 0) return false;
  } else {
    for (let i = 0; i < 18; i++) if (state.points[i] < 0) return false;
  }
  return true;
}

function remainingDice(state: BackgammonState): number[] {
  const pool = [...state.dice];
  for (const u of state.usedDice) {
    const idx = pool.indexOf(u);
    if (idx !== -1) pool.splice(idx, 1);
  }
  return pool;
}

function isBlocked(points: number[], idx: number, seat: 0 | 1): boolean {
  return seat === 0 ? points[idx] <= -2 : points[idx] >= 2;
}

export function getBackgammonLegalMoves(state: BackgammonState): BackgammonMove[] {
  const rem = remainingDice(state);
  if (rem.length === 0) return [{ type: 'roll' }];
  const uniqueDice = Array.from(new Set(rem));
  const seat = state.turn;
  const moves: BackgammonMove[] = [];

  if (state.bar[seat] > 0) {
    for (const d of uniqueDice) {
      const target = seat === 0 ? 24 - d : d - 1;
      if (!isBlocked(state.points, target, seat)) {
        moves.push({ type: 'move', from: -1, to: target, die: d });
      }
    }
    return moves;
  }

  const bearOff = canBearOff(state, seat);
  for (const d of uniqueDice) {
    for (let i = 0; i < 24; i++) {
      const hasMine = seat === 0 ? state.points[i] > 0 : state.points[i] < 0;
      if (!hasMine) continue;
      const target = seat === 0 ? i - d : i + d;
      if (target >= 0 && target < 24) {
        if (!isBlocked(state.points, target, seat)) {
          moves.push({ type: 'move', from: i, to: target, die: d });
        }
      } else if (bearOff) {
        const exact = seat === 0 ? target === -1 : target === 24;
        if (exact) {
          moves.push({ type: 'move', from: i, to: seat === 0 ? -1 : 24, die: d });
        } else {
          // Overshoot only if no checker on higher point
          let hasHigher = false;
          if (seat === 0) {
            for (let h = i + 1; h < 6; h++) if (state.points[h] > 0) hasHigher = true;
          } else {
            for (let h = 18; h < i; h++) if (state.points[h] < 0) hasHigher = true;
          }
          if (!hasHigher) moves.push({ type: 'move', from: i, to: seat === 0 ? -1 : 24, die: d });
        }
      }
    }
  }
  return moves;
}

function rollDice(state: BackgammonState): BackgammonState {
  const rng = state.seed !== undefined ? getRng(state.seed + state.rollCount * 31 + 7) : createCryptoRng();
  const d1 = rng.int(1, 6);
  const d2 = rng.int(1, 6);
  const dice = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
  const rolled: BackgammonState = { ...state, dice, usedDice: [], rollCount: state.rollCount + 1, history: [...state.history, `🎲 ${d1}-${d2}`] };
  if (getBackgammonLegalMoves(rolled).length === 0) {
    // Auto-pass when no legal moves exist
    return { ...rolled, turn: rolled.turn === 0 ? 1 : 0, dice: [], usedDice: [] };
  }
  return rolled;
}

export const backgammonGame: GameModule<BackgammonState, BackgammonMove, BackgammonView> = {
  id: 'backgammon',
  meta: GAME_MAP.backgammon,

  init(options: GameInitOptions): BackgammonState {
    const points = Array<number>(24).fill(0);
    // Standard backgammon setup
    points[23] = 2; points[12] = 5; points[7] = 3; points[5] = 5;       // seat 0 (white)
    points[0] = -2; points[11] = -5; points[16] = -3; points[18] = -5;   // seat 1 (black)
    return {
      points,
      bar: [0, 0],
      off: [0, 0],
      turn: 0,
      dice: [],
      usedDice: [],
      players: options.players,
      seed: options.seed,
      rollCount: 0,
      history: [],
    };
  },

  applyMove(state: BackgammonState, move: BackgammonMove, playerId: string): MoveResult<BackgammonState> {
    if (backgammonGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    if (move.type === 'roll') {
      if (remainingDice(state).length > 0) return { ok: false, state, error: 'Must finish current dice moves first' };
      return { ok: true, state: rollDice(state), soundEvent: 'dice', haptic: 'medium' };
    }

    const legal = getBackgammonLegalMoves(state);
    const matched = legal.find((m) => m.from === move.from && m.to === move.to && m.die === move.die);
    if (!matched || matched.die === undefined || matched.from === undefined || matched.to === undefined) {
      return { ok: false, state, error: 'Illegal backgammon move' };
    }

    const points = [...state.points];
    const bar: [number, number] = [...state.bar];
    const off: [number, number] = [...state.off];
    const seat = state.turn;
    const sign = seat === 0 ? 1 : -1;

    if (matched.from === -1) bar[seat]--;
    else points[matched.from] -= sign;

    let hit = false;
    if (matched.to === -1 || matched.to === 24) {
      off[seat]++;
    } else {
      if (seat === 0 && points[matched.to] === -1) { points[matched.to] = 0; bar[1]++; hit = true; }
      else if (seat === 1 && points[matched.to] === 1) { points[matched.to] = 0; bar[0]++; hit = true; }
      points[matched.to] += sign;
    }

    let next: BackgammonState = {
      ...state,
      points,
      bar,
      off,
      usedDice: [...state.usedDice, matched.die],
      history: [...state.history, `${matched.from === -1 ? 'BAR' : matched.from + 1}->${matched.to === -1 || matched.to === 24 ? 'OFF' : matched.to + 1}`],
    };

    const over = backgammonGame.isOver(next);
    if (!over.over && (remainingDice(next).length === 0 || getBackgammonLegalMoves(next).length === 0)) {
      next = { ...next, turn: seat === 0 ? 1 : 0, dice: [], usedDice: [] };
    }

    return { ok: true, state: next, soundEvent: over.over ? 'win' : hit ? 'capture' : 'move', haptic: hit ? 'medium' : 'light' };
  },

  getView(state: BackgammonState, playerId: string): BackgammonView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = idx === 0 || idx === 1 ? idx : null;
    return {
      points: state.points,
      bar: state.bar,
      off: state.off,
      turn: state.turn,
      dice: state.dice,
      remainingDice: remainingDice(state),
      legalMoves: mySeat === state.turn ? getBackgammonLegalMoves(state) : [],
      players: state.players,
      mySeat,
      history: state.history.slice(-12),
      status: backgammonGame.isOver(state),
    };
  },

  isOver(state: BackgammonState): GameOverResult {
    if (state.off[0] >= 15) return { over: true, winnerId: state.players[0].id, reason: 'bear_off' };
    if (state.off[1] >= 15) return { over: true, winnerId: state.players[1].id, reason: 'bear_off' };
    return { over: false, winnerId: null };
  },

  botMove(state: BackgammonState, difficulty: BotDifficulty, botId: string): BackgammonMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const legal = getBackgammonLegalMoves(state);
    if (legal.length === 0) return null;
    if (legal[0].type === 'roll') return { type: 'roll' };
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) return legal[rng.int(0, legal.length - 1)];

    const seat = state.turn;
    const scoreMove = (m: BackgammonMove): number => {
      let s = 0;
      if (m.to === -1 || m.to === 24) s += 80; // bear off priority
      if (m.to !== undefined && m.to >= 0 && m.to < 24) {
        const val = state.points[m.to];
        if ((seat === 0 && val === -1) || (seat === 1 && val === 1)) s += 45; // hit blot
        if ((seat === 0 && val === 1) || (seat === 1 && val === -1)) s += 30; // make safe point
        s += seat === 0 ? 24 - m.to : m.to;
      }
      return s;
    };
    legal.sort((a, b) => scoreMove(b) - scoreMove(a));
    return legal[0];
  },

  destroy() {},
};
