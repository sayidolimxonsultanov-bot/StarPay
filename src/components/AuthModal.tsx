import { useState } from 'react';
import { X, Mail, Lock, User as UserIcon, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function AuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    signInWithEmail,
    signUpWithEmail,
    siteSettings,
    t,
    pushToast,
  } = useApp();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    if (mode === 'register') {
      if (username.trim().length < 2) {
        setError('Имя пользователя должно содержать минимум 2 символа.');
        return;
      }
      if (password.length < 6) {
        setError('Пароль должен содержать минимум 6 символов.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Пароли не совпадают.');
        return;
      }
      setBusy(true);
      try {
        await signUpWithEmail(username, email, password, rememberMe);
        pushToast('Аккаунт создан!', 'Добро пожаловать в StarPay.', 'success');
      } catch (err: any) {
        setError(err?.message || 'Не удалось зарегистрироваться.');
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await signInWithEmail(email, password, rememberMe);
      pushToast('С возвращением в StarPay!', undefined, 'success');
    } catch (err: any) {
      setError(err?.message || 'Неверный Email или пароль.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 sm:p-7 shadow-2xl">
        <button
          onClick={() => setAuthModalOpen(false)}
          aria-label="Close"
          className="absolute right-4 top-4 p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white mb-1">
          {mode === 'login' ? t('auth_sign_in') : t('auth_sign_up')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 flex items-start gap-1.5">
          <ShieldCheck className="w-4 h-4 text-teal-500 shrink-0 mt-0.5" />
          <span>
            Придумайте отдельный пароль для StarPay (не от Gmail и не от Roblox). Пароль хранится в зашифрованном виде на сервере.
          </span>
        </p>

        {/* Mode Switcher */}
        <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setInfoMsg('');
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'login'
                ? 'bg-white dark:bg-teal-600 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t('auth_sign_in')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
              setInfoMsg('');
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'register'
                ? 'bg-white dark:bg-teal-600 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t('auth_sign_up')}
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-400 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                {t('auth_username')}
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="GamerUZ"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
              {t('auth_email')}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@gmail.com"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
              {t('auth_password')}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                {t('auth_confirm_password')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-xs pt-1">
            <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-teal-600"
              />
              <span>{t('auth_remember')}</span>
            </label>

            {mode === 'login' && (
              <button
                type="button"
                onClick={() =>
                  setInfoMsg(
                    `Если вы забыли пароль, напишите в поддержку Telegram ${siteSettings.supportTelegram || '@robuxuz_support'}.`
                  )
                }
                className="text-teal-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                {t('auth_forgot')}
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 hover:brightness-110 text-white font-semibold text-sm shadow-lg shadow-teal-600/20 disabled:opacity-50 cursor-pointer"
          >
            {busy ? '...' : mode === 'login' ? t('auth_sign_in') : t('auth_sign_up')}
          </button>
        </form>
      </div>
    </div>
  );
}
