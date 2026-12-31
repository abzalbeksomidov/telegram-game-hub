import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, pickWeightedError } from '../utils/rng.js';

export type ReversiCell = 0 | 1 | 2; // 0=empty, 1=black (seat 0), 2=white (seat 1)
export interface ReversiMove { r: number; c: number; }
export interface ReversiState {
  board: ReversiCell[][];
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  consecutivePasses: number;
  lastMove?: ReversiMove;
  history: string[];
}
export interface ReversiView {
  board: ReversiCell[][];
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  legalMoves: ReversiMove[];
  counts: [number, number];
  mySeat: 0 | 1 | null;
  lastMove?: ReversiMove;
  history: string[];
  status: GameOverResult;
}

const DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const WEIGHTS = [
  [120,-20,20,5,5,20,-20,120],
  [-20,-40,-5,-5,-5,-5,-40,-20],
  [20,-5,15,3,3,15,-5,20],
  [5,-5,3,3,3,3,-5,5],
  [5,-5,3,3,3,3,-5,5],
  [20,-5,15,3,3,15,-5,20],
  [-20,-40,-5,-5,-5,-5,-40,-20],
  [120,-20,20,5,5,20,-20,120],
];

function flipsFor(board: ReversiCell[][], r: number, c: number, seat: 0 | 1): ReversiMove[] {
  if (board[r][c] !== 0) return [];
  const me: ReversiCell = seat === 0 ? 1 : 2;
  const opp: ReversiCell = seat === 0 ? 2 : 1;
  const all: ReversiMove[] = [];
  for (const [dr, dc] of DIRS) {
    const line: ReversiMove[] = [];
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === opp) {
      line.push({ r: nr, c: nc });
      nr += dr;
      nc += dc;
    }
    if (line.length > 0 && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === me) {
      all.push(...line);
    }
  }
  return all;
}

export function getReversiLegalMoves(board: ReversiCell[][], seat: 0 | 1): ReversiMove[] {
  const moves: ReversiMove[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (flipsFor(board, r, c, seat).length > 0) moves.push({ r, c });
    }
  }
  return moves;
}

function countDiscs(board: ReversiCell[][]): [number, number] {
  let b = 0, w = 0;
  for (const row of board) for (const cell of row) { if (cell === 1) b++; else if (cell === 2) w++; }
  return [b, w];
}

function evalReversi(board: ReversiCell[][]): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c] === 1) score += WEIGHTS[r][c];
      else if (board[r][c] === 2) score -= WEIGHTS[r][c];
    }
  }
  score += (getReversiLegalMoves(board, 0).length - getReversiLegalMoves(board, 1).length) * 6;
  return score;
}

function stepReversi(state: ReversiState, move: ReversiMove): ReversiState {
  const board = state.board.map((row) => [...row]);
  const me: ReversiCell = state.turn === 0 ? 1 : 2;
  const flips = flipsFor(board, move.r, move.c, state.turn);
  board[move.r][move.c] = me;
  for (const f of flips) board[f.r][f.c] = me;

  const opp: 0 | 1 = state.turn === 0 ? 1 : 0;
  let nextTurn: 0 | 1 = opp;
  let passes = 0;
  if (getReversiLegalMoves(board, opp).length === 0) {
    if (getReversiLegalMoves(board, state.turn).length === 0) passes = 2;
    else { nextTurn = state.turn; passes = 1; }
  }
  return {
    ...state,
    board,
    turn: nextTurn,
    consecutivePasses: passes,
    lastMove: move,
    history: [...state.history, `${String.fromCharCode(97 + move.c)}${move.r + 1}`],
  };
}

function ab(state: ReversiState, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || state.consecutivePasses >= 2) return evalReversi(state.board);
  const moves = getReversiLegalMoves(state.board, state.turn);
  if (moves.length === 0) return evalReversi(state.board);
  const max = state.turn === 0;
  let best = max ? -Infinity : Infinity;
  for (const m of moves) {
    const val = ab(stepReversi(state, m), depth - 1, alpha, beta);
    if (max) { if (val > best) best = val; if (val > alpha) alpha = val; }
    else { if (val < best) best = val; if (val < beta) beta = val; }
    if (beta <= alpha) break;
  }
  return best;
}

export const reversiGame: GameModule<ReversiState, ReversiMove, ReversiView> = {
  id: 'reversi',
  meta: GAME_MAP.reversi,

  init(options: GameInitOptions): ReversiState {
    const board: ReversiCell[][] = Array.from({ length: 8 }, () => Array<ReversiCell>(8).fill(0));
    board[3][3] = 2; board[3][4] = 1;
    board[4][3] = 1; board[4][4] = 2;
    return { board, turn: 0, players: options.players, consecutivePasses: 0, history: [] };
  },

  applyMove(state: ReversiState, move: ReversiMove, playerId: string): MoveResult<ReversiState> {
    if (reversiGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };
    if (move.r < 0 || move.r > 7 || move.c < 0 || move.c > 7) return { ok: false, state, error: 'Out of bounds' };
    if (flipsFor(state.board, move.r, move.c, state.turn).length === 0) return { ok: false, state, error: 'Illegal move' };

    const next = stepReversi(state, move);
    return { ok: true, state: next, soundEvent: reversiGame.isOver(next).over ? 'win' : 'capture', haptic: 'light' };
  },

  getView(state: ReversiState, playerId: string): ReversiView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = idx === 0 || idx === 1 ? idx : null;
    return {
      board: state.board,
      turn: state.turn,
      players: state.players,
      legalMoves: mySeat === state.turn ? getReversiLegalMoves(state.board, state.turn) : [],
      counts: countDiscs(state.board),
      mySeat,
      lastMove: state.lastMove,
      history: state.history,
      status: reversiGame.isOver(state),
    };
  },

  isOver(state: ReversiState): GameOverResult {
    const [b, w] = countDiscs(state.board);
    if (state.consecutivePasses < 2 && b + w < 64) {
      if (getReversiLegalMoves(state.board, 0).length > 0 || getReversiLegalMoves(state.board, 1).length > 0) {
        return { over: false, winnerId: null };
      }
    }
    if (b === w) return { over: true, winnerId: null, isDraw: true, scores: { [state.players[0].id]: b, [state.players[1].id]: w } };
    return {
      over: true,
      winnerId: b > w ? state.players[0].id : state.players[1].id,
      reason: 'disc_count',
      scores: { [state.players[0].id]: b, [state.players[1].id]: w },
    };
  },

  botMove(state: ReversiState, difficulty: BotDifficulty, botId: string): ReversiMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const moves = getReversiLegalMoves(state.board, state.turn);
    if (moves.length === 0) return null;
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) return moves[rng.int(0, moves.length - 1)];
    const depth = difficulty === 'hard' ? 3 : 2;
    const max = state.turn === 0;
    const scored = moves.map((m) => ({ m, val: ab(stepReversi(state, m), depth - 1, -Infinity, Infinity) }));
    scored.sort((a, b) => (max ? b.val - a.val : a.val - b.val));
    return scored[difficulty === 'medium' && pickWeightedError('medium', rng) && scored.length > 1 ? 1 : 0].m;
  },

  destroy() {},
};
