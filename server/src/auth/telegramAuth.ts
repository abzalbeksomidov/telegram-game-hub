import crypto from 'node:crypto';

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export interface AuthResult {
  ok: boolean;
  user?: TelegramUser;
  startParam?: string;
  authDate?: number;
  error?: string;
}

/**
 * Validates Telegram Mini App initData using HMAC-SHA256 with "WebAppData" key
 * as specified in official Telegram Mini Apps documentation.
 * Also validates auth_date freshness to mitigate replay attacks.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSec = 86400,
): AuthResult {
  if (!initData || typeof initData !== 'string') {
    return { ok: false, error: 'Missing initData' };
  }
  if (!botToken) {
    return { ok: false, error: 'Server BOT_TOKEN is not configured' };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) {
    return { ok: false, error: 'Missing hash field in initData' };
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') {
      pairs.push(`${key}=${value}`);
    }
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'Invalid HMAC signature' };
  }

  const authDateRaw = params.get('auth_date');
  const authDate = authDateRaw ? Number(authDateRaw) : 0;
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate <= 0 || nowSec - authDate > maxAgeSec || authDate > nowSec + 60) {
    return { ok: false, error: 'initData expired (invalid auth_date)' };
  }

  const userJson = params.get('user');
  if (!userJson) {
    return { ok: false, error: 'Missing user payload in initData' };
  }

  try {
    const user = JSON.parse(userJson) as TelegramUser;
    if (!user || typeof user.id !== 'number') {
      return { ok: false, error: 'Malformed user payload' };
    }
    return {
      ok: true,
      user,
      startParam: params.get('start_param') ?? undefined,
      authDate,
    };
  } catch {
    return { ok: false, error: 'Failed to parse user JSON' };
  }
}
