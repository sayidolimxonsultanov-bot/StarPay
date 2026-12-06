import { useEffect, useRef, useState } from 'react';
import {
  X,
  Mail,
  Lock,
  User as UserIcon,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Search,
  Send,
  Copy,
  Check,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getTelegramWebApp } from '../lib/telegram';
import type { RobloxUserLookup } from '../types';

type AuthMethodTab = 'roblox' | 'email';
type AuthActionMode = 'login' | 'register';

export function AuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    signInWithEmail,
    signUpWithEmail,
    signInWithRobloxPassword,
    signUpWithRobloxPassword,
    signInWithGoogle,
    signInWithRobloxOAuth,
    signInWithTelegramMiniApp,
    startTelegramBotLogin,
    pollTelegramBotLogin,
    siteSettings,
    inTelegramMiniApp,
    telegramBotUsername,
    t,
    pushToast,
  } = useApp();

  const [methodTab, setMethodTab] = useState<AuthMethodTab>('roblox');
  const [mode, setMode] = useState<AuthActionMode>('login');

  // Email fields
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Roblox quick login/register fields
  const [robloxInput, setRobloxInput] = useState('');
  const [robloxLookup, setRobloxLookup] = useState<RobloxUserLookup | null>(null);
  const [robloxChecking, setRobloxChecking] = useState(false);

  // UI feedback states
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<'google' | 'roblox' | 'telegram' | null>(null);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [oauthSetupHint, setOauthSetupHint] = useState<{
    provider: 'google' | 'roblox';
    callbackUrl: string;
    envVars: string[];
  } | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);

  // Browser Telegram bot 1-click waiting session
  const [tgBotSession, setTgBotSession] = useState<{
    nonce: string;
    claimSecret: string;
    botUrl: string;
    botUsername: string;
  } | null>(null);
  const tgPollTimerRef = useRef<number | null>(null);

  const stopTgPolling = () => {
    if (tgPollTimerRef.current !== null) {
      window.clearInterval(tgPollTimerRef.current);
      tgPollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!authModalOpen) {
      stopTgPolling();
      setTgBotSession(null);
      setOauthBusy(null);
      setError('');
      setInfoMsg('');
      setOauthSetupHint(null);
    }
    return () => stopTgPolling();
  }, [authModalOpen]);

  useEffect(() => {
    if (!tgBotSession || !authModalOpen) {
      stopTgPolling();
      return;
    }

    tgPollTimerRef.current = window.setInterval(async () => {
      try {
        const status = await pollTelegramBotLogin(
          tgBotSession.nonce,
          tgBotSession.claimSecret,
          rememberMe
        );
        if (status === 'ready') {
          stopTgPolling();
          setTgBotSession(null);
          setOauthBusy(null);
          pushToast('Вход через Telegram выполнен!', undefined, 'success');
        } else if (status === 'expired') {
          stopTgPolling();
          setTgBotSession(null);
          setOauthBusy(null);
          setError('Время ожидания входа через Telegram истекло. Попробуйте ещё раз.');
        }
      } catch (err: any) {
        stopTgPolling();
        setTgBotSession(null);
        setOauthBusy(null);
        setError(err?.message || 'Ошибка подтверждения Telegram.');
      }
    }, 1800);

    return () => stopTgPolling();
  }, [tgBotSession, authModalOpen, pollTelegramBotLogin, rememberMe, pushToast]);

  if (!authModalOpen) return null;

  const resetMessages = () => {
    setError('');
    setInfoMsg('');
    setOauthSetupHint(null);
  };

  const handleVerifyRobloxAccount = async () => {
    resetMessages();
    const clean = robloxInput.trim().replace(/^@/, '');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
      setError('Введите корректный ник Roblox (3–20 символов: латиница, цифры, _).');
      return;
    }
    setRobloxChecking(true);
    try {
      const resp = await fetch(`/api/roblox/user?username=${encodeURIComponent(clean)}`);
      const data = await resp.json();
      if (!resp.ok || !data.userId) {
        throw new Error(data.error || 'Аккаунт Roblox не найден.');
      }
      setRobloxLookup(data as RobloxUserLookup);
      setRobloxInput(data.username);
    } catch (err: any) {
      setRobloxLookup(null);
      setError(err?.message || 'Не удалось проверить аккаунт Roblox.');
    } finally {
      setRobloxChecking(false);
    }
  };

  const handleGoogleLogin = async () => {
    resetMessages();
    setTgBotSession(null);
    setOauthBusy('google');
    try {
      await signInWithGoogle(rememberMe);
      pushToast('Вход через Google выполнен!', undefined, 'success');
    } catch (err: any) {
      if (err?.code === 'OAUTH_NOT_CONFIGURED') {
        setOauthSetupHint({
          provider: 'google',
          callbackUrl: err.callbackUrl || `${window.location.origin}/auth/google/callback`,
          envVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        });
      } else {
        setError(err?.message || 'Не удалось войти через Google.');
      }
    } finally {
      setOauthBusy(null);
    }
  };

  const handleRobloxOAuthLogin = async () => {
    resetMessages();
    setTgBotSession(null);
    setOauthBusy('roblox');
    try {
      await signInWithRobloxOAuth(rememberMe);
      pushToast('Вход через Roblox OAuth выполнен!', undefined, 'success');
    } catch (err: any) {
      if (err?.code === 'OAUTH_NOT_CONFIGURED') {
        setOauthSetupHint({
          provider: 'roblox',
          callbackUrl: err.callbackUrl || `${window.location.origin}/auth/roblox/callback`,
          envVars: ['ROBLOX_CLIENT_ID', 'ROBLOX_CLIENT_SECRET'],
        });
        setMethodTab('roblox');
      } else {
        setError(err?.message || 'Не удалось войти через Roblox OAuth.');
      }
    } finally {
      setOauthBusy(null);
    }
  };

  const handleTelegramLogin = async () => {
    resetMessages();
    setOauthBusy('telegram');
    try {
      const tg = getTelegramWebApp();
      if (inTelegramMiniApp && tg?.initData) {
        await signInWithTelegramMiniApp();
        pushToast('Вход через Telegram выполнен!', undefined, 'success');
        setOauthBusy(null);
        return;
      }

      const session = await startTelegramBotLogin();
      setTgBotSession({
        nonce: session.nonce,
        claimSecret: session.claimSecret,
        botUrl: session.botUrl,
        botUsername: session.botUsername,
      });
      if (tg?.openTelegramLink) {
        tg.openTelegramLink(session.botUrl);
      } else {
        window.open(session.botUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      setOauthBusy(null);
      setError(err?.message || 'Не удалось запустить вход через Telegram.');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (methodTab === 'roblox') {
      const cleanName = robloxInput.trim().replace(/^@/, '');
      if (mode === 'register') {
        if (!robloxLookup || robloxLookup.username.toLowerCase() !== cleanName.toLowerCase()) {
          setError('Нажмите «Проверить» рядом с ником Roblox, чтобы подтвердить аккаунт.');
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
          await signUpWithRobloxPassword({
            robloxUsername: robloxLookup.username,
            robloxUserId: robloxLookup.userId,
            robloxDisplayName: robloxLookup.displayName,
            robloxAvatar: robloxLookup.avatarUrl,
            password,
            rememberMe,
          });
          pushToast('Аккаунт Roblox подключён!', 'Добро пожаловать в StarPay.', 'success');
        } catch (err: any) {
          setError(err?.message || 'Не удалось зарегистрироваться через Roblox.');
        } finally {
          setBusy(false);
        }
        return;
      }

      if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanName)) {
        setError('Введите корректный ник Roblox.');
        return;
      }
      setBusy(true);
      try {
        await signInWithRobloxPassword({
          robloxUsername: cleanName,
          robloxUserId: robloxLookup?.userId,
          robloxAvatar: robloxLookup?.avatarUrl,
          password,
          rememberMe,
        });
        pushToast('С возвращением в StarPay!', undefined, 'success');
      } catch (err: any) {
        setError(err?.message || 'Неверный ник Roblox или пароль.');
      } finally {
        setBusy(false);
      }
      return;
    }

    // Email tab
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

  const handleCopyCallback = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCallback(true);
      setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 sm:p-7 shadow-2xl">
        <button
          onClick={() => setAuthModalOpen(false)}
          aria-label="Close"
          className="absolute right-4 top-4 p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white mb-1 pr-8">
          {mode === 'login' ? t('auth_sign_in') : t('auth_sign_up')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 flex items-start gap-1.5">
          <ShieldCheck className="w-4 h-4 text-teal-500 shrink-0 mt-0.5" />
          <span>
            Выберите удобный вход: Google, Roblox, Telegram в 1 клик или свой пароль для StarPay.
          </span>
        </p>

        {/* Quick OAuth & Telegram Providers */}
        <div className="space-y-2 mb-4">
          <button
            type="button"
            disabled={oauthBusy !== null}
            onClick={handleGoogleLogin}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B0B14] hover:bg-slate-50 dark:hover:bg-white/5 text-slate-900 dark:text-white text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {oauthBusy === 'google' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.41-.19-2.08H12z"
                />
                <path
                  fill="#34A853"
                  d="M12 22c2.7 0 4.96-.9 6.61-2.42l-3.3-2.56c-.91.61-2.08.97-3.31.97-2.55 0-4.71-1.72-5.48-4.04H3.1v2.64C4.74 19.86 8.11 22 12 22z"
                />
                <path
                  fill="#4A90E2"
                  d="M6.52 13.95A5.99 5.99 0 0 1 6.2 12c0-.68.12-1.33.32-1.95V7.41H3.1A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.1 4.59l3.42-2.64z"
                />
                <path
                  fill="#FBBC05"
                  d="M12 6.01c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.01 14.7 2 12 2 8.11 2 4.74 4.14 3.1 7.41l3.42 2.64C7.29 7.73 9.45 6.01 12 6.01z"
                />
              </svg>
            )}
            <span>{t('auth_google')}</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={oauthBusy !== null}
              onClick={handleRobloxOAuthLogin}
              className="py-2.5 px-3 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {oauthBusy === 'roblox' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M5.16 2.13 2.13 18.84l16.71 3.03 3.03-16.71L5.16 2.13zm8.31 11.4-2.99-.54.54-2.99 2.99.54-.54 2.99z" />
                </svg>
              )}
              <span>Roblox OAuth</span>
            </button>

            <button
              type="button"
              disabled={oauthBusy === 'google' || oauthBusy === 'roblox'}
              onClick={handleTelegramLogin}
              className="py-2.5 px-3 rounded-xl bg-[#229ED9] hover:brightness-110 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {oauthBusy === 'telegram' && !tgBotSession ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Telegram 1 клик</span>
            </button>
          </div>
        </div>

        {/* Telegram Bot Confirmation State */}
        {tgBotSession && (
          <div className="mb-4 p-3.5 rounded-2xl border border-[#229ED9]/35 bg-[#229ED9]/10 text-xs space-y-2.5">
            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Loader2 className="w-4 h-4 text-[#229ED9] animate-spin shrink-0" />
              <span>Ожидаем подтверждения в @{tgBotSession.botUsername || telegramBotUsername}...</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Откройте бота по кнопке ниже и нажмите <strong>Start</strong> — вход выполнится автоматически.
            </p>
            <div className="flex items-center gap-2">
              <a
                href={tgBotSession.botUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2 px-3 rounded-xl bg-[#229ED9] text-white font-semibold text-center flex items-center justify-center gap-1.5"
              >
                <span>Открыть бота</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => {
                  stopTgPolling();
                  setTgBotSession(null);
                  setOauthBusy(null);
                }}
                className="py-2 px-3 rounded-xl border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Отмена
              </button>
            </div>
          </div>
        )}

        {/* OAuth Setup Guidance if Admin hasn't added client credentials in Render yet */}
        {oauthSetupHint && (
          <div className="mb-4 p-3.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 text-xs space-y-2">
            <div className="font-semibold text-amber-700 dark:text-amber-300">
              {oauthSetupHint.provider === 'google'
                ? 'Для кнопки Google нужны ключи в Render'
                : 'Для официального Roblox OAuth нужны ключи в Render'}
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              Добавьте переменные <span className="font-mono">{oauthSetupHint.envVars.join(', ')}</span> и укажите Callback URL:
            </p>
            <div className="flex items-center gap-1.5 p-2 rounded-lg bg-white/80 dark:bg-[#080810] border border-slate-200 dark:border-white/10">
              <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate flex-1">
                {oauthSetupHint.callbackUrl}
              </span>
              <button
                type="button"
                onClick={() => handleCopyCallback(oauthSetupHint.callbackUrl)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                aria-label="Copy Callback URL"
              >
                {copiedCallback ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              А прямо сейчас можно войти по нику Roblox, через Telegram или Email ниже.
            </p>
          </div>
        )}

        <div className="relative flex items-center py-2 mb-3">
          <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
          <span className="shrink mx-3 text-[11px] text-slate-400">или по логину</span>
          <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
        </div>

        {/* Method Tab: Roblox Username vs Email */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 mb-3">
          <button
            type="button"
            onClick={() => {
              setMethodTab('roblox');
              resetMessages();
            }}
            className={`py-2 px-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
              methodTab === 'roblox'
                ? 'bg-white dark:bg-[#2E7472] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            По нику Roblox
          </button>
          <button
            type="button"
            onClick={() => {
              setMethodTab('email');
              resetMessages();
            }}
            className={`py-2 px-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
              methodTab === 'email'
                ? 'bg-white dark:bg-[#2E7472] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Email и пароль
          </button>
        </div>

        {/* Mode Switcher: Login vs Register */}
        <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              resetMessages();
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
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
              resetMessages();
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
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

        <form onSubmit={handleFormSubmit} className="space-y-3.5">
          {methodTab === 'roblox' ? (
            <>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                  Ник в Roblox
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={robloxInput}
                      onChange={(e) => {
                        setRobloxInput(e.target.value);
                        if (
                          robloxLookup &&
                          robloxLookup.username.toLowerCase() !== e.target.value.trim().replace(/^@/, '').toLowerCase()
                        ) {
                          setRobloxLookup(null);
                        }
                      }}
                      placeholder="RobloxUsername"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={robloxChecking}
                    onClick={handleVerifyRobloxAccount}
                    className="px-3.5 py-2.5 rounded-xl border border-teal-500/40 text-teal-600 dark:text-teal-300 hover:bg-teal-500/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {robloxChecking ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Проверить</span>
                  </button>
                </div>
              </div>

              {robloxLookup && (
                <div className="p-2.5 rounded-xl border border-teal-500/30 bg-teal-500/10 flex items-center gap-3">
                  <img
                    src={robloxLookup.avatarUrl || '/src/assets/images/avatar_gamer_uz_1796357150432.jpg'}
                    alt={robloxLookup.username}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover border border-white/15"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {robloxLookup.displayName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-300 font-mono truncate">
                      @{robloxLookup.username} · ID: {robloxLookup.userId}
                    </div>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-teal-500 shrink-0" />
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                  {mode === 'register' ? 'Придумайте пароль для StarPay' : t('auth_password')}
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
                {mode === 'register' && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Не вводите пароль от самого Roblox — придумайте новый пароль только для StarPay.
                  </p>
                )}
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
            </>
          ) : (
            <>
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
            </>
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
