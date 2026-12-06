import { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  BarChart3,
  Clock,
  CheckCircle2,
  XCircle,
  Users,
  FileText,
  MessageSquare,
  Tag,
  Sparkles,
  Sliders,
  CreditCard,
  Settings,
  Download,
  Send,
  Trash2,
  LogOut,
  Bot,
  Copy,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import { apiFetch, apiJson } from '../lib/api';
import { useApp } from '../context/AppContext';
import { DEFAULT_PROMO_EXPIRES_AT, formatUzs } from '../lib/pricing';
import { ORDER_STATUS_LABELS } from '../i18n/translations';
import { SecureFilePreview } from './SecureFilePreview';
import type {
  AdminLogRecord,
  ChatMessageRecord,
  OrderRecord,
  OrderStatus,
  PaymentConfig,
  PromoCodeRecord,
  PromoWithdrawalRecord,
  ReceiptRecord,
  UserRecord,
} from '../types';

type AdminSection =
  | 'stats'
  | 'new_orders'
  | 'review_orders'
  | 'completed_orders'
  | 'rejected_orders'
  | 'users'
  | 'receipts'
  | 'messages'
  | 'promocodes'
  | 'promotions'
  | 'pricing'
  | 'payments'
  | 'settings';

export function AdminPage() {
  const {
    user,
    isAdmin,
    orders,
    siteSettings,
    promo100,
    language,
    getIdToken,
    setAuthModalOpen,
    refreshPublicData,
    refreshUserData,
    pushToast,
    wsEventTick,
    navigate,
  } = useApp();

  const [adminSession, setAdminSession] = useState<string>('');
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    needsBootstrap: boolean;
    hasTotpConfigured: boolean;
  }>({ loading: true, needsBootstrap: false, hasTotpConfigured: false });

  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [section, setSection] = useState<AdminSection>('stats');

  // Admin data streams
  const [allUsers, setAllUsers] = useState<UserRecord[]>([]);
  const [allReceipts, setAllReceipts] = useState<ReceiptRecord[]>([]);
  const [allMessages, setAllMessages] = useState<ChatMessageRecord[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCodeRecord[]>([]);
  const [promoWithdrawals, setPromoWithdrawals] = useState<PromoWithdrawalRecord[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLogRecord[]>([]);

  // Chat reply state
  const [activeChatUid, setActiveChatUid] = useState<string>('');
  const [adminReplyText, setAdminReplyText] = useState('');

  // Promo code creation form
  const [newCode, setNewCode] = useState('');
  const [newDiscountPct, setNewDiscountPct] = useState(0);
  const [newDiscountFixed, setNewDiscountFixed] = useState(0);
  const [newBonusRobux, setNewBonusRobux] = useState(50);
  const [newMaxUses, setNewMaxUses] = useState(100);
  const [newExpires, setNewExpires] = useState('');

  // Editable settings states
  const [priceForm, setPriceForm] = useState({
    minRobuxLimit: siteSettings.minRobuxLimit,
    maxRobuxLimit: siteSettings.maxRobuxLimit,
    pricePer80: siteSettings.pricePer80,
    rateLow: siteSettings.rateLow,
    rateHigh: siteSettings.rateHigh,
  });

  const toDateInput = (iso?: string) => (iso || DEFAULT_PROMO_EXPIRES_AT).slice(0, 10);

  const [promoForm, setPromoForm] = useState({
    oldPriceUzs: promo100.oldPriceUzs,
    promoPriceUzs: promo100.promoPriceUzs,
    bonusAmount: promo100.bonusAmount,
    maxClaims: promo100.maxClaims,
    expiresAtDate: toDateInput(promo100.expiresAt),
    isActive: promo100.isActive,
    secretTargetUsers: siteSettings.secretTargetUsers,
    secretTargetOrders: siteSettings.secretTargetOrders,
    secretBonusRobux: siteSettings.secretBonusRobux,
  });

  const [payForm, setPayForm] = useState<PaymentConfig>({
    paymentCardNumber: '4140 8400 0495 6894',
    paymentPhone: '+998 93 934 02 08',
    paymentHolderName: 'продавец',
    supportTelegram: siteSettings.supportTelegram || '@robuxuz_support',
  });

  const [tgStatus, setTgStatus] = useState<{
    configured: boolean;
    botRunning: boolean;
    botUsername: string;
    botName: string;
    maskedToken: string;
    adminChatId: string;
    adminUsername: string;
    miniAppUrl: string;
    miniAppHttpsValid: boolean;
    deliveryMode?: 'auto' | 'webhook' | 'polling';
    activeMode?: 'webhook' | 'polling' | 'stopped';
    webhookUrl?: string;
    lastError: string;
  } | null>(null);
  const [tgTokenInput, setTgTokenInput] = useState('');
  const [tgAdminChatInput, setTgAdminChatInput] = useState('');
  const [tgMiniAppUrlInput, setTgMiniAppUrlInput] = useState('');
  const [tgDeliveryMode, setTgDeliveryMode] = useState<'auto' | 'webhook' | 'polling'>('auto');
  const [tgLinkCode, setTgLinkCode] = useState('');
  const [tgBusy, setTgBusy] = useState(false);

  useEffect(() => {
    setPriceForm({
      minRobuxLimit: siteSettings.minRobuxLimit,
      maxRobuxLimit: siteSettings.maxRobuxLimit,
      pricePer80: siteSettings.pricePer80,
      rateLow: siteSettings.rateLow,
      rateHigh: siteSettings.rateHigh,
    });
    setPromoForm((prev) => ({
      ...prev,
      oldPriceUzs: promo100.oldPriceUzs,
      promoPriceUzs: promo100.promoPriceUzs,
      bonusAmount: promo100.bonusAmount,
      maxClaims: promo100.maxClaims,
      expiresAtDate: toDateInput(promo100.expiresAt),
      isActive: promo100.isActive,
      secretTargetUsers: siteSettings.secretTargetUsers,
      secretTargetOrders: siteSettings.secretTargetOrders,
      secretBonusRobux: siteSettings.secretBonusRobux,
    }));
  }, [siteSettings, promo100]);

  // Check admin auth status
  useEffect(() => {
    if (!user || !isAdmin) {
      setAuthStatus({ loading: false, needsBootstrap: false, hasTotpConfigured: false });
      return;
    }

    let cancelled = false;
    const check = async () => {
      try {
        const token = await getIdToken();
        if (!token) {
          if (!cancelled) {
            setAuthStatus({ loading: false, needsBootstrap: false, hasTotpConfigured: false });
          }
          return;
        }
        const resp = await fetch('/api/admin/auth/status', {
          headers: {
            Authorization: `Bearer ${token}`,
            ...(adminSession ? { 'X-Admin-Session': adminSession } : {}),
          },
        });
        if (resp.ok) {
          const data = await resp.json();
          if (!cancelled) {
            setAuthStatus({
              loading: false,
              needsBootstrap: Boolean(data.needsBootstrap),
              hasTotpConfigured: Boolean(data.hasTotpConfigured),
            });
          }
        } else if (!cancelled) {
          setAuthStatus({ loading: false, needsBootstrap: false, hasTotpConfigured: false });
          setAuthError('Не удалось проверить статус администратора на сервере');
        }
      } catch {
        if (!cancelled) {
          setAuthStatus({ loading: false, needsBootstrap: false, hasTotpConfigured: false });
        }
      }
    };
    check();
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, getIdToken, adminSession]);

  const fetchTelegramStatus = async () => {
    if (!adminSession || !user) return;
    const token = await getIdToken();
    if (!token) return;
    const resp = await fetch('/api/admin/telegram', {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Admin-Session': adminSession,
      },
    });
    if (resp.ok) {
      const data = await resp.json();
      setTgStatus(data);
      setTgAdminChatInput(data.adminChatId || '');
      setTgMiniAppUrlInput(data.miniAppUrl || '');
      if (data.deliveryMode === 'auto' || data.deliveryMode === 'webhook' || data.deliveryMode === 'polling') {
        setTgDeliveryMode(data.deliveryMode);
      }
    }
  };

  // Load payment & Telegram bot config once admin session is unlocked
  useEffect(() => {
    if (!adminSession || !user) return;
    getIdToken().then(async (token) => {
      if (!token) return;
      const [payResp, tgResp] = await Promise.all([
        fetch('/api/config/payment', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/admin/telegram', {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Admin-Session': adminSession,
          },
        }),
      ]);
      if (payResp.ok) {
        setPayForm((await payResp.json()) as PaymentConfig);
      }
      if (tgResp.ok) {
        const data = await tgResp.json();
        setTgStatus(data);
        setTgAdminChatInput(data.adminChatId || '');
        setTgMiniAppUrlInput(data.miniAppUrl || '');
        if (data.deliveryMode === 'auto' || data.deliveryMode === 'webhook' || data.deliveryMode === 'polling') {
          setTgDeliveryMode(data.deliveryMode);
        }
      }
    });
  }, [adminSession, user, getIdToken]);

  const fetchAdminDataset = async (session = adminSession) => {
    if (!isAdmin || !session) return;
    try {
      const data = await apiJson<{
        users: UserRecord[];
        orders: OrderRecord[];
        receipts: ReceiptRecord[];
        messages: ChatMessageRecord[];
        promoCodes: PromoCodeRecord[];
        promoWithdrawals: PromoWithdrawalRecord[];
        adminLogs: AdminLogRecord[];
      }>('/api/admin/data', {
        headers: { 'X-Admin-Session': session },
      });
      setAllUsers(data.users || []);
      setAllReceipts(data.receipts || []);
      setAllMessages(data.messages || []);
      setPromoCodes(data.promoCodes || []);
      setPromoWithdrawals(data.promoWithdrawals || []);
      setAdminLogs(data.adminLogs || []);
    } catch (err: any) {
      pushToast('Ошибка загрузки данных админки', err?.message, 'error');
    }
  };

  // Load admin data when 2FA session is unlocked or WebSocket events arrive
  useEffect(() => {
    if (!isAdmin || !adminSession) return;
    void fetchAdminDataset(adminSession);
  }, [isAdmin, adminSession, wsEventTick]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <Lock className="w-12 h-12 mx-auto text-amber-500" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Вход в админ-кабинет
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Доступ разрешён только для администраторского аккаунта{' '}
          <span className="font-semibold text-slate-900 dark:text-white">
            sayidolimxon.sultanov@gmail.com
          </span>
          .
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setAuthModalOpen(true)}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 text-white font-semibold text-sm cursor-pointer shadow-lg shadow-teal-600/20"
          >
            Войти по Email и паролю
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <XCircle className="w-12 h-12 mx-auto text-rose-500" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Доступ запрещён (403)
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          Вы вошли как <strong className="text-slate-800 dark:text-slate-200">{user.email}</strong>. Админ-кабинет привязан только к{' '}
          <strong className="text-slate-800 dark:text-slate-200">sayidolimxon.sultanov@gmail.com</strong>.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setAuthModalOpen(true)}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 text-white text-sm font-semibold cursor-pointer"
          >
            Войти в другой аккаунт
          </button>
          <button
            onClick={() => navigate('home')}
            className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-white/10 text-sm font-semibold cursor-pointer"
          >
            На главную
          </button>
        </div>
      </div>
    );
  }

  // Admin 2nd-factor Authentication / Bootstrap Gate
  if (!adminSession) {
    const handleBootstrap = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthError('');
      setAuthBusy(true);
      try {
        const token = await getIdToken();
        const resp = await fetch('/api/admin/auth/bootstrap', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ password: bootstrapPassword }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setAuthError(data.error || 'Ошибка настройки');
        } else {
          setAdminSession(data.sessionToken);
          pushToast('Пароль администратора настроен', undefined, 'success');
        }
      } catch {
        setAuthError('Сбой соединения с сервером');
      } finally {
        setAuthBusy(false);
      }
    };

    const handleVerifyPassword = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthError('');
      setAuthBusy(true);
      try {
        const token = await getIdToken();
        const resp = await fetch('/api/admin/auth/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ password: loginPassword }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setAuthError(data.error || 'Неверный пароль администратора');
        } else {
          setAdminSession(data.sessionToken);
          pushToast('Вход в админ-кабинет выполнен', undefined, 'success');
        }
      } catch {
        setAuthError('Сбой соединения');
      } finally {
        setAuthBusy(false);
      }
    };

    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="rounded-3xl border border-amber-500/30 bg-white dark:bg-[#10101C] p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                {authStatus.needsBootstrap
                  ? 'Первичная настройка админ-доступа'
                  : 'Вход в админ-кабинет'}
              </h1>
              <div className="text-xs text-slate-500">{user.email}</div>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500">
              {authError}
            </div>
          )}

          {authStatus.loading ? (
            <div className="text-sm text-slate-500 py-4">Проверка статуса сервера...</div>
          ) : authStatus.needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Задайте надёжный пароль администратора (от 8 символов) — он сохранится на сервере в хешированном виде (scrypt).
              </p>
              <input
                type="password"
                required
                minLength={8}
                value={bootstrapPassword}
                onChange={(e) => setBootstrapPassword(e.target.value)}
                placeholder="Пароль администратора (мин. 8 символов)"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                {authBusy ? 'Сохранение...' : 'Сохранить пароль и войти'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyPassword} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1">
                  Пароль администратора
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white font-bold text-sm cursor-pointer"
              >
                {authBusy ? 'Проверка...' : 'Подтвердить вход'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // --- Order Status Mutation ---
  const handleOrderStatusChange = async (
    order: OrderRecord,
    nextStatus: OrderStatus,
    note?: string
  ) => {
    try {
      await apiJson(`/api/admin/orders/${encodeURIComponent(order.id)}/status`, {
        method: 'PATCH',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({
          status: nextStatus,
          ...(note !== undefined ? { adminNote: note } : {}),
        }),
      });
      await Promise.all([fetchAdminDataset(), refreshUserData(), refreshPublicData()]);
      pushToast('Статус заказа обновлён', `${order.orderNumber} -> ${ORDER_STATUS_LABELS[language][nextStatus]}`, 'success');
    } catch (err: any) {
      pushToast('Ошибка обновления статуса', err?.message, 'error');
    }
  };

  // Grouped chat threads
  const chatThreads = Array.from(
    allMessages.reduce((map, msg) => {
      const list = map.get(msg.chatUserId) || [];
      list.push(msg);
      map.set(msg.chatUserId, list);
      return map;
    }, new Map<string, ChatMessageRecord[]>())
  );

  const selectedThreadMessages = activeChatUid
    ? allMessages.filter((m) => m.chatUserId === activeChatUid)
    : [];

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChatUid || !adminReplyText.trim() || !user) return;
    try {
      await apiJson('/api/admin/messages', {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({
          chatUserId: activeChatUid,
          text: adminReplyText.trim(),
        }),
      });
      setAdminReplyText('');
      await fetchAdminDataset();
    } catch (err: any) {
      pushToast('Ошибка отправки ответа', err?.message, 'error');
    }
  };

  const handleCreatePromoCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (clean.length < 2) return;
    try {
      await apiJson('/api/admin/promocodes', {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({
          code: clean,
          discountPercent: Number(newDiscountPct) || 0,
          discountFixedUzs: Number(newDiscountFixed) || 0,
          bonusRobux: Number(newBonusRobux) || 0,
          maxUses: Math.max(1, Number(newMaxUses) || 1),
          ...(newExpires ? { expiresAt: newExpires } : {}),
        }),
      });
      setNewCode('');
      await fetchAdminDataset();
      pushToast(`Промокод ${clean} создан`, undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка создания промокода', err?.message, 'error');
    }
  };

  const handleApprovePaidPromo = async (promo: PromoCodeRecord) => {
    try {
      await apiJson(`/api/admin/promocodes/${encodeURIComponent(promo.code)}/verify`, {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({ action: 'approve' }),
      });
      await fetchAdminDataset();
      pushToast(`Промокод ${promo.code} активирован`, undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка активации промокода', err?.message, 'error');
    }
  };

  const handleRejectPaidPromo = async (promo: PromoCodeRecord) => {
    try {
      await apiJson(`/api/admin/promocodes/${encodeURIComponent(promo.code)}/verify`, {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({ action: 'reject' }),
      });
      await fetchAdminDataset();
      pushToast(`Оплата ${promo.code} отклонена`, undefined, 'info');
    } catch (err: any) {
      pushToast('Ошибка отклонения', err?.message, 'error');
    }
  };

  const handleResolvePromoWithdrawal = async (
    w: PromoWithdrawalRecord,
    nextStatus: 'completed' | 'rejected'
  ) => {
    try {
      await apiJson(`/api/admin/withdrawals/${encodeURIComponent(w.id)}/resolve`, {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({ status: nextStatus }),
      });
      await fetchAdminDataset();
      pushToast(
        nextStatus === 'completed' ? 'Вывод отмечен выполненным' : 'Заявка отклонена, R$ возвращены',
        undefined,
        'success'
      );
    } catch (err: any) {
      pushToast('Ошибка обработки вывода', err?.message, 'error');
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/admin/pricing', {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({
          minRobuxLimit: Number(priceForm.minRobuxLimit),
          maxRobuxLimit: Number(priceForm.maxRobuxLimit),
          pricePer80: Number(priceForm.pricePer80),
          rateLow: Number(priceForm.rateLow),
          rateHigh: Number(priceForm.rateHigh),
        }),
      });
      await Promise.all([refreshPublicData(), fetchAdminDataset()]);
      pushToast('Настройки цен и лимитов сохранены', undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка сохранения цен', err?.message, 'error');
    }
  };

  const handleSavePromotions = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const nextExpiresAt = promoForm.expiresAtDate
        ? `${promoForm.expiresAtDate}T23:59:59+05:00`
        : DEFAULT_PROMO_EXPIRES_AT;
      await apiJson('/api/admin/promotions', {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify({
          oldPriceUzs: Number(promoForm.oldPriceUzs),
          promoPriceUzs: Number(promoForm.promoPriceUzs),
          bonusAmount: Number(promoForm.bonusAmount),
          expiresAt: nextExpiresAt,
          isActive: promoForm.isActive,
          secretTargetUsers: Number(promoForm.secretTargetUsers),
          secretTargetOrders: Number(promoForm.secretTargetOrders),
          secretBonusRobux: Number(promoForm.secretBonusRobux),
        }),
      });
      await Promise.all([refreshPublicData(), fetchAdminDataset()]);
      pushToast('Акции и секретный бонус обновлены', undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка сохранения акций', err?.message, 'error');
    }
  };

  const handleSavePaymentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/admin/payment-config', {
        method: 'POST',
        headers: { 'X-Admin-Session': adminSession },
        body: JSON.stringify(payForm),
      });
      await Promise.all([refreshPublicData(), fetchAdminDataset()]);
      pushToast('Реквизиты и Telegram сохранены', undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка сохранения реквизитов', err?.message, 'error');
    }
  };

  const handleDownloadBackup = async () => {
    const resp = await apiFetch('/api/admin/backup', {
      method: 'POST',
      headers: { 'X-Admin-Session': adminSession },
      body: JSON.stringify({}),
    });
    if (resp.ok) {
      const data = await resp.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `starpay-backup-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      await fetchAdminDataset();
    }
  };

  const handleRestoreBackup = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiJson<{ ordersCount: number; promoCodesCount: number; reviewsCount: number }>(
        '/api/admin/restore',
        {
          method: 'POST',
          headers: { 'X-Admin-Session': adminSession },
          body: JSON.stringify(parsed),
        }
      );
      await Promise.all([fetchAdminDataset(), refreshUserData(), refreshPublicData()]);
      pushToast(
        'Резервная копия восстановлена!',
        `Заказов: ${res.ordersCount}, промокодов: ${res.promoCodesCount}, отзывов: ${res.reviewsCount}`,
        'success'
      );
    } catch (err: any) {
      pushToast('Ошибка восстановления Backup', err?.message, 'error');
    }
  };

  const handleSaveTelegramConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setTgBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/telegram/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Admin-Session': adminSession,
        },
        body: JSON.stringify({
          botToken: tgTokenInput.trim() || undefined,
          adminChatId: tgAdminChatInput.trim(),
          miniAppUrl: tgMiniAppUrlInput.trim(),
          deliveryMode: tgDeliveryMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Не удалось сохранить настройки Telegram');
      setTgStatus(data);
      setTgTokenInput('');
      setTgAdminChatInput(data.adminChatId || '');
      setTgMiniAppUrlInput(data.miniAppUrl || '');
      if (data.deliveryMode === 'auto' || data.deliveryMode === 'webhook' || data.deliveryMode === 'polling') {
        setTgDeliveryMode(data.deliveryMode);
      }
      pushToast('Настройки Telegram-бота сохранены', data.botUsername ? `@${data.botUsername}` : undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка настроек Telegram', err?.message, 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleGenerateTgLinkCode = async () => {
    setTgBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/telegram/link-code', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Admin-Session': adminSession,
        },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Ошибка генерации кода');
      setTgLinkCode(data.code);
      pushToast('Код привязки создан', `Отправьте боту /adminlink ${data.code}`, 'info');
    } catch (err: any) {
      pushToast('Ошибка', err?.message, 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleTestTgNotification = async () => {
    setTgBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/telegram/test', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Admin-Session': adminSession,
        },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Не удалось отправить тест');
      pushToast('Тест отправлен в Telegram!', undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка отправки в Telegram', err?.message, 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const newOrders = orders.filter((o) => o.status === 'pending_payment' || o.status === 'receipt_sent');
  const reviewOrders = orders.filter((o) =>
    ['under_review', 'payment_confirmed', 'processing'].includes(o.status)
  );
  const completedOrders = orders.filter((o) => o.status === 'completed');
  const rejectedOrders = orders.filter((o) => o.status === 'rejected');
  const totalRevenue = completedOrders.reduce((sum, o) => sum + o.totalPriceUzs, 0);

  const navItems: { id: AdminSection; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'stats', label: 'Главная статистика', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'new_orders', label: 'Новые заказы', icon: <Clock className="w-4 h-4" />, count: newOrders.length },
    { id: 'review_orders', label: 'Заказы на проверке', icon: <FileText className="w-4 h-4" />, count: reviewOrders.length },
    { id: 'completed_orders', label: 'Выполненные', icon: <CheckCircle2 className="w-4 h-4" />, count: completedOrders.length },
    { id: 'rejected_orders', label: 'Отклонённые', icon: <XCircle className="w-4 h-4" />, count: rejectedOrders.length },
    { id: 'users', label: 'Пользователи', icon: <Users className="w-4 h-4" />, count: allUsers.length },
    { id: 'receipts', label: 'Чеки и файлы', icon: <FileText className="w-4 h-4" />, count: allReceipts.length },
    { id: 'messages', label: 'Сообщения', icon: <MessageSquare className="w-4 h-4" />, count: chatThreads.length },
    { id: 'promocodes', label: 'Промокоды', icon: <Tag className="w-4 h-4" /> },
    { id: 'promotions', label: 'Акции и бонусы', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'pricing', label: 'Управление ценами', icon: <Sliders className="w-4 h-4" /> },
    { id: 'payments', label: 'Способы оплаты', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'settings', label: 'Настройки сайта', icon: <Settings className="w-4 h-4" /> },
  ];

  const renderOrderList = (list: OrderRecord[]) => {
    if (list.length === 0) {
      return (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-8 text-center text-sm text-slate-500">
          В этом разделе пока нет заказов.
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {list.map((o) => (
          <div
            key={o.id}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div className="space-y-1">
                <div className="font-mono-num font-bold text-amber-500">{o.orderNumber}</div>
                <div className="text-xs text-slate-500">Email: {o.userEmail}</div>
                <div className="text-xs text-slate-500">
                  Дата: {o.createdAt ? new Date(o.createdAt).toLocaleString('ru-RU') : '—'}
                </div>
              </div>

              <div className="space-y-1">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Roblox: @{o.robloxUsername}
                </div>
                <div className="text-xs text-slate-500 font-mono-num">ID: {o.robloxUserId}</div>
                <div className="text-xs text-slate-500">
                  Robux: <strong>{o.robuxAmount}</strong> + бонус <strong>{o.bonusRobux + o.promoBonusRobux}</strong> = <strong>{o.totalRobux} R$</strong>
                </div>
              </div>

              <div className="space-y-1">
                <div className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                  {formatUzs(o.totalPriceUzs)} сум · {o.paymentMethod.toUpperCase()}
                </div>
                <div className="text-xs font-semibold text-violet-500">
                  Статус: {ORDER_STATUS_LABELS[language][o.status]}
                </div>
              </div>
            </div>

            {o.receiptId && (
              <div className="pt-2 border-t border-slate-100 dark:border-white/5">
                <div className="text-xs text-slate-500 mb-1.5">Прикреплённый чек:</div>
                <SecureFilePreview
                  fileId={o.receiptId}
                  fileName={o.receiptFileName}
                  mimeType={o.receiptMimeType}
                  compact
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/5">
              <button
                onClick={() => handleOrderStatusChange(o, 'payment_confirmed')}
                className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
              >
                Подтвердить проверку
              </button>
              <button
                onClick={() => handleOrderStatusChange(o, 'completed')}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Отметить выполненным
              </button>
              <button
                onClick={() => handleOrderStatusChange(o, 'rejected', 'Отклонено администратором')}
                className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                Отклонить заказ
              </button>
              <button
                onClick={() => {
                  setActiveChatUid(o.userId);
                  setSection('messages');
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold cursor-pointer"
              >
                Написать покупателю
              </button>

              <select
                value={o.status}
                onChange={(e) => handleOrderStatusChange(o, e.target.value as OrderStatus)}
                className="ml-auto px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-xs"
              >
                {Object.entries(ORDER_STATUS_LABELS.ru).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar */}
        <aside className="lg:col-span-3 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-3 space-y-1">
          <div className="px-3 py-2 border-b border-slate-200/70 dark:border-white/10 mb-1 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-teal-500 uppercase tracking-wider">
                StarPay Admin
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAdminSession('')}
              title="Заблокировать админ-кабинет"
              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm transition-colors cursor-pointer ${
                section === item.id
                  ? 'bg-violet-600 text-white font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span className="font-mono-num text-xs opacity-80">{item.count}</span>
              )}
            </button>
          ))}
        </aside>

        {/* Main Content */}
        <div className="lg:col-span-9 space-y-6">
          {section === 'stats' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-4">
                  <div className="text-xs text-slate-500">Всего заказов</div>
                  <div className="mt-1 font-mono-num text-2xl font-extrabold">{orders.length}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-4">
                  <div className="text-xs text-slate-500">Выполнено</div>
                  <div className="mt-1 font-mono-num text-2xl font-extrabold text-emerald-500">
                    {completedOrders.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-4">
                  <div className="text-xs text-slate-500">Пользователей</div>
                  <div className="mt-1 font-mono-num text-2xl font-extrabold text-violet-500">
                    {allUsers.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-4">
                  <div className="text-xs text-slate-500">Оборот (сум)</div>
                  <div className="mt-1 font-mono-num text-xl font-extrabold text-amber-500">
                    {formatUzs(totalRevenue)}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5">
                <h2 className="font-display text-base font-bold mb-3">Журнал действий администратора</h2>
                <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                  {adminLogs.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-white/5"
                    >
                      <span>
                        <strong>{l.action}</strong> · {l.details}
                      </span>
                      <span className="font-mono-num text-slate-400">
                        {l.createdAt ? new Date(l.createdAt).toLocaleString('ru-RU') : ''}
                      </span>
                    </div>
                  ))}
                  {adminLogs.length === 0 && <div className="text-slate-500">Записей пока нет.</div>}
                </div>
              </div>
            </div>
          )}

          {section === 'new_orders' && renderOrderList(newOrders)}
          {section === 'review_orders' && renderOrderList(reviewOrders)}
          {section === 'completed_orders' && renderOrderList(completedOrders)}
          {section === 'rejected_orders' && renderOrderList(rejectedOrders)}

          {section === 'users' && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500">
                  <tr>
                    <th className="p-4">Пользователь</th>
                    <th className="p-4">Email</th>
                    <th className="p-4">Вход</th>
                    <th className="p-4">Чат</th>
                  </tr>
                </thead>
                <tbody>
                  {allUsers.map((u) => (
                    <tr key={u.uid} className="border-b border-slate-100 dark:border-white/5">
                      <td className="p-4 font-semibold">{u.username}</td>
                      <td className="p-4">{u.email}</td>
                      <td className="p-4">{u.authProvider}</td>
                      <td className="p-4">
                        <button
                          onClick={() => {
                            setActiveChatUid(u.uid);
                            setSection('messages');
                          }}
                          className="text-violet-500 hover:underline font-semibold cursor-pointer"
                        >
                          Открыть чат
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'receipts' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {allReceipts.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-4 space-y-2"
                >
                  <div className="flex justify-between text-xs">
                    <span className="font-mono-num font-bold text-amber-500">{r.orderNumber}</span>
                    <span>{r.status}</span>
                  </div>
                  <SecureFilePreview
                    fileId={r.receiptId}
                    fileName={r.fileName}
                    mimeType={r.mimeType}
                  />
                </div>
              ))}
              {allReceipts.length === 0 && (
                <div className="col-span-2 text-sm text-slate-500 p-6 text-center">Чеков пока нет.</div>
              )}
            </div>
          )}

          {section === 'messages' && (
            <div className="grid grid-cols-1 md:grid-cols-12 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] overflow-hidden min-h-[460px]">
              <div className="md:col-span-4 border-r border-slate-200 dark:border-white/10 p-3 space-y-1">
                <div className="text-xs font-bold text-slate-500 px-2 pb-2">Обращения</div>
                {chatThreads.map(([uid, msgs]) => (
                  <button
                    key={uid}
                    onClick={() => setActiveChatUid(uid)}
                    className={`w-full text-left p-2.5 rounded-xl text-xs cursor-pointer ${
                      activeChatUid === uid
                        ? 'bg-violet-600 text-white'
                        : 'hover:bg-slate-100 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="font-bold truncate">{msgs[0]?.senderName || uid}</div>
                    <div className="truncate opacity-75">{msgs[msgs.length - 1]?.text || 'Файл'}</div>
                  </button>
                ))}
              </div>
              <div className="md:col-span-8 flex flex-col">
                <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-96 bg-slate-50 dark:bg-[#080810]">
                  {selectedThreadMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-2xl text-xs max-w-[85%] ${
                        m.senderRole === 'admin'
                          ? 'ml-auto bg-violet-600 text-white'
                          : 'bg-white dark:bg-[#151525] border border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {m.text}
                      {m.attachmentId && (
                        <div className="mt-2">
                          <SecureFilePreview
                            fileId={m.attachmentId}
                            fileName={m.attachmentName}
                            mimeType={m.attachmentMime}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {activeChatUid && (
                  <form onSubmit={handleSendAdminReply} className="p-3 flex gap-2 border-t border-slate-200 dark:border-white/10">
                    <input
                      type="text"
                      value={adminReplyText}
                      onChange={(e) => setAdminReplyText(e.target.value)}
                      placeholder="Ответ покупателю..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-semibold cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {section === 'promocodes' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreatePromoCode}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <input
                  type="text"
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  placeholder="Код (ROBUX2026)"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] font-mono-num text-sm"
                />
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={newDiscountPct}
                  onChange={(e) => setNewDiscountPct(Number(e.target.value))}
                  placeholder="Скидка %"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
                <input
                  type="number"
                  min={0}
                  value={newDiscountFixed}
                  onChange={(e) => setNewDiscountFixed(Number(e.target.value))}
                  placeholder="Скидка сум"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
                <input
                  type="number"
                  min={0}
                  value={newBonusRobux}
                  onChange={(e) => setNewBonusRobux(Number(e.target.value))}
                  placeholder="Бонус Robux"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
                <input
                  type="number"
                  min={1}
                  value={newMaxUses}
                  onChange={(e) => setNewMaxUses(Number(e.target.value))}
                  placeholder="Лимит активаций"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
                <input
                  type="date"
                  value={newExpires}
                  onChange={(e) => setNewExpires(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
                <button
                  type="submit"
                  className="sm:col-span-3 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
                >
                  Создать промокод
                </button>
              </form>

              {/* Paid Referral Promo Requests (5,000 UZS) */}
              {promoCodes.some((pc) => pc.creatorUid && (pc.paymentStatus === 'under_review' || pc.paymentStatus === 'pending_payment')) && (
                <div className="space-y-3">
                  <h3 className="font-display text-base font-bold text-amber-500">
                    Заявки на создание промокодов (5 000 сум)
                  </h3>
                  {promoCodes
                    .filter((pc) => pc.creatorUid && (pc.paymentStatus === 'under_review' || pc.paymentStatus === 'pending_payment'))
                    .map((pc) => (
                      <div
                        key={`req-${pc.code}`}
                        className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#10101C] p-4 space-y-3 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="font-mono-num font-bold text-amber-500 mr-2">{pc.code}</span>
                            <span className="text-xs text-slate-500">
                              {pc.creatorEmail} · от {pc.minOrderRobux || 40} R$ → -{pc.discountPercent}% · {pc.paymentMethod} ·{' '}
                              {pc.paymentStatus === 'under_review' ? 'Чек загружен' : 'Ожидает чек'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleApprovePaidPromo(pc)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                            >
                              Подтвердить 5 000 сум и активировать
                            </button>
                            <button
                              onClick={() => handleRejectPaidPromo(pc)}
                              className="px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-xs font-bold cursor-pointer"
                            >
                              Отклонить
                            </button>
                          </div>
                        </div>
                        {pc.receiptId && (
                          <div className="max-w-xs">
                            <SecureFilePreview
                              fileId={pc.receiptId}
                              fileName={pc.receiptFileName || 'receipt'}
                              mimeType={pc.receiptMimeType}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}

              {/* Promo Robux Withdrawals */}
              {promoWithdrawals.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-display text-base font-bold text-teal-500">
                    Заявки на вывод Robux с промокодов
                  </h3>
                  {promoWithdrawals.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-2xl border border-teal-500/30 bg-white dark:bg-[#10101C] p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
                    >
                      <div>
                        <span className="font-mono-num font-extrabold text-amber-500 mr-2">
                          +{w.amountRobux} R$
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white mr-2">
                          {w.robloxUsername}
                        </span>
                        <span className="text-xs text-slate-500">
                          Код: {w.promoCode} · {w.userEmail}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {w.status === 'pending' ? (
                          <>
                            <button
                              onClick={() => handleResolvePromoWithdrawal(w, 'completed')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                            >
                              Выведено
                            </button>
                            <button
                              onClick={() => handleResolvePromoWithdrawal(w, 'rejected')}
                              className="px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-xs font-bold cursor-pointer"
                            >
                              Отклонить и вернуть R$
                            </button>
                          </>
                        ) : (
                          <span
                            className={`px-3 py-1 rounded-lg text-xs font-bold ${
                              w.status === 'completed'
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-rose-500/15 text-rose-500'
                            }`}
                          >
                            {w.status === 'completed' ? 'Выполнено' : 'Отклонено'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                {promoCodes.map((pc) => (
                  <div
                    key={pc.code}
                    className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <span className="font-mono-num font-bold text-amber-500 mr-3">{pc.code}</span>
                      <span className="text-xs text-slate-500">
                        -{pc.discountPercent}% · -{pc.discountFixedUzs} сум · +{pc.bonusRobux} R$ · {pc.usedCount}/{pc.maxUses}
                        {pc.creatorUid
                          ? ` · от ${pc.minOrderRobux || 40} R$ · Реф: ${pc.creatorUsesCount || 0}/3 · Баланс: ${pc.creatorBalanceRobux || 0} R$`
                          : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          await apiJson(`/api/admin/promocodes/${encodeURIComponent(pc.code)}/toggle`, {
                            method: 'PATCH',
                            headers: { 'X-Admin-Session': adminSession },
                          });
                          await fetchAdminDataset();
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          pc.isActive ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-200 dark:bg-white/10'
                        }`}
                      >
                        {pc.isActive ? 'Активен' : 'Отключён'}
                      </button>
                      <button
                        onClick={async () => {
                          await apiJson(`/api/admin/promocodes/${encodeURIComponent(pc.code)}`, {
                            method: 'DELETE',
                            headers: { 'X-Admin-Session': adminSession },
                          });
                          await fetchAdminDataset();
                        }}
                        className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'promotions' && (
            <form
              onSubmit={handleSavePromotions}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                <label className="text-xs text-slate-500">Старая цена 400 R$ (сум)</label>
                <input
                  type="number"
                  value={promoForm.oldPriceUzs}
                  onChange={(e) => setPromoForm({ ...promoForm, oldPriceUzs: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Акционная цена 400+100 R$ (сум)</label>
                <input
                  type="number"
                  value={promoForm.promoPriceUzs}
                  onChange={(e) => setPromoForm({ ...promoForm, promoPriceUzs: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Размер бонуса (+Robux)</label>
                <input
                  type="number"
                  value={promoForm.bonusAmount}
                  onChange={(e) => setPromoForm({ ...promoForm, bonusAmount: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Дата окончания акции (+100 R$ на 1 месяц)</label>
                <input
                  type="date"
                  value={promoForm.expiresAtDate}
                  onChange={(e) => setPromoForm({ ...promoForm, expiresAtDate: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Секретный бонус: Цель пользователей</label>
                <input
                  type="number"
                  value={promoForm.secretTargetUsers}
                  onChange={(e) =>
                    setPromoForm({ ...promoForm, secretTargetUsers: Number(e.target.value) })
                  }
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Секретный бонус: Размер (Robux)</label>
                <input
                  type="number"
                  value={promoForm.secretBonusRobux}
                  onChange={(e) =>
                    setPromoForm({ ...promoForm, secretBonusRobux: Number(e.target.value) })
                  }
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={promoForm.isActive}
                  onChange={(e) => setPromoForm({ ...promoForm, isActive: e.target.checked })}
                />
                <span>Акция «+100 Robux» включена</span>
              </label>
              <button
                type="submit"
                className="sm:col-span-2 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
              >
                Сохранить параметры акций
              </button>
            </form>
          )}

          {section === 'pricing' && (
            <form
              onSubmit={handleSavePricing}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                <label className="text-xs text-slate-500">Минимум Robux</label>
                <input
                  type="number"
                  value={priceForm.minRobuxLimit}
                  onChange={(e) => setPriceForm({ ...priceForm, minRobuxLimit: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Максимум Robux (по умолчанию 100 000)</label>
                <input
                  type="number"
                  value={priceForm.maxRobuxLimit}
                  onChange={(e) => setPriceForm({ ...priceForm, maxRobuxLimit: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Цена за 80 R$ (сум)</label>
                <input
                  type="number"
                  value={priceForm.pricePer80}
                  onChange={(e) => setPriceForm({ ...priceForm, pricePer80: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Тариф остатка ≤ 40 (сум/R$)</label>
                <input
                  type="number"
                  value={priceForm.rateLow}
                  onChange={(e) => setPriceForm({ ...priceForm, rateLow: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <button
                type="submit"
                className="sm:col-span-2 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
              >
                Обновить формулу и лимиты
              </button>
            </form>
          )}

          {section === 'payments' && (
            <form
              onSubmit={handleSavePaymentConfig}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-4"
            >
              <div>
                <label className="text-xs text-slate-500">Номер карты получателя</label>
                <input
                  type="text"
                  value={payForm.paymentCardNumber}
                  onChange={(e) => setPayForm({ ...payForm, paymentCardNumber: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Телефон получателя (только для оплаты)</label>
                <input
                  type="text"
                  value={payForm.paymentPhone}
                  onChange={(e) => setPayForm({ ...payForm, paymentPhone: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Имя получателя</label>
                <input
                  type="text"
                  value={payForm.paymentHolderName}
                  onChange={(e) => setPayForm({ ...payForm, paymentHolderName: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Telegram поддержки</label>
                <input
                  type="text"
                  value={payForm.supportTelegram}
                  onChange={(e) => setPayForm({ ...payForm, supportTelegram: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
              >
                Сохранить реквизиты
              </button>
            </form>
          )}

          {section === 'settings' && (
            <div className="space-y-6">
              {/* Telegram Bot & Mini App Management */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-teal-500/15 text-teal-500 flex items-center justify-center shrink-0">
                      <Bot className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        Telegram-бот и Mini App
                      </h2>
                      <p className="text-xs text-slate-500">
                        Уведомления о заказах, чеках и заявках на вывод промокодов + кнопка запуска магазина в боте.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={fetchTelegramStatus}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Обновить статус</span>
                  </button>
                </div>

                {tgStatus && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-1">
                      <div className="text-slate-500">Статус бота</div>
                      <div className={`font-bold ${tgStatus.botRunning ? 'text-emerald-500' : 'text-amber-500'}`}>
                        {tgStatus.botRunning
                          ? `Активен (@${tgStatus.botUsername})`
                          : tgStatus.configured
                          ? 'Остановлен / Ошибка'
                          : 'Не настроен'}
                      </div>
                      {tgStatus.maskedToken && (
                        <div className="font-mono-num text-[11px] text-slate-400">Токен: {tgStatus.maskedToken}</div>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-1">
                      <div className="text-slate-500">Режим 24/7</div>
                      <div
                        className={`font-bold ${
                          tgStatus.activeMode === 'webhook'
                            ? 'text-emerald-500'
                            : tgStatus.activeMode === 'polling'
                            ? 'text-sky-500'
                            : 'text-amber-500'
                        }`}
                      >
                        {tgStatus.activeMode === 'webhook'
                          ? 'Webhook 24/7'
                          : tgStatus.activeMode === 'polling'
                          ? 'Long Polling (предпросмотр)'
                          : 'Остановлен'}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {tgStatus.webhookUrl || 'После публикации включится Webhook'}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-1">
                      <div className="text-slate-500">Чат администратора</div>
                      <div className="font-bold text-slate-900 dark:text-white font-mono-num">
                        {tgStatus.adminChatId ? `${tgStatus.adminChatId}` : 'Не привязан'}
                      </div>
                      {tgStatus.adminUsername && (
                        <div className="text-[11px] text-teal-500">{tgStatus.adminUsername}</div>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-1">
                      <div className="text-slate-500">Кнопка Mini App</div>
                      <div className={`font-bold ${tgStatus.miniAppHttpsValid ? 'text-emerald-500' : 'text-amber-500'}`}>
                        {tgStatus.miniAppHttpsValid ? 'HTTPS настроен' : 'Нужен HTTPS URL'}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {tgStatus.miniAppUrl || 'Не указан'}
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-200">
                  Для работы бота 24/7 после публикации через кнопку <b>Share</b> добавьте переменные{' '}
                  <code className="font-mono-num font-bold">TELEGRAM_BOT_TOKEN</code> и{' '}
                  <code className="font-mono-num font-bold">TELEGRAM_WEBHOOK_SECRET</code> в настройки Secrets —
                  сервер автоматически активирует Webhook.
                </div>

                {tgStatus?.lastError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500">
                    {tgStatus.lastError}
                  </div>
                )}

                {/* One-click Admin Chat Linking */}
                <div className="rounded-xl border border-teal-500/25 bg-teal-500/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        Быстрая привязка вашего Telegram для уведомлений
                      </div>
                      <div className="text-xs text-slate-500">
                        Сгенерируйте код и отправьте команду боту в личном чате Telegram.
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={tgBusy}
                        onClick={handleGenerateTgLinkCode}
                        className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Получить код привязки
                      </button>
                      {tgStatus?.adminChatId && (
                        <button
                          type="button"
                          disabled={tgBusy}
                          onClick={handleTestTgNotification}
                          className="px-4 py-2 rounded-xl border border-teal-500/40 text-teal-600 dark:text-teal-300 text-xs font-semibold cursor-pointer hover:bg-teal-500/10"
                        >
                          Тест-уведомление
                        </button>
                      )}
                    </div>
                  </div>

                  {tgLinkCode && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-[#080810] border border-slate-200 dark:border-white/10 px-4 py-2.5">
                      <code className="font-mono-num text-sm font-bold text-teal-500">
                        /adminlink {tgLinkCode}
                      </code>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(`/adminlink ${tgLinkCode}`);
                            pushToast('Команда скопирована', undefined, 'success');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Копировать</span>
                        </button>
                        {tgStatus?.botUsername && (
                          <a
                            href={`https://t.me/${tgStatus.botUsername}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-bold"
                          >
                            Открыть бота
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <form onSubmit={handleSaveTelegramConfig} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-slate-500">
                      Публичный HTTPS-адрес Mini App (например, Shared App URL)
                    </label>
                    <input
                      type="url"
                      value={tgMiniAppUrlInput}
                      onChange={(e) => setTgMiniAppUrlInput(e.target.value)}
                      placeholder="https://..."
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">Режим получения сообщений</label>
                    <select
                      value={tgDeliveryMode}
                      onChange={(e) => setTgDeliveryMode(e.target.value as 'auto' | 'webhook' | 'polling')}
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
                    >
                      <option value="auto">Авто (Webhook 24/7 после публикации, иначе Polling)</option>
                      <option value="webhook">Только Webhook 24/7 (Cloud Run)</option>
                      <option value="polling">Только Long Polling</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">Admin Chat ID (необязательно вручную)</label>
                    <input
                      type="text"
                      value={tgAdminChatInput}
                      onChange={(e) => setTgAdminChatInput(e.target.value)}
                      placeholder="Например, 123456789"
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">Новый токен бота (оставьте пустым, чтобы не менять)</label>
                    <input
                      type="password"
                      value={tgTokenInput}
                      onChange={(e) => setTgTokenInput(e.target.value)}
                      placeholder="123456:ABC..."
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm font-mono-num"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={tgBusy}
                      className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
                    >
                      Сохранить и перезапустить бота
                    </button>
                  </div>
                </form>
              </div>

              {/* Database Backup & Restore */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold">Резервное копирование базы данных</h2>
                    <p className="text-xs text-slate-500">
                      Экспортирует или восстанавливает заказы, настройки, промокоды и отзывы из JSON-файла.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      onClick={handleDownloadBackup}
                      className="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Скачать Backup JSON</span>
                    </button>
                    <label className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-bold text-xs flex items-center gap-2 cursor-pointer">
                      <UploadCloud className="w-4 h-4 text-teal-500" />
                      <span>Восстановить из Backup</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          void handleRestoreBackup(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
