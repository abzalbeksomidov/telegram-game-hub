export type GameId =
  | 'chess'
  | 'checkers'
  | 'reversi'
  | 'gomoku'
  | 'connect4'
  | 'backgammon'
  | 'domino'
  | 'durak'
  | 'twentyone'
  | 'penalty'
  | 'airhockey'
  | 'pingpong'
  | 'billiards'
  | 'minigolf'
  | 'bowling'
  | 'basketball'
  | 'darts'
  | 'battleship'
  | 'dotsboxes'
  | 'xo';

export type GameCategory = 'board' | 'card' | 'sports3d' | 'arcade2d' | 'logic';
export type RendererType = 'phaser-board' | 'phaser-card' | 'phaser-physics2d' | 'three-physics3d';
export type BotDifficulty = 'easy' | 'medium' | 'hard';
export type GameMode = 'friend' | 'quick' | 'bot';

export interface GameMeta {
  id: GameId;
  order: number;
  titleUz: string;
  titleEn: string;
  category: GameCategory;
  renderer: RendererType;
  realtime: boolean;
  minPlayers: number;
  maxPlayers: number;
  turnTimeSec: number;
  accentColor: string;
  icon: string;
  artDirectionUz: string;
  descriptionUz: string;
  usesHiddenInfo: boolean;
  houseRulesNoteUz?: string;
}

export interface PlayerInfo {
  id: string;
  name: string;
  seat: 0 | 1;
  isBot: boolean;
  avatarColor: string;
}

export interface GameInitOptions {
  players: [PlayerInfo, PlayerInfo];
  seed?: number;
  timeControlSec?: number;
  rules?: Record<string, boolean | string | number>;
}

export interface MoveResult<TState> {
  ok: boolean;
  state: TState;
  error?: string;
  soundEvent?: 'move' | 'capture' | 'check' | 'win' | 'loss' | 'draw' | 'card' | 'dice' | 'kick' | 'goal' | 'hit' | 'sink' | 'foul' | 'strike' | 'swish' | 'dart' | 'bounce';
  haptic?: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';
  particles?: { x: number; y: number; color: string; count?: number };
}

export interface GameOverResult {
  over: boolean;
  winnerId: string | null;
  reason?: string;
  isDraw?: boolean;
  scores?: Record<string, number>;
}

export interface GameModule<TState = any, TMove = any, TView = any> {
  id: GameId;
  meta: GameMeta;
  init(options: GameInitOptions): TState;
  applyMove(state: TState, move: TMove, playerId: string): MoveResult<TState>;
  getView(state: TState, playerId: string): TView;
  isOver(state: TState): GameOverResult;
  botMove(state: TState, difficulty: BotDifficulty, botId: string): TMove | null;
  destroy(): void;
}

export type MoveSoundEvent = NonNullable<MoveResult<any>['soundEvent']>;

export const EMOJI_CHAT_LIST = ['👋', '👍', '🔥', '😂', '😮', '🤔', '👏', '🎉', '😅', '🤝', '⚡', '🏆'] as const;
export type AllowedEmoji = (typeof EMOJI_CHAT_LIST)[number];
