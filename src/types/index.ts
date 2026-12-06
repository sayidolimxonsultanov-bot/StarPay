export type Language = 'ru' | 'uz' | 'en';
export type ThemeMode = 'dark' | 'light';
export type CurrencyCode = 'UZS' | 'USD' | 'RUB';

export type NavTab =
  | 'home'
  | 'buy'
  | 'promos'
  | 'secret'
  | 'orders'
  | 'promocodes'
  | 'reviews'
  | 'chat'
  | 'support'
  | 'extra_support'
  | 'notifications'
  | 'account'
  | 'privacy'
  | 'terms'
  | 'refund'
  | 'admin';

export type PaymentMethod = 'click' | 'payme' | 'paynet';

export type OrderStatus =
  | 'pending_payment'
  | 'receipt_sent'
  | 'under_review'
  | 'payment_confirmed'
  | 'processing'
  | 'completed'
  | 'rejected';

export interface UserRecord {
  uid: string;
  email: string;
  emailVerified: boolean;
  username: string;
  authProvider: 'google' | 'email' | 'roblox' | 'telegram';
  robloxUsername?: string;
  telegramUsername?: string;
  role: 'user' | 'admin';
  rememberMe?: boolean;
  createdAt: any;
  lastLoginAt: any;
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
  updatedAt: any;
}

export interface RobloxUserLookup {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  hasVerifiedBadge?: boolean;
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
  createdAt: any;
  updatedAt: any;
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
  createdAt: any;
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
  createdAt: any;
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
  createdAt: any;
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
  createdAt: any;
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
  createdAt: any;
  updatedAt: any;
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
  createdAt: any;
  updatedAt: any;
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
  updatedAt: any;
}

export interface BonusRecord {
  id: string;
  userId: string;
  type: 'promo_100' | 'secret_100' | 'promo_code' | 'manual';
  amountRobux: number;
  orderId?: string;
  description: string;
  createdAt: any;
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
  updatedAt?: any;
}

export interface PaymentConfig {
  paymentCardNumber: string;
  paymentPhone: string;
  paymentHolderName: string;
  supportTelegram: string;
  updatedAt?: any;
}

export interface AdminLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: any;
}
