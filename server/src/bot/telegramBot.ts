import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';

interface InlineKeyboardButton {
  text: string;
  web_app?: { url: string };
  callback_data?: string;
}

interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

interface TelegramUpdate {
  update_id?: number;
  message?: {
    message_id: number;
    chat: { id: number };
    text?: string;
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: {
      chat: { id: number };
    };
  };
}

const GAMES_LIST = [
  '1. ♟ Shaxmat',
  '2. ⛀ Shashka',
  '3. ⚫ Reversi',
  '4. ⭕ Gomoku',
  '5. 🔴 Toʻrtta qator',
  '6. 🎲 Nardi',
  '7. 🁣 Domino',
  '8. 🃏 Durak',
  '9. 🂡 21 (Ochko)',
  '10. ⚽ Penalti',
  '11. 🏒 Air Hockey',
  '12. 🏓 Stol tennisi',
  '13. 🎱 Bilyard',
  '14. ⛳ Mini Golf',
  '15. 🎳 Bouling',
  '16. 🏀 Basketbol',
  '17. 🎯 Dart',
  '18. 🚢 Dengiz jangi',
  '19. ⬚ Nuqta va kvadratlar',
  '20. ❌ XO',
];

const WEBHOOK_PATH = '/telegram-webhook';
let webhookReady = false;

function getBotConfig() {
  const token = (process.env.BOT_TOKEN ?? '').trim();
  const miniAppUrl = (process.env.MINI_APP_URL ?? '').trim().replace(/\/+$/, '');
  const botUsername = (process.env.BOT_USERNAME ?? 'your_gamehub_bot').trim().replace(/^@/, '');
  const publicBaseUrl = (
    process.env.WEBHOOK_URL ||
    process.env.SERVER_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const secretToken =
    (process.env.WEBHOOK_SECRET ?? '').trim() ||
    (token ? crypto.createHash('sha256').update(`${token}:gamehub-webhook`).digest('hex').slice(0, 32) : '');
  return { token, miniAppUrl, botUsername, publicBaseUrl, secretToken };
}

export function sanitizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
}

function buildAppUrl(miniAppUrl: string, params?: { room?: string; game?: string }): string {
  const query = new URLSearchParams();
  if (params?.room) query.set('room', params.room);
  if (params?.game) query.set('game', params.game);
  const qs = query.toString();
  return qs ? `${miniAppUrl}?${qs}` : miniAppUrl;
}

function mainKeyboard(miniAppUrl: string, roomId?: string): InlineKeyboardMarkup | undefined {
  if (!miniAppUrl.startsWith('https://')) return undefined;
  return {
    inline_keyboard: [
      [{ text: '🎮 Oʻyinlar markazini ochish (20 ta)', web_app: { url: buildAppUrl(miniAppUrl, { room: roomId }) } }],
      [
        { text: '♟ Shaxmat', web_app: { url: buildAppUrl(miniAppUrl, { game: 'chess' }) } },
        { text: '⛀ Shashka', web_app: { url: buildAppUrl(miniAppUrl, { game: 'checkers' }) } },
      ],
      [
        { text: '🃏 Durak', web_app: { url: buildAppUrl(miniAppUrl, { game: 'durak' }) } },
        { text: '⚽ Penalti', web_app: { url: buildAppUrl(miniAppUrl, { game: 'penalty' }) } },
      ],
      [{ text: '🔗 Doʻstni taklif qilish', callback_data: 'create_invite' }],
    ],
  };
}

async function tgCall(token: string, method: string, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      console.error(`[Bot] Telegram ${method} failed:`, res.status, data.description || 'unknown error');
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[Bot] Telegram ${method} network error:`, err instanceof Error ? err.message : String(err));
    return false;
  }
}

async function sendMessage(
  token: string,
  chatId: number,
  text: string,
  replyMarkup?: InlineKeyboardMarkup,
): Promise<void> {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  await tgCall(token, 'sendMessage', payload);
}

async function handleUpdate(update: TelegramUpdate): Promise<void> {
  const { token, miniAppUrl, botUsername } = getBotConfig();
  if (!token) return;

  if (update.message?.text) {
    const chatId = update.message.chat.id;
    const rawText = update.message.text.trim();
    const parts = rawText.split(/\s+/);
    const cmd = (parts[0] || '').split('@')[0].toLowerCase();
    const arg = parts.slice(1).join(' ');

    if (cmd === '/start') {
      const safeRoom = sanitizeRoomCode(arg);
      if (safeRoom) {
        await sendMessage(
          token,
          chatId,
          `⚔️ <b>Taklifnoma qabul qilindi!</b>\nXona kodi: <code>${safeRoom}</code>\n\nDoʻstingiz bilan oʻyinni boshlash uchun quyidagi tugmani bosing:`,
          mainKeyboard(miniAppUrl, safeRoom),
        );
        return;
      }
      await sendMessage(
        token,
        chatId,
        '🎮 <b>GameHub — 20 ta onlayn va bot oʻyinlar!</b>\n\nDoʻstlaringiz bilan xona ochib yoki AI botga qarshi (Oson / Oʻrta / Qiyin) oʻynang.\nBuyruqlar: /games — barcha oʻyinlar, /invite — doʻstga havola yaratish.',
        mainKeyboard(miniAppUrl),
      );
      return;
    }

    if (cmd === '/games') {
      await sendMessage(
        token,
        chatId,
        `<b>📋 Barcha 20 ta oʻyin:</b>\n\n${GAMES_LIST.join('\n')}`,
        mainKeyboard(miniAppUrl),
      );
      return;
    }

    if (cmd === '/invite') {
      const roomCode = crypto.randomBytes(3).toString('hex').toUpperCase();
      const inviteLink = `https://t.me/${botUsername}?startapp=${roomCode}`;
      const markup: InlineKeyboardMarkup | undefined = miniAppUrl.startsWith('https://')
        ? {
            inline_keyboard: [
              [{ text: '🚀 Xonaga kirish', web_app: { url: buildAppUrl(miniAppUrl, { room: roomCode }) } }],
            ],
          }
        : undefined;
      await sendMessage(
        token,
        chatId,
        `🔗 <b>Shaxsiy oʻyin xonasi tayyor!</b>\nKod: <code>${roomCode}</code>\nHavola: ${inviteLink}\n\nShu havolani doʻstingizga yuboring yoki oʻzingiz xonaga kiring:`,
        markup,
      );
      return;
    }
  }

  if (update.callback_query?.id) {
    const cb = update.callback_query;
    await tgCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
    if (cb.data === 'create_invite' && cb.message?.chat.id) {
      const roomCode = crypto.randomBytes(3).toString('hex').toUpperCase();
      const inviteLink = `https://t.me/${botUsername}?startapp=${roomCode}`;
      const markup: InlineKeyboardMarkup | undefined = miniAppUrl.startsWith('https://')
        ? {
            inline_keyboard: [
              [{ text: '🎮 Xonani ochish', web_app: { url: buildAppUrl(miniAppUrl, { room: roomCode }) } }],
            ],
          }
        : undefined;
      await sendMessage(
        token,
        cb.message.chat.id,
        `📨 <b>Doʻstingizga yuboring:</b>\n${inviteLink}\nXona: <code>${roomCode}</code>`,
        markup,
      );
    }
  }
}

function safeTokenEquals(actual: string, expected: string): boolean {
  if (!actual || !expected) return false;
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function registerTelegramBotRoutes(app: Express): void {
  app.post(WEBHOOK_PATH, (req: Request, res: Response): void => {
    const { token, secretToken } = getBotConfig();
    if (!token) {
      res.status(503).json({ ok: false, error: 'BOT_TOKEN not configured' });
      return;
    }
    const headerSecret = req.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
    if (!safeTokenEquals(headerSecret, secretToken)) {
      res.status(401).json({ ok: false, error: 'Invalid webhook secret' });
      return;
    }
    res.status(200).json({ ok: true });
    const update = req.body as TelegramUpdate | undefined;
    if (update && typeof update === 'object') {
      void handleUpdate(update).catch((err) => {
        console.error('[Bot] Update handling error:', err instanceof Error ? err.message : String(err));
      });
    }
  });
}

export async function setupTelegramWebhook(): Promise<void> {
  const { token, miniAppUrl, publicBaseUrl, secretToken } = getBotConfig();
  if (!token) {
    console.warn('[Bot] BOT_TOKEN not set — Telegram webhook skipped');
    webhookReady = false;
    return;
  }
  if (!miniAppUrl.startsWith('https://')) {
    console.warn('[Bot] MINI_APP_URL is missing or not https:// — WebApp buttons will be omitted until set');
  }
  if (!publicBaseUrl.startsWith('https://')) {
    console.warn('[Bot] RENDER_EXTERNAL_URL / WEBHOOK_URL not set (must be https://) — webhook not registered');
    webhookReady = false;
    return;
  }

  const webhookUrl = `${publicBaseUrl}${WEBHOOK_PATH}`;
  const ok = await tgCall(token, 'setWebhook', {
    url: webhookUrl,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true,
  });
  webhookReady = ok;
  if (ok) {
    console.log(`[Bot] Telegram webhook registered at ${webhookUrl}`);
    await tgCall(token, 'setMyCommands', {
      commands: [
        { command: 'start', description: 'Oʻyinlar markazini ochish' },
        { command: 'games', description: 'Barcha 20 ta oʻyin roʻyxati' },
        { command: 'invite', description: 'Doʻstni taklif qilish kodi' },
      ],
    });
  }
}

export function getBotStatus() {
  const { token, miniAppUrl, publicBaseUrl } = getBotConfig();
  return {
    enabled: Boolean(token),
    miniAppConfigured: miniAppUrl.startsWith('https://'),
    webhookUrlConfigured: publicBaseUrl.startsWith('https://'),
    webhookReady,
  };
}
