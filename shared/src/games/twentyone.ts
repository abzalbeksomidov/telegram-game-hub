import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { fisherYatesShuffle, getRng, createCryptoRng, pickWeightedError } from '../utils/rng.js';
import type { Card, Suit, Rank } from './durak.js';

export interface TwentyOneMove { type: 'hit' | 'stand'; }
export interface TwentyOneState {
  variant: 'ochko36' | 'blackjack52';
  deck: Card[];
  hands: [Card[], Card[]];
  stood: [boolean, boolean];
  turn: 0 | 1;
  players: [PlayerInfo, PlayerInfo];
  winnerId: string | null;
  isDraw: boolean;
}
export interface TwentyOneView {
  variant: 'ochko36' | 'blackjack52';
  myHand: Card[];
  myScore: number;
  opponentCardCount: number;
  opponentRevealedHand: Card[] | null; // null until game over
  opponentScore: number | null;
  deckCount: number;
  turn: 0 | 1;
  stood: [boolean, boolean];
  players: [PlayerInfo, PlayerInfo];
  mySeat: 0 | 1 | null;
  status: GameOverResult;
}

const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];

export function score21(hand: Card[], variant: 'ochko36' | 'blackjack52'): number {
  if (variant === 'ochko36') {
    // Classic 36-card Ochko: 2 aces = "Oltin ochko" (21)
    if (hand.length === 2 && hand[0].rank === 14 && hand[1].rank === 14) return 21;
    let sum = 0;
    for (const c of hand) {
      if (c.rank <= 10) sum += c.rank;
      else if (c.rank === 11) sum += 2; // Jack
      else if (c.rank === 12) sum += 3; // Queen
      else if (c.rank === 13) sum += 4; // King
      else sum += 11; // Ace
    }
    return sum;
  }
  // 52-card Blackjack
  let sum = 0, aces = 0;
  for (const c of hand) {
    if (c.rank >= 11 && c.rank <= 13) sum += 10;
    else if (c.rank === 14) { sum += 11; aces++; }
    else sum += c.rank;
  }
  while (sum > 21 && aces > 0) { sum -= 10; aces--; }
  return sum;
}

function buildDeck(variant: 'ochko36' | 'blackjack52'): Card[] {
  const ranks: number[] = variant === 'ochko36' ? [6,7,8,9,10,11,12,13,14] : [2,3,4,5,6,7,8,9,10,11,12,13,14];
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const r of ranks) deck.push({ suit, rank: r as Rank, id: `${r}${suit}` });
  }
  return deck;
}

function resolveRound(state: TwentyOneState): TwentyOneState {
  const s0 = score21(state.hands[0], state.variant);
  const s1 = score21(state.hands[1], state.variant);
  const b0 = s0 > 21, b1 = s1 > 21;
  let winnerId: string | null = null;
  let isDraw = false;
  if (b0 && b1) isDraw = true;
  else if (b0) winnerId = state.players[1].id;
  else if (b1) winnerId = state.players[0].id;
  else if (s0 > s1) winnerId = state.players[0].id;
  else if (s1 > s0) winnerId = state.players[1].id;
  else isDraw = true;
  return { ...state, winnerId, isDraw };
}

export const twentyOneGame: GameModule<TwentyOneState, TwentyOneMove, TwentyOneView> = {
  id: 'twentyone',
  meta: GAME_MAP.twentyone,

  init(options: GameInitOptions): TwentyOneState {
    const variant = options.rules?.variant === 'blackjack52' ? 'blackjack52' : 'ochko36';
    const deck = fisherYatesShuffle(buildDeck(variant), getRng(options.seed));
    return {
      variant,
      deck,
      hands: [[deck.pop()!, deck.pop()!], [deck.pop()!, deck.pop()!]],
      stood: [false, false],
      turn: 0,
      players: options.players,
      winnerId: null,
      isDraw: false,
    };
  },

  applyMove(state: TwentyOneState, move: TwentyOneMove, playerId: string): MoveResult<TwentyOneState> {
    if (twentyOneGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const seat = state.turn;
    const next: TwentyOneState = {
      ...state,
      deck: [...state.deck],
      hands: [[...state.hands[0]], [...state.hands[1]]],
      stood: [...state.stood],
    };

    if (move.type === 'hit') {
      if (next.deck.length === 0) return { ok: false, state, error: 'Deck empty' };
      next.hands[seat].push(next.deck.pop()!);
      const sc = score21(next.hands[seat], next.variant);
      if (sc >= 21) {
        next.stood[seat] = true;
        if (next.stood[0] && next.stood[1]) return { ok: true, state: resolveRound(next), soundEvent: 'win' };
        next.turn = seat === 0 ? 1 : 0;
      }
      return { ok: true, state: next, soundEvent: sc > 21 ? 'foul' : 'card', haptic: sc > 21 ? 'heavy' : 'light' };
    }

    next.stood[seat] = true;
    if (next.stood[0] && next.stood[1]) {
      return { ok: true, state: resolveRound(next), soundEvent: 'win', haptic: 'medium' };
    }
    next.turn = seat === 0 ? 1 : 0;
    return { ok: true, state: next, soundEvent: 'move', haptic: 'light' };
  },

  // SECURITY: hide opponent cards & deck until round completes
  getView(state: TwentyOneState, playerId: string): TwentyOneView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = idx === 0 || idx === 1 ? (idx as 0 | 1) : null;
    const over = state.winnerId !== null || state.isDraw;
    const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;
    return {
      variant: state.variant,
      myHand: mySeat !== null ? state.hands[mySeat] : [],
      myScore: mySeat !== null ? score21(state.hands[mySeat], state.variant) : 0,
      opponentCardCount: state.hands[oppSeat].length,
      opponentRevealedHand: over ? state.hands[oppSeat] : null,
      opponentScore: over ? score21(state.hands[oppSeat], state.variant) : null,
      deckCount: state.deck.length,
      turn: state.turn,
      stood: state.stood,
      players: state.players,
      mySeat,
      status: twentyOneGame.isOver(state),
    };
  },

  isOver(state: TwentyOneState): GameOverResult {
    if (state.winnerId || state.isDraw) {
      return {
        over: true,
        winnerId: state.winnerId,
        isDraw: state.isDraw,
        reason: 'round_complete',
        scores: {
          [state.players[0].id]: score21(state.hands[0], state.variant),
          [state.players[1].id]: score21(state.hands[1], state.variant),
        },
      };
    }
    return { over: false, winnerId: null };
  },

  botMove(state: TwentyOneState, difficulty: BotDifficulty, botId: string): TwentyOneMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const myScore = score21(state.hands[state.turn], state.variant);
    const rng = createCryptoRng();
    if (difficulty === 'easy' && pickWeightedError('easy', rng)) {
      return myScore < 19 ? { type: 'hit' } : { type: 'stand' };
    }
    const threshold = difficulty === 'hard' ? 17 : 16;
    return { type: myScore < threshold ? 'hit' : 'stand' };
  },

  destroy() {},
};
