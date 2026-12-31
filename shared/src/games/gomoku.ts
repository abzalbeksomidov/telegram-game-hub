import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, pickWeightedError } from '../utils/rng.js';

export type GomokuCell = 0 | 1 | 2;
export interface GomokuMove { r: number; c: number; }
export interface GomokuState {
  board: GomokuCell[][];
  size: number;
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  movesCount: number;
  lastMove?: GomokuMove;
  winnerId: string | null;
  winLine?: GomokuMove[];
}
export interface GomokuView {
  board: GomokuCell[][];
  size: number;
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  mySeat: 0 | 1 | null;
  lastMove?: GomokuMove;
  winLine?: GomokuMove[];
  status: GameOverResult;
}

const AXES = [[0,1],[1,0],[1,1],[1,-1]];

function checkWin(board: GomokuCell[][], r: number, c: number, mark: GomokuCell, size: number): GomokuMove[] | null {
  for (const [dr, dc] of AXES) {
    const line: GomokuMove[] = [{ r, c }];
    for (const dir of [-1, 1]) {
      let nr = r + dr * dir, nc = c + dc * dir;
      while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === mark) {
        line.push({ r: nr, c: nc });
        nr += dr * dir; nc += dc * dir;
      }
    }
    if (line.length >= 5) return line;
  }
  return null;
}

function scoreCell(board: GomokuCell[][], r: number, c: number, mark: GomokuCell, size: number): number {
  let total = 0;
  for (const [dr, dc] of AXES) {
    let count = 1, open = 0;
    for (const dir of [-1, 1]) {
      let nr = r + dr * dir, nc = c + dc * dir;
      while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === mark) {
        count++; nr += dr * dir; nc += dc * dir;
      }
      if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === 0) open++;
    }
    if (count >= 5) total += 100000;
    else if (count === 4 && open === 2) total += 15000;
    else if (count === 4 && open === 1) total += 4000;
    else if (count === 3 && open === 2) total += 2500;
    else if (count === 3 && open === 1) total += 400;
    else if (count === 2 && open === 2) total += 120;
    else total += count * 10;
  }
  return total;
}

export const gomokuGame: GameModule<GomokuState, GomokuMove, GomokuView> = {
  id: 'gomoku',
  meta: GAME_MAP.gomoku,

  init(options: GameInitOptions): GomokuState {
    const size = 15;
    return {
      board: Array.from({ length: size }, () => Array<GomokuCell>(size).fill(0)),
      size,
      turn: 0,
      players: options.players,
      movesCount: 0,
      winnerId: null,
    };
  },

  applyMove(state: GomokuState, move: GomokuMove, playerId: string): MoveResult<GomokuState> {
    if (gomokuGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };
    if (move.r < 0 || move.r >= state.size || move.c < 0 || move.c >= state.size) return { ok: false, state, error: 'Out of bounds' };
    if (state.board[move.r][move.c] !== 0) return { ok: false, state, error: 'Cell occupied' };

    const board = state.board.map((row) => [...row]);
    const mark: GomokuCell = state.turn === 0 ? 1 : 2;
    board[move.r][move.c] = mark;
    const winLine = checkWin(board, move.r, move.c, mark, state.size);
    const next: GomokuState = {
      ...state,
      board,
      turn: winLine ? state.turn : state.turn === 0 ? 1 : 0,
      movesCount: state.movesCount + 1,
      lastMove: move,
      winnerId: winLine ? playerId : null,
      winLine: winLine ?? undefined,
    };
    return { ok: true, state: next, soundEvent: winLine ? 'win' : 'move', haptic: winLine ? 'heavy' : 'light' };
  },

  getView(state: GomokuState, playerId: string): GomokuView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return {
      board: state.board,
      size: state.size,
      turn: state.turn,
      players: state.players,
      mySeat: idx === 0 || idx === 1 ? idx : null,
      lastMove: state.lastMove,
      winLine: state.winLine,
      status: gomokuGame.isOver(state),
    };
  },

  isOver(state: GomokuState): GameOverResult {
    if (state.winnerId) return { over: true, winnerId: state.winnerId, reason: 'five_in_a_row' };
    if (state.movesCount >= state.size * state.size) return { over: true, winnerId: null, isDraw: true, reason: 'board_full' };
    return { over: false, winnerId: null };
  },

  botMove(state: GomokuState, difficulty: BotDifficulty, botId: string): GomokuMove | null {
    if (state.players[state.turn].id !== botId) return null;
    if (state.movesCount === 0) return { r: 7, c: 7 };
    const me: GomokuCell = state.turn === 0 ? 1 : 2;
    const opp: GomokuCell = state.turn === 0 ? 2 : 1;
    const candidates: Array<{ m: GomokuMove; s: number }> = [];
    const seen = new Set<string>();

    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        if (state.board[r][c] === 0) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
            if (state.board[nr][nc] !== 0) continue;
            const key = `${nr},${nc}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const atk = scoreCell(state.board, nr, nc, me, state.size);
            const def = scoreCell(state.board, nr, nc, opp, state.size);
            const center = 14 - (Math.abs(7 - nr) + Math.abs(7 - nc));
            const weight = difficulty === 'hard' ? 1.05 : 0.9;
            candidates.push({ m: { r: nr, c: nc }, s: atk * weight + def + center });
          }
        }
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.s - a.s);
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) {
      return candidates[rng.int(0, Math.min(candidates.length - 1, 5))].m;
    }
    return candidates[0].m;
  },

  destroy() {},
};
