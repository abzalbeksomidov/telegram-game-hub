import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, pickWeightedError } from '../utils/rng.js';

export type XOCell = 0 | 1 | 2;
export interface XOMove { idx: number; }
export interface XOState {
  board: XOCell[];
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  winLine?: number[];
  winnerId: string | null;
  isDraw: boolean;
}
export type XOView = XOState & { mySeat: 0 | 1 | null; status: GameOverResult };

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

function checkXO(board: XOCell[]): { winner: XOCell; line?: number[] } {
  for (const l of LINES) {
    if (board[l[0]] !== 0 && board[l[0]] === board[l[1]] && board[l[1]] === board[l[2]]) {
      return { winner: board[l[0]], line: l };
    }
  }
  return { winner: 0 };
}

function minimax(board: XOCell[], isMax: boolean, botMark: XOCell): number {
  const oppMark: XOCell = botMark === 1 ? 2 : 1;
  const res = checkXO(board);
  if (res.winner === botMark) return 10;
  if (res.winner === oppMark) return -10;
  if (board.every((c) => c !== 0)) return 0;

  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (board[i] !== 0) continue;
    board[i] = isMax ? botMark : oppMark;
    const val = minimax(board, !isMax, botMark);
    board[i] = 0;
    best = isMax ? Math.max(best, val) : Math.min(best, val);
  }
  return best;
}

export const xoGame: GameModule<XOState, XOMove, XOView> = {
  id: 'xo',
  meta: GAME_MAP.xo,

  init(options: GameInitOptions): XOState {
    return { board: Array<XOCell>(9).fill(0), turn: 0, players: options.players, winnerId: null, isDraw: false };
  },

  applyMove(state: XOState, move: XOMove, playerId: string): MoveResult<XOState> {
    if (xoGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };
    if (move.idx < 0 || move.idx > 8 || state.board[move.idx] !== 0) return { ok: false, state, error: 'Invalid square' };

    const board = [...state.board];
    board[move.idx] = state.turn === 0 ? 1 : 2;
    const res = checkXO(board);
    const draw = res.winner === 0 && board.every((c) => c !== 0);
    return {
      ok: true,
      state: {
        ...state,
        board,
        turn: res.winner || draw ? state.turn : state.turn === 0 ? 1 : 0,
        winLine: res.line,
        winnerId: res.winner ? state.players[res.winner - 1].id : null,
        isDraw: draw,
      },
      soundEvent: res.winner ? 'win' : draw ? 'draw' : 'move',
      haptic: res.winner ? 'heavy' : 'light',
    };
  },

  getView(state: XOState, playerId: string): XOView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return { ...state, mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null, status: xoGame.isOver(state) };
  },

  isOver(state: XOState): GameOverResult {
    if (state.winnerId || state.isDraw) return { over: true, winnerId: state.winnerId, isDraw: state.isDraw, reason: state.isDraw ? 'draw' : 'three_in_a_row' };
    return { over: false, winnerId: null };
  },

  botMove(state: XOState, difficulty: BotDifficulty, botId: string): XOMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const empties = state.board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    if (!empties.length) return null;
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) return { idx: empties[rng.int(0, empties.length - 1)] };
    if (difficulty === 'medium' && pickWeightedError('medium', rng)) return { idx: empties[rng.int(0, empties.length - 1)] };

    const botMark: XOCell = state.turn === 0 ? 1 : 2;
    const copy = [...state.board];
    let bestIdx = empties[0], bestVal = -Infinity;
    for (const i of empties) {
      copy[i] = botMark;
      const val = minimax(copy, false, botMark);
      copy[i] = 0;
      if (val > bestVal) { bestVal = val; bestIdx = i; }
    }
    return { idx: bestIdx };
  },

  destroy() {},
};
