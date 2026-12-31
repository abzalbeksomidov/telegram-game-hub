import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, pickWeightedError } from '../utils/rng.js';

// 0=empty, 1=white man, 2=white king, -1=black man, -2=black king
export type CheckerCell = 0 | 1 | 2 | -1 | -2;
export interface Pos { r: number; c: number; }
export interface CheckersMove {
  from: Pos;
  to: Pos;
  captured?: Pos;
}

export interface CheckersState {
  board: CheckerCell[][];
  turn: 0 | 1; // 0=white (moves up: r-1), 1=black (moves down: r+1)
  players: [PlayerInfo, PlayerInfo];
  chainPos: Pos | null;
  capturedThisChain: Pos[];
  history: string[];
  movesWithoutProgress: number;
  lastMove?: CheckersMove;
}

export interface CheckersView {
  board: CheckerCell[][];
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  chainPos: Pos | null;
  legalMoves: CheckersMove[];
  mySeat: 0 | 1 | null;
  history: string[];
  lastMove?: CheckersMove;
  status: GameOverResult;
}

const DIRS: Pos[] = [
  { r: -1, c: -1 },
  { r: -1, c: 1 },
  { r: 1, c: -1 },
  { r: 1, c: 1 },
];

const inBounds = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const ownerOf = (cell: CheckerCell): 0 | 1 | -1 => (cell > 0 ? 0 : cell < 0 ? 1 : -1);
const isKing = (cell: CheckerCell) => Math.abs(cell) === 2;
const posEq = (a: Pos, b: Pos) => a.r === b.r && a.c === b.c;

function cloneBoard(b: CheckerCell[][]): CheckerCell[][] {
  return b.map((row) => [...row]);
}

function getPieceCaptures(
  board: CheckerCell[][],
  r: number,
  c: number,
  capturedExcluded: Pos[],
): CheckersMove[] {
  const cell = board[r][c];
  if (cell === 0) return [];
  const side = ownerOf(cell);
  const moves: CheckersMove[] = [];

  if (!isKing(cell)) {
    // Russian draughts: men capture in ALL 4 diagonal directions (including backward!)
    for (const d of DIRS) {
      const mr = r + d.r;
      const mc = c + d.c;
      const lr = r + d.r * 2;
      const lc = c + d.c * 2;
      if (!inBounds(lr, lc)) continue;
      const mid = board[mr][mc];
      if (
        mid !== 0 &&
        ownerOf(mid) !== side &&
        board[lr][lc] === 0 &&
        !capturedExcluded.some((p) => p.r === mr && p.c === mc)
      ) {
        moves.push({ from: { r, c }, to: { r: lr, c: lc }, captured: { r: mr, c: mc } });
      }
    }
  } else {
    // Flying king: slide any distance, jump 1 enemy, land on any empty square after it
    for (const d of DIRS) {
      let sr = r + d.r;
      let sc = c + d.c;
      let enemy: Pos | null = null;
      while (inBounds(sr, sc)) {
        const cur = board[sr][sc];
        if (!enemy) {
          if (cur === 0) {
            sr += d.r;
            sc += d.c;
            continue;
          }
          if (ownerOf(cur) === side || capturedExcluded.some((p) => p.r === sr && p.c === sc)) {
            break;
          }
          enemy = { r: sr, c: sc };
          sr += d.r;
          sc += d.c;
          continue;
        }
        // After passing one enemy piece, stop if blocked
        if (cur !== 0) break;
        moves.push({ from: { r, c }, to: { r: sr, c: sc }, captured: enemy });
        sr += d.r;
        sc += d.c;
      }
    }
  }
  return moves;
}

function getPieceQuietMoves(board: CheckerCell[][], r: number, c: number): CheckersMove[] {
  const cell = board[r][c];
  if (cell === 0) return [];
  const moves: CheckersMove[] = [];
  if (!isKing(cell)) {
    const dr = cell > 0 ? -1 : 1;
    for (const dc of [-1, 1]) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc] === 0) {
        moves.push({ from: { r, c }, to: { r: nr, c: nc } });
      }
    }
  } else {
    // Flying king quiet moves
    for (const d of DIRS) {
      let nr = r + d.r;
      let nc = c + d.c;
      while (inBounds(nr, nc) && board[nr][nc] === 0) {
        moves.push({ from: { r, c }, to: { r: nr, c: nc } });
        nr += d.r;
        nc += d.c;
      }
    }
  }
  return moves;
}

export function getCheckersLegalMoves(state: CheckersState): CheckersMove[] {
  if (state.chainPos) {
    return getPieceCaptures(state.board, state.chainPos.r, state.chainPos.c, state.capturedThisChain);
  }
  const captures: CheckersMove[] = [];
  const quiet: CheckersMove[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = state.board[r][c];
      if (ownerOf(cell) !== state.turn) continue;
      captures.push(...getPieceCaptures(state.board, r, c, []));
      quiet.push(...getPieceQuietMoves(state.board, r, c));
    }
  }
  // Mandatory capture rule!
  return captures.length > 0 ? captures : quiet;
}

function evalBoard(state: CheckersState): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const v = state.board[r][c];
      if (v === 1) score += 100 + (7 - r) * 8;
      else if (v === 2) score += 320;
      else if (v === -1) score -= 100 + r * 8;
      else if (v === -2) score -= 320;
    }
  }
  return score;
}

function applyInternal(state: CheckersState, move: CheckersMove): CheckersState {
  const board = cloneBoard(state.board);
  let piece = board[move.from.r][move.from.c];
  board[move.from.r][move.from.c] = 0;
  board[move.to.r][move.to.c] = piece;

  let promoted = false;
  if (piece === 1 && move.to.r === 0) {
    board[move.to.r][move.to.c] = 2;
    piece = 2;
    promoted = true;
  } else if (piece === -1 && move.to.r === 7) {
    board[move.to.r][move.to.c] = -2;
    piece = -2;
    promoted = true;
  }

  let nextTurn: 0 | 1 = state.turn === 0 ? 1 : 0;
  let nextChain: Pos | null = null;
  let capturedList = state.capturedThisChain;
  let progress = state.movesWithoutProgress + 1;

  if (move.captured) {
    progress = 0;
    const newCaptured = [...capturedList, move.captured];
    // Russian draughts: piece continues jumping (even after mid-chain promotion to flying king!)
    // Captured pieces are removed at the end of the turn so they cannot be jumped twice
    const more = getPieceCaptures(board, move.to.r, move.to.c, newCaptured);
    if (more.length > 0) {
      nextTurn = state.turn;
      nextChain = { ...move.to };
      capturedList = newCaptured;
    } else {
      for (const p of newCaptured) board[p.r][p.c] = 0;
      capturedList = [];
      nextChain = null;
    }
  } else {
    if (Math.abs(piece) === 1 || promoted) progress = 0;
    capturedList = [];
  }

  const label = `${String.fromCharCode(97 + move.from.c)}${8 - move.from.r}${move.captured ? 'x' : '-'}${String.fromCharCode(97 + move.to.c)}${8 - move.to.r}`;
  return {
    ...state,
    board,
    turn: nextTurn,
    chainPos: nextChain,
    capturedThisChain: capturedList,
    history: [...state.history, label],
    movesWithoutProgress: progress,
    lastMove: move,
  };
}

function search(state: CheckersState, depth: number, alpha: number, beta: number): number {
  const legal = getCheckersLegalMoves(state);
  if (depth === 0 || legal.length === 0 || state.movesWithoutProgress >= 40) {
    if (legal.length === 0) return state.turn === 0 ? -99999 : 99999;
    return evalBoard(state);
  }
  const maximizing = state.turn === 0;
  if (maximizing) {
    let best = -Infinity;
    for (const m of legal) {
      const next = applyInternal(state, m);
      const val = search(next, depth - (next.turn === state.turn ? 0 : 1), alpha, beta);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of legal) {
    const next = applyInternal(state, m);
    const val = search(next, depth - (next.turn === state.turn ? 0 : 1), alpha, beta);
    if (val < best) best = val;
    if (val < beta) beta = val;
    if (beta <= alpha) break;
  }
  return best;
}

export const checkersGame: GameModule<CheckersState, CheckersMove, CheckersView> = {
  id: 'checkers',
  meta: GAME_MAP.checkers,

  init(options: GameInitOptions): CheckersState {
    const board: CheckerCell[][] = Array.from({ length: 8 }, () => Array<CheckerCell>(8).fill(0));
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r + c) % 2 === 1) board[r][c] = -1;
      }
    }
    for (let r = 5; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r + c) % 2 === 1) board[r][c] = 1;
      }
    }
    return {
      board,
      turn: 0,
      players: options.players,
      chainPos: null,
      capturedThisChain: [],
      history: [],
      movesWithoutProgress: 0,
    };
  },

  applyMove(state: CheckersState, move: CheckersMove, playerId: string): MoveResult<CheckersState> {
    if (checkersGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const legal = getCheckersLegalMoves(state);
    const match = legal.find((m) => posEq(m.from, move.from) && posEq(m.to, move.to));
    if (!match) return { ok: false, state, error: 'Illegal move (mandatory capture may apply)' };

    const next = applyInternal(state, match);
    const over = checkersGame.isOver(next);
    return {
      ok: true,
      state: next,
      soundEvent: over.over ? 'win' : match.captured ? 'capture' : 'move',
      haptic: match.captured ? 'medium' : 'light',
    };
  },

  getView(state: CheckersState, playerId: string): CheckersView {
    const seatIdx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = seatIdx === 0 || seatIdx === 1 ? seatIdx : null;
    return {
      board: state.board,
      turn: state.turn,
      players: state.players,
      chainPos: state.chainPos,
      legalMoves: mySeat === state.turn ? getCheckersLegalMoves(state) : [],
      mySeat,
      history: state.history,
      lastMove: state.lastMove,
      status: checkersGame.isOver(state),
    };
  },

  isOver(state: CheckersState): GameOverResult {
    if (state.movesWithoutProgress >= 40) return { over: true, winnerId: null, isDraw: true, reason: 'draw_40' };
    const legal = getCheckersLegalMoves(state);
    if (legal.length === 0) {
      return { over: true, winnerId: state.players[state.turn === 0 ? 1 : 0].id, reason: 'no_moves' };
    }
    return { over: false, winnerId: null };
  },

  botMove(state: CheckersState, difficulty: BotDifficulty, botId: string): CheckersMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const legal = getCheckersLegalMoves(state);
    if (legal.length === 0) return null;
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) {
      return legal[rng.int(0, legal.length - 1)];
    }
    const depth = difficulty === 'hard' ? 3 : difficulty === 'medium' ? 2 : 1;
    const maximizing = state.turn === 0;
    const scored = legal.map((m) => ({
      m,
      val: search(applyInternal(state, m), depth - 1, -Infinity, Infinity),
    }));
    scored.sort((a, b) => (maximizing ? b.val - a.val : a.val - b.val));
    return scored[difficulty === 'medium' && pickWeightedError('medium', rng) && scored.length > 1 ? 1 : 0].m;
  },

  destroy() {},
};
