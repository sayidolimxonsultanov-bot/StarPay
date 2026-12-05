import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Users,
  ShoppingBag,
  Sparkles,
  ChevronDown,
  Star,
  CreditCard,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { RobuxCoin3D } from './RobuxCoin3D';
import { RobuxCalculator } from './RobuxCalculator';
import { Promo100Card } from './Promo100Card';
import { formatUzs, isPromotionActive, getPromotionCountdown } from '../lib/pricing';

export function HomePage() {
  const { siteSettings, promo100, reviews, formatPrice, t, navigate, openCheckout } = useApp();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const faqs = [
    {
      q: 'Нужно ли вводить пароль от аккаунта Roblox?',
      a: 'Нет, никогда. Мы запрашиваем только публичный Roblox Username, чтобы проверить аватар и User ID через официальный API. Никаких паролей, cookie или кодов подтверждения.',
    },
    {
      q: 'Как рассчитывается стоимость Robux в сумах (UZS)?',
      a: 'Стоимость считается автоматически по прозрачной формуле без скрытых комиссий: каждые 80 Robux стоят 15 000 сум, остаток до 40 Robux — по 200 сум, свыше 40 — по 175 сум.',
    },
    {
      q: 'Как работает акция «400 + 100 Robux»?',
      a: `Акция действует 1 месяц (до ${getPromotionCountdown(promo100).formattedDate}) на заказы от ${promo100.minAmount} Robux: пакет ${promo100.baseAmount} + ${promo100.bonusAmount} Robux стоит ${formatUzs(promo100.promoPriceUzs)} сум вместо ${formatUzs(promo100.oldPriceUzs)} сум, а при любом заказе от ${promo100.minAmount} Robux начисляется +${promo100.bonusAmount} бонусных Robux.`,
    },
    {
      q: 'Как подтверждается оплата по чеку?',
      a: 'После выбора Click, Payme или Paynet вы загружаете чек (PNG, JPG, JPEG, WEBP или PDF) и нажимаете «Отправить на проверку». Администратор проверяет чек вручную и обновляет статус заказа.',
    },
    {
      q: 'Как оплатить заказ через Click, Payme или Paynet?',
      a: 'После подтверждения вашего Roblox Username выберите удобный способ оплаты (Click, Payme или Paynet), переведите сумму в сумах по указанным реквизитам, загрузите скриншот или PDF-чек и нажмите «Отправить на проверку». Администратор проверит оплату и выполнит зачисление Robux.',
    },
  ];

  const paymentMethods = [
    {
      id: 'click',
      name: 'Click',
      desc: 'Быстрый перевод по карте или номеру в приложении Click Evolution',
      accent: 'from-blue-500/15 to-cyan-500/10 border-blue-500/30',
      best: false,
    },
    {
      id: 'payme',
      name: 'Payme',
      desc: 'Удобная оплата с карт Uzcard и Humo через сервис Payme',
      accent: 'from-cyan-500/15 to-teal-500/10 border-cyan-500/30',
      best: false,
    },
    {
      id: 'paynet',
      name: 'Paynet',
      desc: 'Рекомендуемый способ оплаты через приложение и терминалы Paynet',
      accent: 'from-emerald-500/15 to-green-500/10 border-emerald-500/40',
      best: true,
    },
  ];

  return (
    <div className="space-y-16 pb-20">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Hero Content */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7 flex flex-col justify-center"
          >
            <div className="flex items-center gap-3 mb-4">
              <RobuxCoin3D size={40} />
              <span className="text-xs sm:text-sm font-medium text-teal-700 dark:text-teal-300">
                StarPay · Uzbekistan · UZS / USD / RUB
              </span>
            </div>

            <h1
              className="font-display font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.08]"
              style={{
                fontSize: 'clamp(2.25rem, 4.2vw, 3.75rem)',
                textWrap: 'balance',
              }}
            >
              {t('hero_title')}
            </h1>

            <p className="mt-4 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
              {t('hero_subtitle')}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => openCheckout(400)}
                className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#2E7472] via-teal-600 to-emerald-600 hover:brightness-110 text-white font-display font-bold text-base shadow-xl shadow-teal-600/25 flex items-center gap-2 cursor-pointer"
              >
                <span>{t('hero_cta_buy')}</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => navigate('promos')}
                className="px-6 py-3.5 rounded-2xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-900 dark:text-white font-display font-semibold text-base flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>{t('hero_cta_promos')}</span>
              </motion.button>
            </div>
          </motion.div>

          {/* Right Hero Visual */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-5 relative rounded-3xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#0B0917] min-h-[300px] shadow-2xl"
          >
            <img
              src="/src/assets/images/hero_robux_vault_1796357150512.jpg"
              alt="StarPay 3D Gold Vault"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07070D]/80 via-transparent to-transparent" />
            <div className="absolute top-4 right-4">
              <RobuxCoin3D size={52} />
            </div>
            <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-white">
              <div>
                <div className="text-xs text-amber-300 font-medium">400 + 100 Robux</div>
                <div className="font-mono-num text-xl font-extrabold">
                  {formatPrice(promo100.promoPriceUzs)}
                </div>
              </div>
              <button
                onClick={() => navigate('buy')}
                className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer hover:bg-amber-300 transition-colors"
              >
                {t('calc_buy_btn')}
              </button>
            </div>
          </motion.div>
        </div>

        {/* Live Database Stats Strip */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t('stat_users')}</div>
              <div className="mt-1 font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
                {formatUzs(siteSettings.registeredUsersCount)}
              </div>
            </div>
            <Users className="w-7 h-7 text-teal-500" />
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t('stat_orders')}</div>
              <div className="mt-1 font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
                {formatUzs(siteSettings.completedOrdersCount)}
              </div>
            </div>
            <ShoppingBag className="w-7 h-7 text-blue-500" />
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t('stat_promo_left')}</div>
              <div className="mt-1 font-mono-num text-2xl font-extrabold text-amber-500">
                {isPromotionActive(promo100)
                  ? formatPrice(promo100.promoPriceUzs)
                  : '—'}
              </div>
            </div>
            <Sparkles className="w-7 h-7 text-amber-500" />
          </div>
        </div>
      </section>

      {/* Interactive Calculator */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <RobuxCalculator />
      </section>

      {/* Special Promo Offer (+100 Robux) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <Promo100Card />
      </section>

      {/* Payment Methods */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mb-6">
          {t('pay_methods_title')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {paymentMethods.map((pm) => (
            <div key={pm.id} className="relative pt-4">
              {pm.best && (
                <div className="absolute top-0 left-6 z-10 px-3 py-1 rounded-lg bg-emerald-500 text-white text-xs font-bold shadow-md">
                  {t('pay_best')}
                </div>
              )}
              <div
                className={`h-full rounded-2xl border bg-gradient-to-br p-6 ${pm.accent} bg-white dark:bg-[#10101C] transition-transform hover:-translate-y-0.5`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                    {pm.name}
                  </span>
                  <CreditCard className="w-5 h-5 text-slate-500 dark:text-slate-300" />
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {pm.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Latest Verified Reviews */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {t('reviews_title')}
          </h2>
          <button
            onClick={() => navigate('reviews')}
            className="text-sm font-semibold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
          >
            {t('nav_reviews')} →
          </button>
        </div>

        {reviews.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('reviews_empty')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {reviews.slice(0, 3).map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={rev.authorAvatar || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg'}
                        alt={rev.authorUsername}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-white/10"
                      />
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {rev.authorUsername}
                        </div>
                        <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                          {t('verified_purchase')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 text-amber-400">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {rev.text}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mb-6 text-center">
          {t('faq_title')}
        </h2>
        <div className="space-y-3">
          {faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] overflow-hidden"
              >
                <button
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between text-left gap-4 cursor-pointer"
                >
                  <span className="font-semibold text-sm sm:text-base text-slate-900 dark:text-white">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-white/5 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
