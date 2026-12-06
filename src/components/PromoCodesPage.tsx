import { useState, useEffect, useRef } from 'react';
import {
  Tag,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  PlusCircle,
  UploadCloud,
  Copy,
  Lock,
  Unlock,
  Wallet,
  Search,
  Loader2,
  Clock,
  Send,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  PROMO_CREATION_FEE_UZS,
  PROMO_CREATOR_REWARD_ROBUX,
  PROMO_DISCOUNT_TIERS,
  PROMO_WITHDRAW_MIN_USES,
  formatUzs,
  getReferralDiscountPercentForMinRobux,
} from '../lib/pricing';
import { sendTelegramNotify } from '../lib/telegram';
import type {
  PaymentConfig,
  PaymentMethod,
  PromoCodeRecord,
  PromoWithdrawalRecord,
  RobloxUserLookup,
} from '../types';

export function PromoCodesPage() {
  const {
    user,
    profile,
    setAuthModalOpen,
    openCheckout,
    formatPrice,
    getIdToken,
    pushToast,
    wsSocket,
    t,
  } = useApp();

  // --- Checker state ---
  const [codeInput, setCodeInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [foundPromo, setFoundPromo] = useState<PromoCodeRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // --- Paid Promo Creator state ---
  const [newCode, setNewCode] = useState('');
  const [minOrderRobux, setMinOrderRobux] = useState<number>(400);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('paynet');
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [createError, setCreateError] = useState('');
  const [activePaymentCode, setActivePaymentCode] = useState<string | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [copiedField, setCopiedField] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  // --- My Created Promo Codes & Withdrawals ---
  const [myPromoCodes, setMyPromoCodes] = useState<PromoCodeRecord[]>([]);
  const [myWithdrawals, setMyWithdrawals] = useState<PromoWithdrawalRecord[]>([]);

  // --- Withdrawal modal / inline target ---
  const [withdrawTargetCode, setWithdrawTargetCode] = useState<string | null>(null);
  const [withdrawRobloxInput, setWithdrawRobloxInput] = useState(profile?.robloxUsername || '');
  const [withdrawRobloxUser, setWithdrawRobloxUser] = useState<RobloxUserLookup | null>(null);
  const [withdrawLookupLoading, setWithdrawLookupLoading] = useState(false);
  const [withdrawLookupError, setWithdrawLookupError] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const calculatedDiscount = getReferralDiscountPercentForMinRobux(minOrderRobux);

  useEffect(() => {
    if (profile?.robloxUsername && !withdrawRobloxInput) {
      setWithdrawRobloxInput(profile.robloxUsername);
    }
  }, [profile?.robloxUsername]);

  // Fetch public payment requisites when paying for promo creation
  useEffect(() => {
    if (!activePaymentCode || paymentConfig) return;
    fetch('/api/payment-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setPaymentConfig(data as PaymentConfig);
      })
      .catch(() => {});
  }, [activePaymentCode, paymentConfig]);

  // Listen to user's own created promo codes & withdrawal requests
  useEffect(() => {
    if (!user) {
      setMyPromoCodes([]);
      setMyWithdrawals([]);
      return;
    }

    const unsubPromos = onSnapshot(
      query(collection(db, 'promo_codes'), where('creatorUid', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PromoCodeRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const at = a.createdAt?.toMillis?.() || 0;
          const bt = b.createdAt?.toMillis?.() || 0;
          return bt - at;
        });
        setMyPromoCodes(list);
      },
      () => {}
    );

    const unsubWithdrawals = onSnapshot(
      query(collection(db, 'promo_withdrawals'), where('userId', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PromoWithdrawalRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const at = a.createdAt?.toMillis?.() || 0;
          const bt = b.createdAt?.toMillis?.() || 0;
          return bt - at;
        });
        setMyWithdrawals(list);
      },
      () => {}
    );

    return () => {
      unsubPromos();
      unsubWithdrawals();
    };
  }, [user]);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    const code = codeInput.trim().toUpperCase();
    if (!code) return;

    setChecking(true);
    setErrorMsg('');
    setFoundPromo(null);

    try {
      const snap = await getDoc(doc(db, 'promo_codes', code));
      if (!snap.exists()) {
        setErrorMsg('Промокод не найден в базе данных.');
        return;
      }
      const data = { id: snap.id, ...(snap.data() as Omit<PromoCodeRecord, 'id'>) };
      if (!data.isActive) {
        if (data.paymentStatus === 'pending_payment' || data.paymentStatus === 'under_review') {
          setErrorMsg('Этот промокод ожидает подтверждения оплаты (5 000 сум) администратором.');
        } else {
          setErrorMsg('Этот промокод сейчас отключён администратором.');
        }
        return;
      }
      if (data.usedCount >= data.maxUses) {
        setErrorMsg('Лимит использований промокода исчерпан.');
        return;
      }
      if (data.expiresAt && new Date(data.expiresAt).getTime() < Date.now()) {
        setErrorMsg('Срок действия промокода истёк.');
        return;
      }
      setFoundPromo(data);
    } catch {
      setErrorMsg('Не удалось проверить промокод.');
    } finally {
      setChecking(false);
    }
  };

  const handleCreatePaidPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    const clean = newCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (clean.length < 3 || clean.length > 24) {
      setCreateError('Код должен содержать от 3 до 24 символов (латиница, цифры, _ или -).');
      return;
    }
    const safeMinRobux = Math.max(40, Math.min(1000000, Math.floor(Number(minOrderRobux) || 40)));
    const discountPct = getReferralDiscountPercentForMinRobux(safeMinRobux);

    setCreatingPromo(true);
    setCreateError('');
    try {
      const promoRef = doc(db, 'promo_codes', clean);
      const existing = await getDoc(promoRef);
      if (existing.exists()) {
        setCreateError(`Промокод ${clean} уже занят. Выберите другое название.`);
        return;
      }

      await setDoc(promoRef, {
        code: clean,
        discountPercent: discountPct,
        discountFixedUzs: 0,
        bonusRobux: 0,
        maxUses: 1000,
        usedCount: 0,
        isActive: false,
        creatorUid: user.uid,
        creatorEmail: user.email || `${user.uid}@starpay.uz`,
        creatorName: (profile?.username || user.displayName || 'Player').slice(0, 64),
        minOrderRobux: safeMinRobux,
        creationFeeUzs: PROMO_CREATION_FEE_UZS,
        paymentMethod,
        paymentStatus: 'pending_payment',
        creatorRewardPerUse: PROMO_CREATOR_REWARD_ROBUX,
        creatorUsesCount: 0,
        creatorBalanceRobux: 0,
        creatorWithdrawnRobux: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      void sendTelegramNotify(getIdToken, {
        event: 'promo_created',
        promoCode: clean,
        discountPercent: discountPct,
        minOrderRobux: safeMinRobux,
      });

      setNewCode('');
      setActivePaymentCode(clean);
      setReceiptFile(null);
      pushToast(
        `Промокод ${clean} создан!`,
        `Оплатите 5 000 сум и загрузите чек для активации.`,
        'info'
      );
    } catch (err: any) {
      setCreateError(err?.message || 'Не удалось создать промокод.');
    } finally {
      setCreatingPromo(false);
    }
  };

  const handleUploadPromoReceipt = async () => {
    if (!user || !activePaymentCode || !receiptFile) return;
    setUploadingReceipt(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Требуется авторизация.');
      const formData = new FormData();
      formData.append('file', receiptFile);

      const uploadResp = await fetch('/api/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const uploadData = await uploadResp.json();
      if (!uploadResp.ok) {
        throw new Error(uploadData.error || 'Не удалось загрузить чек.');
      }

      await updateDoc(doc(db, 'promo_codes', activePaymentCode), {
        receiptId: uploadData.fileId,
        receiptFileName: uploadData.fileName,
        receiptMimeType: uploadData.mimeType,
        paymentStatus: 'under_review',
        updatedAt: serverTimestamp(),
      });

      if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
        wsSocket.send(
          JSON.stringify({
            type: 'order:receipt',
            orderNumber: `PROMO-${activePaymentCode}`,
          })
        );
      }
      void sendTelegramNotify(getIdToken, {
        event: 'order_receipt',
        orderNumber: `PROMO-${activePaymentCode}`,
        fileName: uploadData.fileName,
        amountLabel: `${formatUzs(PROMO_CREATION_FEE_UZS)} сум (промокод)`,
        paymentMethod,
      });

      pushToast(
        'Чек отправлен на проверку!',
        `Администратор проверит оплату 5 000 сум и активирует промокод ${activePaymentCode}.`,
        'success'
      );
      setActivePaymentCode(null);
      setReceiptFile(null);
    } catch (err: any) {
      pushToast('Ошибка отправки чека', err?.message, 'error');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleCopyText = (label: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedField(label);
    setTimeout(() => setCopiedField(''), 1800);
  };

  const handleLookupWithdrawRoblox = async () => {
    const clean = withdrawRobloxInput.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
      setWithdrawLookupError('Введите корректный Roblox Username (3–20 символов).');
      return;
    }
    setWithdrawLookupLoading(true);
    setWithdrawLookupError('');
    setWithdrawRobloxUser(null);
    try {
      const resp = await fetch(`/api/roblox/user?username=${encodeURIComponent(clean)}`);
      const data = await resp.json();
      if (!resp.ok) {
        setWithdrawLookupError(data.error || 'Аккаунт Roblox не найден.');
      } else {
        setWithdrawRobloxUser(data as RobloxUserLookup);
      }
    } catch {
      setWithdrawLookupError('Не удалось проверить Roblox аккаунт.');
    } finally {
      setWithdrawLookupLoading(false);
    }
  };

  const handleWithdrawRobux = async (promo: PromoCodeRecord) => {
    if (!user || !withdrawRobloxUser) return;
    const uses = promo.creatorUsesCount || 0;
    const balance = promo.creatorBalanceRobux || 0;
    if (uses < PROMO_WITHDRAW_MIN_USES || balance < PROMO_CREATOR_REWARD_ROBUX) {
      pushToast(
        'Вывод пока недоступен',
        `Нужно минимум ${PROMO_WITHDRAW_MIN_USES} подтверждённых использования друзьями (сейчас ${uses}/${PROMO_WITHDRAW_MIN_USES}).`,
        'error'
      );
      return;
    }

    setWithdrawing(true);
    try {
      const withdrawalRef = doc(collection(db, 'promo_withdrawals'));
      const promoRef = doc(db, 'promo_codes', promo.code);

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(promoRef);
        if (!snap.exists()) throw new Error('Промокод не найден.');
        const data = snap.data() as PromoCodeRecord;
        if (data.creatorUid !== user.uid) throw new Error('Нет доступа к этому промокоду.');
        const curUses = data.creatorUsesCount || 0;
        const curBalance = data.creatorBalanceRobux || 0;
        const curWithdrawn = data.creatorWithdrawnRobux || 0;
        if (curUses < PROMO_WITHDRAW_MIN_USES) {
          throw new Error(`Вывод доступен только с ${PROMO_WITHDRAW_MIN_USES}-го использования.`);
        }
        if (curBalance < PROMO_CREATOR_REWARD_ROBUX) {
          throw new Error('Недостаточно бонусных Robux для вывода.');
        }

        tx.update(promoRef, {
          creatorBalanceRobux: 0,
          creatorWithdrawnRobux: curWithdrawn + curBalance,
          updatedAt: serverTimestamp(),
        });

        tx.set(withdrawalRef, {
          userId: user.uid,
          userEmail: user.email || `${user.uid}@starpay.uz`,
          promoCode: promo.code,
          robloxUsername: withdrawRobloxUser.username,
          robloxUserId: withdrawRobloxUser.userId,
          amountRobux: curBalance,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await setDoc(doc(collection(db, 'notifications')), {
        userId: user.uid,
        type: 'bonus',
        title: `Заявка на вывод ${balance} R$ создана`,
        body: `Промокод ${promo.code} → аккаунт ${withdrawRobloxUser.username}. Администратор отправит Robux в ближайшее время.`,
        isMarketing: false,
        isRead: false,
        linkTab: 'promocodes',
        createdAt: serverTimestamp(),
      });

      void sendTelegramNotify(getIdToken, {
        event: 'promo_withdrawal',
        promoCode: promo.code,
        robloxUsername: withdrawRobloxUser.username,
        amountRobux: balance,
      });

      pushToast(
        'Заявка на вывод отправлена!',
        `${balance} R$ на аккаунт ${withdrawRobloxUser.username}`,
        'success'
      );
      setWithdrawTargetCode(null);
      setWithdrawRobloxUser(null);
    } catch (err: any) {
      pushToast('Ошибка вывода', err?.message || 'Не удалось оформить вывод.', 'error');
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="text-center">
        <div className="w-14 h-14 rounded-2xl bg-teal-600/15 text-teal-500 flex items-center justify-center mx-auto mb-3">
          <Tag className="w-7 h-7" />
        </div>
        <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
          {t('nav_promocodes')}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
          Проверьте действующий промокод или создайте собственный за{' '}
          <strong className="text-amber-500">{formatPrice(PROMO_CREATION_FEE_UZS)}</strong> — друзья получат
          скидку в зависимости от суммы заказа, а вы{' '}
          <strong className="text-teal-500">+{PROMO_CREATOR_REWARD_ROBUX} R$</strong> за каждого друга (вывод с{' '}
          {PROMO_WITHDRAW_MIN_USES}-го использования).
        </p>
      </div>

      {/* 1. Check Promo Code */}
      <form
        onSubmit={handleCheck}
        className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 sm:p-8 space-y-4 shadow-xl"
      >
        <div className="text-sm font-bold text-slate-900 dark:text-white">
          Проверить промокод
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="Введите промокод (например: WELCOME10)"
            className="flex-1 px-4 py-3 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] font-mono-num uppercase text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={checking}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
          >
            {checking ? 'Проверка...' : 'Проверить код'}
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {foundPromo && (
          <div className="p-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-mono-num text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <span>{foundPromo.code}</span>
              </span>
              <span className="text-xs font-mono-num text-slate-600 dark:text-slate-300">
                Осталось активаций: {foundPromo.maxUses - foundPromo.usedCount}
              </span>
            </div>
            <div className="flex flex-wrap gap-4 text-sm text-slate-800 dark:text-slate-200">
              {foundPromo.discountPercent > 0 && (
                <span>
                  Скидка: <strong>-{foundPromo.discountPercent}%</strong>
                </span>
              )}
              {foundPromo.discountFixedUzs > 0 && (
                <span>
                  Скидка: <strong>-{formatPrice(foundPromo.discountFixedUzs)}</strong>
                </span>
              )}
              {foundPromo.minOrderRobux ? (
                <span className="text-teal-600 dark:text-teal-300 font-semibold">
                  Действует при заказе от {formatUzs(foundPromo.minOrderRobux)} R$
                </span>
              ) : null}
              {foundPromo.bonusRobux > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-500 font-bold">
                  <Sparkles className="w-4 h-4" /> +{foundPromo.bonusRobux} Robux
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => openCheckout(Math.max(400, foundPromo.minOrderRobux || 400))}
              className="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Использовать при заказе
            </button>
          </div>
        )}
      </form>

      {/* 2. Create Custom Referral Promo Code for 5,000 UZS */}
      <div className="rounded-3xl border border-teal-500/30 bg-white dark:bg-[#10101C] p-6 sm:p-8 space-y-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-teal-600 dark:text-teal-400 mb-1">
              <PlusCircle className="w-4 h-4" />
              <span>Партнёрская программа StarPay</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              Создать свой промокод за {formatPrice(PROMO_CREATION_FEE_UZS)}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Размер скидки для ваших друзей зависит от минимального количества Robux в заказе. Вы получаете{' '}
              <strong>+{PROMO_CREATOR_REWARD_ROBUX} Robux</strong> за каждого друга и можете вывести баланс начиная{' '}
              <strong>с {PROMO_WITHDRAW_MIN_USES}-го использования</strong>.
            </p>
          </div>
          <div className="px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-right shrink-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Стоимость создания</div>
            <div className="font-mono-num text-xl font-extrabold text-amber-500">
              {formatPrice(PROMO_CREATION_FEE_UZS)}
            </div>
          </div>
        </div>

        {/* 3 Key Rules Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#080810] border border-slate-200 dark:border-white/10">
            <div className="font-bold text-slate-900 dark:text-white mb-0.5">1. Выберите порог Robux</div>
            <div className="text-slate-500 dark:text-slate-400">
              От 40 R$ (−3%), от 160 R$ (−5%), от 400 R$ (−7%), от 800 R$ (−10%), от 1 500 R$ (−12%).
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#080810] border border-slate-200 dark:border-white/10">
            <div className="font-bold text-slate-900 dark:text-white mb-0.5">
              2. +{PROMO_CREATOR_REWARD_ROBUX} R$ за каждого друга
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              После подтверждения оплаты друга вам автоматически начисляется +{PROMO_CREATOR_REWARD_ROBUX} Robux.
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#080810] border border-slate-200 dark:border-white/10">
            <div className="font-bold text-slate-900 dark:text-white mb-0.5">
              3. Вывод с {PROMO_WITHDRAW_MIN_USES}-го раза
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              Как только 3 друга оформят и оплатят заказ по коду, открывается вывод на ваш Roblox аккаунт.
            </div>
          </div>
        </div>

        <form onSubmit={handleCreatePaidPromo} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">
                Придумайте код промокода (латиница/цифры)
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={24}
                value={newCode}
                onChange={(e) =>
                  setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_\-]/g, ''))
                }
                placeholder="Например: STAR400"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] font-mono-num uppercase font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">
                От какого количества Robux действует скидка
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={40}
                  max={1000000}
                  value={minOrderRobux}
                  onChange={(e) => setMinOrderRobux(Math.max(40, Number(e.target.value) || 40))}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] font-mono-num font-bold text-slate-900 dark:text-white"
                />
                <div className="px-4 py-2.5 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-600 dark:text-teal-300 font-mono-num font-extrabold text-sm whitespace-nowrap shrink-0">
                  Скидка −{calculatedDiscount}%
                </div>
              </div>
            </div>
          </div>

          {/* Quick Quantity Tiers */}
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
              Быстрый выбор порога количества и скидки:
            </div>
            <div className="flex flex-wrap gap-2">
              {PROMO_DISCOUNT_TIERS.map((tier) => {
                const active =
                  getReferralDiscountPercentForMinRobux(minOrderRobux) === tier.discountPercent &&
                  minOrderRobux === tier.minOrderRobux;
                return (
                  <button
                    key={tier.minOrderRobux}
                    type="button"
                    onClick={() => setMinOrderRobux(tier.minOrderRobux)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#2E7472] to-teal-600 text-white shadow-md'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                    }`}
                  >
                    {tier.label} · −{tier.discountPercent}%
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              Способ оплаты {formatPrice(PROMO_CREATION_FEE_UZS)}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(['click', 'payme', 'paynet'] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`relative p-3 rounded-2xl border text-center font-display font-bold text-sm capitalize cursor-pointer transition-all ${
                    paymentMethod === m
                      ? 'border-amber-400 bg-amber-400/10 text-amber-600 dark:text-amber-300'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {m === 'paynet' && (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-bold whitespace-nowrap">
                      {t('pay_best')}
                    </span>
                  )}
                  {m}
                </button>
              ))}
            </div>
          </div>

          {createError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{createError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={creatingPromo}
            className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-display font-bold text-sm shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-50"
          >
            {creatingPromo
              ? 'Создание...'
              : `Создать промокод за ${formatPrice(PROMO_CREATION_FEE_UZS)}`}
          </button>
        </form>

        {/* Step 2: Payment Requisites & Receipt Upload for newly created promo */}
        {activePaymentCode && (
          <div className="p-5 rounded-2xl border border-amber-400/40 bg-amber-500/5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs text-amber-500 font-bold">
                  Шаг 2 · Оплата создания промокода {activePaymentCode}
                </div>
                <div className="font-mono-num text-lg font-extrabold text-slate-900 dark:text-white">
                  К оплате: {formatPrice(PROMO_CREATION_FEE_UZS)} ({formatUzs(PROMO_CREATION_FEE_UZS)} сум)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivePaymentCode(null)}
                className="text-xs text-slate-500 hover:underline cursor-pointer"
              >
                Закрыть
              </button>
            </div>

            {paymentConfig && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-white dark:bg-[#080810] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-400">Карта</div>
                    <div className="font-mono-num font-bold">{paymentConfig.paymentCardNumber}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText('card', paymentConfig.paymentCardNumber)}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/10 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-[#080810] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-400">Телефон</div>
                    <div className="font-mono-num font-bold">{paymentConfig.paymentPhone}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText('phone', paymentConfig.paymentPhone)}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/10 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-[#080810] border border-slate-200 dark:border-white/10">
                  <div className="text-slate-400">Получатель</div>
                  <div className="font-bold">{paymentConfig.paymentHolderName}</div>
                </div>
              </div>
            )}

            {copiedField && (
              <div className="text-xs text-emerald-500 font-semibold">Скопировано!</div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <input
                ref={receiptInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf"
                onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => receiptInputRef.current?.click()}
                className="flex-1 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-white/20 text-xs sm:text-sm text-slate-600 dark:text-slate-300 flex items-center justify-center gap-2 cursor-pointer hover:border-teal-500"
              >
                <UploadCloud className="w-4 h-4 text-teal-500" />
                <span>
                  {receiptFile ? receiptFile.name : 'Загрузить чек оплаты 5 000 сум (PNG/JPG/PDF)'}
                </span>
              </button>
              <button
                type="button"
                disabled={!receiptFile || uploadingReceipt}
                onClick={handleUploadPromoReceipt}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 text-white font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {uploadingReceipt ? 'Отправка...' : 'Отправить чек на проверку'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. My Created Promo Codes & Robux Earnings */}
      {user && (
        <div className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-6 h-6 text-amber-500" />
            <span>Мои промокоды и заработок</span>
          </h2>

          {myPromoCodes.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 text-sm text-slate-500">
              У вас пока нет созданных промокодов. Создайте свой код выше за 5 000 сум и зарабатывайте по +10 R$ с каждого заказа друга!
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {myPromoCodes.map((promo) => {
                const uses = promo.creatorUsesCount || 0;
                const balance = promo.creatorBalanceRobux || 0;
                const withdrawn = promo.creatorWithdrawnRobux || 0;
                const canWithdraw = uses >= PROMO_WITHDRAW_MIN_USES && balance >= PROMO_CREATOR_REWARD_ROBUX;
                const progressPct = Math.min(100, Math.round((uses / PROMO_WITHDRAW_MIN_USES) * 100));
                const isWithdrawOpen = withdrawTargetCode === promo.code;

                return (
                  <div
                    key={promo.code}
                    className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-4 shadow-lg"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono-num text-xl font-extrabold text-amber-500">
                          {promo.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(promo.code, promo.code)}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                          title="Скопировать код"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 py-1 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-300 text-xs font-bold">
                          От {formatUzs(promo.minOrderRobux || 40)} R$ → −{promo.discountPercent}%
                        </span>
                      </div>

                      <div>
                        {promo.isActive ? (
                          <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 text-xs font-bold">
                            Активен
                          </span>
                        ) : promo.paymentStatus === 'under_review' ? (
                          <span className="px-3 py-1 rounded-lg bg-amber-500/15 text-amber-500 text-xs font-bold inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> Чек на проверке
                          </span>
                        ) : promo.paymentStatus === 'rejected' ? (
                          <span className="px-3 py-1 rounded-lg bg-rose-500/15 text-rose-500 text-xs font-bold">
                            Оплата отклонена
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActivePaymentCode(promo.code);
                              setReceiptFile(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                          >
                            Оплатить 5 000 сум / Загрузить чек
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Progress to 3rd-use unlock + Earned Balance */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center p-4 rounded-2xl bg-slate-50 dark:bg-[#080810] border border-slate-200 dark:border-white/10">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500">Использований друзьями</span>
                          <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                            {uses} / {PROMO_WITHDRAW_MIN_USES} (для вывода)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#2E7472] to-amber-400 transition-all"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {uses < PROMO_WITHDRAW_MIN_USES
                            ? `Ещё ${PROMO_WITHDRAW_MIN_USES - uses} заказ(а) друзей — вывод открывается с 3-го раза`
                            : 'Вывод разблокирован (3+ использований)'}
                        </div>
                      </div>

                      <div className="flex items-center justify-around text-center">
                        <div>
                          <div className="text-[11px] text-slate-500">Доступно к выводу</div>
                          <div className="font-mono-num text-xl font-extrabold text-amber-500">
                            {formatUzs(balance)} R$
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Уже выведено</div>
                          <div className="font-mono-num text-base font-bold text-slate-700 dark:text-slate-300">
                            {formatUzs(withdrawn)} R$
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!canWithdraw}
                          onClick={() => {
                            setWithdrawTargetCode(isWithdrawOpen ? null : promo.code);
                            setWithdrawLookupError('');
                          }}
                          className={`px-4 py-2.5 rounded-xl font-bold text-xs inline-flex items-center gap-2 transition-all ${
                            canWithdraw
                              ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 cursor-pointer shadow-md'
                              : 'bg-slate-200 dark:bg-white/10 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {canWithdraw ? (
                            <Unlock className="w-4 h-4" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                          <span>
                            {canWithdraw
                              ? `Вывести ${balance} R$`
                              : `Вывод с 3-го раза (${uses}/${PROMO_WITHDRAW_MIN_USES})`}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Withdrawal Verification Form */}
                    {isWithdrawOpen && canWithdraw && (
                      <div className="p-4 rounded-2xl border border-amber-400/30 bg-amber-500/5 space-y-3">
                        <div className="text-xs font-bold text-amber-500">
                          Вывод {balance} Robux на ваш аккаунт Roblox
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={withdrawRobloxInput}
                            onChange={(e) => {
                              setWithdrawRobloxInput(e.target.value);
                              setWithdrawRobloxUser(null);
                            }}
                            placeholder="Ваш Roblox Username"
                            className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#080810] text-sm"
                          />
                          <button
                            type="button"
                            disabled={withdrawLookupLoading}
                            onClick={handleLookupWithdrawRoblox}
                            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white/10 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {withdrawLookupLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Search className="w-3.5 h-3.5" />
                            )}
                            <span>Проверить аккаунт</span>
                          </button>
                        </div>

                        {withdrawLookupError && (
                          <div className="text-xs text-rose-500">{withdrawLookupError}</div>
                        )}

                        {withdrawRobloxUser && (
                          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-[#080810] border border-emerald-500/30">
                            <div className="flex items-center gap-2.5">
                              {withdrawRobloxUser.avatarUrl && (
                                <img
                                  src={withdrawRobloxUser.avatarUrl}
                                  alt={withdrawRobloxUser.username}
                                  className="w-9 h-9 rounded-full"
                                />
                              )}
                              <div>
                                <div className="text-sm font-bold text-slate-900 dark:text-white">
                                  {withdrawRobloxUser.displayName} (@{withdrawRobloxUser.username})
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  ID: {withdrawRobloxUser.userId}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={withdrawing}
                              onClick={() => handleWithdrawRobux(promo)}
                              className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{withdrawing ? 'Отправка...' : `Подтвердить вывод ${balance} R$`}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Withdrawal History */}
          {myWithdrawals.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 space-y-3">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Мои заявки на вывод Robux
              </div>
              <div className="space-y-2">
                {myWithdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#080810] flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono-num font-bold text-amber-500 mr-2">
                        +{w.amountRobux} R$
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        Промокод {w.promoCode} → {w.robloxUsername}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-md font-bold ${
                        w.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : w.status === 'rejected'
                          ? 'bg-rose-500/15 text-rose-500'
                          : 'bg-amber-500/15 text-amber-500'
                      }`}
                    >
                      {w.status === 'completed'
                        ? 'Выведено'
                        : w.status === 'rejected'
                        ? 'Отклонено (возвращено)'
                        : 'Ожидает отправки'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
