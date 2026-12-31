import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { GAME_CATALOG } from '@gamehub/shared';
import { GameRoom } from './rooms/GameRoom.js';
import { initDatabase, getLeaderboard } from './db/pool.js';
import {
  getBotStatus,
  registerTelegramBotRoutes,
  sanitizeRoomCode,
  setupTelegramWebhook,
} from './bot/telegramBot.js';

const PORT = Number(process.env.PORT ?? 2567);
const parsedOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const CORS_ORIGIN: string | string[] = parsedOrigins.length > 0 ? parsedOrigins : '*';

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());

app.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'gamehub-server',
    health: '/health',
    games: GAME_CATALOG.length,
  });
});

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'gamehub-server',
    games: GAME_CATALOG.length,
    bot: getBotStatus(),
    ts: Date.now(),
  });
});

app.get('/api/games', (_req, res) => {
  res.json({ games: GAME_CATALOG });
});

app.get('/api/leaderboard', async (req, res) => {
  try {
    const gameId = typeof req.query.gameId === 'string' ? req.query.gameId : undefined;
    const rows = await getLeaderboard(gameId, 20);
    res.json({ leaderboard: rows });
  } catch (err) {
    console.error('[API] leaderboard error', err);
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/invite/:roomId', (req, res) => {
  const botUsername = (process.env.BOT_USERNAME || 'your_gamehub_bot').trim().replace(/^@/, '');
  const roomId = sanitizeRoomCode(req.params.roomId);
  res.json({
    roomId,
    inviteUrl: `https://t.me/${botUsername}?startapp=${roomId}`,
  });
});

// Built-in Telegram Bot webhook (single Render free service)
registerTelegramBotRoutes(app);

const httpServer = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer }),
});

// Separate match filters guarantee clean quick match AND private room code joining
gameServer.define('quick_room', GameRoom).filterBy(['gameId']);
gameServer.define('private_room', GameRoom).filterBy(['gameId', 'roomCode']);

async function bootstrap() {
  await initDatabase();
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[GameHub Server] Listening on :${PORT} with ${GAME_CATALOG.length} games`);
    void setupTelegramWebhook();
  });
}

bootstrap().catch((err) => {
  console.error('[Fatal]', err);
  process.exit(1);
});
