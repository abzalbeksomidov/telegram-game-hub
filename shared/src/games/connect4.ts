import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, pickWeightedError } from '../utils/rng.js';

export type C4Cell = 0 | 1 | 2;
export interface Connect4Move { col: number; }
export interface Connect4State {
  board: C4Cell[][]; // 6 rows x 7 cols
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  winnerId: string | null;
  winLine?: Array<{ r: number; c: number }>;
  lastMove?: { r: number; c: number };
  movesCount: number;
}
export interface Connect4View {
  board: C4Cell[][];
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  legalCols: number[];
  mySeat: 0 | 1 | null;
  lastMove?: { r: number; c: number };
  winLine?: Array<{ r: number; c: number }>;
  status: GameOverResult;
}

const ROWS = 6, COLS = 7;

function dropRow(board: C4Cell[][], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (board[r][col] === 0) return r;
  return -1;
}

function findWin(board: C4Cell[][], r: number, c: number, mark: C4Cell): Array<{ r: number; c: number }> | null {
  const axes = [[0,1],[1,0],[1,1],[1,-1]];
  for (const [dr, dc] of axes) {
    const line = [{ r, c }];
    for (const dir of [-1, 1]) {
      let nr = r + dr * dir, nc = c + dc * dir;
      while (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[nr][nc] === mark) {
        line.push({ r: nr, c: nc }); nr += dr * dir; nc += dc * dir;
      }
    }
    if (line.length >= 4) return line;
  }
  return null;
}

function scoreWindow(w: C4Cell[], me: C4Cell): number {
  const opp: C4Cell = me === 1 ? 2 : 1;
  const mine = w.filter((x) => x === me).length;
  const theirs = w.filter((x) => x === opp).length;
  const empty = w.filter((x) => x === 0).length;
  if (mine === 4) return 10000;
  if (mine === 3 && empty === 1) return 80;
  if (mine === 2 && empty === 2) return 10;
  if (theirs === 3 && empty === 1) return -90;
  return 0;
}

function evalBoard(board: C4Cell[][], me: C4Cell): number {
  let s = 0;
  for (let r = 0; r < ROWS; r++) if (board[r][3] === me) s += 8;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS - 3; c++) s += scoreWindow([board[r][c], board[r][c+1], board[r][c+2], board[r][c+3]], me);
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS - 3; r++) s += scoreWindow([board[r][c], board[r+1][c], board[r+2][c], board[r+3][c]], me);
  }
  for (let r = 0; r < ROWS - 3; r++) {
    for (let c = 0; c < COLS - 3; c++) {
      s += scoreWindow([board[r][c], board[r+1][c+1], board[r+2][c+2], board[r+3][c+3]], me);
      s += scoreWindow([board[r+3][c], board[r+2][c+1], board[r+1][c+2], board[r][c+3]], me);
    }
  }
  return s;
}

function minimax(board: C4Cell[][], depth: number, alpha: number, beta: number, maximizing: boolean, botMark: C4Cell): number {
  const cols = [3, 2, 4, 1, 5, 0, 6].filter((c) => dropRow(board, c) !== -1);
  if (depth === 0 || cols.length === 0) return evalBoard(board, botMark);
  const curMark: C4Cell = maximizing ? botMark : (botMark === 1 ? 2 : 1);
  if (maximizing) {
    let best = -Infinity;
    for (const c of cols) {
      const r = dropRow(board, c);
      board[r][c] = curMark;
      const val = findWin(board, r, c, curMark) ? 100000 + depth : minimax(board, depth - 1, alpha, beta, false, botMark);
      board[r][c] = 0;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const c of cols) {
    const r = dropRow(board, c);
    board[r][c] = curMark;
    const val = findWin(board, r, c, curMark) ? -100000 - depth : minimax(board, depth - 1, alpha, beta, true, botMark);
    board[r][c] = 0;
    if (val < best) best = val;
    if (val < beta) beta = val;
    if (beta <= alpha) break;
  }
  return best;
}

export const connect4Game: GameModule<Connect4State, Connect4Move, Connect4View> = {
  id: 'connect4',
  meta: GAME_MAP.connect4,

  init(options: GameInitOptions): Connect4State {
    return {
      board: Array.from({ length: ROWS }, () => Array<C4Cell>(COLS).fill(0)),
      turn: 0,
      players: options.players,
      winnerId: null,
      movesCount: 0,
    };
  },

  applyMove(state: Connect4State, move: Connect4Move, playerId: string): MoveResult<Connect4State> {
    if (connect4Game.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };
    if (move.col < 0 || move.col >= COLS) return { ok: false, state, error: 'Invalid column' };
    const r = dropRow(state.board, move.col);
    if (r === -1) return { ok: false, state, error: 'Column full' };

    const board = state.board.map((row) => [...row]);
    const mark: C4Cell = state.turn === 0 ? 1 : 2;
    board[r][move.col] = mark;
    const winLine = findWin(board, r, move.col, mark);
    return {
      ok: true,
      state: {
        ...state,
        board,
        turn: winLine ? state.turn : state.turn === 0 ? 1 : 0,
        winnerId: winLine ? playerId : null,
        winLine: winLine ?? undefined,
        lastMove: { r, c: move.col },
        movesCount: state.movesCount + 1,
      },
      soundEvent: winLine ? 'win' : 'bounce',
      haptic: winLine ? 'heavy' : 'light',
    };
  },

  getView(state: Connect4State, playerId: string): Connect4View {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const legalCols = Array.from({ length: COLS }, (_, i) => i).filter((c) => dropRow(state.board, c) !== -1);
    return {
      board: state.board,
      turn: state.turn,
      players: state.players,
      legalCols: idx === state.turn ? legalCols : [],
      mySeat: idx === 0 || idx === 1 ? idx : null,
      lastMove: state.lastMove,
      winLine: state.winLine,
      status: connect4Game.isOver(state),
    };
  },

  isOver(state: Connect4State): GameOverResult {
    if (state.winnerId) return { over: true, winnerId: state.winnerId, reason: 'four_in_a_row' };
    if (state.movesCount >= ROWS * COLS) return { over: true, winnerId: null, isDraw: true, reason: 'board_full' };
    return { over: false, winnerId: null };
  },

  botMove(state: Connect4State, difficulty: BotDifficulty, botId: string): Connect4Move | null {
    if (state.players[state.turn].id !== botId) return null;
    const cols = [3, 2, 4, 1, 5, 0, 6].filter((c) => dropRow(state.board, c) !== -1);
    if (cols.length === 0) return null;
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) return { col: cols[rng.int(0, cols.length - 1)] };
    const botMark: C4Cell = state.turn === 0 ? 1 : 2;
    const depth = difficulty === 'hard' ? 5 : difficulty === 'medium' ? 3 : 1;
    const copy = state.board.map((row) => [...row]);
    let bestCol = cols[0], bestVal = -Infinity;
    for (const c of cols) {
      const r = dropRow(copy, c);
      copy[r][c] = botMark;
      const val = findWin(copy, r, c, botMark) ? 100000 : minimax(copy, depth - 1, -Infinity, Infinity, false, botMark);
      copy[r][c] = 0;
      if (val > bestVal) { bestVal = val; bestCol = c; }
    }
    return { col: bestCol };
  },

  destroy() {},
};
