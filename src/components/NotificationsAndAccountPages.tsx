import { useState } from 'react';
import {
  Bell,
  CheckCheck,
  User as UserIcon,
  LogOut,
  Sun,
  Moon,
  MailWarning,
  Gift,
  ShoppingBag,
  ShieldCheck,
} from 'lucide-react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { formatUzs } from '../lib/pricing';
import type { Language } from '../types';

export function NotificationsPage() {
  const { user, profile, notifications, setAuthModalOpen, navigate, t } = useApp();

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <Bell className="w-12 h-12 mx-auto text-violet-500" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t('nav_notifications')}
        </h1>
        <p className="text-sm text-slate-500">Войдите, чтобы видеть ваши уведомления.</p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-6 py-3 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
        >
          {t('auth_sign_in')}
        </button>
      </div>
    );
  }

  const marketingEnabled = profile?.marketingNotifications !== false;
  const visible = notifications.filter((n) => marketingEnabled || !n.isMarketing);

  const toggleMarketing = async () => {
    await updateDoc(doc(db, 'profiles', user.uid), {
      marketingNotifications: !marketingEnabled,
      updatedAt: serverTimestamp(),
    });
  };

  const markRead = async (id: string) => {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  };

  const markAllRead = async () => {
    await Promise.all(
      visible
        .filter((n) => !n.isRead)
        .map((n) => updateDoc(doc(db, 'notifications', n.id), { isRead: true }))
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('nav_notifications')}
          </h1>
          <p className="text-sm text-slate-500">
            Статусы заказов, ответы администратора, чеки и бонусы
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={marketingEnabled}
              onChange={toggleMarketing}
              className="rounded text-violet-600"
            />
            <span>Рекламные уведомления</span>
          </label>
          <button
            onClick={markAllRead}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Прочитать все</span>
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-10 text-center text-sm text-slate-500">
          Новых уведомлений пока нет.
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <div
              key={n.id}
              onClick={() => {
                if (!n.isRead) markRead(n.id);
                if (n.linkTab) navigate(n.linkTab as any);
              }}
              className={`rounded-2xl border p-4 transition-colors cursor-pointer ${
                n.isRead
                  ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C]'
                  : 'border-violet-500/40 bg-violet-500/5 dark:bg-violet-500/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-slate-900 dark:text-white">{n.title}</span>
                {!n.isRead && (
                  <span className="text-xs font-semibold text-violet-600 dark:text-amber-400">
                    Новое
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{n.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AccountPage() {
  const {
    user,
    isAdmin,
    userRecord,
    profile,
    orders,
    bonuses,
    language,
    setLanguage,
    theme,
    setTheme,
    resendEmailVerification,
    logout,
    setAuthModalOpen,
    navigate,
    t,
    pushToast,
  } = useApp();

  const [newUsername, setNewUsername] = useState(profile?.username || '');
  const [saving, setSaving] = useState(false);

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <UserIcon className="w-12 h-12 mx-auto text-violet-500" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t('nav_account')}
        </h1>
        <p className="text-sm text-slate-500">
          Войдите или зарегистрируйтесь, чтобы сохранять заказы, бонусы и настройки.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-6 py-3 rounded-xl bg-violet-600 text-white font-semibold text-sm cursor-pointer"
        >
          {t('auth_sign_in')}
        </button>
      </div>
    );
  }

  const userOrders = orders.filter((o) => o.userId === user.uid);
  const usedPromoCodes = Array.from(
    new Set(userOrders.map((o) => o.promoCode).filter(Boolean))
  );

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newUsername.trim().length < 2) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'profiles', user.uid), {
        username: newUsername.trim().slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      pushToast('Профиль обновлён', undefined, 'success');
    } catch (err: any) {
      pushToast('Ошибка обновления профиля', err?.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const regDate = userRecord?.createdAt?.toDate
    ? userRecord.createdAt.toDate().toLocaleDateString('ru-RU')
    : 'Сегодня';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {!user.emailVerified && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-700 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <MailWarning className="w-5 h-5 shrink-0" />
            <span>{t('auth_verify_banner')}</span>
          </span>
          <button
            onClick={async () => {
              await resendEmailVerification();
              pushToast('Письмо подтверждения отправлено повторно', undefined, 'success');
            }}
            className="px-4 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            {t('auth_resend_verify')}
          </button>
        </div>
      )}

      {/* Profile Card */}
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <img
            src={profile?.avatarUrl || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg'}
            alt={profile?.username || 'Avatar'}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-white/10"
          />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              {profile?.username || user.displayName || 'Player'}
            </h1>
            <div className="text-sm text-slate-500 dark:text-slate-400">
              {user.email} · Дата регистрации: {regDate}
            </div>
            {profile?.robloxUsername && (
              <div className="text-xs text-violet-600 dark:text-amber-400 font-medium mt-0.5">
                Roblox: @{profile.robloxUsername}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <button
              onClick={() => navigate('admin')}
              className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t('nav_admin')}</span>
            </button>
          )}
          <button
            onClick={logout}
            className="px-4 py-2.5 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Выйти</span>
          </button>
        </div>
      </div>

      {/* Settings & Stats Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Account Settings */}
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Настройки аккаунта
          </h2>

          <form onSubmit={handleSaveUsername} className="space-y-2">
            <label className="text-xs font-medium text-slate-500">Имя пользователя</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder={profile?.username || 'Username'}
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? '...' : 'Сохранить'}
              </button>
            </div>
          </form>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/5">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Язык интерфейса</span>
            <div className="flex gap-1">
              {(['ru', 'uz', 'en'] as Language[]).map((lang) => (
                <button
                  key={lang}
                  onClick={() => setLanguage(lang)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    language === lang
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'ru' ? 'Русский' : lang === 'uz' ? 'O‘zbekcha' : 'English'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/5">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Тема оформления</span>
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/5 text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-violet-600" />}
              <span>{theme === 'dark' ? 'Светлая' : 'Тёмная'}</span>
            </button>
          </div>
        </div>

        {/* Bonuses & Promo Codes */}
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Gift className="w-5 h-5 text-amber-500" />
              <span>Полученные бонусы и промокоды</span>
            </h2>
            <span className="font-mono-num text-sm font-bold text-amber-500">
              {formatUzs(bonuses.reduce((acc, b) => acc + b.amountRobux, 0))} R$
            </span>
          </div>

          {bonuses.length === 0 ? (
            <p className="text-sm text-slate-500">Бонусы появятся здесь после участия в акциях.</p>
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {bonuses.map((b) => (
                <div
                  key={b.id}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#080810] flex items-center justify-between text-xs"
                >
                  <span className="text-slate-700 dark:text-slate-300">{b.description}</span>
                  <span className="font-mono-num font-bold text-amber-500">+{b.amountRobux} R$</span>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 dark:border-white/5 space-y-2">
            <div className="text-xs font-semibold text-slate-500">Использованные промокоды:</div>
            {usedPromoCodes.length === 0 ? (
              <div className="text-xs text-slate-400">Пока не использованы</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {usedPromoCodes.map((c) => (
                  <span key={c} className="font-mono-num text-xs font-bold text-violet-500">
                    {c}
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={() => navigate('orders')}
            className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>История заказов ({userOrders.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
