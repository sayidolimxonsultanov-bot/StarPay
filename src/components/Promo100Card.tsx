import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Sparkles, Lock, Clock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getPromotionCountdown, isPromotionActive } from '../lib/pricing';

export function Promo100Card() {
  const { promo100, formatPrice, t, openCheckout } = useApp();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const isAvailable = isPromotionActive(promo100, nowMs);
  const countdown = getPromotionCountdown(promo100, nowMs);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.4 }}
      className="relative overflow-hidden rounded-3xl border border-teal-500/30 bg-gradient-to-br from-[#0A1A1B] via-[#0B1622] to-[#080B10] text-white shadow-2xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Image Showcase */}
        <div className="lg:col-span-5 relative min-h-[240px] bg-[#070B0E] flex items-center justify-center overflow-hidden">
          <img
            src="/src/assets/images/promo_bonus_crate_1796357149414.jpg"
            alt="400 + 100 Robux Bonus Crate"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1622] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#0A1A1B]/90" />
        </div>

        {/* Details */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-teal-300 mb-2">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>{t('promo_badge')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('promo_one_per_account')}</span>
            </div>

            <h3 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              {promo100.baseAmount} + {promo100.bonusAmount} Robux
            </h3>
            <p className="mt-2 text-sm text-slate-300 max-w-xl leading-relaxed">
              Получите {promo100.baseAmount + promo100.bonusAmount} Robux вместо {promo100.baseAmount}, а также +{promo100.bonusAmount} бонусных Robux к любому заказу от {promo100.minAmount} Robux в течение 1 месяца.
            </p>

            {/* Pricing Row */}
            <div className="mt-5 flex flex-wrap items-baseline gap-4">
              <div>
                <span className="text-xs text-slate-400 block">{t('promo_new_price')}</span>
                <span className="font-mono-num text-3xl font-extrabold text-amber-400">
                  {formatPrice(promo100.promoPriceUzs)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">{t('promo_old_price')}</span>
                <span className="font-mono-num text-lg line-through text-slate-400">
                  {formatPrice(promo100.oldPriceUzs)}
                </span>
              </div>
            </div>

            {/* 1-Month Offer Duration & Live Countdown */}
            <div className="mt-5 pt-4 border-t border-white/10 space-y-1.5 text-xs sm:text-sm text-slate-300">
              <div className="flex flex-wrap items-center gap-2">
                <Clock className="w-4 h-4 text-teal-400 shrink-0" />
                <span>
                  {t('promo_valid_until')}{' '}
                  <strong className="font-mono-num text-white">{countdown.formattedDate}</strong>
                </span>
                {!countdown.expired && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-amber-300 font-semibold">
                      Осталось {countdown.days} дн. {countdown.hours} ч.
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-400">{t('promo_unlimited_note')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
            {!isAvailable ? (
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400">
                <Lock className="w-4 h-4" />
                <span>{countdown.expired ? t('promo_expired') : t('promo_disabled')}</span>
              </div>
            ) : (
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => openCheckout(promo100.baseAmount)}
                className="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-display font-bold text-sm sm:text-base shadow-lg shadow-amber-500/20 cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('promo_btn')} · {formatPrice(promo100.promoPriceUzs)}
              </motion.button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
