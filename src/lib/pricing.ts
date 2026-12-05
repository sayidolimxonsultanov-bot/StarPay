import type { CurrencyCode, PromotionRecord, PromoCodeRecord, SiteSettings } from '../types';

export const QUICK_SELECT_AMOUNTS = [
  40, 80, 120, 160, 200, 240, 400, 500, 800, 1000, 2000, 5000, 10000,
];

export const CURRENCY_RATES: Record<CurrencyCode, number> = {
  UZS: 1,
  USD: 12800,
  RUB: 130,
};

export const CURRENCY_QUICK_AMOUNTS: Record<CurrencyCode, number[]> = {
  UZS: [10000, 25000, 50000, 67000, 100000, 250000, 500000, 1000000],
  USD: [1, 2, 5, 10, 25, 50, 100],
  RUB: [100, 250, 500, 1000, 2500, 5000, 10000],
};

export const PROMO_CREATION_FEE_UZS = 5000;
export const PROMO_CREATOR_REWARD_ROBUX = 10;
export const PROMO_WITHDRAW_MIN_USES = 3;

export interface PromoDiscountTier {
  minOrderRobux: number;
  discountPercent: number;
  label: string;
}

export const PROMO_DISCOUNT_TIERS: PromoDiscountTier[] = [
  { minOrderRobux: 40, discountPercent: 3, label: 'От 40 R$' },
  { minOrderRobux: 160, discountPercent: 5, label: 'От 160 R$' },
  { minOrderRobux: 400, discountPercent: 7, label: 'От 400 R$' },
  { minOrderRobux: 800, discountPercent: 10, label: 'От 800 R$' },
  { minOrderRobux: 1500, discountPercent: 12, label: 'От 1 500 R$' },
];

export function getReferralDiscountPercentForMinRobux(minOrderRobux: number): number {
  const safeMin = Math.max(40, Math.floor(minOrderRobux || 40));
  if (safeMin >= 1500) return 12;
  if (safeMin >= 800) return 10;
  if (safeMin >= 400) return 7;
  if (safeMin >= 160) return 5;
  return 3;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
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
};

export const DEFAULT_PROMO_EXPIRES_AT = '2027-01-04T23:59:59+05:00';

export const DEFAULT_PROMOTION_100: PromotionRecord = {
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
  updatedAt: null,
};

export function getPromotionExpiryMs(promo: PromotionRecord = DEFAULT_PROMOTION_100): number {
  const raw = promo.expiresAt || DEFAULT_PROMO_EXPIRES_AT;
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) ? parsed : new Date(DEFAULT_PROMO_EXPIRES_AT).getTime();
}

export function isPromotionActive(
  promo: PromotionRecord = DEFAULT_PROMOTION_100,
  nowMs = Date.now()
): boolean {
  if (!promo.isActive) return false;
  return nowMs <= getPromotionExpiryMs(promo);
}

export function getPromotionCountdown(
  promo: PromotionRecord = DEFAULT_PROMOTION_100,
  nowMs = Date.now()
): { expired: boolean; days: number; hours: number; minutes: number; formattedDate: string } {
  const expiryMs = getPromotionExpiryMs(promo);
  const diffMs = expiryMs - nowMs;
  const expiryDate = new Date(expiryMs);
  const formattedDate = expiryDate.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  if (diffMs <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, formattedDate };
  }
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return { expired: false, days, hours, minutes, formattedDate };
}

export interface PriceCalculationResult {
  amount: number;
  basePriceUzs: number;
  promoPriceUzs: number;
  bonusRobux: number;
  promoCodeBonusRobux: number;
  promoCodeDiscountUzs: number;
  totalRobux: number;
  finalPriceUzs: number;
  isPromo100Applied: boolean;
}

export function calculateBasePriceUzs(
  amount: number,
  settings: Pick<SiteSettings, 'pricePer80' | 'rateLow' | 'rateHigh'> = DEFAULT_SITE_SETTINGS
): number {
  const safeAmount = Math.max(0, Math.floor(amount));
  const q = Math.floor(safeAmount / 80);
  const r = safeAmount % 80;
  return (
    q * settings.pricePer80 +
    Math.min(r, 40) * settings.rateLow +
    Math.max(r - 40, 0) * settings.rateHigh
  );
}

export function calculateOrderPricing(options: {
  amount: number;
  settings?: SiteSettings;
  promo100?: PromotionRecord;
  userPromo100Claimed?: boolean;
  promoCode?: PromoCodeRecord | null;
}): PriceCalculationResult {
  const {
    amount,
    settings = DEFAULT_SITE_SETTINGS,
    promo100 = DEFAULT_PROMOTION_100,
    promoCode = null,
  } = options;

  const safeAmount = Math.max(
    settings.minRobuxLimit,
    Math.min(settings.maxRobuxLimit, Math.floor(amount || settings.minRobuxLimit))
  );

  const basePriceUzs = calculateBasePriceUzs(safeAmount, settings);

  const promoEligible =
    isPromotionActive(promo100) &&
    safeAmount >= promo100.minAmount;

  let priceAfterCampaign = basePriceUzs;
  let bonusRobux = 0;

  if (promoEligible) {
    bonusRobux = promo100.bonusAmount;
    if (safeAmount === promo100.baseAmount) {
      priceAfterCampaign = promo100.promoPriceUzs;
    }
  }

  let promoCodeDiscountUzs = 0;
  let promoCodeBonusRobux = 0;

  if (promoCode && promoCode.isActive && promoCode.usedCount < promoCode.maxUses) {
    const notExpired = !promoCode.expiresAt || new Date(promoCode.expiresAt).getTime() > Date.now();
    const meetsMinOrder = !promoCode.minOrderRobux || safeAmount >= promoCode.minOrderRobux;
    if (notExpired && meetsMinOrder) {
      if (promoCode.discountPercent > 0) {
        promoCodeDiscountUzs += Math.round((priceAfterCampaign * promoCode.discountPercent) / 100);
      }
      if (promoCode.discountFixedUzs > 0) {
        promoCodeDiscountUzs += promoCode.discountFixedUzs;
      }
      promoCodeDiscountUzs = Math.min(promoCodeDiscountUzs, priceAfterCampaign);
      promoCodeBonusRobux = promoCode.bonusRobux;
    }
  }

  const finalPriceUzs = Math.max(0, priceAfterCampaign - promoCodeDiscountUzs);
  const totalRobux = safeAmount + bonusRobux + promoCodeBonusRobux;

  return {
    amount: safeAmount,
    basePriceUzs,
    promoPriceUzs: priceAfterCampaign,
    bonusRobux,
    promoCodeBonusRobux,
    promoCodeDiscountUzs,
    totalRobux,
    finalPriceUzs,
    isPromo100Applied: promoEligible,
  };
}

export function calculateRobuxFromBudgetUzs(options: {
  budgetUzs: number;
  settings?: SiteSettings;
  promo100?: PromotionRecord;
}): number {
  const {
    budgetUzs,
    settings = DEFAULT_SITE_SETTINGS,
    promo100 = DEFAULT_PROMOTION_100,
  } = options;

  const min = settings.minRobuxLimit || 40;
  const max = settings.maxRobuxLimit || 100000;
  const safeBudget = Math.max(0, budgetUzs);

  if (
    isPromotionActive(promo100) &&
    promo100.baseAmount >= min &&
    promo100.baseAmount <= max &&
    safeBudget >= promo100.promoPriceUzs - 150 &&
    safeBudget < calculateBasePriceUzs(promo100.baseAmount + 1, settings)
  ) {
    return promo100.baseAmount;
  }

  if (safeBudget <= calculateBasePriceUzs(min, settings)) {
    return min;
  }
  if (safeBudget >= calculateBasePriceUzs(max, settings)) {
    return max;
  }

  let lo = min;
  let hi = max;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (calculateBasePriceUzs(mid, settings) <= safeBudget) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const loPrice = calculateBasePriceUzs(lo, settings);
  const next = Math.min(max, lo + 1);
  const nextPrice = calculateBasePriceUzs(next, settings);
  if (Math.abs(nextPrice - safeBudget) < Math.abs(safeBudget - loPrice)) {
    return next;
  }
  return lo;
}

export function convertUzsToCurrency(amountUzs: number, currency: CurrencyCode): number {
  if (currency === 'UZS') return Math.round(amountUzs);
  return Math.round((amountUzs / CURRENCY_RATES[currency]) * 100) / 100;
}

export function convertCurrencyToUzs(amountInCurrency: number, currency: CurrencyCode): number {
  if (!Number.isFinite(amountInCurrency) || amountInCurrency <= 0) return 0;
  return Math.round(amountInCurrency * CURRENCY_RATES[currency]);
}

export function formatUzs(value: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.round(value));
}

export function formatCurrencyValue(value: number, currency: CurrencyCode): string {
  if (currency === 'UZS') {
    return new Intl.NumberFormat('ru-RU').format(Math.round(value));
  }
  if (currency === 'USD') {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function formatCurrencyPrice(
  amountUzs: number,
  currency: CurrencyCode,
  uzsLabel = 'сум'
): string {
  const converted = convertUzsToCurrency(amountUzs, currency);
  if (currency === 'UZS') {
    return `${formatCurrencyValue(converted, 'UZS')} ${uzsLabel}`;
  }
  if (currency === 'USD') {
    return `$${formatCurrencyValue(converted, 'USD')}`;
  }
  return `${formatCurrencyValue(converted, 'RUB')} ₽`;
}
