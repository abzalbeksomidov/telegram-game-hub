import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng, pickWeightedError } from '../utils/rng.js';

export interface DotsMove { kind: 'h' | 'v'; r: number; c: number; }
export interface DotsState {
  size: number; // boxes per side (4)
  hEdges: number[][]; // (size+1) x size: -1 empty, 0/1 owner
  vEdges: number[][]; // size x (size+1)
  boxes: number[][];  // size x size: -1 empty, 0/1 owner
  scores: [number, number];
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  winnerId: string | null;
  isDraw: boolean;
}
export type DotsView = DotsState & { legalMoves: DotsMove[]; mySeat: 0 | 1 | null; status: GameOverResult };

function countEdges(state: DotsState, br: number, bc: number): number {
  let n = 0;
  if (state.hEdges[br][bc] !== -1) n++;
  if (state.hEdges[br + 1][bc] !== -1) n++;
  if (state.vEdges[br][bc] !== -1) n++;
  if (state.vEdges[br][bc + 1] !== -1) n++;
  return n;
}

function getLegal(state: DotsState): DotsMove[] {
  const out: DotsMove[] = [];
  for (let r = 0; r <= state.size; r++) for (let c = 0; c < state.size; c++) if (state.hEdges[r][c] === -1) out.push({ kind: 'h', r, c });
  for (let r = 0; r < state.size; r++) for (let c = 0; c <= state.size; c++) if (state.vEdges[r][c] === -1) out.push({ kind: 'v', r, c });
  return out;
}

function applyEdge(state: DotsState, move: DotsMove, seat: 0 | 1): { next: DotsState; closed: number } {
  const hEdges = state.hEdges.map((r) => [...r]);
  const vEdges = state.vEdges.map((r) => [...r]);
  const boxes = state.boxes.map((r) => [...r]);
  if (move.kind === 'h') hEdges[move.r][move.c] = seat;
  else vEdges[move.r][move.c] = seat;
  const scores: [number, number] = [...state.scores];
  let closed = 0;
  for (let br = 0; br < state.size; br++) {
    for (let bc = 0; bc < state.size; bc++) {
      if (boxes[br][bc] === -1 && hEdges[br][bc] !== -1 && hEdges[br+1][bc] !== -1 && vEdges[br][bc] !== -1 && vEdges[br][bc+1] !== -1) {
        boxes[br][bc] = seat;
        scores[seat]++;
        closed++;
      }
    }
  }
  const done = scores[0] + scores[1] === state.size * state.size;
  return {
    closed,
    next: {
      ...state,
      hEdges,
      vEdges,
      boxes,
      scores,
      turn: closed > 0 || done ? seat : seat === 0 ? 1 : 0,
      isDraw: done && scores[0] === scores[1],
      winnerId: done && scores[0] !== scores[1] ? (scores[0] > scores[1] ? state.players[0].id : state.players[1].id) : null,
    },
  };
}

export const dotsBoxesGame: GameModule<DotsState, DotsMove, DotsView> = {
  id: 'dotsboxes',
  meta: GAME_MAP.dotsboxes,

  init(options: GameInitOptions): DotsState {
    const size = 4;
    return {
      size,
      hEdges: Array.from({ length: size + 1 }, () => Array(size).fill(-1)),
      vEdges: Array.from({ length: size }, () => Array(size + 1).fill(-1)),
      boxes: Array.from({ length: size }, () => Array(size).fill(-1)),
      scores: [0, 0],
      turn: 0,
      players: options.players,
      winnerId: null,
      isDraw: false,
    };
  },

  applyMove(state: DotsState, move: DotsMove, playerId: string): MoveResult<DotsState> {
    if (dotsBoxesGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };
    if (move.kind === 'h') {
      if (move.r < 0 || move.r > state.size || move.c < 0 || move.c >= state.size || state.hEdges[move.r][move.c] !== -1) {
        return { ok: false, state, error: 'Invalid horizontal edge' };
      }
    } else {
      if (move.r < 0 || move.r >= state.size || move.c < 0 || move.c > state.size || state.vEdges[move.r][move.c] !== -1) {
        return { ok: false, state, error: 'Invalid vertical edge' };
      }
    }
    const { next, closed } = applyEdge(state, move, state.turn);
    return { ok: true, state: next, soundEvent: dotsBoxesGame.isOver(next).over ? 'win' : closed > 0 ? 'goal' : 'move', haptic: closed > 0 ? 'medium' : 'light' };
  },

  getView(state: DotsState, playerId: string): DotsView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = idx === 0 || idx === 1 ? (idx as 0 | 1) : null;
    return { ...state, legalMoves: mySeat === state.turn ? getLegal(state) : [], mySeat, status: dotsBoxesGame.isOver(state) };
  },

  isOver(state: DotsState): GameOverResult {
    if (!state.winnerId && !state.isDraw) return { over: false, winnerId: null };
    return { over: true, winnerId: state.winnerId, isDraw: state.isDraw, reason: 'all_boxes', scores: { [state.players[0].id]: state.scores[0], [state.players[1].id]: state.scores[1] } };
  },

  botMove(state: DotsState, difficulty: BotDifficulty, botId: string): DotsMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const legal = getLegal(state);
    if (!legal.length) return null;
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) return legal[rng.int(0, legal.length - 1)];

    // Prefer closing boxes; avoid giving opponent a 3-sided box
    const scored = legal.map((m) => {
      const { next, closed } = applyEdge(state, m, state.turn);
      let givesThree = 0;
      for (let br = 0; br < next.size; br++) for (let bc = 0; bc < next.size; bc++) if (next.boxes[br][bc] === -1 && countEdges(next, br, bc) === 3) givesThree++;
      return { m, s: closed * 100 - givesThree * 30 };
    });
    scored.sort((a, b) => b.s - a.s);
    return scored[0].m;
  },

  destroy() {},
};
