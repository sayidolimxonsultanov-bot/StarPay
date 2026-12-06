import { useState } from 'react';
import {
  ShoppingBag,
  UploadCloud,
  CheckCircle2,
  XCircle,
  Clock,
  Star,
} from 'lucide-react';
import { collection, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { formatUzs } from '../lib/pricing';
import { sendTelegramNotify } from '../lib/telegram';
import { ORDER_STATUS_LABELS, STATUS_ORDER } from '../i18n/translations';
import { SecureFilePreview } from './SecureFilePreview';

export function OrdersPage() {
  const { user, profile, orders, language, formatPrice, t, setAuthModalOpen, openCheckout, getIdToken, pushToast, wsSocket } =
    useApp();

  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [reviewOrderId, setReviewOrderId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const userOrders = orders.filter((o) => o.userId === user?.uid);

  const handleQuickReceiptUpload = async (orderId: string, orderNumber: string, file: File | null) => {
    if (!file || !user) return;
    setUploadingId(orderId);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Требуется вход');
      const formData = new FormData();
      formData.append('file', file);
      const resp = await fetch('/api/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const uploaded = await resp.json();
      if (!resp.ok) throw new Error(uploaded.error || 'Ошибка загрузки');

      await setDoc(doc(db, 'receipts', uploaded.fileId), {
        receiptId: uploaded.fileId,
        orderId,
        orderNumber,
        userId: user.uid,
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        fileSize: uploaded.fileSize,
        status: 'submitted',
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'orders', orderId), {
        status: 'receipt_sent',
        receiptId: uploaded.fileId,
        receiptFileName: uploaded.fileName,
        receiptMimeType: uploaded.mimeType,
        updatedAt: serverTimestamp(),
      });

      if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
        wsSocket.send(JSON.stringify({ type: 'order:receipt', orderNumber }));
      }
      void sendTelegramNotify(getIdToken, {
        event: 'order_receipt',
        orderNumber,
        fileName: uploaded.fileName,
      });
      pushToast('Чек прикреплён', `Заказ ${orderNumber} отправлен на проверку`, 'success');
    } catch (err: any) {
      pushToast('Ошибка загрузки чека', err?.message, 'error');
    } finally {
      setUploadingId(null);
    }
  };

  const handleLeaveReview = async (orderId: string) => {
    if (!user || !reviewText.trim()) return;
    setSubmittingReview(true);
    try {
      await setDoc(doc(collection(db, 'reviews')), {
        userId: user.uid,
        orderId,
        authorUsername: profile?.username || user.displayName || 'Player',
        authorAvatar: profile?.avatarUrl || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg',
        rating: reviewRating,
        text: reviewText.trim(),
        verifiedPurchase: true,
        createdAt: serverTimestamp(),
      });
      pushToast('Спасибо за отзыв!', 'Отзыв опубликован в разделе Отзывы', 'success');
      setReviewOrderId(null);
      setReviewText('');
    } catch (err: any) {
      pushToast('Ошибка отправки отзыва', err?.message, 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <ShoppingBag className="w-12 h-12 mx-auto text-teal-500" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t('nav_orders')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Войдите в аккаунт StarPay, чтобы просматривать заказы, чеки и статусы выполнения.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold text-sm cursor-pointer"
        >
          {t('auth_sign_in')}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('nav_orders')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Прозрачная шкала статусов в реальном времени
          </p>
        </div>
        <button
          onClick={() => openCheckout(400)}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-bold text-sm cursor-pointer"
        >
          + Новый заказ
        </button>
      </div>

      {userOrders.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-10 text-center space-y-3">
          <Clock className="w-10 h-10 mx-auto text-slate-400" />
          <div className="text-base font-semibold text-slate-800 dark:text-slate-200">
            У вас пока нет заказов
          </div>
          <p className="text-sm text-slate-500">
            Выберите количество Robux в калькуляторе, чтобы создать первый заказ.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {userOrders.map((order) => {
            const isRejected = order.status === 'rejected';
            const stepIndex = STATUS_ORDER.indexOf(order.status);
            const statusText = ORDER_STATUS_LABELS[language][order.status];

            return (
              <div
                key={order.id}
                className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-5"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={order.robloxAvatar || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg'}
                      alt={order.robloxUsername}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-2xl object-cover border border-slate-200 dark:border-white/10"
                    />
                    <div>
                      <div className="font-mono-num text-sm font-bold text-violet-600 dark:text-amber-400">
                        {order.orderNumber}
                      </div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        @{order.robloxUsername} · {formatUzs(order.totalRobux)} R$
                      </div>
                      <div className="text-xs text-slate-500">
                        {order.paymentMethod.toUpperCase()} · {formatPrice(order.totalPriceUzs)}
                        {order.bonusRobux > 0 ? ` · +${order.bonusRobux} бонус` : ''}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                      isRejected
                        ? 'text-rose-500'
                        : order.status === 'completed'
                        ? 'text-emerald-500'
                        : 'text-amber-500'
                    }`}
                  >
                    {isRejected ? (
                      <XCircle className="w-4 h-4" />
                    ) : order.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                    <span>{statusText}</span>
                  </div>
                </div>

                {/* Animated Progress Scale */}
                {!isRejected && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-6 gap-1.5">
                      {STATUS_ORDER.map((st, idx) => {
                        const active = stepIndex >= idx;
                        return (
                          <div key={st} className="space-y-1.5">
                            <div
                              className={`h-2 rounded-full transition-all duration-500 ${
                                active
                                  ? 'bg-gradient-to-r from-violet-600 to-amber-400'
                                  : 'bg-slate-200 dark:bg-white/10'
                              }`}
                            />
                            <div
                              className={`text-[10px] leading-tight hidden sm:block ${
                                active
                                  ? 'text-slate-900 dark:text-white font-semibold'
                                  : 'text-slate-400'
                              }`}
                            >
                              {ORDER_STATUS_LABELS[language][st]}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {order.adminNote && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 text-xs text-slate-600 dark:text-slate-300">
                    Комментарий администратора: {order.adminNote}
                  </div>
                )}

                {/* Receipt Section or Upload */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-white/5">
                  <div>
                    {order.receiptId ? (
                      <div className="space-y-1">
                        <div className="text-xs text-slate-500">Прикреплённый чек:</div>
                        <SecureFilePreview
                          fileId={order.receiptId}
                          fileName={order.receiptFileName}
                          mimeType={order.receiptMimeType}
                          compact
                        />
                      </div>
                    ) : order.status === 'pending_payment' ? (
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold cursor-pointer">
                        <UploadCloud className="w-4 h-4" />
                        <span>
                          {uploadingId === order.id ? 'Загрузка...' : 'Загрузить чек (PNG/JPG/WEBP/PDF)'}
                        </span>
                        <input
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,.pdf"
                          className="hidden"
                          onChange={(e) =>
                            handleQuickReceiptUpload(
                              order.id,
                              order.orderNumber,
                              e.target.files?.[0] || null
                            )
                          }
                        />
                      </label>
                    ) : null}
                  </div>

                  {order.status === 'completed' && (
                    <button
                      onClick={() => setReviewOrderId(reviewOrderId === order.id ? null : order.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-400/40 text-amber-500 text-xs font-semibold hover:bg-amber-400/10 cursor-pointer"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>{t('reviews_write')}</span>
                    </button>
                  )}
                </div>

                {reviewOrderId === order.id && (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#080810] border border-slate-200 dark:border-white/10 space-y-3">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          className="p-1 cursor-pointer"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= reviewRating
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-slate-400'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={3}
                      value={reviewText}
                      onChange={(e) => setReviewText(e.target.value)}
                      placeholder="Расскажите о вашем заказе..."
                      className="w-full p-3 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#10101C] text-sm"
                    />
                    <button
                      disabled={submittingReview || reviewText.trim().length < 3}
                      onClick={() => handleLeaveReview(order.id)}
                      className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {submittingReview ? 'Публикация...' : 'Опубликовать отзыв'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
