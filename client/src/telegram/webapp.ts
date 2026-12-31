declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        initDataUnsafe?: {
          user?: { id: number; first_name: string; username?: string };
          start_param?: string;
        };
        version?: string;
        platform?: string;
        isExpanded?: boolean;
        safeAreaInset?: { top: number; bottom: number; left: number; right: number };
        contentSafeAreaInset?: { top: number; bottom: number; left: number; right: number };
        ready: () => void;
        expand: () => void;
        close: () => void;
        requestFullscreen?: () => void;
        disableVerticalSwipes?: () => void;
        enableClosingConfirmation?: () => void;
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
        BackButton: {
          show: () => void;
          hide: () => void;
          onClick: (cb: () => void) => void;
          offClick: (cb: () => void) => void;
        };
        HapticFeedback: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
          notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
          selectionChanged: () => void;
        };
        openTelegramLink?: (url: string) => void;
        showAlert?: (msg: string) => void;
      };
    };
  }
}

export function getTg() {
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramApp(): { initData: string; startParam: string | null; gameParam: string | null; userName: string; userId: string } {
  const tg = getTg();
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      // Feature-check newer Mini App methods (requestFullscreen, disableVerticalSwipes)
      if (typeof tg.requestFullscreen === 'function') {
        try { tg.requestFullscreen(); } catch { /* unsupported viewport */ }
      }
      if (typeof tg.disableVerticalSwipes === 'function') {
        try { tg.disableVerticalSwipes(); } catch { /* older client */ }
      }
      tg.setHeaderColor?.('#0b1117');
      tg.setBackgroundColor?.('#0b1117');
      const top = (tg.safeAreaInset?.top ?? 0) + (tg.contentSafeAreaInset?.top ?? 0);
      const bottom = (tg.safeAreaInset?.bottom ?? 0) + (tg.contentSafeAreaInset?.bottom ?? 0);
      if (top > 0) document.documentElement.style.setProperty('--safe-top', `${top}px`);
      if (bottom > 0) document.documentElement.style.setProperty('--safe-bottom', `${bottom}px`);
    } catch {
      // safe fallback outside Telegram
    }
  }

  const urlParams = new URLSearchParams(window.location.search);
  const rawStart = tg?.initDataUnsafe?.start_param || urlParams.get('room') || null;
  const startParam = rawStart ? rawStart.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24) : null;
  const rawGame = urlParams.get('game');
  const gameParam = rawGame ? rawGame.trim().toLowerCase() : null;
  const user = tg?.initDataUnsafe?.user;
  return {
    initData: tg?.initData || '',
    startParam,
    gameParam,
    userName: user?.first_name || 'Oʻyinchi',
    userId: user ? String(user.id) : 'local_player',
  };
}

export function haptic(kind?: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error'): void {
  if (!kind) return;
  const hf = getTg()?.HapticFeedback;
  if (!hf) return;
  try {
    if (kind === 'success' || kind === 'warning' || kind === 'error') hf.notificationOccurred(kind);
    else hf.impactOccurred(kind);
  } catch { /* ignore */ }
}

export function setBackButton(visible: boolean, onBack?: () => void): () => void {
  const bb = getTg()?.BackButton;
  if (!bb) return () => {};
  try {
    if (visible && onBack) {
      bb.show();
      bb.onClick(onBack);
      return () => {
        bb.offClick(onBack);
        bb.hide();
      };
    }
    bb.hide();
  } catch { /* ignore */ }
  return () => {};
}

export function buildInviteLink(roomId: string): string {
  const bot = (import.meta.env.VITE_BOT_USERNAME || 'your_gamehub_bot').trim().replace(/^@/, '');
  return `https://t.me/${bot}?startapp=${encodeURIComponent(roomId)}`;
}

export function shareInvite(roomId: string, gameTitle: string): void {
  const url = buildInviteLink(roomId);
  const shareText = `⚔️ Meni "${gameTitle}" oʻyiniga chorlayman! Xona: ${roomId}`;
  const tgShare = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`;
  const tg = getTg();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(tgShare);
  } else {
    navigator.clipboard?.writeText(url).catch(() => {});
    window.open(tgShare, '_blank');
  }
}
