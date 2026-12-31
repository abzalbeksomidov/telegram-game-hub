import { Client, type Room } from 'colyseus.js';
import type { GameId, AllowedEmoji } from '@gamehub/shared';

const SERVER_URL = (import.meta.env.VITE_SERVER_URL || 'http://localhost:2567').trim().replace(/\/+$/, '').replace(/^http/, 'ws');
const RECONNECT_KEY = 'gamehub_reconnect_token';

export class MultiplayerClient {
  private client = new Client(SERVER_URL);
  private room: Room | null = null;

  async joinOrCreate(params: {
    gameId: GameId;
    mode: 'quick' | 'private_create' | 'private_join';
    roomCode?: string;
    initData: string;
    guestName?: string;
    rules?: Record<string, boolean | string | number>;
  }): Promise<Room> {
    this.leave();
    const isPrivate = params.mode !== 'quick';
    const roomType = isPrivate ? 'private_room' : 'quick_room';
    const opts = {
      gameId: params.gameId,
      roomCode: params.roomCode?.trim().toUpperCase(),
      isPrivate,
      initData: params.initData,
      guestName: params.guestName,
      rules: params.rules,
    };

    if (params.mode === 'private_create') {
      this.room = await this.client.create(roomType, opts);
    } else {
      this.room = await this.client.joinOrCreate(roomType, opts);
    }
    sessionStorage.setItem(RECONNECT_KEY, this.room.reconnectionToken);
    return this.room;
  }

  async tryReconnect(): Promise<Room | null> {
    const token = sessionStorage.getItem(RECONNECT_KEY);
    if (!token) return null;
    try {
      this.room = await this.client.reconnect(token);
      return this.room;
    } catch {
      sessionStorage.removeItem(RECONNECT_KEY);
      return null;
    }
  }

  sendMove(move: unknown): void { this.room?.send('move', move); }
  sendEmoji(emoji: AllowedEmoji): void { this.room?.send('emoji', { emoji }); }
  sendRematch(): void { this.room?.send('rematch'); }
  sendResign(): void { this.room?.send('resign'); }

  leave(): void {
    if (this.room) {
      void this.room.leave();
      this.room = null;
    }
    sessionStorage.removeItem(RECONNECT_KEY);
  }
}

export const mpClient = new MultiplayerClient();
