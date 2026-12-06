import { useState, useEffect, useRef } from 'react';
import {
  X,
  Search,
  CheckCircle2,
  ShieldCheck,
  Copy,
  UploadCloud,
  Trash2,
  RefreshCw,
  FileText,
  AlertCircle,
  Loader2,
  Tag,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { sendTelegramNotify } from '../lib/telegram';
import {
  calculateOrderPricing,
  calculateRobuxFromBudgetUzs,
  convertCurrencyToUzs,
  convertUzsToCurrency,
  formatUzs,
} from '../lib/pricing';
import type {
  CurrencyCode,
  PaymentConfig,
  PaymentMethod,
  PromoCodeRecord,
  RobloxUserLookup,
} from '../types';

export function CheckoutModal() {
  const {
    user,
    profile,
    siteSettings,
    promo100,
    currency,
    setCurrency,
    formatPrice,
    checkoutAmount,
    checkoutModalOpen,
    closeCheckout,
    getIdToken,
    t,
    pushToast,
    wsSocket,
    navigate,
  } = useApp();

  const [step, setStep] = useState<'order' | 'payment' | 'done'>('order');
  const [amount, setAmount] = useState(checkoutAmount);
  const [rawRobuxInput, setRawRobuxInput] = useState(String(checkoutAmount));
  const [rawPayInput, setRawPayInput] = useState('');
  const isEditingPayRef = useRef(false);
  const [robloxInput, setRobloxInput] = useState('');
  const [robloxUser, setRobloxUser] = useState<RobloxUserLookup | null>(null);
  const [robloxConfirmed, setRobloxConfirmed] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');

  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<PromoCodeRecord | null>(null);
  const [promoStatusMsg, setPromoStatusMsg] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('paynet');
  const [creatingOrder, setCreatingOrder] = useState(false);

  const [createdOrderId, setCreatedOrderId] = useState('');
  const [createdOrderNumber, setCreatedOrderNumber] = useState('');
  const [createdPaymentId, setCreatedPaymentId] = useState('');
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [copiedField, setCopiedField] = useState('');

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const min = siteSettings.minRobuxLimit || 40;
  const max = siteSettings.maxRobuxLimit || 100000;

  const pricing = calculateOrderPricing({
    amount,
    settings: siteSettings,
    promo100,
    promoCode: appliedPromo,
  });

  useEffect(() => {
    if (checkoutModalOpen) {
      isEditingPayRef.current = false;
      setAmount(checkoutAmount);
      setRawRobuxInput(String(checkoutAmount));
      setStep('order');
      setRobloxConfirmed(false);
      setLookupError('');
      setUploadError('');
      setReceiptFile(null);
      setReceiptPreviewUrl(null);
      setPromoStatusMsg('');
      if (profile?.robloxUsername && !robloxInput) {
        setRobloxInput(profile.robloxUsername);
      }
    }
  }, [checkoutModalOpen, checkoutAmount, profile?.robloxUsername]);

  useEffect(() => {
    if (!isEditingPayRef.current) {
      const converted = convertUzsToCurrency(pricing.finalPriceUzs, currency);
      setRawPayInput(currency === 'UZS' ? String(Math.round(converted)) : String(converted));
    }
  }, [pricing.finalPriceUzs, currency]);

  if (!checkoutModalOpen || !user) return null;

  const handleModalRobuxChange = (val: string) => {
    isEditingPayRef.current = false;
    const digitsOnly = val.replace(/[^\d]/g, '');
    setRawRobuxInput(digitsOnly);
    const parsed = parseInt(digitsOnly, 10);
    if (!Number.isNaN(parsed)) {
      setAmount(Math.max(min, Math.min(max, parsed)));
    }
  };

  const handleModalRobuxBlur = () => {
    const parsed = parseInt(rawRobuxInput, 10);
    const clamped = Number.isNaN(parsed) ? min : Math.max(min, Math.min(max, parsed));
    setAmount(clamped);
    setRawRobuxInput(String(clamped));
  };

  const handleModalPayChange = (val: string) => {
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
      setRawRobuxInput(String(nextRobux));
    }
  };

  const handleModalPayBlur = () => {
    isEditingPayRef.current = false;
    const converted = convertUzsToCurrency(pricing.finalPriceUzs, currency);
    setRawPayInput(currency === 'UZS' ? String(Math.round(converted)) : String(converted));
  };

  const handleRobloxLookup = async () => {
    const clean = robloxInput.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
      setLookupError('Введите корректный Roblox Username (3–20 символов: буквы, цифры, _).');
      return;
    }
    setLookupLoading(true);
    setLookupError('');
    setRobloxUser(null);
    setRobloxConfirmed(false);

    try {
      const resp = await fetch(`/api/roblox/user?username=${encodeURIComponent(clean)}`);
      const data = await resp.json();
      if (!resp.ok) {
        setLookupError(data.error || 'Аккаунт Roblox не найден.');
      } else {
        setRobloxUser(data as RobloxUserLookup);
      }
    } catch {
      setLookupError('Не удалось связаться с Roblox API.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleApplyPromo = async () => {
    const code = promoCodeInput.trim().toUpperCase();
    if (!code) return;
    setPromoStatusMsg('');
    try {
      const snap = await getDoc(doc(db, 'promo_codes', code));
      if (!snap.exists()) {
        setAppliedPromo(null);
        setPromoStatusMsg('Промокод не найден.');
        return;
      }
      const promo = { id: snap.id, ...(snap.data() as Omit<PromoCodeRecord, 'id'>) };
      if (!promo.isActive) {
        setAppliedPromo(null);
        setPromoStatusMsg('Промокод отключён.');
        return;
      }
      if (promo.usedCount >= promo.maxUses) {
        setAppliedPromo(null);
        setPromoStatusMsg('Лимит использований промокода исчерпан.');
        return;
      }
      if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
        setAppliedPromo(null);
        setPromoStatusMsg('Срок действия промокода истёк.');
        return;
      }
      if (promo.creatorUid && promo.creatorUid === user.uid) {
        setAppliedPromo(null);
        setPromoStatusMsg('Нельзя использовать собственный реферальный промокод.');
        return;
      }
      setAppliedPromo(promo);
      const minNote =
        promo.minOrderRobux && amount < promo.minOrderRobux
          ? ` (скидка активируется от ${promo.minOrderRobux} R$)`
          : promo.minOrderRobux
          ? ` (от ${promo.minOrderRobux} R$)`
          : '';
      setPromoStatusMsg(
        `Промокод применён${minNote}: ${
          promo.discountPercent ? `-${promo.discountPercent}% ` : ''
        }${promo.discountFixedUzs ? `-${formatUzs(promo.discountFixedUzs)} сум ` : ''}${
          promo.bonusRobux ? `+${promo.bonusRobux} R$` : ''
        }`
      );
    } catch {
      setPromoStatusMsg('Не удалось проверить промокод.');
    }
  };

  const handleCreateOrder = async () => {
    if (!robloxUser || !robloxConfirmed) {
      setLookupError('Сначала найдите и подтвердите ваш аккаунт Roblox.');
      return;
    }

    setCreatingOrder(true);
    try {
      const orderRef = doc(collection(db, 'orders'));
      const paymentRef = doc(collection(db, 'payments'));
      const orderNumber = `RX-${Math.floor(100000 + Math.random() * 900000)}`;

      const promoQualifies = Boolean(
        appliedPromo && (!appliedPromo.minOrderRobux || pricing.amount >= appliedPromo.minOrderRobux)
      );

      await setDoc(orderRef, {
        orderNumber,
        userId: user.uid,
        userEmail: user.email || `${user.uid}@robux.us`,
        robloxUsername: robloxUser.username,
        robloxUserId: robloxUser.userId,
        robloxDisplayName: robloxUser.displayName,
        robloxAvatar: robloxUser.avatarUrl || '',
        robuxAmount: pricing.amount,
        bonusRobux: pricing.bonusRobux,
        promoBonusRobux: pricing.promoCodeBonusRobux,
        totalRobux: pricing.totalRobux,
        basePriceUzs: pricing.basePriceUzs,
        discountUzs: pricing.basePriceUzs - pricing.finalPriceUzs,
        totalPriceUzs: pricing.finalPriceUzs,
        promoCode: promoQualifies && appliedPromo ? appliedPromo.code : '',
        paymentMethod,
        status: 'pending_payment',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(paymentRef, {
        orderId: orderRef.id,
        orderNumber,
        userId: user.uid,
        method: paymentMethod,
        amountUzs: pricing.finalPriceUzs,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Save linked Roblox username on profile
      try {
        await updateDoc(doc(db, 'profiles', user.uid), {
          robloxUsername: robloxUser.username,
          robloxUserId: robloxUser.userId,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-critical
      }

      // Record +100 Robux promo usage (unlimited across repeat orders)
      if (pricing.isPromo100Applied) {
        try {
          await runTransaction(db, async (tx) => {
            const pRef = doc(db, 'promotions', 'plus_100_robux');
            const pSnap = await tx.get(pRef);
            if (pSnap.exists()) {
              const pData = pSnap.data();
              const nextClaimed = (pData.claimedCount || 0) + 1;
              tx.update(pRef, {
                claimedCount: nextClaimed,
                updatedAt: serverTimestamp(),
              });
            }
          });
          await setDoc(doc(collection(db, 'bonuses')), {
            userId: user.uid,
            type: 'promo_100',
            amountRobux: pricing.bonusRobux,
            orderId: orderRef.id,
            description: `Акция +${pricing.bonusRobux} Robux к заказу ${orderNumber}`,
            createdAt: serverTimestamp(),
          });
        } catch {
          // Non-blocking if campaign doc not seeded yet
        }
      }

      // Increment promo code usage if applied and threshold met
      if (appliedPromo && promoQualifies) {
        try {
          await updateDoc(doc(db, 'promo_codes', appliedPromo.code), {
            usedCount: appliedPromo.usedCount + 1,
            updatedAt: serverTimestamp(),
          });
          if (appliedPromo.bonusRobux > 0) {
            await setDoc(doc(collection(db, 'bonuses')), {
              userId: user.uid,
              type: 'promo_code',
              amountRobux: appliedPromo.bonusRobux,
              orderId: orderRef.id,
              description: `Промокод ${appliedPromo.code} (${orderNumber})`,
              createdAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-blocking
        }
      }

      // Create user notification
      await setDoc(doc(collection(db, 'notifications')), {
        userId: user.uid,
        type: 'order',
        title: `Заказ ${orderNumber} создан`,
        body: `Ожидает оплаты ${formatUzs(pricing.finalPriceUzs)} сум (${pricing.totalRobux} R$).`,
        isMarketing: false,
        isRead: false,
        linkTab: 'orders',
        createdAt: serverTimestamp(),
      });

      // Notify admins over WebSocket & Telegram
      if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
        wsSocket.send(JSON.stringify({ type: 'order:new', orderNumber }));
      }
      void sendTelegramNotify(getIdToken, {
        event: 'order_new',
        orderNumber,
        robloxUsername: robloxUser.username,
        totalRobux: pricing.totalRobux,
        totalPriceUzs: pricing.finalPriceUzs,
        paymentMethod,
      });

      // Fetch payment requisites securely
      const token = await getIdToken();
      if (token) {
        const payResp = await fetch('/api/config/payment', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (payResp.ok) {
          setPaymentConfig((await payResp.json()) as PaymentConfig);
        }
      }

      setCreatedOrderId(orderRef.id);
      setCreatedOrderNumber(orderNumber);
      setCreatedPaymentId(paymentRef.id);
      setStep('payment');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'orders');
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleFileSelect = (file: File | null) => {
    setUploadError('');
    if (!file) {
      setReceiptFile(null);
      setReceiptPreviewUrl(null);
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setUploadError('Поддерживаются только PNG, JPG, JPEG, WEBP и PDF.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Максимальный размер файла — 10 МБ.');
      return;
    }
    setReceiptFile(file);
    if (file.type.startsWith('image/')) {
      setReceiptPreviewUrl(URL.createObjectURL(file));
    } else {
      setReceiptPreviewUrl(null);
    }
  };

  const handleSubmitReceipt = async () => {
    if (!receiptFile || !createdOrderId) return;
    setUploadingReceipt(true);
    setUploadError('');

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Требуется авторизация');

      const formData = new FormData();
      formData.append('file', receiptFile);

      const uploadResp = await fetch('/api/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const uploaded = await uploadResp.json();
      if (!uploadResp.ok) {
        setUploadError(uploaded.error || 'Не удалось загрузить чек.');
        return;
      }

      await setDoc(doc(db, 'receipts', uploaded.fileId), {
        receiptId: uploaded.fileId,
        orderId: createdOrderId,
        orderNumber: createdOrderNumber,
        userId: user.uid,
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        fileSize: uploaded.fileSize,
        status: 'submitted',
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'orders', createdOrderId), {
        status: 'receipt_sent',
        receiptId: uploaded.fileId,
        receiptFileName: uploaded.fileName,
        receiptMimeType: uploaded.mimeType,
        updatedAt: serverTimestamp(),
      });

      if (createdPaymentId) {
        await updateDoc(doc(db, 'payments', createdPaymentId), {
          status: 'submitted',
          updatedAt: serverTimestamp(),
        });
      }

      await setDoc(doc(collection(db, 'notifications')), {
        userId: user.uid,
        type: 'receipt',
        title: `Чек по заказу ${createdOrderNumber} отправлен`,
        body: 'Администратор проверит чек в ближайшее время. Сама загрузка не подтверждает оплату.',
        isMarketing: false,
        isRead: false,
        linkTab: 'orders',
        createdAt: serverTimestamp(),
      });

      if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
        wsSocket.send(JSON.stringify({ type: 'order:receipt', orderNumber: createdOrderNumber }));
      }
      void sendTelegramNotify(getIdToken, {
        event: 'order_receipt',
        orderNumber: createdOrderNumber,
        fileName: uploaded.fileName,
        amountLabel: `${formatUzs(pricing.finalPriceUzs)} сум`,
        paymentMethod,
      });

      pushToast('Чек отправлен на проверку!', `Заказ ${createdOrderNumber}`, 'success');
      setStep('done');
    } catch (err: any) {
      setUploadError(err?.message || 'Ошибка при отправке чека');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const copyText = (val: string, label: string) => {
    navigator.clipboard.writeText(val);
    setCopiedField(label);
    setTimeout(() => setCopiedField(''), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 sm:p-8 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
        <button
          onClick={closeCheckout}
          aria-label="Close"
          className="absolute right-5 top-5 p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {step === 'order' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
              <div>
                <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                  {t('order_modal_title')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>{t('order_no_password_note')}</span>
                </p>
              </div>

              <div className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#080810]">
                {(['UZS', 'USD', 'RUB'] as CurrencyCode[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`px-2.5 py-1 rounded-lg font-mono-num text-xs font-bold transition-colors cursor-pointer ${
                      currency === cur
                        ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Robux Count or Custom Payment Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">
                  {t('calc_amount')}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={rawRobuxInput}
                    onChange={(e) => handleModalRobuxChange(e.target.value)}
                    onBlur={handleModalRobuxBlur}
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm font-mono-num font-bold text-slate-900 dark:text-white"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-500">
                    R$
                  </span>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">
                  {t('calc_pay_amount')} ({currency})
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={rawPayInput}
                    onChange={(e) => handleModalPayChange(e.target.value)}
                    onBlur={handleModalPayBlur}
                    className="w-full px-3.5 py-2.5 pr-12 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm font-mono-num font-bold text-slate-900 dark:text-white"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-violet-600 dark:text-amber-400">
                    {currency === 'UZS' ? t('uzs') : currency}
                  </span>
                </div>
              </div>
            </div>

            {/* Roblox Username Verification */}
            <div className="space-y-3">
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-200 block">
                {t('order_roblox_user')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={robloxInput}
                  onChange={(e) => setRobloxInput(e.target.value)}
                  placeholder="Например: Builderman"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={lookupLoading}
                  onClick={handleRobloxLookup}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {lookupLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>{t('order_check_roblox')}</span>
                </button>
              </div>

              {lookupError && (
                <div className="text-xs text-rose-500 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{lookupError}</span>
                </div>
              )}

              {robloxUser && (
                <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 space-y-3">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={robloxUser.avatarUrl || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg'}
                      alt={robloxUser.username}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-2xl object-cover bg-slate-900 border border-white/10"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {robloxUser.displayName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        @{robloxUser.username} · ID: <span className="font-mono-num">{robloxUser.userId}</span>
                      </div>
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={robloxConfirmed}
                      onChange={(e) => setRobloxConfirmed(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-500"
                    />
                    <span>{t('order_confirm_account')}</span>
                  </label>
                </div>
              )}
            </div>

            {/* Promo Code */}
            <div>
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-200 block mb-2">
                {t('order_promo_code')}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                    placeholder="ROBUXUZ"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm font-mono-num uppercase text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-sm font-semibold text-slate-800 dark:text-white cursor-pointer"
                >
                  {t('order_apply_promo')}
                </button>
              </div>
              {promoStatusMsg && (
                <div className="mt-1.5 text-xs text-amber-500 font-medium">{promoStatusMsg}</div>
              )}
              {appliedPromo?.minOrderRobux && pricing.amount < appliedPromo.minOrderRobux ? (
                <div className="mt-1 text-xs text-rose-500 font-medium">
                  Для скидки по коду {appliedPromo.code} выберите от {formatUzs(appliedPromo.minOrderRobux)} R$.
                </div>
              ) : null}
            </div>

            {/* Payment Method Cards */}
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-3">
                Способ оплаты
              </div>
              <div className="grid grid-cols-3 gap-3">
                {(['click', 'payme', 'paynet'] as PaymentMethod[]).map((method) => {
                  const active = paymentMethod === method;
                  return (
                    <div key={method} className="relative pt-3">
                      {method === 'paynet' && (
                        <span className="absolute top-0 left-1/2 -translate-x-1/2 z-10 px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-bold whitespace-nowrap">
                          {t('pay_best')}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`w-full py-3.5 px-3 rounded-2xl border text-center font-display font-bold text-sm transition-all cursor-pointer capitalize ${
                          active
                            ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-white ring-2 ring-violet-500/40'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {method}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Order Totals */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#080810] border border-slate-200 dark:border-white/10 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">{t('calc_base_robux')}</span>
                <span className="font-mono-num font-bold">{formatUzs(pricing.amount)} R$</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{t('calc_bonus_robux')}</span>
                <span className="font-mono-num font-bold text-amber-500">
                  +{formatUzs(pricing.bonusRobux + pricing.promoCodeBonusRobux)} R$
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{t('calc_total_robux')}</span>
                <span className="font-mono-num font-extrabold text-violet-600 dark:text-violet-400">
                  {formatUzs(pricing.totalRobux)} R$
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-baseline justify-between text-base">
                <span className="font-semibold">{t('calc_total_price')}</span>
                <div className="text-right">
                  <div className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                    {formatPrice(pricing.finalPriceUzs)}
                  </div>
                  {currency !== 'UZS' && (
                    <div className="text-[11px] font-mono-num text-slate-500">
                      ≈ {formatUzs(pricing.finalPriceUzs)} {t('uzs')}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={creatingOrder || !robloxUser || !robloxConfirmed}
              onClick={handleCreateOrder}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-display font-bold text-base shadow-lg disabled:opacity-45 cursor-pointer"
            >
              {creatingOrder ? 'Создание заказа...' : t('order_create_btn')}
            </button>
          </div>
        )}

        {step === 'payment' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
              <div>
                <div className="text-xs font-mono-num text-amber-500 font-bold mb-1">
                  {createdOrderNumber} · {paymentMethod.toUpperCase()}
                </div>
                <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                  {t('payment_modal_title')}
                </h2>
              </div>

              <div className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#080810]">
                {(['UZS', 'USD', 'RUB'] as CurrencyCode[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`px-2.5 py-1 rounded-lg font-mono-num text-xs font-bold transition-colors cursor-pointer ${
                      currency === cur
                        ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080810] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{t('calc_total_price')}</span>
                <div className="text-right">
                  <div className="font-mono-num text-xl font-extrabold text-amber-500">
                    {formatPrice(pricing.finalPriceUzs)}
                  </div>
                  {currency !== 'UZS' && (
                    <div className="text-xs font-mono-num text-slate-500">
                      {t('payment_equiv_uzs')}: {formatUzs(pricing.finalPriceUzs)} {t('uzs')}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5 text-sm">
                <div className="text-xs font-semibold text-slate-500">{t('payment_requisites')}</div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                    {paymentConfig?.paymentCardNumber || '4140 8400 0495 6894'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(paymentConfig?.paymentCardNumber || '4140 8400 0495 6894', 'card')
                    }
                    className="px-3 py-1.5 rounded-lg bg-violet-600/15 text-violet-600 dark:text-amber-300 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedField === 'card' ? t('payment_copied') : t('payment_copy')}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                    {t('payment_phone_label')}: {paymentConfig?.paymentPhone || '+998 93 934 02 08'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(paymentConfig?.paymentPhone || '+998 93 934 02 08', 'phone')
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedField === 'phone' ? t('payment_copied') : t('payment_phone_label')}</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>{t('payment_holder')}: {paymentConfig?.paymentHolderName || 'продавец'}</span>
                  <span>Поддержка: {paymentConfig?.supportTelegram || siteSettings.supportTelegram}</span>
                </div>
              </div>
            </div>

            {/* Drag and Drop Receipt Upload */}
            <div className="space-y-3">
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t('receipt_upload_title')}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleFileSelect(e.dataTransfer.files?.[0] || null);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                  dragging
                    ? 'border-violet-500 bg-violet-500/10'
                    : 'border-slate-300 dark:border-white/15 hover:border-violet-400 bg-slate-50 dark:bg-[#080810]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                />
                <UploadCloud className="w-8 h-8 mx-auto text-violet-500 mb-2" />
                <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {t('receipt_drop_hint')}
                </div>
                <div className="text-xs text-slate-500 mt-1">PNG, JPG, JPEG, WEBP, PDF · max 10 MB</div>
              </div>

              {receiptFile && (
                <div className="p-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080810] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {receiptPreviewUrl ? (
                      <img
                        src={receiptPreviewUrl}
                        alt="Receipt preview"
                        className="w-14 h-14 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-violet-500/15 flex items-center justify-center shrink-0">
                        <FileText className="w-6 h-6 text-violet-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate text-slate-900 dark:text-white">
                        {receiptFile.name}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        {(receiptFile.size / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
                      title="Заменить"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFileSelect(null)}
                      className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      title="Удалить"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="text-xs text-rose-500 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" />
                  <span>{uploadError}</span>
                </div>
              )}

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('receipt_note')}
              </p>

              <button
                type="button"
                disabled={!receiptFile || uploadingReceipt}
                onClick={handleSubmitReceipt}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-blue-600 text-white font-display font-bold text-base disabled:opacity-45 cursor-pointer"
              >
                {uploadingReceipt ? 'Загрузка чека...' : t('receipt_submit_btn')}
              </button>
            </div>
          </div>
        )}

        {step === 'done' && (
          <div className="py-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h3 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              Чек отправлен на проверку!
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              Заказ <span className="font-mono-num font-bold">{createdOrderNumber}</span> сохранён. Вы можете отслеживать статус выполнения в разделе «Мои покупки».
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={() => {
                  closeCheckout();
                  navigate('orders');
                }}
                className="px-6 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
              >
                Перейти в Мои покупки
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
