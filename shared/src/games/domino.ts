import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { fisherYatesShuffle, getRng, pickWeightedError, createCryptoRng } from '../utils/rng.js';

export interface DominoTile { a: number; b: number; }
export interface DominoMove {
  type: 'play' | 'draw' | 'pass';
  tile?: DominoTile;
  side?: 'left' | 'right';
}
export interface DominoState {
  hands: [DominoTile[], DominoTile[]];
  boneyard: DominoTile[];
  chain: DominoTile[];
  leftEnd: number | null;
  rightEnd: number | null;
  turn: 0 | 1;
  passes: number;
  players: [PlayerInfo, PlayerInfo];
  winnerId: string | null;
  isDraw: boolean;
}
export interface DominoView {
  myHand: DominoTile[];
  opponentHandCount: number;
  boneyardCount: number;
  chain: DominoTile[];
  leftEnd: number | null;
  rightEnd: number | null;
  turn: 0 | 1;
  legalMoves: DominoMove[];
  players: [PlayerInfo, PlayerInfo];
  mySeat: 0 | 1 | null;
  status: GameOverResult;
}

const sameTile = (t1: DominoTile, t2: DominoTile) =>
  (t1.a === t2.a && t1.b === t2.b) || (t1.a === t2.b && t1.b === t2.a);
const pipSum = (hand: DominoTile[]) => hand.reduce((acc, t) => acc + t.a + t.b, 0);

function getLegalDominoMoves(state: DominoState, seat: 0 | 1): DominoMove[] {
  const hand = state.hands[seat];
  const moves: DominoMove[] = [];
  if (state.chain.length === 0) {
    return hand.map((tile) => ({ type: 'play', tile, side: 'left' }));
  }
  for (const tile of hand) {
    if (tile.a === state.leftEnd || tile.b === state.leftEnd) moves.push({ type: 'play', tile, side: 'left' });
    if (state.rightEnd !== state.leftEnd && (tile.a === state.rightEnd || tile.b === state.rightEnd)) {
      moves.push({ type: 'play', tile, side: 'right' });
    }
  }
  if (moves.length === 0) {
    if (state.boneyard.length > 0) return [{ type: 'draw' }];
    return [{ type: 'pass' }];
  }
  return moves;
}

export const dominoGame: GameModule<DominoState, DominoMove, DominoView> = {
  id: 'domino',
  meta: GAME_MAP.domino,

  init(options: GameInitOptions): DominoState {
    const deck: DominoTile[] = [];
    for (let i = 0; i <= 6; i++) for (let j = i; j <= 6; j++) deck.push({ a: i, b: j });
    const shuffled = fisherYatesShuffle(deck, getRng(options.seed));
    const h0 = shuffled.slice(0, 7);
    const h1 = shuffled.slice(7, 14);
    const boneyard = shuffled.slice(14);
    // Player with highest double starts (fallback to seat 0)
    let startTurn: 0 | 1 = 0;
    let bestDbl = -1;
    for (const s of [0, 1] as const) {
      for (const t of s === 0 ? h0 : h1) {
        if (t.a === t.b && t.a > bestDbl) { bestDbl = t.a; startTurn = s; }
      }
    }
    return {
      hands: [h0, h1],
      boneyard,
      chain: [],
      leftEnd: null,
      rightEnd: null,
      turn: startTurn,
      passes: 0,
      players: options.players,
      winnerId: null,
      isDraw: false,
    };
  },

  applyMove(state: DominoState, move: DominoMove, playerId: string): MoveResult<DominoState> {
    if (dominoGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const seat = state.turn;
    const hands: [DominoTile[], DominoTile[]] = [[...state.hands[0]], [...state.hands[1]]];
    const boneyard = [...state.boneyard];

    if (move.type === 'draw') {
      if (boneyard.length === 0) return { ok: false, state, error: 'Boneyard empty' };
      hands[seat].push(boneyard.pop()!);
      return { ok: true, state: { ...state, hands, boneyard, passes: 0 }, soundEvent: 'card', haptic: 'light' };
    }

    if (move.type === 'pass') {
      const hasPlayable = getLegalDominoMoves(state, seat).some((m) => m.type === 'play');
      if (hasPlayable || boneyard.length > 0) return { ok: false, state, error: 'Cannot pass now' };
      const passes = state.passes + 1;
      if (passes >= 2) {
        const p0 = pipSum(hands[0]), p1 = pipSum(hands[1]);
        const isDraw = p0 === p1;
        const winnerId = isDraw ? null : p0 < p1 ? state.players[0].id : state.players[1].id;
        return { ok: true, state: { ...state, passes, winnerId, isDraw }, soundEvent: isDraw ? 'draw' : 'win' };
      }
      return { ok: true, state: { ...state, passes, turn: seat === 0 ? 1 : 0 }, soundEvent: 'move' };
    }

    if (!move.tile) return { ok: false, state, error: 'Missing tile' };
    const idx = hands[seat].findIndex((t) => sameTile(t, move.tile!));
    if (idx === -1) return { ok: false, state, error: 'Tile not in hand' };
    const tile = hands[seat][idx];

    let chain = [...state.chain];
    let leftEnd = state.leftEnd;
    let rightEnd = state.rightEnd;

    if (chain.length === 0) {
      chain = [tile];
      leftEnd = tile.a;
      rightEnd = tile.b;
    } else if (move.side === 'right') {
      if (tile.a === rightEnd) { chain.push(tile); rightEnd = tile.b; }
      else if (tile.b === rightEnd) { chain.push({ a: tile.b, b: tile.a }); rightEnd = tile.a; }
      else return { ok: false, state, error: 'Tile does not match right end' };
    } else {
      if (tile.b === leftEnd) { chain.unshift(tile); leftEnd = tile.a; }
      else if (tile.a === leftEnd) { chain.unshift({ a: tile.b, b: tile.a }); leftEnd = tile.b; }
      else return { ok: false, state, error: 'Tile does not match left end' };
    }

    hands[seat].splice(idx, 1);
    const won = hands[seat].length === 0;
    return {
      ok: true,
      state: {
        ...state,
        hands,
        chain,
        leftEnd,
        rightEnd,
        passes: 0,
        turn: won ? seat : seat === 0 ? 1 : 0,
        winnerId: won ? playerId : null,
      },
      soundEvent: won ? 'win' : 'move',
      haptic: won ? 'heavy' : 'light',
    };
  },

  // SECURITY: never leak opponent hand tiles or boneyard order!
  getView(state: DominoState, playerId: string): DominoView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = idx === 0 || idx === 1 ? idx : null;
    return {
      myHand: mySeat !== null ? state.hands[mySeat] : [],
      opponentHandCount: mySeat !== null ? state.hands[mySeat === 0 ? 1 : 0].length : state.hands[1].length,
      boneyardCount: state.boneyard.length,
      chain: state.chain,
      leftEnd: state.leftEnd,
      rightEnd: state.rightEnd,
      turn: state.turn,
      legalMoves: mySeat === state.turn ? getLegalDominoMoves(state, state.turn) : [],
      players: state.players,
      mySeat,
      status: dominoGame.isOver(state),
    };
  },

  isOver(state: DominoState): GameOverResult {
    if (state.winnerId || state.isDraw) {
      return {
        over: true,
        winnerId: state.winnerId,
        isDraw: state.isDraw,
        reason: state.passes >= 2 ? 'blocked' : 'empty_hand',
        scores: { [state.players[0].id]: pipSum(state.hands[0]), [state.players[1].id]: pipSum(state.hands[1]) },
      };
    }
    return { over: false, winnerId: null };
  },

  botMove(state: DominoState, difficulty: BotDifficulty, botId: string): DominoMove | null {
    if (state.players[state.turn].id !== botId) return null;
    // Bot strictly sees only its own hand + open chain
    const legal = getLegalDominoMoves(state, state.turn);
    if (legal.length === 0) return null;
    if (legal[0].type !== 'play') return legal[0];
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) return legal[rng.int(0, legal.length - 1)];
    // Prefer shedding doubles and high pip tiles
    legal.sort((m1, m2) => {
      const t1 = m1.tile!, t2 = m2.tile!;
      const s1 = t1.a + t1.b + (t1.a === t1.b ? 6 : 0);
      const s2 = t2.a + t2.b + (t2.a === t2.b ? 6 : 0);
      return s2 - s1;
    });
    return legal[0];
  },

  destroy() {},
};
