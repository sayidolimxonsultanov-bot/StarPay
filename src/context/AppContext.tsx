import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  configureAuthPersistence,
  handleFirestoreError,
  OperationType,
  ADMIN_EMAILS,
} from '../lib/firebase';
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
  user: User | null;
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
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  checkoutAmount: number;
  setCheckoutAmount: (amount: number) => void;
  checkoutModalOpen: boolean;
  openCheckout: (amount?: number) => void;
  closeCheckout: () => void;
  signInWithGoogle: (rememberMe: boolean) => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  signUpWithEmail: (username: string, email: string, password: string, rememberMe: boolean) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendEmailVerification: () => Promise<void>;
  logout: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (title: string, body?: string, type?: 'info' | 'success' | 'error') => void;
  wsSocket: WebSocket | null;
  wsEventTick: number;
  inTelegramMiniApp: boolean;
  telegramBotUsername: string;
}

const AppContext = createContext<AppContextValue | null>(null);

function playAdminAlertSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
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
      if (user) {
        try {
          await updateDoc(doc(db, 'profiles', user.uid), {
            language: lang,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Ignore if profile doc not created yet
        }
      }
    },
    [user]
  );

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      setThemeState(nextTheme);
      if (user) {
        try {
          await updateDoc(doc(db, 'profiles', user.uid), {
            theme: nextTheme,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Ignore if profile doc not created yet
        }
      }
    },
    [user]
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

  useEffect(() => {
    initTelegramMiniApp();
    fetch('/api/config/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.telegramBotUsername) {
          setTelegramBotUsername(String(d.telegramBotUsername));
        }
      })
      .catch(() => {});

    const onPopState = () => {
      setActiveTab(parseInitialTabFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const openCheckout = useCallback(
    (amount?: number) => {
      if (typeof amount === 'number') {
        setCheckoutAmount(amount);
      }
      if (!auth.currentUser) {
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
    [language, pushToast]
  );

  const closeCheckout = useCallback(() => {
    setCheckoutModalOpen(false);
  }, []);

  const ensureUserLocksRef = useRef<Map<string, Promise<void>>>(new Map());

  // Ensure user & store metadata exist in Firestore (serialized per uid to avoid create/update race)
  const ensureUserDocuments = useCallback(
    async (firebaseUser: User, provider: 'google' | 'email', customUsername?: string) => {
      const uid = firebaseUser.uid;
      const previous = ensureUserLocksRef.current.get(uid);

      const task = (async () => {
        if (previous) {
          await previous.catch(() => {});
        }

        const userRef = doc(db, 'users', uid);
        const profileRef = doc(db, 'profiles', uid);
        const settingsRef = doc(db, 'site_settings', 'public');
        const promoRef = doc(db, 'promotions', 'plus_100_robux');

        const rawUsername = (
          customUsername ||
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Player'
        )
          .replace(/[^a-zA-Z0-9_\-а-яА-ЯёЁ\s]/g, '')
          .trim()
          .slice(0, 32);
        const fallbackUsername = rawUsername.length >= 2 ? rawUsername : 'Player';

        const rawEmail = (firebaseUser.email || `${uid}@robux.us`).trim();
        const safeEmail =
          rawEmail.length >= 3 && rawEmail.length <= 254
            ? rawEmail
            : `${uid}@robux.us`.slice(0, 254);

        const rawAvatar =
          firebaseUser.photoURL || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg';
        const safeAvatarUrl =
          rawAvatar.length <= 512
            ? rawAvatar
            : '/src/assets/images/avatar_gamer_uz_1796357150432.jpg';

        let isNewUser = false;
        const isVerifiedAdmin = Boolean(
          firebaseUser.emailVerified &&
            firebaseUser.email &&
            ADMIN_EMAILS.includes(firebaseUser.email.toLowerCase())
        );

        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            isNewUser = true;
            await setDoc(userRef, {
              uid,
              email: safeEmail,
              emailVerified: firebaseUser.emailVerified,
              username: fallbackUsername,
              authProvider: provider,
              role: 'user',
              rememberMe: true,
              createdAt: serverTimestamp(),
              lastLoginAt: serverTimestamp(),
            });
            if (isVerifiedAdmin) {
              await updateDoc(userRef, {
                role: 'admin',
                lastLoginAt: serverTimestamp(),
              });
            }
          } else {
            const existingData = snap.data() as Partial<UserRecord>;
            await updateDoc(userRef, {
              emailVerified: firebaseUser.emailVerified,
              ...(customUsername && existingData.username !== fallbackUsername
                ? { username: fallbackUsername }
                : {}),
              ...(isVerifiedAdmin && existingData.role !== 'admin' ? { role: 'admin' } : {}),
              lastLoginAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        }

        try {
          const profSnap = await getDoc(profileRef);
          if (!profSnap.exists()) {
            await setDoc(profileRef, {
              uid,
              username: fallbackUsername,
              avatarUrl: safeAvatarUrl,
              language,
              theme,
              marketingNotifications: true,
              promo100Claimed: false,
              secretBonusClaimed: false,
              updatedAt: serverTimestamp(),
            });
          } else if (customUsername && profSnap.data()?.username !== fallbackUsername) {
            await updateDoc(profileRef, {
              username: fallbackUsername,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `profiles/${uid}`);
        }

        // Initialize site_settings/public if missing, and increment registeredUsersCount on new signup
        try {
          await runTransaction(db, async (tx) => {
            const sSnap = await tx.get(settingsRef);
            if (!sSnap.exists()) {
              tx.set(settingsRef, {
                ...DEFAULT_SITE_SETTINGS,
                registeredUsersCount: isNewUser ? 1 : 0,
                updatedAt: serverTimestamp(),
              });
            } else if (isNewUser) {
              const current = sSnap.data() as SiteSettings;
              const nextUsers = (current.registeredUsersCount || 0) + 1;
              const shouldUnlock =
                nextUsers >= (current.secretTargetUsers || 100) &&
                (current.completedOrdersCount || 0) >= (current.secretTargetOrders || 100);
              tx.update(settingsRef, {
                registeredUsersCount: nextUsers,
                secretBonusUnlocked: Boolean(current.secretBonusUnlocked || shouldUnlock),
                updatedAt: serverTimestamp(),
              });
            }
          });
        } catch {
          // Non-blocking if settings transaction collides
        }

        try {
          const pSnap = await getDoc(promoRef);
          if (!pSnap.exists() && isVerifiedAdmin) {
            await setDoc(promoRef, {
              ...DEFAULT_PROMOTION_100,
              updatedAt: serverTimestamp(),
            });
          } else if (pSnap.exists() && isVerifiedAdmin) {
            const pData = pSnap.data() as Partial<PromotionRecord>;
            if (pData.oldPriceUzs === 73000 && pData.promoPriceUzs === 65000) {
              await updateDoc(promoRef, {
                oldPriceUzs: 75000,
                promoPriceUzs: 67000,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch {
          // Ignore if non-admin
        }
      })();

      ensureUserLocksRef.current.set(uid, task);
      try {
        await task;
      } finally {
        if (ensureUserLocksRef.current.get(uid) === task) {
          ensureUserLocksRef.current.delete(uid);
        }
      }
    },
    [language, theme]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        const providerId = firebaseUser.providerData[0]?.providerId === 'google.com' ? 'google' : 'email';
        try {
          await ensureUserDocuments(firebaseUser, providerId);
        } catch (err) {
          console.error('User document sync failed:', err);
        }
      } else {
        setUserRecord(null);
        setProfile(null);
        setOrders([]);
        setNotifications([]);
        setBonuses([]);
      }
    });
    return () => unsub();
  }, [ensureUserDocuments]);

  // Public Firestore listeners (site_settings/public, promotions, reviews)
  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, 'site_settings', 'public'),
      (snap) => {
        if (snap.exists()) {
          setSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...(snap.data() as SiteSettings) });
        }
      },
      () => {
        // Public fallback defaults remain active before first user bootstraps doc
      }
    );

    const unsubPromo = onSnapshot(
      doc(db, 'promotions', 'plus_100_robux'),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as PromotionRecord;
          const normalized =
            raw.oldPriceUzs === 73000 && raw.promoPriceUzs === 65000
              ? { ...raw, oldPriceUzs: 75000, promoPriceUzs: 67000 }
              : raw;
          setPromo100({ ...DEFAULT_PROMOTION_100, ...normalized });
        }
      },
      () => {}
    );

    const unsubReviews = onSnapshot(
      query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setReviews(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reviews')
    );

    return () => {
      unsubSettings();
      unsubPromo();
      unsubReviews();
    };
  }, []);

  // Authenticated Firestore listeners
  useEffect(() => {
    if (!authReady || !user) return;

    const unsubUser = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) setUserRecord(snap.data() as UserRecord);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
    );

    const unsubProfile = onSnapshot(
      doc(db, 'profiles', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`)
    );

    const ordersQuery = isAdmin
      ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(150))
      : query(
          collection(db, 'orders'),
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );

    const unsubOrders = onSnapshot(
      ordersQuery,
      (snap) => {
        setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubBonuses = onSnapshot(
      query(
        collection(db, 'bonuses'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      ),
      (snap) => {
        setBonuses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BonusRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bonuses')
    );

    return () => {
      unsubUser();
      unsubProfile();
      unsubOrders();
      unsubNotifs();
      unsubBonuses();
    };
  }, [authReady, user, isAdmin]);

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

    const connectWs = async () => {
      try {
        const token = await user.getIdToken();
        if (cancelled) return;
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
            };
            if (payload.type === 'presence:admin') {
              setAdminOnlineWs(Boolean(payload.online));
            } else if (payload.type === 'order:new' && isAdmin) {
              playAdminAlertSound();
              pushToast('Новый заказ!', `Поступил заказ ${payload.orderNumber || ''}`, 'info');
            } else if (payload.type === 'order:receipt' && isAdmin) {
              playAdminAlertSound();
              pushToast('Загружен чек', `Заказ ${payload.orderNumber || ''} ожидает проверки`, 'info');
            } else if (payload.type === 'order:updated') {
              pushToast('Статус заказа обновлён', `Заказ ${payload.orderNumber || ''}`, 'success');
            } else if (payload.type === 'secret_bonus:unlocked') {
              pushToast('Секретный бонус открыт!', 'Проверьте вкладку «Секретный бонус»', 'success');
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
        // Retry if token fetch fails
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
  }, [authReady, user, isAdmin, pushToast]);

  const signInWithGoogle = useCallback(
    async (rememberMe: boolean) => {
      await configureAuthPersistence(rememberMe);
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserDocuments(cred.user, 'google');
      setAuthModalOpen(false);
    },
    [ensureUserDocuments]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      await configureAuthPersistence(rememberMe);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await ensureUserDocuments(cred.user, 'email');
      setAuthModalOpen(false);
    },
    [ensureUserDocuments]
  );

  const signUpWithEmail = useCallback(
    async (username: string, email: string, password: string, rememberMe: boolean) => {
      await configureAuthPersistence(rememberMe);
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const safeName = username.trim() || 'Player';
      await updateProfile(cred.user, { displayName: safeName }).catch(() => {});
      await sendEmailVerification(cred.user).catch(() => {});
      await ensureUserDocuments(cred.user, 'email', safeName);
      setAuthModalOpen(false);
    },
    [ensureUserDocuments]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendEmailVerification = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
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
        authModalOpen,
        setAuthModalOpen,
        checkoutAmount,
        setCheckoutAmount,
        checkoutModalOpen,
        openCheckout,
        closeCheckout,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendEmailVerification,
        logout,
        toasts,
        pushToast,
        wsSocket,
        wsEventTick,
        inTelegramMiniApp,
        telegramBotUsername,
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
