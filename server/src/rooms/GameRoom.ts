import { Room, type Client } from '@colyseus/core';
import crypto from 'node:crypto';
import {
  GAMES,
  EMOJI_CHAT_LIST,
  type GameId,
  type PlayerInfo,
  type AllowedEmoji,
  type BotDifficulty,
} from '@gamehub/shared';
import { verifyTelegramInitData } from '../auth/telegramAuth.js';
import { upsertUser, recordMatchResult } from '../db/pool.js';

interface RoomOptions {
  gameId?: GameId;
  roomCode?: string;
  isPrivate?: boolean;
  initData?: string;
  guestName?: string;
  rules?: Record<string, boolean | string | number>;
  withBot?: boolean;
  botDifficulty?: BotDifficulty;
}

interface SeatRecord {
  sessionId: string;
  player: PlayerInfo;
  connected: boolean;
  rematchVoted: boolean;
  lastMoveTs: number;
}

const COLORS = ['#3b82f6', '#ef4444'];
const EMOJI_SET = new Set<string>(EMOJI_CHAT_LIST);

export class GameRoom extends Room {
  maxClients = 2;
  private gameId: GameId = 'chess';
  private isPrivate = false;
  private roomCode = '';
  private gameState: any = null;
  private seats: SeatRecord[] = [];
  private rules: Record<string, boolean | string | number> = {};
  private startedAt = 0;
  private matchRecorded = false;
  private tickInterval: NodeJS.Timeout | null = null;
  private turnTimer: NodeJS.Timeout | null = null;
  private turnDeadlineMs = 0;
  private botDifficulty: BotDifficulty = 'medium';
  private withBot = false;

  onCreate(options: RoomOptions): void {
    const requested = options.gameId && GAMES[options.gameId] ? options.gameId : 'chess';
    this.gameId = requested;
    this.isPrivate = Boolean(options.isPrivate);
    const cleanCode = (options.roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    this.roomCode = cleanCode || crypto.randomBytes(3).toString('hex').toUpperCase();
    this.rules = options.rules ?? {};
    this.withBot = Boolean(options.withBot);
    this.botDifficulty = options.botDifficulty ?? 'medium';

    this.setMetadata({
      gameId: this.gameId,
      roomCode: this.roomCode,
      isPrivate: this.isPrivate,
      status: 'waiting',
    });
    // Do NOT call setPrivate(true): Colyseus joinOrCreate must match private rooms via filterBy(['gameId', 'roomCode']).

    this.onMessage('move', (client, payload) => this.handleMove(client, payload));
    this.onMessage('emoji', (client, payload) => this.handleEmoji(client, payload));
    this.onMessage('rematch', (client) => this.handleRematch(client));
    this.onMessage('resign', (client) => this.handleResign(client));
  }

  async onAuth(client: Client, options: RoomOptions): Promise<PlayerInfo> {
    const botToken = process.env.BOT_TOKEN ?? '';
    const maxAge = Number(process.env.INIT_DATA_MAX_AGE_SEC ?? 86400);
    const allowGuest = process.env.ALLOW_DEV_GUEST === 'true' && process.env.NODE_ENV !== 'production';

    if (options.initData) {
      const check = verifyTelegramInitData(options.initData, botToken, maxAge);
      if (!check.ok || !check.user) {
        throw new Error(check.error || 'Telegram auth failed');
      }
      await upsertUser(check.user.id, check.user.first_name, check.user.username);
      const seat = (this.seats.length >= 1 ? 1 : 0) as 0 | 1;
      return {
        id: String(check.user.id),
        name: check.user.first_name,
        seat,
        isBot: false,
        avatarColor: COLORS[seat],
      };
    }

    if (allowGuest) {
      const seat = (this.seats.length >= 1 ? 1 : 0) as 0 | 1;
      return {
        id: `guest_${client.sessionId.slice(0, 6)}`,
        name: options.guestName?.slice(0, 20) || `Mehmon ${seat + 1}`,
        seat,
        isBot: false,
        avatarColor: COLORS[seat],
      };
    }

    throw new Error('Telegram initData required');
  }

  onJoin(client: Client, _options: RoomOptions, auth?: PlayerInfo): void {
    const seatIdx = this.seats.length as 0 | 1;
    const base: PlayerInfo = auth ?? {
      id: `guest_${client.sessionId.slice(0, 6)}`,
      name: `Mehmon ${seatIdx + 1}`,
      seat: seatIdx,
      isBot: false,
      avatarColor: COLORS[seatIdx],
    };
    const player: PlayerInfo = { ...base, seat: seatIdx, avatarColor: COLORS[seatIdx] };
    this.seats.push({
      sessionId: client.sessionId,
      player,
      connected: true,
      rematchVoted: false,
      lastMoveTs: 0,
    });

    client.send('joined', {
      roomId: this.roomId,
      roomCode: this.roomCode,
      gameId: this.gameId,
      mySeat: seatIdx,
      myPlayerId: player.id,
    });

    if (this.withBot && this.seats.length === 1) {
      this.seats.push({
        sessionId: 'bot',
        player: { id: 'bot_ai', name: 'Bot AI', seat: 1, isBot: true, avatarColor: COLORS[1] },
        connected: true,
        rematchVoted: true,
        lastMoveTs: 0,
      });
    }

    if (this.seats.length === 2) {
      this.startMatch();
    } else {
      this.broadcast('lobby', { players: this.seats.map((s) => s.player), roomCode: this.roomCode });
    }
  }

  private startMatch(): void {
    const mod = GAMES[this.gameId];
    const seed = crypto.randomInt(1, 0x7fffffff);
    this.gameState = mod.init({
      players: [this.seats[0].player, this.seats[1].player],
      seed,
      timeControlSec: mod.meta.turnTimeSec || 600,
      rules: this.rules,
    });
    this.startedAt = Date.now();
    this.matchRecorded = false;
    this.seats.forEach((s) => { s.rematchVoted = false; });
    this.setMetadata({ gameId: this.gameId, roomCode: this.roomCode, isPrivate: this.isPrivate, status: 'playing' });
    this.lock();

    this.pushViews();
    this.startTimers();
  }

  private startTimers(): void {
    this.clearTimers();
    const mod = GAMES[this.gameId];
    if (mod.meta.turnTimeSec > 0) {
      this.turnDeadlineMs = Date.now() + mod.meta.turnTimeSec * 1000;
    }

    // Real-time fixed-tick simulation (e.g. Air Hockey at 30Hz broadcast, 60Hz internal substeps)
    if (this.gameId === 'airhockey') {
      const dt = 1 / 30;
      this.tickInterval = setInterval(() => {
        if (!this.gameState || mod.isOver(this.gameState).over) return;
        if (this.withBot) {
          const bm = mod.botMove(this.gameState, this.botDifficulty, 'bot_ai');
          if (bm) this.gameState = mod.applyMove(this.gameState, bm, 'bot_ai').state;
        }
        const res = mod.applyMove(this.gameState, { type: 'tick', dt }, 'server');
        this.gameState = res.state;
        this.pushViews(res.soundEvent);
        this.checkFinish();
      }, 33);
    }

    this.turnTimer = setInterval(() => {
      if (!this.gameState || mod.isOver(this.gameState).over) return;
      if (mod.meta.turnTimeSec > 0 && Date.now() > this.turnDeadlineMs) {
        this.turnDeadlineMs = Date.now() + mod.meta.turnTimeSec * 1000;
      }
      this.broadcast('clock', { serverNow: Date.now(), turnDeadlineMs: this.turnDeadlineMs });
    }, 5000);
  }

  private clearTimers(): void {
    if (this.tickInterval) { clearInterval(this.tickInterval); this.tickInterval = null; }
    if (this.turnTimer) { clearInterval(this.turnTimer); this.turnTimer = null; }
  }

  private handleMove(client: Client, payload: unknown): void {
    const seat = this.seats.find((s) => s.sessionId === client.sessionId);
    if (!seat || !this.gameState) return;

    // Double-tap / spam guard (non-realtime games ignore < 90ms repeats)
    const mod = GAMES[this.gameId];
    const now = Date.now();
    if (!mod.meta.realtime && now - seat.lastMoveTs < 90) return;
    seat.lastMoveTs = now;

    const result = mod.applyMove(this.gameState, payload as any, seat.player.id);
    if (!result.ok) {
      client.send('move_error', { error: result.error || 'Invalid move' });
      return;
    }

    this.gameState = result.state;
    if (mod.meta.turnTimeSec > 0) this.turnDeadlineMs = Date.now() + mod.meta.turnTimeSec * 1000;
    this.pushViews(result.soundEvent);
    this.checkFinish();

    if (this.withBot && !mod.isOver(this.gameState).over) {
      this.scheduleBotTurn();
    }
  }

  private scheduleBotTurn(): void {
    if (this.gameId === 'airhockey') return;
    const mod = GAMES[this.gameId];
    setTimeout(() => {
      if (!this.gameState || mod.isOver(this.gameState).over) return;
      const bm = mod.botMove(this.gameState, this.botDifficulty, 'bot_ai');
      if (!bm) return;
      const r = mod.applyMove(this.gameState, bm, 'bot_ai');
      if (r.ok) {
        this.gameState = r.state;
        this.pushViews(r.soundEvent);
        this.checkFinish();
      }
    }, 550);
  }

  private handleEmoji(client: Client, payload: { emoji?: string }): void {
    const seat = this.seats.find((s) => s.sessionId === client.sessionId);
    if (!seat || !payload?.emoji || !EMOJI_SET.has(payload.emoji)) return;
    this.broadcast('emoji', {
      fromSeat: seat.player.seat,
      emoji: payload.emoji as AllowedEmoji,
      ts: Date.now(),
    });
  }

  private handleResign(client: Client): void {
    const seat = this.seats.find((s) => s.sessionId === client.sessionId);
    if (!seat || !this.gameState) return;
    const winner = this.seats.find((s) => s.player.id !== seat.player.id)?.player.id ?? null;
    this.broadcast('forced_over', { winnerId: winner, reason: 'resign' });
    this.clearTimers();
  }

  private handleRematch(client: Client): void {
    const seat = this.seats.find((s) => s.sessionId === client.sessionId);
    if (!seat) return;
    seat.rematchVoted = true;
    this.broadcast('rematch_status', { votes: this.seats.filter((s) => s.rematchVoted).length });
    if (this.seats.length === 2 && this.seats.every((s) => s.rematchVoted)) {
      this.startMatch();
    }
  }

  /** SECURITY: project each player's own authorized view individually (never broadcast raw hidden state!) */
  private pushViews(soundEvent?: string): void {
    const mod = GAMES[this.gameId];
    for (const c of this.clients) {
      const seat = this.seats.find((s) => s.sessionId === c.sessionId);
      if (!seat) continue;
      c.send('state', {
        gameId: this.gameId,
        view: mod.getView(this.gameState, seat.player.id),
        soundEvent,
        serverNow: Date.now(),
        turnDeadlineMs: this.turnDeadlineMs,
      });
    }
  }

  private checkFinish(): void {
    const mod = GAMES[this.gameId];
    const status = mod.isOver(this.gameState);
    if (!status.over || this.matchRecorded) return;
    this.matchRecorded = true;
    this.clearTimers();
    this.setMetadata({ gameId: this.gameId, roomCode: this.roomCode, isPrivate: this.isPrivate, status: 'finished' });
    void recordMatchResult({
      roomId: this.roomId,
      gameId: this.gameId,
      player0Id: this.seats[0].player.id,
      player1Id: this.seats[1].player.id,
      winnerId: status.winnerId,
      isDraw: Boolean(status.isDraw),
      reason: status.reason,
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
    });
  }

  async onLeave(client: Client, consented: boolean): Promise<void> {
    const seat = this.seats.find((s) => s.sessionId === client.sessionId);
    if (!seat) return;
    seat.connected = false;
    this.broadcast('player_status', { seat: seat.player.seat, connected: false });

    try {
      if (consented) throw new Error('consented leave');
      // 60s reconnection window per specification
      await this.allowReconnection(client, 60);
      seat.connected = true;
      seat.sessionId = client.sessionId;
      this.broadcast('player_status', { seat: seat.player.seat, connected: true });
      if (this.gameState) this.pushViews();
    } catch {
      const mod = GAMES[this.gameId];
      if (this.gameState && !mod.isOver(this.gameState).over) {
        const opp = this.seats.find((s) => s.player.id !== seat.player.id)?.player.id ?? null;
        this.broadcast('forced_over', { winnerId: opp, reason: 'disconnect_timeout' });
      }
      this.clearTimers();
    }
  }

  onDispose(): void {
    this.clearTimers();
    GAMES[this.gameId]?.destroy();
  }
}
