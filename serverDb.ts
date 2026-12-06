import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type Language = 'ru' | 'uz' | 'en';
export type ThemeMode = 'dark' | 'light';
export type PaymentMethod = 'click' | 'payme' | 'paynet';
export type OrderStatus =
  | 'pending_payment'
  | 'receipt_sent'
  | 'under_review'
  | 'payment_confirmed'
  | 'processing'
  | 'completed'
  | 'rejected';

export interface AuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: 'user' | 'admin';
}

export interface StoredUserRecord {
  uid: string;
  email: string;
  emailVerified: boolean;
  username: string;
  authProvider: 'google' | 'email' | 'roblox' | 'telegram';
  googleSub?: string;
  robloxUserId?: string;
  robloxUsername?: string;
  telegramId?: string;
  telegramUsername?: string;
  role: 'user' | 'admin';
  rememberMe: boolean;
  passwordHash: string;
  salt: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface PublicUserRecord {
  uid: string;
  email: string;
  emailVerified: boolean;
  username: string;
  authProvider: 'google' | 'email' | 'roblox' | 'telegram';
  robloxUsername?: string;
  telegramUsername?: string;
  role: 'user' | 'admin';
  rememberMe?: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface UserProfile {
  uid: string;
  username: string;
  avatarUrl?: string;
  language: Language;
  theme: ThemeMode;
  marketingNotifications: boolean;
  robloxUsername?: string;
  robloxUserId?: string;
  promo100Claimed: boolean;
  secretBonusClaimed: boolean;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  userEmail: string;
  robloxUsername: string;
  robloxUserId: string;
  robloxDisplayName?: string;
  robloxAvatar?: string;
  robuxAmount: number;
  bonusRobux: number;
  promoBonusRobux: number;
  totalRobux: number;
  basePriceUzs: number;
  discountUzs: number;
  totalPriceUzs: number;
  promoCode?: string;
  referralRewarded?: boolean;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  receiptId?: string;
  receiptFileName?: string;
  receiptMimeType?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  method: PaymentMethod;
  amountUzs: number;
  status: 'pending' | 'submitted' | 'verified' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptRecord {
  id: string;
  receiptId: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  status: 'submitted' | 'verified' | 'rejected';
  createdAt: string;
}

export interface ChatMessageRecord {
  id: string;
  chatUserId: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  text: string;
  attachmentId?: string;
  attachmentName?: string;
  attachmentMime?: string;
  readByAdmin: boolean;
  readByUser: boolean;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: 'order' | 'chat' | 'receipt' | 'bonus' | 'secret_gift' | 'promo';
  title: string;
  body: string;
  isMarketing: boolean;
  isRead: boolean;
  linkTab?: string;
  createdAt: string;
}

export interface ReviewRecord {
  id: string;
  userId: string;
  orderId: string;
  authorUsername: string;
  authorAvatar?: string;
  rating: number;
  text: string;
  imageId?: string;
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface PromoCodeRecord {
  id: string;
  code: string;
  discountPercent: number;
  discountFixedUzs: number;
  bonusRobux: number;
  maxUses: number;
  usedCount: number;
  expiresAt?: string;
  isActive: boolean;
  creatorUid?: string;
  creatorEmail?: string;
  creatorName?: string;
  minOrderRobux?: number;
  creationFeeUzs?: number;
  paymentMethod?: PaymentMethod;
  paymentStatus?: 'free' | 'pending_payment' | 'under_review' | 'paid' | 'rejected';
  receiptId?: string;
  receiptFileName?: string;
  receiptMimeType?: string;
  creatorRewardPerUse?: number;
  creatorUsesCount?: number;
  creatorBalanceRobux?: number;
  creatorWithdrawnRobux?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromoWithdrawalRecord {
  id: string;
  userId: string;
  userEmail: string;
  promoCode: string;
  robloxUsername: string;
  robloxUserId: string;
  amountRobux: number;
  status: 'pending' | 'completed' | 'rejected';
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PromotionRecord {
  promoId: string;
  title: string;
  oldPriceUzs: number;
  promoPriceUzs: number;
  baseAmount: number;
  bonusAmount: number;
  minAmount: number;
  maxClaims: number;
  claimedCount: number;
  expiresAt?: string;
  isActive: boolean;
  updatedAt: string;
}

export interface BonusRecord {
  id: string;
  userId: string;
  type: 'promo_100' | 'secret_100' | 'promo_code' | 'manual';
  amountRobux: number;
  orderId?: string;
  description: string;
  createdAt: string;
}

export interface SiteSettings {
  registeredUsersCount: number;
  completedOrdersCount: number;
  minRobuxLimit: number;
  maxRobuxLimit: number;
  pricePer80: number;
  rateLow: number;
  rateHigh: number;
  secretTargetUsers: number;
  secretTargetOrders: number;
  secretBonusRobux: number;
  secretBonusUnlocked: boolean;
  adminOnline: boolean;
  demoMode: boolean;
  supportTelegram: string;
  updatedAt: string;
}

export interface AdminLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface StarPayDatabase {
  users: Record<string, StoredUserRecord>;
  profiles: Record<string, UserProfile>;
  siteSettings: SiteSettings;
  promo100: PromotionRecord;
  orders: OrderRecord[];
  payments: PaymentRecord[];
  receipts: ReceiptRecord[];
  messages: ChatMessageRecord[];
  promoCodes: Record<string, PromoCodeRecord>;
  promoWithdrawals: PromoWithdrawalRecord[];
  notifications: NotificationRecord[];
  bonuses: BonusRecord[];
  reviews: ReviewRecord[];
  adminLogs: AdminLogRecord[];
}

export const ADMIN_EMAILS = new Set(['sayidolimxon.sultanov@gmail.com']);

const DEFAULT_AVATAR = '/src/assets/images/avatar_gamer_uz_1796357150432.jpg';
const DEFAULT_PROMO_EXPIRES_AT = '2027-01-04T23:59:59+05:00';
const PROMO_CREATION_FEE_UZS = 5000;
const PROMO_CREATOR_REWARD_ROBUX = 10;
const PROMO_WITHDRAW_MIN_USES = 3;

const ORDER_STATUS_RU: Record<OrderStatus, string> = {
  pending_payment: 'Ожидает оплаты',
  receipt_sent: 'Чек отправлен',
  under_review: 'На проверке',
  payment_confirmed: 'Оплата подтверждена',
  processing: 'Заказ выполняется',
  completed: 'Заказ выполнен',
  rejected: 'Отклонён',
};

function defaultSiteSettings(): SiteSettings {
  return {
    registeredUsersCount: 0,
    completedOrdersCount: 0,
    minRobuxLimit: 40,
    maxRobuxLimit: 100000,
    pricePer80: 15000,
    rateLow: 200,
    rateHigh: 175,
    secretTargetUsers: 100,
    secretTargetOrders: 100,
    secretBonusRobux: 100,
    secretBonusUnlocked: false,
    adminOnline: false,
    demoMode: false,
    supportTelegram: '@robuxuz_support',
    updatedAt: new Date().toISOString(),
  };
}

function defaultPromo100(): PromotionRecord {
  return {
    promoId: 'plus_100_robux',
    title: '400 + 100 Robux',
    oldPriceUzs: 75000,
    promoPriceUzs: 67000,
    baseAmount: 400,
    bonusAmount: 100,
    minAmount: 400,
    maxClaims: 100,
    claimedCount: 0,
    expiresAt: DEFAULT_PROMO_EXPIRES_AT,
    isActive: true,
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyDb(): StarPayDatabase {
  return {
    users: {},
    profiles: {},
    siteSettings: defaultSiteSettings(),
    promo100: defaultPromo100(),
    orders: [],
    payments: [],
    receipts: [],
    messages: [],
    promoCodes: {},
    promoWithdrawals: [],
    notifications: [],
    bonuses: [],
    reviews: [],
    adminLogs: [],
  };
}

export function hashUserPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function verifyPasswordScrypt(password: string, salt: string, storedHash: string): boolean {
  const computed = hashUserPassword(password, salt);
  if (computed.length !== storedHash.length) return false;
  return crypto.timingSafeEqual(Buffer.from(computed, 'utf8'), Buffer.from(storedHash, 'utf8'));
}

export function sanitizeUser(user: StoredUserRecord): PublicUserRecord {
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    username: user.username,
    authProvider: user.authProvider,
    ...(user.robloxUsername ? { robloxUsername: user.robloxUsername } : {}),
    ...(user.telegramUsername ? { telegramUsername: user.telegramUsername } : {}),
    role: user.role,
    rememberMe: user.rememberMe,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function toAuthUser(user: StoredUserRecord): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.username,
    role: user.role,
  };
}

function getReferralDiscountPercentForMinRobux(minOrderRobux: number): number {
  const safeMin = Math.max(40, Math.floor(minOrderRobux || 40));
  if (safeMin >= 1500) return 12;
  if (safeMin >= 800) return 10;
  if (safeMin >= 400) return 7;
  if (safeMin >= 160) return 5;
  return 3;
}

function isPromotion100Active(promo: PromotionRecord, nowMs = Date.now()): boolean {
  if (!promo.isActive) return false;
  const raw = promo.expiresAt || DEFAULT_PROMO_EXPIRES_AT;
  const parsed = new Date(raw).getTime();
  const expiryMs = Number.isFinite(parsed) ? parsed : new Date(DEFAULT_PROMO_EXPIRES_AT).getTime();
  return nowMs <= expiryMs;
}

function calculateBasePriceUzs(amount: number, settings: SiteSettings): number {
  const safeAmount = Math.max(0, Math.floor(amount));
  const q = Math.floor(safeAmount / 80);
  const r = safeAmount % 80;
  return (
    q * settings.pricePer80 +
    Math.min(r, 40) * settings.rateLow +
    Math.max(r - 40, 0) * settings.rateHigh
  );
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
}

export function createServerDb(privateDataDir: string) {
  fs.mkdirSync(privateDataDir, { recursive: true });
  const dbFile = path.resolve(privateDataDir, 'starpay_db.json');

  let state: StarPayDatabase = loadDb();

  function loadDb(): StarPayDatabase {
    const empty = createEmptyDb();
    if (!fs.existsSync(dbFile)) {
      return empty;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(dbFile, 'utf8')) as Partial<StarPayDatabase>;
      const promo100: PromotionRecord = {
        ...defaultPromo100(),
        ...(parsed.promo100 || {}),
      };
      if (promo100.oldPriceUzs === 73000 && promo100.promoPriceUzs === 65000) {
        promo100.oldPriceUzs = 75000;
        promo100.promoPriceUzs = 67000;
      }
      return {
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
        siteSettings: {
          ...defaultSiteSettings(),
          ...(parsed.siteSettings || {}),
        },
        promo100,
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        promoCodes:
          parsed.promoCodes && typeof parsed.promoCodes === 'object' ? parsed.promoCodes : {},
        promoWithdrawals: Array.isArray(parsed.promoWithdrawals) ? parsed.promoWithdrawals : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        bonuses: Array.isArray(parsed.bonuses) ? parsed.bonuses : [],
        reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
        adminLogs: Array.isArray(parsed.adminLogs) ? parsed.adminLogs : [],
      };
    } catch {
      return empty;
    }
  }

  function saveDb() {
    const tmpFile = `${dbFile}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2));
    fs.renameSync(tmpFile, dbFile);
  }

  function addLog(admin: AuthUser, action: string, targetType: string, targetId: string, details: string) {
    state.adminLogs.unshift({
      id: genId('log'),
      adminUid: admin.uid,
      adminEmail: admin.email,
      action,
      targetType,
      targetId,
      details: details.slice(0, 500),
      createdAt: new Date().toISOString(),
    });
    if (state.adminLogs.length > 300) {
      state.adminLogs.length = 300;
    }
  }

  function pushNotification(input: Omit<NotificationRecord, 'id' | 'createdAt'>) {
    state.notifications.unshift({
      ...input,
      id: genId('notif'),
      createdAt: new Date().toISOString(),
    });
    if (state.notifications.length > 2000) {
      state.notifications.length = 2000;
    }
  }

  function findUserByEmail(email: string): StoredUserRecord | undefined {
    const lower = email.trim().toLowerCase();
    return Object.values(state.users).find((u) => u.email.toLowerCase() === lower);
  }

  function isReservedAdminEmail(email: string): boolean {
    return ADMIN_EMAILS.has(email.trim().toLowerCase());
  }

  // Ensure initial file exists on startup
  if (!fs.existsSync(dbFile)) {
    saveDb();
  }

  return {
    getUserByUid(uid: string): StoredUserRecord | undefined {
      return state.users[uid];
    },

    registerUser(input: {
      username: string;
      email: string;
      password: string;
      rememberMe: boolean;
      language?: Language;
      theme?: ThemeMode;
    }): { user: StoredUserRecord; profile: UserProfile } {
      const email = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        throw new Error('Введите корректный Email.');
      }

      const existing = findUserByEmail(email);
      if (existing) {
        throw new Error('Пользователь с таким Email уже зарегистрирован.');
      }

      const isAdminEmail = isReservedAdminEmail(email);
      const minPassLen = isAdminEmail ? 8 : 6;
      if (!input.password || input.password.length < minPassLen || input.password.length > 128) {
        throw new Error(
          isAdminEmail
            ? 'Пароль для администраторского Email должен быть не менее 8 символов.'
            : 'Пароль должен содержать от 6 до 128 символов.'
        );
      }

      const rawName = (input.username || email.split('@')[0] || 'Player')
        .replace(/[^a-zA-Z0-9_\-а-яА-ЯёЁ\s]/g, '')
        .trim()
        .slice(0, 32);
      const username = rawName.length >= 2 ? rawName : 'Player';

      const uid = genId('u');
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashUserPassword(input.password, salt);
      const now = new Date().toISOString();

      const storedUser: StoredUserRecord = {
        uid,
        email,
        emailVerified: true,
        username,
        authProvider: 'email',
        role: isAdminEmail ? 'admin' : 'user',
        rememberMe: Boolean(input.rememberMe),
        passwordHash,
        salt,
        createdAt: now,
        lastLoginAt: now,
      };

      const lang: Language =
        input.language === 'uz' || input.language === 'en' ? input.language : 'ru';
      const thm: ThemeMode = input.theme === 'light' ? 'light' : 'dark';

      const profile: UserProfile = {
        uid,
        username,
        avatarUrl: DEFAULT_AVATAR,
        language: lang,
        theme: thm,
        marketingNotifications: true,
        promo100Claimed: false,
        secretBonusClaimed: false,
        updatedAt: now,
      };

      state.users[uid] = storedUser;
      state.profiles[uid] = profile;

      const totalRegistered = Object.keys(state.users).length;
      state.siteSettings.registeredUsersCount = Math.max(
        state.siteSettings.registeredUsersCount + 1,
        totalRegistered
      );
      if (
        state.siteSettings.registeredUsersCount >= (state.siteSettings.secretTargetUsers || 100) &&
        state.siteSettings.completedOrdersCount >= (state.siteSettings.secretTargetOrders || 100)
      ) {
        state.siteSettings.secretBonusUnlocked = true;
      }
      state.siteSettings.updatedAt = now;

      saveDb();
      return { user: storedUser, profile };
    },

    loginUser(input: {
      email: string;
      password: string;
      rememberMe: boolean;
    }): { user: StoredUserRecord; profile: UserProfile } {
      const email = input.email.trim().toLowerCase();
      const user = findUserByEmail(email);
      if (!user) {
        throw new Error('Неверный Email или пароль.');
      }
      if (!user.salt || !user.passwordHash) {
        throw new Error('Этот аккаунт использует быстрый вход (Google / Roblox / Telegram). Войдите через соответствующую кнопку.');
      }
      if (!verifyPasswordScrypt(input.password, user.salt, user.passwordHash)) {
        throw new Error('Неверный Email или пароль.');
      }

      const now = new Date().toISOString();
      user.lastLoginAt = now;
      user.rememberMe = Boolean(input.rememberMe);
      user.emailVerified = true;
      if (isReservedAdminEmail(user.email)) {
        user.role = 'admin';
      }

      if (!state.profiles[user.uid]) {
        state.profiles[user.uid] = {
          uid: user.uid,
          username: user.username,
          avatarUrl: DEFAULT_AVATAR,
          language: 'ru',
          theme: 'dark',
          marketingNotifications: true,
          promo100Claimed: false,
          secretBonusClaimed: false,
          updatedAt: now,
        };
      }

      saveDb();
      return { user, profile: state.profiles[user.uid] };
    },

    registerWithRobloxPassword(input: {
      robloxUsername: string;
      robloxUserId: string;
      robloxDisplayName?: string;
      robloxAvatar?: string;
      password: string;
      rememberMe: boolean;
      language?: Language;
      theme?: ThemeMode;
    }): { user: StoredUserRecord; profile: UserProfile } {
      const robloxUsername = String(input.robloxUsername || '').trim();
      const robloxUserId = String(input.robloxUserId || '').trim();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(robloxUsername) || !/^\d{1,24}$/.test(robloxUserId)) {
        throw new Error('Сначала проверьте корректный аккаунт Roblox.');
      }
      if (!input.password || input.password.length < 6 || input.password.length > 128) {
        throw new Error('Пароль должен содержать от 6 до 128 символов.');
      }

      const existing = Object.values(state.users).find(
        (u) =>
          u.robloxUserId === robloxUserId ||
          u.robloxUsername?.toLowerCase() === robloxUsername.toLowerCase()
      );
      if (existing) {
        throw new Error('Этот аккаунт Roblox уже зарегистрирован. Переключитесь на «Войти».');
      }

      const uid = genId('u');
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashUserPassword(input.password, salt);
      const now = new Date().toISOString();
      const displayName = String(input.robloxDisplayName || robloxUsername).trim().slice(0, 32) || robloxUsername;
      const email = `roblox_${robloxUserId}@roblox.starpay.local`;

      const storedUser: StoredUserRecord = {
        uid,
        email,
        emailVerified: true,
        username: displayName,
        authProvider: 'roblox',
        robloxUserId,
        robloxUsername,
        role: 'user',
        rememberMe: Boolean(input.rememberMe),
        passwordHash,
        salt,
        createdAt: now,
        lastLoginAt: now,
      };

      const lang: Language =
        input.language === 'uz' || input.language === 'en' ? input.language : 'ru';
      const thm: ThemeMode = input.theme === 'light' ? 'light' : 'dark';

      const profile: UserProfile = {
        uid,
        username: displayName,
        avatarUrl: String(input.robloxAvatar || '').trim() || DEFAULT_AVATAR,
        robloxUsername,
        robloxUserId,
        language: lang,
        theme: thm,
        marketingNotifications: true,
        promo100Claimed: false,
        secretBonusClaimed: false,
        updatedAt: now,
      };

      state.users[uid] = storedUser;
      state.profiles[uid] = profile;

      const totalRegistered = Object.keys(state.users).length;
      state.siteSettings.registeredUsersCount = Math.max(
        state.siteSettings.registeredUsersCount + 1,
        totalRegistered
      );
      if (
        state.siteSettings.registeredUsersCount >= (state.siteSettings.secretTargetUsers || 100) &&
        state.siteSettings.completedOrdersCount >= (state.siteSettings.secretTargetOrders || 100)
      ) {
        state.siteSettings.secretBonusUnlocked = true;
      }
      state.siteSettings.updatedAt = now;

      saveDb();
      return { user: storedUser, profile };
    },

    loginWithRobloxPassword(input: {
      robloxUsername: string;
      robloxUserId?: string;
      robloxAvatar?: string;
      password: string;
      rememberMe: boolean;
    }): { user: StoredUserRecord; profile: UserProfile } {
      const cleanName = String(input.robloxUsername || '').trim().replace(/^@/, '').toLowerCase();
      const cleanId = String(input.robloxUserId || '').trim();
      if (!cleanName && !cleanId) {
        throw new Error('Введите ник Roblox.');
      }

      const user = Object.values(state.users).find(
        (u) =>
          (cleanId && u.robloxUserId === cleanId) ||
          (cleanName && u.robloxUsername?.toLowerCase() === cleanName)
      );
      if (!user) {
        throw new Error('Аккаунт с таким ником Roblox ещё не зарегистрирован.');
      }
      if (!user.salt || !user.passwordHash) {
        throw new Error('Этот аккаунт привязан через официальный Roblox OAuth. Нажмите «Войти через Roblox OAuth».');
      }
      if (!verifyPasswordScrypt(input.password, user.salt, user.passwordHash)) {
        throw new Error('Неверный пароль для этого аккаунта Roblox.');
      }

      const now = new Date().toISOString();
      user.lastLoginAt = now;
      user.rememberMe = Boolean(input.rememberMe);
      if (!state.profiles[user.uid]) {
        state.profiles[user.uid] = {
          uid: user.uid,
          username: user.username,
          avatarUrl: String(input.robloxAvatar || '').trim() || DEFAULT_AVATAR,
          robloxUsername: user.robloxUsername,
          robloxUserId: user.robloxUserId,
          language: 'ru',
          theme: 'dark',
          marketingNotifications: true,
          promo100Claimed: false,
          secretBonusClaimed: false,
          updatedAt: now,
        };
      } else if (input.robloxAvatar && state.profiles[user.uid].avatarUrl === DEFAULT_AVATAR) {
        state.profiles[user.uid].avatarUrl = input.robloxAvatar;
        state.profiles[user.uid].updatedAt = now;
      }

      saveDb();
      return { user, profile: state.profiles[user.uid] };
    },

    upsertGoogleUser(input: {
      sub: string;
      email: string;
      emailVerified: boolean;
      name?: string;
      picture?: string;
      rememberMe?: boolean;
    }): { user: StoredUserRecord; profile: UserProfile; isNew: boolean } {
      const sub = String(input.sub || '').trim();
      const email = String(input.email || '').trim().toLowerCase();
      if (!sub || !email) {
        throw new Error('Google не вернул обязательные данные аккаунта.');
      }

      const now = new Date().toISOString();
      let user = Object.values(state.users).find((u) => u.googleSub === sub);
      if (!user && input.emailVerified) {
        user = findUserByEmail(email);
      }

      if (user) {
        user.googleSub = sub;
        user.emailVerified = Boolean(user.emailVerified || input.emailVerified);
        user.lastLoginAt = now;
        user.rememberMe = input.rememberMe !== false;
        if (user.emailVerified && isReservedAdminEmail(user.email)) {
          user.role = 'admin';
        }
        if (!state.profiles[user.uid]) {
          state.profiles[user.uid] = {
            uid: user.uid,
            username: user.username,
            avatarUrl: input.picture || DEFAULT_AVATAR,
            language: 'ru',
            theme: 'dark',
            marketingNotifications: true,
            promo100Claimed: false,
            secretBonusClaimed: false,
            updatedAt: now,
          };
        } else if (input.picture && state.profiles[user.uid].avatarUrl === DEFAULT_AVATAR) {
          state.profiles[user.uid].avatarUrl = input.picture;
          state.profiles[user.uid].updatedAt = now;
        }
        saveDb();
        return { user, profile: state.profiles[user.uid], isNew: false };
      }

      const rawName = String(input.name || email.split('@')[0] || 'Player')
        .replace(/[^a-zA-Z0-9_\-а-яА-ЯёЁ\s]/g, '')
        .trim()
        .slice(0, 32);
      const username = rawName.length >= 2 ? rawName : 'Player';
      const uid = genId('u');

      const storedUser: StoredUserRecord = {
        uid,
        email,
        emailVerified: Boolean(input.emailVerified),
        username,
        authProvider: 'google',
        googleSub: sub,
        role: input.emailVerified && isReservedAdminEmail(email) ? 'admin' : 'user',
        rememberMe: input.rememberMe !== false,
        passwordHash: '',
        salt: '',
        createdAt: now,
        lastLoginAt: now,
      };

      const profile: UserProfile = {
        uid,
        username,
        avatarUrl: input.picture || DEFAULT_AVATAR,
        language: 'ru',
        theme: 'dark',
        marketingNotifications: true,
        promo100Claimed: false,
        secretBonusClaimed: false,
        updatedAt: now,
      };

      state.users[uid] = storedUser;
      state.profiles[uid] = profile;

      const totalRegistered = Object.keys(state.users).length;
      state.siteSettings.registeredUsersCount = Math.max(
        state.siteSettings.registeredUsersCount + 1,
        totalRegistered
      );
      if (
        state.siteSettings.registeredUsersCount >= (state.siteSettings.secretTargetUsers || 100) &&
        state.siteSettings.completedOrdersCount >= (state.siteSettings.secretTargetOrders || 100)
      ) {
        state.siteSettings.secretBonusUnlocked = true;
      }
      state.siteSettings.updatedAt = now;

      saveDb();
      return { user: storedUser, profile, isNew: true };
    },

    upsertRobloxOAuthUser(input: {
      sub: string;
      preferredUsername: string;
      name?: string;
      picture?: string;
      rememberMe?: boolean;
    }): { user: StoredUserRecord; profile: UserProfile; isNew: boolean } {
      const robloxUserId = String(input.sub || '').trim();
      const robloxUsername = String(input.preferredUsername || input.name || '').trim();
      if (!robloxUserId || !robloxUsername) {
        throw new Error('Roblox не вернул данные профиля.');
      }

      const now = new Date().toISOString();
      const existing = Object.values(state.users).find(
        (u) =>
          u.robloxUserId === robloxUserId ||
          u.robloxUsername?.toLowerCase() === robloxUsername.toLowerCase()
      );

      if (existing) {
        existing.robloxUserId = robloxUserId;
        existing.robloxUsername = robloxUsername;
        existing.lastLoginAt = now;
        existing.rememberMe = input.rememberMe !== false;
        if (!state.profiles[existing.uid]) {
          state.profiles[existing.uid] = {
            uid: existing.uid,
            username: existing.username,
            avatarUrl: input.picture || DEFAULT_AVATAR,
            robloxUsername,
            robloxUserId,
            language: 'ru',
            theme: 'dark',
            marketingNotifications: true,
            promo100Claimed: false,
            secretBonusClaimed: false,
            updatedAt: now,
          };
        } else {
          state.profiles[existing.uid].robloxUsername = robloxUsername;
          state.profiles[existing.uid].robloxUserId = robloxUserId;
          if (input.picture && state.profiles[existing.uid].avatarUrl === DEFAULT_AVATAR) {
            state.profiles[existing.uid].avatarUrl = input.picture;
          }
          state.profiles[existing.uid].updatedAt = now;
        }
        saveDb();
        return { user: existing, profile: state.profiles[existing.uid], isNew: false };
      }

      const uid = genId('u');
      const displayName = String(input.name || robloxUsername).trim().slice(0, 32) || robloxUsername;
      const storedUser: StoredUserRecord = {
        uid,
        email: `roblox_${robloxUserId}@roblox.starpay.local`,
        emailVerified: true,
        username: displayName,
        authProvider: 'roblox',
        robloxUserId,
        robloxUsername,
        role: 'user',
        rememberMe: input.rememberMe !== false,
        passwordHash: '',
        salt: '',
        createdAt: now,
        lastLoginAt: now,
      };

      const profile: UserProfile = {
        uid,
        username: displayName,
        avatarUrl: input.picture || DEFAULT_AVATAR,
        robloxUsername,
        robloxUserId,
        language: 'ru',
        theme: 'dark',
        marketingNotifications: true,
        promo100Claimed: false,
        secretBonusClaimed: false,
        updatedAt: now,
      };

      state.users[uid] = storedUser;
      state.profiles[uid] = profile;

      const totalRegistered = Object.keys(state.users).length;
      state.siteSettings.registeredUsersCount = Math.max(
        state.siteSettings.registeredUsersCount + 1,
        totalRegistered
      );
      if (
        state.siteSettings.registeredUsersCount >= (state.siteSettings.secretTargetUsers || 100) &&
        state.siteSettings.completedOrdersCount >= (state.siteSettings.secretTargetOrders || 100)
      ) {
        state.siteSettings.secretBonusUnlocked = true;
      }
      state.siteSettings.updatedAt = now;

      saveDb();
      return { user: storedUser, profile, isNew: true };
    },

    upsertTelegramUser(input: {
      telegramId: string;
      username?: string;
      firstName?: string;
      lastName?: string;
      photoUrl?: string;
      rememberMe?: boolean;
    }): { user: StoredUserRecord; profile: UserProfile; isNew: boolean } {
      const telegramId = String(input.telegramId || '').trim();
      if (!/^\d{1,24}$/.test(telegramId)) {
        throw new Error('Некорректный Telegram ID.');
      }

      const now = new Date().toISOString();
      const tgUsername = String(input.username || '').trim().replace(/^@/, '');
      const fullName = [input.firstName, input.lastName].filter(Boolean).join(' ').trim();
      const displayName = (fullName || (tgUsername ? `@${tgUsername}` : `TG_${telegramId}`)).slice(0, 32);

      const existing = Object.values(state.users).find((u) => u.telegramId === telegramId);
      if (existing) {
        if (tgUsername) existing.telegramUsername = tgUsername;
        existing.lastLoginAt = now;
        existing.rememberMe = input.rememberMe !== false;
        if (!state.profiles[existing.uid]) {
          state.profiles[existing.uid] = {
            uid: existing.uid,
            username: existing.username,
            avatarUrl: input.photoUrl || DEFAULT_AVATAR,
            language: 'ru',
            theme: 'dark',
            marketingNotifications: true,
            promo100Claimed: false,
            secretBonusClaimed: false,
            updatedAt: now,
          };
        } else if (input.photoUrl && state.profiles[existing.uid].avatarUrl === DEFAULT_AVATAR) {
          state.profiles[existing.uid].avatarUrl = input.photoUrl;
          state.profiles[existing.uid].updatedAt = now;
        }
        saveDb();
        return { user: existing, profile: state.profiles[existing.uid], isNew: false };
      }

      const uid = genId('u');
      const storedUser: StoredUserRecord = {
        uid,
        email: `tg_${telegramId}@telegram.starpay.local`,
        emailVerified: true,
        username: displayName,
        authProvider: 'telegram',
        telegramId,
        ...(tgUsername ? { telegramUsername: tgUsername } : {}),
        role: 'user',
        rememberMe: input.rememberMe !== false,
        passwordHash: '',
        salt: '',
        createdAt: now,
        lastLoginAt: now,
      };

      const profile: UserProfile = {
        uid,
        username: displayName,
        avatarUrl: input.photoUrl || DEFAULT_AVATAR,
        language: 'ru',
        theme: 'dark',
        marketingNotifications: true,
        promo100Claimed: false,
        secretBonusClaimed: false,
        updatedAt: now,
      };

      state.users[uid] = storedUser;
      state.profiles[uid] = profile;

      const totalRegistered = Object.keys(state.users).length;
      state.siteSettings.registeredUsersCount = Math.max(
        state.siteSettings.registeredUsersCount + 1,
        totalRegistered
      );
      if (
        state.siteSettings.registeredUsersCount >= (state.siteSettings.secretTargetUsers || 100) &&
        state.siteSettings.completedOrdersCount >= (state.siteSettings.secretTargetOrders || 100)
      ) {
        state.siteSettings.secretBonusUnlocked = true;
      }
      state.siteSettings.updatedAt = now;

      saveDb();
      return { user: storedUser, profile, isNew: true };
    },

    getPublicBootstrap(supportTelegramOverride?: string) {
      const siteSettings = {
        ...state.siteSettings,
        ...(supportTelegramOverride ? { supportTelegram: supportTelegramOverride } : {}),
      };
      return {
        siteSettings,
        promo100: state.promo100,
        reviews: state.reviews.slice(0, 40),
      };
    },

    getUserBootstrap(uid: string, isAdmin: boolean) {
      const user = state.users[uid];
      if (!user) return null;
      const profile = state.profiles[uid] || {
        uid,
        username: user.username,
        avatarUrl: DEFAULT_AVATAR,
        language: 'ru' as Language,
        theme: 'dark' as ThemeMode,
        marketingNotifications: true,
        promo100Claimed: false,
        secretBonusClaimed: false,
        updatedAt: new Date().toISOString(),
      };

      const orders = isAdmin
        ? state.orders.slice(0, 150)
        : state.orders.filter((o) => o.userId === uid).slice(0, 50);

      const notifications = state.notifications
        .filter((n) => n.userId === uid)
        .slice(0, 50);

      const bonuses = state.bonuses
        .filter((b) => b.userId === uid)
        .slice(0, 30);

      return {
        userRecord: sanitizeUser(user),
        profile,
        orders,
        notifications,
        bonuses,
      };
    },

    updateProfile(
      uid: string,
      patch: {
        username?: string;
        language?: Language;
        theme?: ThemeMode;
        marketingNotifications?: boolean;
      }
    ): UserProfile {
      const profile = state.profiles[uid];
      const user = state.users[uid];
      if (!profile || !user) {
        throw new Error('Профиль пользователя не найден.');
      }

      const now = new Date().toISOString();
      if (typeof patch.username === 'string') {
        const clean = patch.username.trim().slice(0, 40);
        if (clean.length < 2) {
          throw new Error('Имя пользователя должно содержать минимум 2 символа.');
        }
        profile.username = clean;
        user.username = clean;
      }
      if (patch.language === 'ru' || patch.language === 'uz' || patch.language === 'en') {
        profile.language = patch.language;
      }
      if (patch.theme === 'dark' || patch.theme === 'light') {
        profile.theme = patch.theme;
      }
      if (typeof patch.marketingNotifications === 'boolean') {
        profile.marketingNotifications = patch.marketingNotifications;
      }
      profile.updatedAt = now;
      saveDb();
      return profile;
    },

    checkPromoCode(rawCode: string, requesterUid: string): PromoCodeRecord {
      const code = rawCode.trim().toUpperCase();
      if (!code) throw new Error('Введите промокод.');
      const promo = state.promoCodes[code];
      if (!promo) {
        throw new Error('Промокод не найден.');
      }
      if (!promo.isActive) {
        if (promo.paymentStatus === 'pending_payment' || promo.paymentStatus === 'under_review') {
          throw new Error('Этот промокод ожидает подтверждения оплаты (5 000 сум) администратором.');
        }
        throw new Error('Промокод отключён администратором.');
      }
      if (promo.usedCount >= promo.maxUses) {
        throw new Error('Лимит использований промокода исчерпан.');
      }
      if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
        throw new Error('Срок действия промокода истёк.');
      }
      if (promo.creatorUid && promo.creatorUid === requesterUid) {
        throw new Error('Нельзя использовать собственный реферальный промокод.');
      }
      return promo;
    },

    createOrder(
      uid: string,
      input: {
        amount: number;
        robloxUsername: string;
        robloxUserId: string;
        robloxDisplayName?: string;
        robloxAvatar?: string;
        paymentMethod: PaymentMethod;
        promoCode?: string;
      }
    ): { order: OrderRecord; paymentId: string; unlockedSecret: boolean } {
      const user = state.users[uid];
      const profile = state.profiles[uid];
      if (!user || !profile) {
        throw new Error('Пользователь не найден.');
      }

      const robloxUsername = String(input.robloxUsername || '').trim();
      const robloxUserId = String(input.robloxUserId || '').trim();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(robloxUsername) || !/^\d{1,24}$/.test(robloxUserId)) {
        throw new Error('Сначала подтвердите корректный аккаунт Roblox.');
      }

      const paymentMethod: PaymentMethod =
        input.paymentMethod === 'click' || input.paymentMethod === 'payme'
          ? input.paymentMethod
          : 'paynet';

      const settings = state.siteSettings;
      const min = settings.minRobuxLimit || 40;
      const max = settings.maxRobuxLimit || 100000;
      const safeAmount = Math.max(min, Math.min(max, Math.floor(Number(input.amount) || min)));

      const basePriceUzs = calculateBasePriceUzs(safeAmount, settings);
      const promoEligible =
        isPromotion100Active(state.promo100) && safeAmount >= state.promo100.minAmount;

      let priceAfterCampaign = basePriceUzs;
      let bonusRobux = 0;
      if (promoEligible) {
        bonusRobux = state.promo100.bonusAmount;
        if (safeAmount === state.promo100.baseAmount) {
          priceAfterCampaign = state.promo100.promoPriceUzs;
        }
      }

      let promoCodeDiscountUzs = 0;
      let promoCodeBonusRobux = 0;
      let appliedCode = '';
      const rawPromo = String(input.promoCode || '').trim().toUpperCase();
      if (rawPromo) {
        const promo = state.promoCodes[rawPromo];
        const notExpired = !promo?.expiresAt || new Date(promo.expiresAt).getTime() > Date.now();
        const notOwn = !promo?.creatorUid || promo.creatorUid !== uid;
        const meetsMinOrder = !promo?.minOrderRobux || safeAmount >= promo.minOrderRobux;
        if (promo && promo.isActive && promo.usedCount < promo.maxUses && notExpired && notOwn && meetsMinOrder) {
          if (promo.discountPercent > 0) {
            promoCodeDiscountUzs += Math.round((priceAfterCampaign * promo.discountPercent) / 100);
          }
          if (promo.discountFixedUzs > 0) {
            promoCodeDiscountUzs += promo.discountFixedUzs;
          }
          promoCodeDiscountUzs = Math.min(promoCodeDiscountUzs, priceAfterCampaign);
          promoCodeBonusRobux = promo.bonusRobux || 0;
          appliedCode = promo.code;
          promo.usedCount += 1;
          promo.updatedAt = new Date().toISOString();
        }
      }

      const finalPriceUzs = Math.max(0, priceAfterCampaign - promoCodeDiscountUzs);
      const totalRobux = safeAmount + bonusRobux + promoCodeBonusRobux;
      const now = new Date().toISOString();
      const orderId = genId('ord');
      const paymentId = genId('pay');
      const orderNumber = `RX-${Math.floor(100000 + Math.random() * 900000)}`;

      const order: OrderRecord = {
        id: orderId,
        orderNumber,
        userId: uid,
        userEmail: user.email,
        robloxUsername,
        robloxUserId,
        robloxDisplayName: String(input.robloxDisplayName || robloxUsername).slice(0, 64),
        robloxAvatar: String(input.robloxAvatar || '').slice(0, 512),
        robuxAmount: safeAmount,
        bonusRobux,
        promoBonusRobux: promoCodeBonusRobux,
        totalRobux,
        basePriceUzs,
        discountUzs: Math.max(0, basePriceUzs - finalPriceUzs),
        totalPriceUzs: finalPriceUzs,
        promoCode: appliedCode,
        paymentMethod,
        status: 'pending_payment',
        createdAt: now,
        updatedAt: now,
      };

      state.orders.unshift(order);
      state.payments.unshift({
        id: paymentId,
        orderId,
        orderNumber,
        userId: uid,
        method: paymentMethod,
        amountUzs: finalPriceUzs,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });

      profile.robloxUsername = robloxUsername;
      profile.robloxUserId = robloxUserId;
      profile.updatedAt = now;

      if (promoEligible) {
        state.promo100.claimedCount = (state.promo100.claimedCount || 0) + 1;
        state.promo100.updatedAt = now;
        state.bonuses.unshift({
          id: genId('bon'),
          userId: uid,
          type: 'promo_100',
          amountRobux: bonusRobux,
          orderId,
          description: `Акция +${bonusRobux} Robux к заказу ${orderNumber}`,
          createdAt: now,
        });
      }

      if (appliedCode && promoCodeBonusRobux > 0) {
        state.bonuses.unshift({
          id: genId('bon'),
          userId: uid,
          type: 'promo_code',
          amountRobux: promoCodeBonusRobux,
          orderId,
          description: `Промокод ${appliedCode} (${orderNumber})`,
          createdAt: now,
        });
      }

      pushNotification({
        userId: uid,
        type: 'order',
        title: `Заказ ${orderNumber} создан`,
        body: `Ожидает оплаты ${new Intl.NumberFormat('ru-RU').format(finalPriceUzs)} сум (${totalRobux} R$).`,
        isMarketing: false,
        isRead: false,
        linkTab: 'orders',
      });

      saveDb();
      return { order, paymentId, unlockedSecret: false };
    },

    attachOrderReceipt(
      uid: string,
      orderId: string,
      receipt: { fileId: string; fileName: string; mimeType: string; fileSize: number }
    ): OrderRecord {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) {
        throw new Error('Заказ не найден.');
      }
      if (order.userId !== uid) {
        throw new Error('Нет доступа к этому заказу.');
      }
      const now = new Date().toISOString();

      state.receipts.unshift({
        id: receipt.fileId,
        receiptId: receipt.fileId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId: uid,
        fileName: receipt.fileName,
        mimeType: receipt.mimeType,
        fileSize: receipt.fileSize,
        status: 'submitted',
        createdAt: now,
      });

      order.status = 'receipt_sent';
      order.receiptId = receipt.fileId;
      order.receiptFileName = receipt.fileName;
      order.receiptMimeType = receipt.mimeType;
      order.updatedAt = now;

      const pay = state.payments.find((p) => p.orderId === order.id);
      if (pay) {
        pay.status = 'submitted';
        pay.updatedAt = now;
      }

      pushNotification({
        userId: uid,
        type: 'receipt',
        title: `Чек по заказу ${order.orderNumber} отправлен`,
        body: 'Администратор проверит чек в ближайшее время. Сама загрузка не подтверждает оплату.',
        isMarketing: false,
        isRead: false,
        linkTab: 'orders',
      });

      saveDb();
      return order;
    },

    getMyPromosAndWithdrawals(uid: string) {
      const promoCodes = Object.values(state.promoCodes)
        .filter((p) => p.creatorUid === uid)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const promoWithdrawals = state.promoWithdrawals
        .filter((w) => w.userId === uid)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return { promoCodes, promoWithdrawals };
    },

    createPaidPromoCode(
      uid: string,
      input: { code: string; minOrderRobux: number; paymentMethod: PaymentMethod }
    ): PromoCodeRecord {
      const user = state.users[uid];
      const profile = state.profiles[uid];
      if (!user || !profile) {
        throw new Error('Пользователь не найден.');
      }

      const clean = String(input.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_\-]/g, '');
      if (clean.length < 3 || clean.length > 24) {
        throw new Error('Код должен содержать от 3 до 24 символов (латиница, цифры, _ или -).');
      }
      if (state.promoCodes[clean]) {
        throw new Error(`Промокод ${clean} уже занят. Выберите другое название.`);
      }

      const safeMinRobux = Math.max(40, Math.min(1_000_000, Math.floor(Number(input.minOrderRobux) || 40)));
      const discountPct = getReferralDiscountPercentForMinRobux(safeMinRobux);
      const paymentMethod: PaymentMethod =
        input.paymentMethod === 'click' || input.paymentMethod === 'payme'
          ? input.paymentMethod
          : 'paynet';
      const now = new Date().toISOString();

      const record: PromoCodeRecord = {
        id: clean,
        code: clean,
        discountPercent: discountPct,
        discountFixedUzs: 0,
        bonusRobux: 0,
        maxUses: 1000,
        usedCount: 0,
        isActive: false,
        creatorUid: uid,
        creatorEmail: user.email,
        creatorName: (profile.username || user.username || 'Player').slice(0, 64),
        minOrderRobux: safeMinRobux,
        creationFeeUzs: PROMO_CREATION_FEE_UZS,
        paymentMethod,
        paymentStatus: 'pending_payment',
        creatorRewardPerUse: PROMO_CREATOR_REWARD_ROBUX,
        creatorUsesCount: 0,
        creatorBalanceRobux: 0,
        creatorWithdrawnRobux: 0,
        createdAt: now,
        updatedAt: now,
      };

      state.promoCodes[clean] = record;
      saveDb();
      return record;
    },

    attachPromoReceipt(
      uid: string,
      rawCode: string,
      receipt: { fileId: string; fileName: string; mimeType: string }
    ): PromoCodeRecord {
      const code = rawCode.trim().toUpperCase();
      const promo = state.promoCodes[code];
      if (!promo) throw new Error('Промокод не найден.');
      if (promo.creatorUid !== uid) throw new Error('Нет доступа к этому промокоду.');

      promo.receiptId = receipt.fileId;
      promo.receiptFileName = receipt.fileName;
      promo.receiptMimeType = receipt.mimeType;
      promo.paymentStatus = 'under_review';
      promo.updatedAt = new Date().toISOString();
      saveDb();
      return promo;
    },

    requestPromoWithdrawal(
      uid: string,
      input: { code: string; robloxUsername: string; robloxUserId: string }
    ): PromoWithdrawalRecord {
      const user = state.users[uid];
      if (!user) throw new Error('Пользователь не найден.');

      const code = String(input.code || '').trim().toUpperCase();
      const promo = state.promoCodes[code];
      if (!promo) throw new Error('Промокод не найден.');
      if (promo.creatorUid !== uid) throw new Error('Нет доступа к этому промокоду.');

      const robloxUsername = String(input.robloxUsername || '').trim();
      const robloxUserId = String(input.robloxUserId || '').trim();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(robloxUsername) || !/^\d{1,24}$/.test(robloxUserId)) {
        throw new Error('Подтвердите корректный Roblox аккаунт.');
      }

      const curUses = promo.creatorUsesCount || 0;
      const curBalance = promo.creatorBalanceRobux || 0;
      const curWithdrawn = promo.creatorWithdrawnRobux || 0;

      if (curUses < PROMO_WITHDRAW_MIN_USES) {
        throw new Error(`Вывод доступен только с ${PROMO_WITHDRAW_MIN_USES}-го использования.`);
      }
      if (curBalance < PROMO_CREATOR_REWARD_ROBUX) {
        throw new Error('Недостаточно бонусных Robux для вывода.');
      }

      const now = new Date().toISOString();
      promo.creatorBalanceRobux = 0;
      promo.creatorWithdrawnRobux = curWithdrawn + curBalance;
      promo.updatedAt = now;

      const withdrawal: PromoWithdrawalRecord = {
        id: genId('pw'),
        userId: uid,
        userEmail: user.email,
        promoCode: promo.code,
        robloxUsername,
        robloxUserId,
        amountRobux: curBalance,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      state.promoWithdrawals.unshift(withdrawal);

      pushNotification({
        userId: uid,
        type: 'bonus',
        title: `Заявка на вывод ${curBalance} R$ создана`,
        body: `Промокод ${promo.code} → аккаунт ${robloxUsername}. Администратор отправит Robux в ближайшее время.`,
        isMarketing: false,
        isRead: false,
        linkTab: 'promocodes',
      });

      saveDb();
      return withdrawal;
    },

    claimSecretBonus(uid: string): { amountRobux: number } {
      const profile = state.profiles[uid];
      if (!profile) throw new Error('Профиль не найден.');

      const s = state.siteSettings;
      const unlocked =
        Boolean(s.secretBonusUnlocked) ||
        (s.registeredUsersCount >= (s.secretTargetUsers || 100) &&
          s.completedOrdersCount >= (s.secretTargetOrders || 100));

      if (!unlocked) {
        throw new Error('Секретный бонус ещё не открыт.');
      }
      if (profile.secretBonusClaimed) {
        throw new Error('Вы уже получили секретный бонус.');
      }

      const amount = s.secretBonusRobux || 100;
      const now = new Date().toISOString();
      profile.secretBonusClaimed = true;
      profile.updatedAt = now;

      state.bonuses.unshift({
        id: genId('bon'),
        userId: uid,
        type: 'secret_100',
        amountRobux: amount,
        description: `Секретный бонус сообщества (${amount} R$)`,
        createdAt: now,
      });

      pushNotification({
        userId: uid,
        type: 'secret_gift',
        title: 'Секретный бонус получен!',
        body: `На ваш бонусный баланс зачислено ${amount} Robux.`,
        isMarketing: false,
        isRead: false,
        linkTab: 'account',
      });

      saveDb();
      return { amountRobux: amount };
    },

    getUserMessages(uid: string): ChatMessageRecord[] {
      let dirty = false;
      const list = state.messages
        .filter((m) => m.chatUserId === uid)
        .map((m) => {
          if (m.senderRole === 'admin' && !m.readByUser) {
            m.readByUser = true;
            dirty = true;
          }
          return m;
        })
        .slice(-200);
      if (dirty) saveDb();
      return list;
    },

    sendChatMessage(input: {
      senderUid: string;
      senderRole: 'user' | 'admin';
      chatUserId: string;
      text: string;
      attachmentId?: string;
      attachmentName?: string;
      attachmentMime?: string;
    }): ChatMessageRecord {
      const senderUser = state.users[input.senderUid];
      const senderProfile = state.profiles[input.senderUid];
      const cleanText = String(input.text || '').trim().slice(0, 2000);
      if (!cleanText && !input.attachmentId) {
        throw new Error('Сообщение не может быть пустым.');
      }

      const now = new Date().toISOString();
      const msg: ChatMessageRecord = {
        id: genId('msg'),
        chatUserId: input.chatUserId,
        senderId: input.senderUid,
        senderRole: input.senderRole,
        senderName:
          input.senderRole === 'admin'
            ? 'Администратор StarPay'
            : senderProfile?.username || senderUser?.username || 'Player',
        text: cleanText,
        ...(input.attachmentId
          ? {
              attachmentId: String(input.attachmentId),
              attachmentName: String(input.attachmentName || 'file').slice(0, 180),
              attachmentMime: String(input.attachmentMime || ''),
            }
          : {}),
        readByAdmin: input.senderRole === 'admin',
        readByUser: input.senderRole === 'user',
        createdAt: now,
      };
      state.messages.push(msg);
      if (state.messages.length > 3000) {
        state.messages = state.messages.slice(-3000);
      }

      if (input.senderRole === 'admin') {
        pushNotification({
          userId: input.chatUserId,
          type: 'chat',
          title: 'Новое сообщение от администратора',
          body: cleanText.slice(0, 120) || 'Прикреплён файл',
          isMarketing: false,
          isRead: false,
          linkTab: 'chat',
        });
      }

      saveDb();
      return msg;
    },

    markChatRead(viewerRole: 'user' | 'admin', chatUserId: string) {
      let changed = false;
      for (const m of state.messages) {
        if (m.chatUserId !== chatUserId) continue;
        if (viewerRole === 'user' && m.senderRole === 'admin' && !m.readByUser) {
          m.readByUser = true;
          changed = true;
        }
        if (viewerRole === 'admin' && m.senderRole === 'user' && !m.readByAdmin) {
          m.readByAdmin = true;
          changed = true;
        }
      }
      if (changed) saveDb();
    },

    markNotificationsRead(uid: string, idOrAll: string) {
      let changed = false;
      for (const n of state.notifications) {
        if (n.userId !== uid || n.isRead) continue;
        if (idOrAll === 'all' || n.id === idOrAll) {
          n.isRead = true;
          changed = true;
        }
      }
      if (changed) saveDb();
    },

    createReview(
      uid: string,
      input: { orderId: string; rating: number; text: string; imageId?: string }
    ): ReviewRecord {
      const user = state.users[uid];
      const profile = state.profiles[uid];
      if (!user || !profile) throw new Error('Пользователь не найден.');

      const order = state.orders.find(
        (o) => o.id === input.orderId && o.userId === uid && o.status === 'completed'
      );
      if (!order) {
        throw new Error('Отзыв можно оставить только по вашему выполненному заказу.');
      }

      const cleanText = String(input.text || '').trim().slice(0, 1000);
      if (cleanText.length < 3) {
        throw new Error('Отзыв должен содержать минимум 3 символа.');
      }

      const rating = Math.max(1, Math.min(5, Math.floor(Number(input.rating) || 5)));
      const review: ReviewRecord = {
        id: genId('rev'),
        userId: uid,
        orderId: order.id,
        authorUsername: profile.username || user.username || 'Player',
        authorAvatar: profile.avatarUrl || DEFAULT_AVATAR,
        rating,
        text: cleanText,
        ...(input.imageId ? { imageId: String(input.imageId) } : {}),
        verifiedPurchase: true,
        createdAt: new Date().toISOString(),
      };
      state.reviews.unshift(review);
      saveDb();
      return review;
    },

    // --- Admin Methods ---
    getAdminDataset() {
      const users = Object.values(state.users)
        .map(sanitizeUser)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 200);

      const promoCodes = Object.values(state.promoCodes)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 200);

      return {
        users,
        orders: state.orders.slice(0, 200),
        receipts: state.receipts.slice(0, 200),
        messages: state.messages.slice(-400),
        promoCodes,
        promoWithdrawals: state.promoWithdrawals.slice(0, 150),
        adminLogs: state.adminLogs.slice(0, 120),
      };
    },

    updateOrderStatus(
      admin: AuthUser,
      orderId: string,
      nextStatus: OrderStatus,
      adminNote?: string
    ): { order: OrderRecord; secretJustUnlocked: boolean } {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) throw new Error('Заказ не найден.');

      const now = new Date().toISOString();
      const wasCompleted = order.status === 'completed';
      order.status = nextStatus;
      if (adminNote !== undefined) {
        order.adminNote = String(adminNote).slice(0, 500);
      }
      order.updatedAt = now;

      if (order.receiptId) {
        const rec = state.receipts.find((r) => r.receiptId === order.receiptId);
        if (rec) {
          if (nextStatus === 'payment_confirmed' || nextStatus === 'completed') {
            rec.status = 'verified';
          } else if (nextStatus === 'rejected') {
            rec.status = 'rejected';
          }
        }
      }

      let secretJustUnlocked = false;
      if (!wasCompleted && nextStatus === 'completed') {
        state.siteSettings.completedOrdersCount = (state.siteSettings.completedOrdersCount || 0) + 1;
        const shouldUnlock =
          state.siteSettings.completedOrdersCount >= (state.siteSettings.secretTargetOrders || 100) &&
          state.siteSettings.registeredUsersCount >= (state.siteSettings.secretTargetUsers || 100);
        if (shouldUnlock && !state.siteSettings.secretBonusUnlocked) {
          state.siteSettings.secretBonusUnlocked = true;
          secretJustUnlocked = true;
        }
        state.siteSettings.updatedAt = now;
      }

      // Referral promo reward once on confirmation/completion
      if (
        order.promoCode &&
        !order.referralRewarded &&
        (nextStatus === 'payment_confirmed' || nextStatus === 'completed')
      ) {
        const promo = state.promoCodes[order.promoCode];
        if (promo && promo.creatorUid && promo.creatorUid !== order.userId) {
          const reward = promo.creatorRewardPerUse || PROMO_CREATOR_REWARD_ROBUX;
          promo.creatorUsesCount = (promo.creatorUsesCount || 0) + 1;
          promo.creatorBalanceRobux = (promo.creatorBalanceRobux || 0) + reward;
          promo.updatedAt = now;
          order.referralRewarded = true;

          state.bonuses.unshift({
            id: genId('bon'),
            userId: promo.creatorUid,
            type: 'promo_code',
            amountRobux: reward,
            orderId: order.id,
            description: `Друг использовал промокод ${order.promoCode} (${order.orderNumber})`,
            createdAt: now,
          });

          const uses = promo.creatorUsesCount;
          pushNotification({
            userId: promo.creatorUid,
            type: 'bonus',
            title: `+${reward} R$ за использование промокода ${order.promoCode}`,
            body: `Друг оплатил заказ ${order.orderNumber}. Использований: ${uses}/3 (${
              uses >= 3 ? 'вывод открыт!' : `до вывода ещё ${3 - uses}`
            }).`,
            isMarketing: false,
            isRead: false,
            linkTab: 'promocodes',
          });
        }
      }

      pushNotification({
        userId: order.userId,
        type: 'order',
        title: `Статус заказа ${order.orderNumber} изменён`,
        body: `Новый статус: ${ORDER_STATUS_RU[nextStatus] || nextStatus}`,
        isMarketing: false,
        isRead: false,
        linkTab: 'orders',
      });

      addLog(admin, `order_status_${nextStatus}`, 'order', order.id, `Order ${order.orderNumber} -> ${nextStatus}`);
      saveDb();
      return { order, secretJustUnlocked };
    },

    createAdminPromoCode(
      admin: AuthUser,
      input: {
        code: string;
        discountPercent: number;
        discountFixedUzs: number;
        bonusRobux: number;
        maxUses: number;
        expiresAt?: string;
      }
    ): PromoCodeRecord {
      const clean = String(input.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_\-]/g, '');
      if (clean.length < 2 || clean.length > 24) {
        throw new Error('Некорректный код промокода.');
      }
      const now = new Date().toISOString();
      const record: PromoCodeRecord = {
        id: clean,
        code: clean,
        discountPercent: Math.max(0, Math.min(90, Number(input.discountPercent) || 0)),
        discountFixedUzs: Math.max(0, Number(input.discountFixedUzs) || 0),
        bonusRobux: Math.max(0, Number(input.bonusRobux) || 0),
        maxUses: Math.max(1, Number(input.maxUses) || 1),
        usedCount: 0,
        ...(input.expiresAt ? { expiresAt: String(input.expiresAt) } : {}),
        isActive: true,
        paymentStatus: 'free',
        createdAt: now,
        updatedAt: now,
      };
      state.promoCodes[clean] = record;
      addLog(admin, 'create_promo_code', 'promo_code', clean, `Bonus ${record.bonusRobux} R$, maxUses ${record.maxUses}`);
      saveDb();
      return record;
    },

    verifyPaidPromo(admin: AuthUser, rawCode: string, action: 'approve' | 'reject'): PromoCodeRecord {
      const code = rawCode.trim().toUpperCase();
      const promo = state.promoCodes[code];
      if (!promo) throw new Error('Промокод не найден.');

      const now = new Date().toISOString();
      if (action === 'approve') {
        promo.paymentStatus = 'paid';
        promo.isActive = true;
        promo.updatedAt = now;
        if (promo.creatorUid) {
          pushNotification({
            userId: promo.creatorUid,
            type: 'promo',
            title: `Промокод ${promo.code} активирован!`,
            body: `Оплата 5 000 сум подтверждена. Делитесь кодом с друзьями и получайте +${
              promo.creatorRewardPerUse || 10
            } R$ за каждого!`,
            isMarketing: false,
            isRead: false,
            linkTab: 'promocodes',
          });
        }
        addLog(admin, 'approve_paid_promo', 'promo_code', promo.code, '5000 UZS verified');
      } else {
        promo.paymentStatus = 'rejected';
        promo.isActive = false;
        promo.updatedAt = now;
        if (promo.creatorUid) {
          pushNotification({
            userId: promo.creatorUid,
            type: 'promo',
            title: `Оплата промокода ${promo.code} отклонена`,
            body: 'Проверьте чек и обратитесь в чат поддержки, если возникла ошибка.',
            isMarketing: false,
            isRead: false,
            linkTab: 'promocodes',
          });
        }
        addLog(admin, 'reject_paid_promo', 'promo_code', promo.code, 'Receipt rejected');
      }
      saveDb();
      return promo;
    },

    togglePromoCode(admin: AuthUser, rawCode: string): PromoCodeRecord {
      const code = rawCode.trim().toUpperCase();
      const promo = state.promoCodes[code];
      if (!promo) throw new Error('Промокод не найден.');
      promo.isActive = !promo.isActive;
      promo.updatedAt = new Date().toISOString();
      addLog(admin, 'toggle_promo_code', 'promo_code', code, `isActive=${promo.isActive}`);
      saveDb();
      return promo;
    },

    deletePromoCode(admin: AuthUser, rawCode: string) {
      const code = rawCode.trim().toUpperCase();
      if (!state.promoCodes[code]) throw new Error('Промокод не найден.');
      delete state.promoCodes[code];
      addLog(admin, 'delete_promo_code', 'promo_code', code, 'Deleted');
      saveDb();
    },

    processPromoWithdrawal(
      admin: AuthUser,
      withdrawalId: string,
      nextStatus: 'completed' | 'rejected'
    ): PromoWithdrawalRecord {
      const w = state.promoWithdrawals.find((item) => item.id === withdrawalId);
      if (!w) throw new Error('Заявка на вывод не найдена.');
      if (w.status !== 'pending') throw new Error('Заявка уже обработана.');

      const now = new Date().toISOString();
      w.status = nextStatus;
      w.updatedAt = now;

      if (nextStatus === 'completed') {
        pushNotification({
          userId: w.userId,
          type: 'bonus',
          title: `Вывод ${w.amountRobux} R$ выполнен!`,
          body: `Robux по промокоду ${w.promoCode} отправлены на аккаунт ${w.robloxUsername}.`,
          isMarketing: false,
          isRead: false,
          linkTab: 'promocodes',
        });
      } else {
        const promo = state.promoCodes[w.promoCode];
        if (promo) {
          promo.creatorBalanceRobux = (promo.creatorBalanceRobux || 0) + w.amountRobux;
          promo.creatorWithdrawnRobux = Math.max(0, (promo.creatorWithdrawnRobux || 0) - w.amountRobux);
          promo.updatedAt = now;
        }
        pushNotification({
          userId: w.userId,
          type: 'bonus',
          title: `Заявка на вывод ${w.amountRobux} R$ отклонена`,
          body: `Robux возвращены на баланс промокода ${w.promoCode}.`,
          isMarketing: false,
          isRead: false,
          linkTab: 'promocodes',
        });
      }

      addLog(admin, `promo_withdrawal_${nextStatus}`, 'promo_withdrawal', w.id, `${w.promoCode}: ${w.amountRobux} R$`);
      saveDb();
      return w;
    },

    updatePricingSettings(
      admin: AuthUser,
      patch: {
        minRobuxLimit: number;
        maxRobuxLimit: number;
        pricePer80: number;
        rateLow: number;
        rateHigh: number;
      }
    ): SiteSettings {
      state.siteSettings.minRobuxLimit = Math.max(1, Number(patch.minRobuxLimit) || 40);
      state.siteSettings.maxRobuxLimit = Math.max(
        state.siteSettings.minRobuxLimit,
        Number(patch.maxRobuxLimit) || 100000
      );
      state.siteSettings.pricePer80 = Math.max(1000, Number(patch.pricePer80) || 15000);
      state.siteSettings.rateLow = Math.max(10, Number(patch.rateLow) || 200);
      state.siteSettings.rateHigh = Math.max(10, Number(patch.rateHigh) || 175);
      state.siteSettings.updatedAt = new Date().toISOString();
      addLog(admin, 'update_pricing', 'site_settings', 'public', `Max limit: ${state.siteSettings.maxRobuxLimit}`);
      saveDb();
      return state.siteSettings;
    },

    updatePromotionsSettings(
      admin: AuthUser,
      patch: {
        oldPriceUzs: number;
        promoPriceUzs: number;
        bonusAmount: number;
        expiresAt: string;
        isActive: boolean;
        secretTargetUsers: number;
        secretTargetOrders: number;
        secretBonusRobux: number;
      }
    ) {
      const now = new Date().toISOString();
      state.promo100.oldPriceUzs = Math.max(0, Number(patch.oldPriceUzs) || 75000);
      state.promo100.promoPriceUzs = Math.max(0, Number(patch.promoPriceUzs) || 67000);
      state.promo100.bonusAmount = Math.max(0, Number(patch.bonusAmount) || 100);
      state.promo100.expiresAt = String(patch.expiresAt || DEFAULT_PROMO_EXPIRES_AT);
      state.promo100.isActive = Boolean(patch.isActive);
      state.promo100.updatedAt = now;

      state.siteSettings.secretTargetUsers = Math.max(1, Number(patch.secretTargetUsers) || 100);
      state.siteSettings.secretTargetOrders = Math.max(1, Number(patch.secretTargetOrders) || 100);
      state.siteSettings.secretBonusRobux = Math.max(1, Number(patch.secretBonusRobux) || 100);
      state.siteSettings.updatedAt = now;

      addLog(admin, 'update_promotions', 'promotions', 'plus_100_robux', `Active=${state.promo100.isActive}`);
      saveDb();
      return { promo100: state.promo100, siteSettings: state.siteSettings };
    },

    updateSupportTelegram(supportTelegram: string) {
      state.siteSettings.supportTelegram = supportTelegram;
      state.siteSettings.updatedAt = new Date().toISOString();
      saveDb();
    },

    exportSafeBackup(admin: AuthUser) {
      addLog(admin, 'download_backup', 'system', 'backup', 'Exported database snapshot');
      saveDb();
      return {
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        exportedBy: admin.email,
        data: {
          users: Object.fromEntries(
            Object.entries(state.users).map(([uid, u]) => [uid, sanitizeUser(u)])
          ),
          profiles: state.profiles,
          siteSettings: state.siteSettings,
          promo100: state.promo100,
          orders: state.orders,
          payments: state.payments,
          receipts: state.receipts,
          messages: state.messages,
          promoCodes: state.promoCodes,
          promoWithdrawals: state.promoWithdrawals,
          notifications: state.notifications,
          bonuses: state.bonuses,
          reviews: state.reviews,
        },
      };
    },

    restoreFromBackup(admin: AuthUser, backupPayload: unknown) {
      if (!backupPayload || typeof backupPayload !== 'object') {
        throw new Error('Некорректный формат файла резервной копии.');
      }
      const root = backupPayload as { data?: Partial<StarPayDatabase> };
      const data = root.data && typeof root.data === 'object' ? root.data : (backupPayload as Partial<StarPayDatabase>);

      if (data.siteSettings && typeof data.siteSettings === 'object') {
        state.siteSettings = { ...state.siteSettings, ...data.siteSettings };
      }
      if (data.promo100 && typeof data.promo100 === 'object') {
        state.promo100 = { ...state.promo100, ...data.promo100 };
      }
      if (data.profiles && typeof data.profiles === 'object') {
        state.profiles = { ...state.profiles, ...data.profiles };
      }
      if (Array.isArray(data.orders)) state.orders = data.orders;
      if (Array.isArray(data.payments)) state.payments = data.payments;
      if (Array.isArray(data.receipts)) state.receipts = data.receipts;
      if (Array.isArray(data.messages)) state.messages = data.messages;
      if (data.promoCodes && typeof data.promoCodes === 'object') {
        state.promoCodes = data.promoCodes;
      }
      if (Array.isArray(data.promoWithdrawals)) state.promoWithdrawals = data.promoWithdrawals;
      if (Array.isArray(data.notifications)) state.notifications = data.notifications;
      if (Array.isArray(data.bonuses)) state.bonuses = data.bonuses;
      if (Array.isArray(data.reviews)) state.reviews = data.reviews;

      addLog(admin, 'restore_backup', 'system', 'backup', `Restored ${state.orders.length} orders`);
      saveDb();
      return {
        ordersCount: state.orders.length,
        promoCodesCount: Object.keys(state.promoCodes).length,
        reviewsCount: state.reviews.length,
      };
    },
  };
}
