import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { fisherYatesShuffle, getRng, pickWeightedError, createCryptoRng } from '../utils/rng.js';

export type Suit = '♠' | '♥' | '♦' | '♣';
export type Rank = 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14; // 11=J, 12=Q, 13=K, 14=A
export interface Card { suit: Suit; rank: Rank; id: string; }
export interface TablePair { attack: Card; defense: Card | null; }
export interface DurakMove {
  type: 'attack' | 'defend' | 'throw' | 'transfer' | 'take' | 'bito';
  cardId?: string;
  attackCardId?: string;
}
export interface DurakState {
  variant: 'podkidnoy' | 'perevodnoy';
  deck: Card[];
  trumpSuit: Suit;
  trumpCard: Card;
  hands: [Card[], Card[]];
  table: TablePair[];
  attacker: 0 | 1;
  defender: 0 | 1;
  phase: 'attack' | 'defend' | 'throw_after_take';
  discardCount: number;
  players: [PlayerInfo, PlayerInfo];
  winnerId: string | null;
  isDraw: boolean;
}
export interface DurakView {
  variant: 'podkidnoy' | 'perevodnoy';
  myHand: Card[];
  opponentCardCount: number;
  deckCount: number;
  trumpSuit: Suit;
  trumpCard: Card | null; // visible only while deck has cards (bottom card)
  table: TablePair[];
  attacker: 0 | 1;
  defender: 0 | 1;
  phase: 'attack' | 'defend' | 'throw_after_take';
  discardCount: number;
  legalMoves: DurakMove[];
  players: [PlayerInfo, PlayerInfo];
  mySeat: 0 | 1 | null;
  status: GameOverResult;
}

const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];
const RANKS: Rank[] = [6, 7, 8, 9, 10, 11, 12, 13, 14];

export function canBeat(attack: Card, defense: Card, trumpSuit: Suit): boolean {
  if (defense.suit === attack.suit) return defense.rank > attack.rank;
  return defense.suit === trumpSuit && attack.suit !== trumpSuit;
}

function tableRanks(table: TablePair[]): Set<Rank> {
  const s = new Set<Rank>();
  for (const p of table) { s.add(p.attack.rank); if (p.defense) s.add(p.defense.rank); }
  return s;
}

function refillHands(state: DurakState): void {
  // Standard Durak: attacker refills first, then defender, up to 6 cards
  for (const seat of [state.attacker, state.defender]) {
    while (state.hands[seat].length < 6 && state.deck.length > 0) {
      state.hands[seat].push(state.deck.pop()!);
    }
  }
}

function checkWinner(state: DurakState): { winnerId: string | null; isDraw: boolean } {
  if (state.deck.length > 0) return { winnerId: null, isDraw: false };
  const h0 = state.hands[0].length, h1 = state.hands[1].length;
  if (h0 === 0 && h1 === 0) return { winnerId: null, isDraw: true };
  if (h0 === 0) return { winnerId: state.players[0].id, isDraw: false };
  if (h1 === 0) return { winnerId: state.players[1].id, isDraw: false };
  return { winnerId: null, isDraw: false };
}

function legalMovesFor(state: DurakState, seat: 0 | 1): DurakMove[] {
  if (state.winnerId || state.isDraw) return [];
  const moves: DurakMove[] = [];
  const hand = state.hands[seat];
  const openPairs = state.table.filter((p) => !p.defense);
  const defHandCount = state.hands[state.defender].length;

  if (seat === state.attacker && state.table.length === 0) {
    return hand.map((c) => ({ type: 'attack', cardId: c.id }));
  }

  if (seat === state.attacker && state.table.length > 0) {
    const ranks = tableRanks(state.table);
    const maxTable = Math.min(6, state.table.length + defHandCount);
    if (state.table.length < maxTable && (state.phase === 'throw_after_take' || openPairs.length < defHandCount)) {
      for (const c of hand) {
        if (ranks.has(c.rank)) moves.push({ type: 'throw', cardId: c.id });
      }
    }
    if (openPairs.length === 0 || state.phase === 'throw_after_take') {
      moves.push({ type: 'bito' });
    }
  }

  if (seat === state.defender && state.phase === 'defend' && openPairs.length > 0) {
    for (const pair of openPairs) {
      for (const c of hand) {
        if (canBeat(pair.attack, c, state.trumpSuit)) {
          moves.push({ type: 'defend', cardId: c.id, attackCardId: pair.attack.id });
        }
      }
    }
    if (
      state.variant === 'perevodnoy' &&
      state.table.every((p) => !p.defense) &&
      state.hands[state.attacker].length >= state.table.length + 1
    ) {
      const rank = state.table[0].attack.rank;
      for (const c of hand) {
        if (c.rank === rank) moves.push({ type: 'transfer', cardId: c.id });
      }
    }
    moves.push({ type: 'take' });
  }
  return moves;
}

export const durakGame: GameModule<DurakState, DurakMove, DurakView> = {
  id: 'durak',
  meta: GAME_MAP.durak,

  init(options: GameInitOptions): DurakState {
    const full: Card[] = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) full.push({ suit, rank, id: `${rank}${suit}` });
    }
    const deck = fisherYatesShuffle(full, getRng(options.seed));
    // Bottom card of deck (index 0) is face-up trump
    const trumpCard = deck[0];
    const h0: Card[] = [];
    const h1: Card[] = [];
    for (let i = 0; i < 6; i++) { h0.push(deck.pop()!); h1.push(deck.pop()!); }

    // Lowest trump starts
    const lowTrump = (hand: Card[]) => {
      const tr = hand.filter((c) => c.suit === trumpCard.suit).map((c) => c.rank);
      return tr.length ? Math.min(...tr) : 99;
    };
    const attacker: 0 | 1 = lowTrump(h1) < lowTrump(h0) ? 1 : 0;
    const variant = options.rules?.variant === 'perevodnoy' ? 'perevodnoy' : 'podkidnoy';

    return {
      variant,
      deck,
      trumpSuit: trumpCard.suit,
      trumpCard,
      hands: [h0, h1],
      table: [],
      attacker,
      defender: attacker === 0 ? 1 : 0,
      phase: 'attack',
      discardCount: 0,
      players: options.players,
      winnerId: null,
      isDraw: false,
    };
  },

  applyMove(state: DurakState, move: DurakMove, playerId: string): MoveResult<DurakState> {
    if (durakGame.isOver(state).over) return { ok: false, state, error: 'Game over' };
    const seatIdx = state.players.findIndex((p) => p.id === playerId);
    if (seatIdx !== 0 && seatIdx !== 1) return { ok: false, state, error: 'Unknown player' };
    const seat = seatIdx as 0 | 1;

    const legal = legalMovesFor(state, seat);
    const valid = legal.find(
      (m) => m.type === move.type && m.cardId === move.cardId && (!move.attackCardId || m.attackCardId === move.attackCardId),
    );
    if (!valid) return { ok: false, state, error: 'Illegal durak action' };

    const next: DurakState = {
      ...state,
      deck: [...state.deck],
      hands: [[...state.hands[0]], [...state.hands[1]]],
      table: state.table.map((p) => ({ ...p })),
    };

    const removeCard = (s: 0 | 1, id: string): Card => {
      const idx = next.hands[s].findIndex((c) => c.id === id);
      return next.hands[s].splice(idx, 1)[0];
    };

    let soundEvent: MoveResult<DurakState>['soundEvent'] = 'card';
    if (valid.type === 'attack' || valid.type === 'throw') {
      const card = removeCard(seat, valid.cardId!);
      next.table.push({ attack: card, defense: null });
      if (next.phase !== 'throw_after_take') next.phase = 'defend';
    } else if (valid.type === 'defend') {
      const card = removeCard(seat, valid.cardId!);
      const pair = next.table.find((p) => p.attack.id === valid.attackCardId && !p.defense)!;
      pair.defense = card;
      if (next.table.every((p) => p.defense)) next.phase = 'attack';
    } else if (valid.type === 'transfer') {
      const card = removeCard(seat, valid.cardId!);
      next.table.push({ attack: card, defense: null });
      const prevA = next.attacker;
      next.attacker = next.defender;
      next.defender = prevA;
      next.phase = 'defend';
    } else if (valid.type === 'take') {
      // Allow defender take immediately OR attacker could throw matching cards (for snappy UX, collect directly)
      for (const p of next.table) {
        next.hands[next.defender].push(p.attack);
        if (p.defense) next.hands[next.defender].push(p.defense);
      }
      next.table = [];
      refillHands(next);
      // Same attacker attacks again after defender takes
      next.phase = 'attack';
      soundEvent = 'foul';
    } else if (valid.type === 'bito') {
      next.discardCount += next.table.reduce((acc, p) => acc + 1 + (p.defense ? 1 : 0), 0);
      next.table = [];
      refillHands(next);
      const prevD = next.defender;
      next.defender = next.attacker;
      next.attacker = prevD;
      next.phase = 'attack';
      soundEvent = 'move';
    }

    const res = checkWinner(next);
    next.winnerId = res.winnerId;
    next.isDraw = res.isDraw;
    return {
      ok: true,
      state: next,
      soundEvent: next.winnerId || next.isDraw ? 'win' : soundEvent,
      haptic: 'light',
    };
  },

  // SECURITY: never send opponent card faces or deck order!
  getView(state: DurakState, playerId: string): DurakView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = idx === 0 || idx === 1 ? (idx as 0 | 1) : null;
    return {
      variant: state.variant,
      myHand: mySeat !== null ? state.hands[mySeat] : [],
      opponentCardCount: mySeat !== null ? state.hands[mySeat === 0 ? 1 : 0].length : 0,
      deckCount: state.deck.length,
      trumpSuit: state.trumpSuit,
      trumpCard: state.deck.length > 0 ? state.trumpCard : null,
      table: state.table,
      attacker: state.attacker,
      defender: state.defender,
      phase: state.phase,
      discardCount: state.discardCount,
      legalMoves: mySeat !== null ? legalMovesFor(state, mySeat) : [],
      players: state.players,
      mySeat,
      status: durakGame.isOver(state),
    };
  },

  isOver(state: DurakState): GameOverResult {
    if (state.winnerId || state.isDraw) {
      return { over: true, winnerId: state.winnerId, isDraw: state.isDraw, reason: 'empty_hand' };
    }
    return { over: false, winnerId: null };
  },

  botMove(state: DurakState, difficulty: BotDifficulty, botId: string): DurakMove | null {
    const idx = state.players.findIndex((p) => p.id === botId);
    if (idx !== 0 && idx !== 1) return null;
    const seat = idx as 0 | 1;
    // Bot only uses its own hand + table + trumpSuit (never peeks hidden cards!)
    const legal = legalMovesFor(state, seat);
    if (legal.length === 0) return null;
    const myHand = state.hands[seat];
    const cardById = (id?: string) => myHand.find((c) => c.id === id);
    const cardStrength = (c: Card) => c.rank + (c.suit === state.trumpSuit ? 20 : 0);
    const rng = createCryptoRng();

    if (difficulty === 'easy' && pickWeightedError('easy', rng)) {
      const nonTake = legal.filter((m) => m.type !== 'take');
      const pool = nonTake.length ? nonTake : legal;
      return pool[rng.int(0, pool.length - 1)];
    }

    const defends = legal.filter((m) => m.type === 'defend');
    if (defends.length > 0) {
      defends.sort((a, b) => cardStrength(cardById(a.cardId)!) - cardStrength(cardById(b.cardId)!));
      const cheapest = cardById(defends[0].cardId)!;
      // In hard mode, if forced to burn high trump early while deck is large, sometimes take
      if (difficulty === 'hard' && state.deck.length > 10 && cheapest.suit === state.trumpSuit && cheapest.rank >= 13 && state.hands[seat].length <= 4) {
        return { type: 'take' };
      }
      return defends[0];
    }

    const attacks = legal.filter((m) => m.type === 'attack' || m.type === 'throw');
    if (attacks.length > 0) {
      attacks.sort((a, b) => cardStrength(cardById(a.cardId)!) - cardStrength(cardById(b.cardId)!));
      const cheapest = cardById(attacks[0].cardId)!;
      if (attacks[0].type === 'throw' && state.deck.length > 6 && cheapest.suit === state.trumpSuit && legal.some((m) => m.type === 'bito')) {
        return { type: 'bito' };
      }
      return attacks[0];
    }

    return legal[0];
  },

  destroy() {},
};
