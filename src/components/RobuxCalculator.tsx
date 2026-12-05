import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, ArrowRight, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  QUICK_SELECT_AMOUNTS,
  CURRENCY_QUICK_AMOUNTS,
  calculateOrderPricing,
  calculateRobuxFromBudgetUzs,
  convertCurrencyToUzs,
  convertUzsToCurrency,
  formatCurrencyValue,
  formatUzs,
} from '../lib/pricing';
import type { CurrencyCode } from '../types';
import { RobuxCoin3D } from './RobuxCoin3D';

const SLIDER_STEPS = 1000;
const LINEAR_WEIGHT = 0.005;
const CURVE_POWER = 3.2;

function curveFraction(t: number): number {
  return LINEAR_WEIGHT * t + (1 - LINEAR_WEIGHT) * Math.pow(t, CURVE_POWER);
}

function posToAmount(pos: number, min: number, max: number): number {
  if (max <= min) return min;
  const t = Math.max(0, Math.min(1, pos / SLIDER_STEPS));
  return Math.round(min + (max - min) * curveFraction(t));
}

function amountToPos(amount: number, min: number, max: number): number {
  if (max <= min) return 0;
  const target = Math.max(0, Math.min(1, (amount - min) / (max - min)));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (curveFraction(mid) < target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.round(((lo + hi) / 2) * SLIDER_STEPS);
}

const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  UZS: 'UZS',
  USD: 'USD',
  RUB: 'RUB',
};

export function RobuxCalculator({
  initialAmount,
}: {
  initialAmount?: number;
}) {
  const { siteSettings, promo100, currency, setCurrency, formatPrice, t, openCheckout } = useApp();
  const [amount, setAmount] = useState<number>(initialAmount || 400);
  const [rawInput, setRawInput] = useState<string>(String(initialAmount || 400));
  const [rawPayInput, setRawPayInput] = useState<string>('');
  const isEditingPayRef = useRef(false);

  useEffect(() => {
    if (typeof initialAmount === 'number') {
      setAmount(initialAmount);
      setRawInput(String(initialAmount));
    }
  }, [initialAmount]);

  const min = siteSettings.minRobuxLimit || 40;
  const max = siteSettings.maxRobuxLimit || 100000;

  const pricing = calculateOrderPricing({
    amount,
    settings: siteSettings,
    promo100,
  });

  useEffect(() => {
    if (!isEditingPayRef.current) {
      const converted = convertUzsToCurrency(pricing.finalPriceUzs, currency);
      setRawPayInput(currency === 'UZS' ? String(Math.round(converted)) : String(converted));
    }
  }, [pricing.finalPriceUzs, currency]);

  const handleAmountChange = (val: number) => {
    isEditingPayRef.current = false;
    const clamped = Math.max(min, Math.min(max, Math.round(val)));
    setAmount(clamped);
    setRawInput(String(clamped));
  };

  const handleInputChange = (val: string) => {
    isEditingPayRef.current = false;
    const digitsOnly = val.replace(/[^\d]/g, '');
    setRawInput(digitsOnly);
    const parsed = parseInt(digitsOnly, 10);
    if (!Number.isNaN(parsed)) {
      setAmount(Math.max(min, Math.min(max, parsed)));
    }
  };

  const handleInputBlur = () => {
    const parsed = parseInt(rawInput, 10);
    const clamped = Number.isNaN(parsed) ? min : Math.max(min, Math.min(max, parsed));
    setAmount(clamped);
    setRawInput(String(clamped));
  };

  const handlePayInputChange = (val: string) => {
    isEditingPayRef.current = true;
    const normalized = val.replace(',', '.').replace(/[^\d.]/g, '');
    const parts = normalized.split('.');
    const sanitized =
      parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : normalized;
    setRawPayInput(sanitized);

    const parsed = parseFloat(sanitized);
    if (!Number.isNaN(parsed) && parsed > 0) {
      const budgetUzs = convertCurrencyToUzs(parsed, currency);
      const nextRobux = calculateRobuxFromBudgetUzs({
        budgetUzs,
        settings: siteSettings,
        promo100,
      });
      setAmount(nextRobux);
      setRawInput(String(nextRobux));
    }
  };

  const handlePayInputBlur = () => {
    isEditingPayRef.current = false;
    const converted = convertUzsToCurrency(pricing.finalPriceUzs, currency);
    setRawPayInput(currency === 'UZS' ? String(Math.round(converted)) : String(converted));
  };

  const handleQuickPaymentPreset = (valInCurrency: number) => {
    isEditingPayRef.current = false;
    const budgetUzs = convertCurrencyToUzs(valInCurrency, currency);
    const nextRobux = calculateRobuxFromBudgetUzs({
      budgetUzs,
      settings: siteSettings,
      promo100,
    });
    setAmount(nextRobux);
    setRawInput(String(nextRobux));
  };

  const sliderPos = amountToPos(amount, min, max);
  const sliderPct = Math.min(100, Math.max(0, (sliderPos / SLIDER_STEPS) * 100));

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 sm:p-8 shadow-xl shadow-slate-900/5 dark:shadow-black/40">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {t('calc_title')}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('calc_subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-center">
          {/* Currency Switcher */}
          <div
            role="group"
            aria-label={t('calc_currency')}
            className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#080810]"
          >
            {(['UZS', 'USD', 'RUB'] as CurrencyCode[]).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrency(cur)}
                className={`px-3 py-1.5 rounded-lg font-mono-num text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  currency === cur
                    ? 'bg-gradient-to-r from-[#2E7472] to-teal-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cur}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <RobuxCoin3D size={40} />
            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {min} – {formatUzs(max)} R$
              </div>
              <div className="font-mono-num text-xs font-bold text-amber-500">
                100% Transparent
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dual Synchronized Inputs (Robux & Custom Payment Amount) + Slider */}
      <div className="space-y-4 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Robux Input with +/- steppers */}
          <div className="space-y-1.5">
            <label
              htmlFor="robux-amount-input"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 block"
            >
              {t('calc_amount')}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAmountChange(amount - 1)}
                disabled={amount <= min}
                aria-label="Decrease Robux by 1"
                className="w-10 h-11 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-white font-bold text-base disabled:opacity-40 cursor-pointer shrink-0"
              >
                −
              </button>
              <div className="relative flex-1">
                <input
                  id="robux-amount-input"
                  type="text"
                  inputMode="numeric"
                  value={rawInput}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onBlur={handleInputBlur}
                  className="w-full px-4 py-2.5 pr-11 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-slate-900 dark:text-white font-mono-num text-lg font-bold focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-500">
                  R$
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleAmountChange(amount + 1)}
                disabled={amount >= max}
                aria-label="Increase Robux by 1"
                className="w-10 h-11 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-white font-bold text-base disabled:opacity-40 cursor-pointer shrink-0"
              >
                +
              </button>
            </div>
          </div>

          {/* Custom Payment Amount Input in Selected Currency */}
          <div className="space-y-1.5">
            <label
              htmlFor="payment-amount-input"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 block"
            >
              {t('calc_pay_amount')} ({CURRENCY_SYMBOL[currency]})
            </label>
            <div className="relative">
              <input
                id="payment-amount-input"
                type="text"
                inputMode="decimal"
                value={rawPayInput}
                onChange={(e) => handlePayInputChange(e.target.value)}
                onBlur={handlePayInputBlur}
                className="w-full px-4 py-2.5 pr-16 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-slate-900 dark:text-white font-mono-num text-lg font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-violet-600 dark:text-amber-400">
                {currency === 'UZS' ? t('uzs') : currency === 'USD' ? 'USD' : 'RUB'}
              </span>
            </div>
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={SLIDER_STEPS}
          step={1}
          value={sliderPos}
          onChange={(e) => handleAmountChange(posToAmount(Number(e.target.value), min, max))}
          aria-label={t('calc_amount')}
          style={{
            background: `linear-gradient(to right, #2E7472 0%, #14B8A6 ${sliderPct}%, rgba(148,163,184,0.28) ${sliderPct}%, rgba(148,163,184,0.28) 100%)`,
          }}
          className="w-full robux-slider cursor-pointer"
        />

        <div className="flex justify-between text-xs font-mono-num text-slate-500 dark:text-slate-400">
          <span>{formatUzs(min)} R$</span>
          <span>{formatUzs(posToAmount(SLIDER_STEPS / 2, min, max))} R$</span>
          <span>{formatUzs(max)} R$</span>
        </div>
      </div>

      {/* Quick Select Robux & Quick Payment Amount */}
      <div className="space-y-4 mb-7">
        <div>
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
            {t('calc_quick')}
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_SELECT_AMOUNTS.filter((q) => q >= min && q <= max).map((q) => {
              const active = amount === q;
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleAmountChange(q)}
                  className={`px-3 py-1.5 rounded-xl font-mono-num text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#2E7472] to-teal-600 text-white shadow-md shadow-teal-600/25 scale-[1.03]'
                      : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                  }`}
                >
                  {formatUzs(q)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
            {t('calc_quick_pay')} ({currency})
          </div>
          <div className="flex flex-wrap gap-2">
            {CURRENCY_QUICK_AMOUNTS[currency].map((preset) => {
              const label =
                currency === 'USD'
                  ? `$${preset}`
                  : currency === 'RUB'
                  ? `${formatCurrencyValue(preset, 'RUB')} ₽`
                  : `${formatUzs(preset)} ${t('uzs')}`;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleQuickPaymentPreset(preset)}
                  className="px-3 py-1.5 rounded-xl font-mono-num text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/20 transition-colors cursor-pointer"
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Calculation Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6 p-4 rounded-2xl bg-slate-50 dark:bg-[#0A0A14] border border-slate-200/80 dark:border-white/5">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('calc_base_robux')}</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-white">
            {formatUzs(pricing.amount)} R$
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('calc_bonus_robux')}</div>
          <AnimatePresence mode="wait">
            <motion.div
              key={pricing.bonusRobux}
              initial={{ scale: 0.9, opacity: 0.5 }}
              animate={{ scale: 1, opacity: 1 }}
              className={`mt-1 font-mono-num text-lg font-bold flex items-center gap-1.5 ${
                pricing.bonusRobux > 0
                  ? 'text-amber-500'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              <span>+{formatUzs(pricing.bonusRobux)} R$</span>
              {pricing.bonusRobux > 0 && <Sparkles className="w-4 h-4 text-amber-400" />}
            </motion.div>
          </AnimatePresence>
        </div>

        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('calc_total_robux')}</div>
          <div className="mt-1 font-mono-num text-lg font-extrabold text-teal-600 dark:text-teal-400">
            {formatUzs(pricing.totalRobux)} R$
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('calc_total_price')}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-num text-xl font-extrabold text-slate-900 dark:text-white">
              {formatPrice(pricing.finalPriceUzs)}
            </span>
            {pricing.finalPriceUzs < pricing.basePriceUzs && (
              <span className="font-mono-num text-xs line-through text-slate-400">
                {formatPrice(pricing.basePriceUzs)}
              </span>
            )}
          </div>
          {currency !== 'UZS' && (
            <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
              ≈ {formatUzs(pricing.finalPriceUzs)} {t('uzs')}
            </div>
          )}
        </div>
      </div>

      {/* Promo Activation Banner */}
      <AnimatePresence>
        {pricing.isPromo100Applied && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="mb-5 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between text-xs sm:text-sm text-amber-700 dark:text-amber-300"
          >
            <span className="flex items-center gap-2 font-medium">
              <Sparkles className="w-4 h-4 shrink-0 text-amber-500" />
              <span>{t('promo_applied')}</span>
            </span>
            <span className="font-mono-num font-bold">
              +{promo100.bonusAmount} R$
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action Button */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{t('order_no_password_note')}</span>
        </div>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => openCheckout(pricing.amount)}
          className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-400 hover:brightness-105 text-slate-950 font-display font-bold text-base shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>{t('calc_buy_btn')}</span>
          <span className="font-mono-num">· {formatPrice(pricing.finalPriceUzs)}</span>
          <ArrowRight className="w-4 h-4" />
        </motion.button>
      </div>
    </div>
  );
}
