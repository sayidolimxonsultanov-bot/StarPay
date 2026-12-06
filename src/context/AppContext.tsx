import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  ADMIN_EMAILS,
  apiFetch,
  apiJson,
  getSessionToken,
  setSessionToken,
  type AuthUser,
} from '../lib/api';
import {
  DEFAULT_PROMOTION_100,
  DEFAULT_SITE_SETTINGS,
  formatCurrencyPrice,
} from '../lib/pricing';
import {
  getTelegramWebApp,
  initTelegramMiniApp,
  isTelegramMiniApp,
  parseInitialTabFromUrl,
} from '../lib/telegram';
import { TRANSLATIONS } from '../i18n/translations';
import type {
  Language,
  ThemeMode,
  CurrencyCode,
  NavTab,
  UserRecord,
  UserProfile,
  OrderRecord,
  NotificationRecord,
  ReviewRecord,
  BonusRecord,
  PromotionRecord,
  SiteSettings,
} from '../types';

interface ToastMessage {
  id: string;
  title: string;
  body?: string;
  type: 'info' | 'success' | 'error';
}

interface AppContextValue {
  user: AuthUser | null;
  authReady: boolean;
  isAdmin: boolean;
  userRecord: UserRecord | null;
  profile: UserProfile | null;
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  currency: CurrencyCode;
  setCurrency: (currency: CurrencyCode) => void;
  formatPrice: (amountUzs: number) => string;
  activeTab: NavTab;
  navigate: (tab: NavTab) => void;
  siteSettings: SiteSettings;
  promo100: PromotionRecord;
  orders: OrderRecord[];
  notifications: NotificationRecord[];
  bonuses: BonusRecord[];
  reviews: ReviewRecord[];
  adminOnlineWs: boolean;
  unreadNotificationsCount: number;
  getIdToken: () => Promise<string | null>;
  refreshPublicData: () => Promise<void>;
  refreshUserData: () => Promise<void>;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  checkoutAmount: number;
  setCheckoutAmount: (amount: number) => void;
  checkoutModalOpen: boolean;
  openCheckout: (amount?: number) => void;
  closeCheckout: () => void;
  signInWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  signUpWithEmail: (username: string, email: string, password: string, rememberMe: boolean) => Promise<void>;
  signInWithRobloxPassword: (payload: {
    robloxUsername: string;
    robloxUserId?: string;
    robloxAvatar?: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void>;
  signUpWithRobloxPassword: (payload: {
    robloxUsername: string;
    robloxUserId: string;
    robloxDisplayName?: string;
    robloxAvatar?: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void>;
  signInWithGoogle: (rememberMe?: boolean) => Promise<void>;
  signInWithRobloxOAuth: (rememberMe?: boolean) => Promise<void>;
  signInWithTelegramMiniApp: () => Promise<void>;
  startTelegramBotLogin: () => Promise<{
    nonce: string;
    claimSecret: string;
    botUrl: string;
    botUsername: string;
    expiresInSec: number;
  }>;
  pollTelegramBotLogin: (
    nonce: string,
    claimSecret: string,
    rememberMe?: boolean
  ) => Promise<'pending' | 'ready' | 'expired'>;
  logout: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (title: string, body?: string, type?: 'info' | 'success' | 'error') => void;
  wsSocket: WebSocket | null;
  wsEventTick: number;
  inTelegramMiniApp: boolean;
  telegramBotUsername: string;
  googleOAuthConfigured: boolean;
  robloxOAuthConfigured: boolean;
  telegramLoginConfigured: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

function playAdminAlertSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.setValueAtTime(1046.5, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore audio context restrictions
  }
}

function toAuthUserFromRecord(rec: UserRecord): AuthUser {
  return {
    uid: rec.uid,
    email: rec.email,
    emailVerified: rec.emailVerified,
    displayName: rec.username,
    role: rec.role,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userRecord, setUserRecord] = useState<UserRecord | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('starpay_lang') || localStorage.getItem('robuxus_lang');
    return saved === 'uz' || saved === 'en' || saved === 'ru' ? saved : 'ru';
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('starpay_theme') || localStorage.getItem('robuxus_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [currency, setCurrencyState] = useState<CurrencyCode>(() => {
    const saved =
      localStorage.getItem('starpay_currency') || localStorage.getItem('robuxus_currency');
    return saved === 'USD' || saved === 'RUB' || saved === 'UZS' ? saved : 'UZS';
  });

  const [activeTab, setActiveTab] = useState<NavTab>(() => parseInitialTabFromUrl());
  const [inTelegramMiniApp] = useState<boolean>(() => isTelegramMiniApp());
  const [telegramBotUsername, setTelegramBotUsername] = useState<string>('');
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(false);
  const [robloxOAuthConfigured, setRobloxOAuthConfigured] = useState(false);
  const [telegramLoginConfigured, setTelegramLoginConfigured] = useState(false);

  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [promo100, setPromo100] = useState<PromotionRecord>(DEFAULT_PROMOTION_100);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [bonuses, setBonuses] = useState<BonusRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [adminOnlineWs, setAdminOnlineWs] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [checkoutAmount, setCheckoutAmount] = useState(400);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [wsSocket, setWsSocket] = useState<WebSocket | null>(null);
  const [wsEventTick, setWsEventTick] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      user.role === 'admin' &&
      ADMIN_EMAILS.includes(user.email.toLowerCase())
  );

  const pushToast = useCallback(
    (title: string, body?: string, type: 'info' | 'success' | 'error' = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, title, body, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    []
  );

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('starpay_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('starpay_lang', language);
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback(
    async (lang: Language) => {
      setLanguageState(lang);
      if (getSessionToken()) {
        try {
          const data = await apiJson<{ profile: UserProfile }>('/api/profile', {
            method: 'PATCH',
            body: JSON.stringify({ language: lang }),
          });
          setProfile(data.profile);
        } catch {
          // Non-blocking
        }
      }
    },
    []
  );

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      setThemeState(nextTheme);
      if (getSessionToken()) {
        try {
          const data = await apiJson<{ profile: UserProfile }>('/api/profile', {
            method: 'PATCH',
            body: JSON.stringify({ theme: nextTheme }),
          });
          setProfile(data.profile);
        } catch {
          // Non-blocking
        }
      }
    },
    []
  );

  const t = useCallback(
    (key: string) => TRANSLATIONS[language][key] ?? TRANSLATIONS.ru[key] ?? key,
    [language]
  );

  const setCurrency = useCallback((nextCurrency: CurrencyCode) => {
    setCurrencyState(nextCurrency);
    localStorage.setItem('starpay_currency', nextCurrency);
  }, []);

  const formatPrice = useCallback(
    (amountUzs: number) => formatCurrencyPrice(amountUzs, currency, t('uzs')),
    [currency, t]
  );

  const navigate = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    const nextUrl = tab === 'admin' ? '/admin' : tab === 'home' ? '/' : `/?tab=${encodeURIComponent(tab)}`;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== nextUrl) {
      window.history.pushState({ tab }, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const refreshPublicData = useCallback(async () => {
    try {
      const resp = await apiFetch('/api/bootstrap/public');
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.siteSettings) {
        setSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...data.siteSettings });
      }
      if (data.promo100) {
        setPromo100({ ...DEFAULT_PROMOTION_100, ...data.promo100 });
      }
      if (Array.isArray(data.reviews)) {
        setReviews(data.reviews);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const refreshUserData = useCallback(async () => {
    try {
      const resp = await apiFetch('/api/bootstrap/user');
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.userRecord) {
        setUserRecord(data.userRecord);
        setUser(toAuthUserFromRecord(data.userRecord));
      }
      if (data.profile) setProfile(data.profile);
      if (Array.isArray(data.orders)) setOrders(data.orders);
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
      if (Array.isArray(data.bonuses)) setBonuses(data.bonuses);
    } catch {
      // Non-blocking
    }
  }, []);

  // Initial app bootstrap (Telegram Mini App + Public data + Session restore)
  useEffect(() => {
    initTelegramMiniApp();
    fetch('/api/config/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        if (d.telegramBotUsername) setTelegramBotUsername(String(d.telegramBotUsername));
        setGoogleOAuthConfigured(Boolean(d.googleOAuthConfigured));
        setRobloxOAuthConfigured(Boolean(d.robloxOAuthConfigured));
        setTelegramLoginConfigured(Boolean(d.telegramLoginConfigured));
      })
      .catch(() => {});

    void refreshPublicData();

    let cancelled = false;
    apiFetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then(async (data) => {
        if (cancelled) return;
        if (data?.authenticated && data.userRecord && data.token) {
          setSessionToken(data.token);
          setUserRecord(data.userRecord);
          setUser(toAuthUserFromRecord(data.userRecord));
          await refreshUserData();
        } else {
          // Inside Telegram Mini App, try automatic seamless 1-click auth with signed initData
          const tgInitData = getTelegramWebApp()?.initData;
          if (tgInitData && !sessionStorage.getItem('starpay_tg_logged_out')) {
            try {
              const tgData = await apiJson<{
                token: string;
                userRecord: UserRecord;
                profile: UserProfile;
              }>('/api/auth/telegram/webapp', {
                method: 'POST',
                body: JSON.stringify({ initData: tgInitData, rememberMe: true }),
              });
              if (!cancelled && tgData.token && tgData.userRecord) {
                setSessionToken(tgData.token);
                setUserRecord(tgData.userRecord);
                setUser(toAuthUserFromRecord(tgData.userRecord));
                setProfile(tgData.profile);
                await refreshUserData();
                return;
              }
            } catch {
              // Fall back to unauthenticated guest state if Telegram token unavailable
            }
          }
          setSessionToken(null);
          setUser(null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAuthReady(true);
      });

    const onPopState = () => {
      setActiveTab(parseInitialTabFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      cancelled = true;
      window.removeEventListener('popstate', onPopState);
    };
  }, [refreshPublicData, refreshUserData]);

  useEffect(() => {
    const tg = getTelegramWebApp();
    const backBtn = tg?.BackButton;
    if (!backBtn) return;

    const handleBack = () => navigate('home');
    if (activeTab !== 'home') {
      backBtn.show();
      backBtn.onClick(handleBack);
    } else {
      backBtn.hide();
    }
    return () => {
      backBtn.offClick(handleBack);
    };
  }, [activeTab, navigate]);

  const getIdToken = useCallback(async () => {
    return getSessionToken();
  }, []);

  const openCheckout = useCallback(
    (amount?: number) => {
      if (typeof amount === 'number') {
        setCheckoutAmount(amount);
      }
      if (!user) {
        setAuthModalOpen(true);
        pushToast(
          language === 'uz'
            ? 'Avval tizimga kiring'
            : language === 'en'
            ? 'Please sign in first'
            : 'Войдите для оформления заказа',
          undefined,
          'info'
        );
        return;
      }
      setCheckoutModalOpen(true);
    },
    [user, language, pushToast]
  );

  const closeCheckout = useCallback(() => {
    setCheckoutModalOpen(false);
  }, []);

  // Real-Time WebSocket Connection
  useEffect(() => {
    if (!authReady || !user) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
        setWsSocket(null);
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;

    const connectWs = () => {
      const token = getSessionToken();
      if (!token || cancelled) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!cancelled) setWsSocket(ws);
        };

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data) as {
              type?: string;
              online?: boolean;
              orderNumber?: string;
              status?: string;
              scope?: string;
            };
            if (payload.type === 'presence:admin') {
              setAdminOnlineWs(Boolean(payload.online));
            } else if (payload.type === 'order:new' && isAdmin) {
              playAdminAlertSound();
              pushToast('Новый заказ!', `Поступил заказ ${payload.orderNumber || ''}`, 'info');
              void refreshUserData();
            } else if (payload.type === 'order:receipt' && isAdmin) {
              playAdminAlertSound();
              pushToast('Загружен чек', `Заказ ${payload.orderNumber || ''} ожидает проверки`, 'info');
              void refreshUserData();
            } else if (payload.type === 'order:updated') {
              pushToast('Статус заказа обновлён', `Заказ ${payload.orderNumber || ''}`, 'success');
              void refreshUserData();
              void refreshPublicData();
            } else if (payload.type === 'secret_bonus:unlocked') {
              pushToast('Секретный бонус открыт!', 'Проверьте вкладку «Секретный бонус»', 'success');
              void refreshPublicData();
              void refreshUserData();
            } else if (payload.type === 'data:sync') {
              if (payload.scope === 'public') {
                void refreshPublicData();
              } else {
                void refreshUserData();
              }
            }
            setWsEventTick((v) => v + 1);
          } catch {
            // Ignore malformed socket event
          }
        };

        ws.onclose = () => {
          if (!cancelled) {
            setWsSocket(null);
            reconnectTimer = window.setTimeout(connectWs, 4000);
          }
        };
      } catch {
        // Retry if socket creation fails
      }
    };

    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [authReady, user, isAdmin, pushToast, refreshPublicData, refreshUserData]);

  const applyAuthSession = useCallback(
    async (data: { token: string; userRecord: UserRecord; profile?: UserProfile }) => {
      try {
        sessionStorage.removeItem('starpay_tg_logged_out');
      } catch {
        // Ignore storage restrictions
      }
      setSessionToken(data.token);
      setUserRecord(data.userRecord);
      setUser(toAuthUserFromRecord(data.userRecord));
      if (data.profile) setProfile(data.profile);
      await Promise.all([refreshUserData(), refreshPublicData()]);
      setAuthModalOpen(false);
    },
    [refreshPublicData, refreshUserData]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      const data = await apiJson<{
        token: string;
        userRecord: UserRecord;
        profile: UserProfile;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password, rememberMe }),
      });
      await applyAuthSession(data);
    },
    [applyAuthSession]
  );

  const signUpWithEmail = useCallback(
    async (username: string, email: string, password: string, rememberMe: boolean) => {
      const data = await apiJson<{
        token: string;
        userRecord: UserRecord;
        profile: UserProfile;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim(),
          password,
          rememberMe,
          language,
          theme,
        }),
      });
      await applyAuthSession(data);
    },
    [applyAuthSession, language, theme]
  );

  const signInWithRobloxPassword = useCallback(
    async (payload: {
      robloxUsername: string;
      robloxUserId?: string;
      robloxAvatar?: string;
      password: string;
      rememberMe: boolean;
    }) => {
      const data = await apiJson<{
        token: string;
        userRecord: UserRecord;
        profile: UserProfile;
      }>('/api/auth/roblox/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await applyAuthSession(data);
    },
    [applyAuthSession]
  );

  const signUpWithRobloxPassword = useCallback(
    async (payload: {
      robloxUsername: string;
      robloxUserId: string;
      robloxDisplayName?: string;
      robloxAvatar?: string;
      password: string;
      rememberMe: boolean;
    }) => {
      const data = await apiJson<{
        token: string;
        userRecord: UserRecord;
        profile: UserProfile;
      }>('/api/auth/roblox/register', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          language,
          theme,
        }),
      });
      await applyAuthSession(data);
    },
    [applyAuthSession, language, theme]
  );

  const runOAuthPopup = useCallback(
    async (provider: 'google' | 'roblox', rememberMe = true) => {
      const urlResp = await apiFetch(
        `/api/auth/${provider}/url?origin=${encodeURIComponent(window.location.origin)}&rememberMe=${
          rememberMe ? 'true' : 'false'
        }`
      );
      const urlData = (await urlResp.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
        code?: string;
        callbackUrl?: string;
      };
      if (!urlResp.ok || !urlData.url) {
        const err = new Error(urlData.error || 'OAuth провайдер ещё не настроен.') as Error & {
          code?: string;
          callbackUrl?: string;
        };
        err.code = urlData.code;
        err.callbackUrl = urlData.callbackUrl;
        throw err;
      }

      const popup = window.open(
        urlData.url,
        `starpay_${provider}_oauth`,
        'width=540,height=680,menubar=no,toolbar=no,status=no'
      );
      if (!popup) {
        throw new Error('Браузер заблокировал всплывающее окно. Разрешите pop-up окна для этого сайта.');
      }

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let closePoll: number | undefined;
        let timeoutId: number | undefined;

        const cleanup = () => {
          window.removeEventListener('message', handleMessage);
          if (closePoll) window.clearInterval(closePoll);
          if (timeoutId) window.clearTimeout(timeoutId);
        };

        const handleMessage = async (event: MessageEvent) => {
          const origin = event.origin || '';
          const trustedOrigin =
            origin === window.location.origin ||
            origin.endsWith('.run.app') ||
            origin.endsWith('.onrender.com') ||
            origin.includes('localhost') ||
            origin.includes('127.0.0.1');
          if (!trustedOrigin) return;

          if (event.data?.type === 'OAUTH_AUTH_ERROR') {
            settled = true;
            cleanup();
            reject(new Error(String(event.data?.error || 'Вход отменён.')));
            return;
          }

          if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
            settled = true;
            cleanup();
            try {
              const tokenFromMsg =
                typeof event.data?.token === 'string' && event.data.token ? event.data.token : null;
              if (tokenFromMsg) {
                setSessionToken(tokenFromMsg);
              }
              const meResp = await apiFetch('/api/auth/me');
              const meData = await meResp.json();
              if (!meResp.ok || !meData?.authenticated || !meData.userRecord || !meData.token) {
                throw new Error('Не удалось подтвердить сессию после входа.');
              }
              await applyAuthSession({
                token: meData.token,
                userRecord: meData.userRecord,
              });
              resolve();
            } catch (err) {
              reject(err);
            }
          }
        };

        window.addEventListener('message', handleMessage);

        closePoll = window.setInterval(() => {
          if (popup.closed && !settled) {
            // Give postMessage a tiny moment before assuming cancel
            window.setTimeout(() => {
              if (!settled) {
                settled = true;
                cleanup();
                reject(new Error('Окно авторизации было закрыто до завершения.'));
              }
            }, 350);
          }
        }, 400);

        timeoutId = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanup();
            reject(new Error('Время ожидания авторизации истекло.'));
          }
        }, 120_000);
      });
    },
    [applyAuthSession]
  );

  const signInWithGoogle = useCallback(
    async (rememberMe = true) => {
      await runOAuthPopup('google', rememberMe);
    },
    [runOAuthPopup]
  );

  const signInWithRobloxOAuth = useCallback(
    async (rememberMe = true) => {
      await runOAuthPopup('roblox', rememberMe);
    },
    [runOAuthPopup]
  );

  const signInWithTelegramMiniApp = useCallback(async () => {
    const tgInitData = getTelegramWebApp()?.initData;
    if (!tgInitData) {
      throw new Error('Откройте сайт внутри Telegram-бота или используйте вход через бота.');
    }
    const data = await apiJson<{
      token: string;
      userRecord: UserRecord;
      profile: UserProfile;
    }>('/api/auth/telegram/webapp', {
      method: 'POST',
      body: JSON.stringify({ initData: tgInitData, rememberMe: true }),
    });
    await applyAuthSession(data);
  }, [applyAuthSession]);

  const startTelegramBotLogin = useCallback(async () => {
    return await apiJson<{
      nonce: string;
      claimSecret: string;
      botUrl: string;
      botUsername: string;
      expiresInSec: number;
    }>('/api/auth/telegram/bot-login/start', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }, []);

  const pollTelegramBotLogin = useCallback(
    async (nonce: string, claimSecret: string, rememberMe = true) => {
      const resp = await apiFetch('/api/auth/telegram/bot-login/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nonce, claimSecret, rememberMe }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 410 || data.status === 'expired') {
        return 'expired' as const;
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Не удалось завершить вход через Telegram.');
      }
      if (data.status === 'ready' && data.token && data.userRecord) {
        await applyAuthSession(data);
        return 'ready' as const;
      }
      return 'pending' as const;
    },
    [applyAuthSession]
  );

  const logout = useCallback(async () => {
    try {
      sessionStorage.setItem('starpay_tg_logged_out', '1');
    } catch {
      // Ignore storage restrictions
    }
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setSessionToken(null);
    setUser(null);
    setUserRecord(null);
    setProfile(null);
    setOrders([]);
    setNotifications([]);
    setBonuses([]);
    if (activeTab === 'admin') {
      navigate('home');
    }
  }, [activeTab, navigate]);

  const unreadNotificationsCount = notifications.filter(
    (n) => !n.isRead && (profile?.marketingNotifications !== false || !n.isMarketing)
  ).length;

  return (
    <AppContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        userRecord,
        profile,
        language,
        setLanguage,
        t,
        theme,
        setTheme,
        currency,
        setCurrency,
        formatPrice,
        activeTab,
        navigate,
        siteSettings,
        promo100,
        orders,
        notifications,
        bonuses,
        reviews,
        adminOnlineWs,
        unreadNotificationsCount,
        getIdToken,
        refreshPublicData,
        refreshUserData,
        authModalOpen,
        setAuthModalOpen,
        checkoutAmount,
        setCheckoutAmount,
        checkoutModalOpen,
        openCheckout,
        closeCheckout,
        signInWithEmail,
        signUpWithEmail,
        signInWithRobloxPassword,
        signUpWithRobloxPassword,
        signInWithGoogle,
        signInWithRobloxOAuth,
        signInWithTelegramMiniApp,
        startTelegramBotLogin,
        pollTelegramBotLogin,
        logout,
        toasts,
        pushToast,
        wsSocket,
        wsEventTick,
        inTelegramMiniApp,
        telegramBotUsername,
        googleOAuthConfigured,
        robloxOAuthConfigured,
        telegramLoginConfigured,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
