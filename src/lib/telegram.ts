import type { NavTab } from '../types';

export interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
    start_param?: string;
  };
  colorScheme?: 'light' | 'dark';
  platform?: string;
  isExpanded?: boolean;
  ready: () => void;
  expand: () => void;
  close: () => void;
  openLink?: (url: string) => void;
  openTelegramLink?: (url: string) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export const VALID_NAV_TABS: ReadonlySet<NavTab> = new Set<NavTab>([
  'home',
  'buy',
  'promos',
  'secret',
  'orders',
  'promocodes',
  'reviews',
  'chat',
  'support',
  'extra_support',
  'notifications',
  'account',
  'admin',
  'privacy',
  'terms',
  'refund',
]);

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function isTelegramMiniApp(): boolean {
  const tg = getTelegramWebApp();
  return Boolean(tg && (tg.initData || (tg.platform && tg.platform !== 'unknown')));
}

export function initTelegramMiniApp(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
  } catch {
    // Ignore outside Telegram WebView
  }
}

export function parseInitialTabFromUrl(): NavTab {
  if (typeof window === 'undefined') return 'home';
  if (window.location.pathname === '/admin') return 'admin';
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab') as NavTab | null;
  if (rawTab && VALID_NAV_TABS.has(rawTab)) {
    return rawTab;
  }
  return 'home';
}

export type TelegramClientNotifyPayload =
  | {
      event: 'order_new';
      orderNumber: string;
      robloxUsername: string;
      totalRobux: number;
      totalPriceUzs: number;
      paymentMethod: string;
    }
  | {
      event: 'order_receipt';
      orderNumber: string;
      fileName?: string;
      amountLabel?: string;
      paymentMethod?: string;
    }
  | {
      event: 'promo_created';
      promoCode: string;
      discountPercent: number;
      minOrderRobux: number;
    }
  | {
      event: 'promo_withdrawal';
      promoCode: string;
      robloxUsername: string;
      amountRobux: number;
    };

export async function sendTelegramNotify(
  getIdToken: () => Promise<string | null>,
  payload: TelegramClientNotifyPayload
): Promise<void> {
  try {
    const token = await getIdToken();
    if (!token) return;
    await fetch('/api/telegram/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking notification
  }
}
