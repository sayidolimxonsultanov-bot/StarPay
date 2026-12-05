import { useState } from 'react';
import { motion } from 'motion/react';
import confetti from 'canvas-confetti';
import { Gift, Users, ShoppingBag, Sparkles, CheckCircle2, Lock } from 'lucide-react';
import { collection, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { RobuxCoin3D } from './RobuxCoin3D';

export function SecretBonusPage() {
  const { user, profile, siteSettings, t, setAuthModalOpen, pushToast } = useApp();
  const [claiming, setClaiming] = useState(false);
  const [justOpened, setJustOpened] = useState(false);

  const usersCount = siteSettings.registeredUsersCount || 0;
  const usersTarget = siteSettings.secretTargetUsers || 100;
  const ordersCount = siteSettings.completedOrdersCount || 0;
  const ordersTarget = siteSettings.secretTargetOrders || 100;

  const usersPct = Math.min(100, Math.round((usersCount / Math.max(1, usersTarget)) * 100));
  const ordersPct = Math.min(100, Math.round((ordersCount / Math.max(1, ordersTarget)) * 100));

  const unlocked =
    siteSettings.secretBonusUnlocked || (usersCount >= usersTarget && ordersCount >= ordersTarget);
  const claimed = Boolean(profile?.secretBonusClaimed);

  const triggerCelebration = () => {
    setJustOpened(true);
    confetti({
      particleCount: 110,
      spread: 80,
      origin: { y: 0.6 },
      colors: ['#14B8A6', '#2E7472', '#FBBF24', '#FFFFFF'],
    });
  };

  const handleClaim = async () => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    if (!unlocked || claimed) return;

    setClaiming(true);
    try {
      await updateDoc(doc(db, 'profiles', user.uid), {
        secretBonusClaimed: true,
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(collection(db, 'bonuses')), {
        userId: user.uid,
        type: 'secret_100',
        amountRobux: siteSettings.secretBonusRobux || 100,
        description: `Секретный бонус сообщества (${siteSettings.secretBonusRobux || 100} R$)`,
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(collection(db, 'notifications')), {
        userId: user.uid,
        type: 'secret_gift',
        title: 'Секретный бонус получен!',
        body: `На ваш бонусный баланс зачислено ${siteSettings.secretBonusRobux || 100} Robux.`,
        isMarketing: false,
        isRead: false,
        linkTab: 'account',
        createdAt: serverTimestamp(),
      });

      triggerCelebration();
      pushToast('Секретный подарок открыт!', `+${siteSettings.secretBonusRobux || 100} Robux`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'bonuses');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div className="text-center max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-600 dark:text-teal-400 mb-2">
          <Sparkles className="w-4 h-4" />
          <span>StarPay Community Milestone</span>
        </div>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900 dark:text-white">
          {t('secret_title')}
        </h1>
        <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300">
          {t('secret_subtitle')}
        </p>
      </div>

      {/* Animated Gift Box Showcase */}
      <div className="relative rounded-3xl border border-teal-500/30 bg-gradient-to-br from-[#0A1A1B] via-[#0B1520] to-[#080A10] p-8 sm:p-12 text-white overflow-hidden shadow-2xl">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(20,184,166,0.25),transparent_65%)] pointer-events-none" />

        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Box Image + Coins */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center relative">
            <motion.div
              animate={
                justOpened
                  ? { scale: [1, 1.08, 1], rotate: [0, -4, 4, 0] }
                  : { y: [0, -8, 0] }
              }
              transition={{ duration: justOpened ? 0.6 : 4, repeat: justOpened ? 0 : Infinity }}
              className="relative w-64 h-64 rounded-3xl overflow-hidden border border-amber-400/30 shadow-2xl shadow-violet-600/30"
            >
              <img
                src="/src/assets/images/secret_gift_box_1796357148924.jpg"
                alt="Secret Bonus Gift Box"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </motion.div>
            <div className="absolute -top-3 right-6">
              <RobuxCoin3D size={48} />
            </div>
            <div className="absolute -bottom-3 left-6">
              <RobuxCoin3D size={40} />
            </div>
          </div>

          {/* Progress Counters */}
          <div className="lg:col-span-7 space-y-6">
            <div>
              <div className="flex items-center justify-between text-sm mb-2">
                <span className="flex items-center gap-2 font-semibold text-slate-200">
                  <Users className="w-4 h-4 text-teal-400" />
                  <span>{t('secret_users_progress')}</span>
                </span>
                <span className="font-mono-num font-bold text-amber-300">
                  {usersCount} / {usersTarget}
                </span>
              </div>
              <div className="h-3.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2E7472] to-teal-400 transition-all duration-500"
                  style={{ width: `${usersPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-sm mb-2">
                <span className="flex items-center gap-2 font-semibold text-slate-200">
                  <ShoppingBag className="w-4 h-4 text-blue-400" />
                  <span>{t('secret_orders_progress')}</span>
                </span>
                <span className="font-mono-num font-bold text-amber-300">
                  {ordersCount} / {ordersTarget}
                </span>
              </div>
              <div className="h-3.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-amber-400 transition-all duration-500"
                  style={{ width: `${ordersPct}%` }}
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
              <div className="text-xs text-slate-400">Размер секретного подарка</div>
              <div className="font-mono-num text-2xl font-extrabold text-amber-400">
                +{siteSettings.secretBonusRobux || 100} Robux
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Условия полностью прозрачны: без платных розыгрышей и без обязательных дополнительных покупок. Когда оба счётчика достигают 100%, бонус открывается для зарегистрированных пользователей.
              </p>
            </div>

            {unlocked ? (
              claimed ? (
                <div className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{t('secret_claimed')}</span>
                </div>
              ) : (
                <button
                  onClick={handleClaim}
                  disabled={claiming}
                  className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-display font-bold text-base shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Gift className="w-5 h-5" />
                  <span>{claiming ? '...' : t('secret_claim_btn')}</span>
                </button>
              )
            ) : (
              <div className="inline-flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/5 border border-white/10 text-slate-300 text-sm">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{t('secret_locked')}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
