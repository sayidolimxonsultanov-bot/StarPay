import { useState } from 'react';
import { Star, ShieldCheck, UploadCloud } from 'lucide-react';
import { collection, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { SecureFilePreview } from './SecureFilePreview';

export function ReviewsPage() {
  const { user, profile, orders, reviews, t, getIdToken, pushToast } = useApp();

  const completedOrders = orders.filter(
    (o) => o.userId === user?.uid && o.status === 'completed'
  );
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedOrderId || text.trim().length < 3) return;
    setSubmitting(true);
    try {
      let imageId = '';
      if (imageFile) {
        const token = await getIdToken();
        if (token) {
          const fd = new FormData();
          fd.append('file', imageFile);
          const up = await fetch('/api/uploads', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: formDataHelper(imageFile),
          });
          if (up.ok) {
            const data = await up.json();
            imageId = data.fileId;
          }
        }
      }

      const payload: Record<string, unknown> = {
        userId: user.uid,
        orderId: selectedOrderId,
        authorUsername: profile?.username || user.displayName || 'Player',
        authorAvatar: profile?.avatarUrl || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg',
        rating,
        text: text.trim(),
        verifiedPurchase: true,
        createdAt: serverTimestamp(),
      };
      if (imageId) payload.imageId = imageId;

      await setDoc(doc(collection(db, 'reviews')), payload);
      setText('');
      setImageFile(null);
      setSelectedOrderId('');
      pushToast('Отзыв опубликован!', undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка публикации отзыва', err?.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  function formDataHelper(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return fd;
  }

  const formatDate = (ts: any) => {
    if (!ts) return '';
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString('ru-RU');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
          {t('reviews_title')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Только настоящие отзывы покупателей после завершения реального заказа
        </p>
      </div>

      {user && completedOrders.length > 0 && (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-4"
        >
          <div className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {t('reviews_write')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <select
              required
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
            >
              <option value="">Выберите завершённый заказ</option>
              {completedOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.totalRobux} R$
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRating(s)}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={`w-6 h-6 ${
                      s <= rating ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            required
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ваш честный отзыв о покупке..."
            className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
              <UploadCloud className="w-4 h-4 text-violet-500" />
              <span>{imageFile ? imageFile.name : 'Прикрепить фото (необязательно)'}</span>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Отправка...' : 'Опубликовать отзыв'}
            </button>
          </div>
        </form>
      )}

      {reviews.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-10 text-center text-sm text-slate-500">
          {t('reviews_empty')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src={rev.authorAvatar || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg'}
                    alt={rev.authorUsername}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover"
                  />
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {rev.authorUsername}
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span className="text-emerald-500 inline-flex items-center gap-1 font-medium">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {t('verified_purchase')}
                      </span>
                      <span>·</span>
                      <span>{formatDate(rev.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: rev.rating }).map((_, idx) => (
                    <Star key={idx} className="w-4 h-4 text-amber-400 fill-amber-400" />
                  ))}
                </div>
              </div>

              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {rev.text}
              </p>

              {rev.imageId && (
                <SecureFilePreview fileId={rev.imageId} scope="review" compact />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
