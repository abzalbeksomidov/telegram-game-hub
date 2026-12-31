import { Chess, type Square, type PieceSymbol } from 'chess.js';
import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, pickWeightedError } from '../utils/rng.js';

export interface ChessMoveInput {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

export interface ChessState {
  fen: string;
  history: string[];
  players: [PlayerInfo, PlayerInfo]; // seat 0 = white, seat 1 = black
  clocksMs: [number, number];
  lastMoveAt: number;
  lastMove?: { from: string; to: string; san: string };
  resignedBy?: string;
}

export interface ChessView {
  fen: string;
  turn: 'w' | 'b';
  history: string[];
  players: [PlayerInfo, PlayerInfo];
  clocksMs: [number, number];
  legalMoves: Array<{ from: string; to: string; san: string; promotion?: string }>;
  inCheck: boolean;
  lastMove?: { from: string; to: string; san: string };
  myColor: 'w' | 'b' | null;
  status: GameOverResult;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000,
};

const PAWN_PST = [
  0,0,0,0,0,0,0,0,
  50,50,50,50,50,50,50,50,
  10,10,20,30,30,20,10,10,
  5,5,10,25,25,10,5,5,
  0,0,0,20,20,0,0,0,
  5,-5,-10,0,0,-10,-5,5,
  5,10,10,-20,-20,10,10,5,
  0,0,0,0,0,0,0,0,
];

function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -99999 : 99999;
  if (chess.isDraw()) return 0;
  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const base = PIECE_VALUES[sq.type];
      let pst = 0;
      if (sq.type === 'p') {
        pst = sq.color === 'w' ? PAWN_PST[r * 8 + c] : PAWN_PST[(7 - r) * 8 + c];
      } else {
        // mild centralization bonus
        const distCenter = Math.abs(3.5 - r) + Math.abs(3.5 - c);
        pst = Math.round((7 - distCenter) * 4);
      }
      score += sq.color === 'w' ? base + pst : -(base + pst);
    }
  }
  return score;
}

function alphaBeta(chess: Chess, depth: number, alpha: number, beta: number, maximizing: boolean): number {
  if (depth === 0 || chess.isGameOver()) return evaluateBoard(chess);
  const moves = chess.moves({ verbose: true });
  // Order captures first
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));
  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = alphaBeta(chess, depth - 1, alpha, beta, false);
      chess.undo();
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = alphaBeta(chess, depth - 1, alpha, beta, true);
      chess.undo();
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export const chessGame: GameModule<ChessState, ChessMoveInput, ChessView> = {
  id: 'chess',
  meta: GAME_MAP.chess,

  init(options: GameInitOptions): ChessState {
    const startMs = (options.timeControlSec ?? 600) * 1000;
    return {
      fen: new Chess().fen(),
      history: [],
      players: options.players,
      clocksMs: [startMs, startMs],
      lastMoveAt: Date.now(),
    };
  },

  applyMove(state: ChessState, move: ChessMoveInput, playerId: string): MoveResult<ChessState> {
    const status = chessGame.isOver(state);
    if (status.over) return { ok: false, state, error: 'Game is already over' };

    const chess = new Chess(state.fen);
    const turnIdx = chess.turn() === 'w' ? 0 : 1;
    if (state.players[turnIdx].id !== playerId) {
      return { ok: false, state, error: 'Not your turn' };
    }

    const now = Date.now();
    const elapsed = Math.max(0, Math.min(now - state.lastMoveAt, state.clocksMs[turnIdx]));
    const nextClocks: [number, number] = [...state.clocksMs];
    nextClocks[turnIdx] -= elapsed;

    try {
      const result = chess.move({
        from: move.from as Square,
        to: move.to as Square,
        promotion: move.promotion,
      });
      if (!result) return { ok: false, state, error: 'Illegal chess move' };

      const nextState: ChessState = {
        ...state,
        fen: chess.fen(),
        history: [...state.history, result.san],
        clocksMs: nextClocks,
        lastMoveAt: now,
        lastMove: { from: result.from, to: result.to, san: result.san },
      };

      const after = chessGame.isOver(nextState);
      return {
        ok: true,
        state: nextState,
        soundEvent: after.over ? (after.isDraw ? 'draw' : 'win') : chess.inCheck() ? 'check' : result.captured ? 'capture' : 'move',
        haptic: chess.inCheck() ? 'heavy' : result.captured ? 'medium' : 'light',
      };
    } catch {
      return { ok: false, state, error: 'Invalid move coordinates' };
    }
  },

  getView(state: ChessState, playerId: string): ChessView {
    const chess = new Chess(state.fen);
    const seat = state.players.findIndex((p) => p.id === playerId);
    const myColor = seat === 0 ? 'w' : seat === 1 ? 'b' : null;
    const isMyTurn = myColor === chess.turn();
    const legalMoves = isMyTurn
      ? chess.moves({ verbose: true }).map((m) => ({
          from: m.from,
          to: m.to,
          san: m.san,
          promotion: m.promotion,
        }))
      : [];

    return {
      fen: state.fen,
      turn: chess.turn(),
      history: state.history,
      players: state.players,
      clocksMs: state.clocksMs,
      legalMoves,
      inCheck: chess.inCheck(),
      lastMove: state.lastMove,
      myColor,
      status: chessGame.isOver(state),
    };
  },

  isOver(state: ChessState): GameOverResult {
    if (state.resignedBy) {
      const winner = state.players.find((p) => p.id !== state.resignedBy);
      return { over: true, winnerId: winner?.id ?? null, reason: 'resign' };
    }
    if (state.clocksMs[0] <= 0) return { over: true, winnerId: state.players[1].id, reason: 'timeout' };
    if (state.clocksMs[1] <= 0) return { over: true, winnerId: state.players[0].id, reason: 'timeout' };
    const chess = new Chess(state.fen);
    if (!chess.isGameOver()) return { over: false, winnerId: null };
    if (chess.isCheckmate()) {
      const winnerIdx = chess.turn() === 'w' ? 1 : 0;
      return { over: true, winnerId: state.players[winnerIdx].id, reason: 'checkmate' };
    }
    const reason = chess.isStalemate()
      ? 'stalemate'
      : chess.isThreefoldRepetition()
        ? 'threefold'
        : chess.isInsufficientMaterial()
          ? 'insufficient_material'
          : 'draw_50';
    return { over: true, winnerId: null, isDraw: true, reason };
  },

  botMove(state: ChessState, difficulty: BotDifficulty, botId: string): ChessMoveInput | null {
    const chess = new Chess(state.fen);
    const turnIdx = chess.turn() === 'w' ? 0 : 1;
    if (state.players[turnIdx].id !== botId) return null;
    const moves = chess.moves({ verbose: true });
    if (moves.length === 0) return null;

    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) {
      const m = moves[rng.int(0, moves.length - 1)];
      return { from: m.from, to: m.to, promotion: m.promotion as 'q' | 'r' | 'b' | 'n' | undefined };
    }

    const depth = difficulty === 'hard' ? 2 : 1;
    const maximizing = chess.turn() === 'w';
    const scored = moves.map((m) => {
      chess.move(m);
      const val = alphaBeta(chess, depth - 1, -Infinity, Infinity, !maximizing);
      chess.undo();
      return { m, val };
    });
    scored.sort((a, b) => (maximizing ? b.val - a.val : a.val - b.val));
    const choiceIdx = difficulty === 'medium' && pickWeightedError('medium', rng) && scored.length > 1 ? 1 : 0;
    const chosen = scored[choiceIdx].m;
    return { from: chosen.from, to: chosen.to, promotion: (chosen.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined };
  },

  destroy() {},
};
