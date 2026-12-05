import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  X,
  Bell,
  Sun,
  Moon,
  ChevronDown,
  ShieldCheck,
  User as UserIcon,
  MessageSquare,
  Gift,
  Sparkles,
  Tag,
  Star,
  LifeBuoy,
  Send,
  ShoppingBag,
  Home,
  Coins,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from './BrandLogo';
import type { CurrencyCode, Language, NavTab } from '../types';

export function Navbar() {
  const {
    user,
    isAdmin,
    profile,
    activeTab,
    navigate,
    language,
    setLanguage,
    currency,
    setCurrency,
    theme,
    setTheme,
    t,
    unreadNotificationsCount,
    setAuthModalOpen,
    openCheckout,
  } = useApp();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const primaryTabs: { id: NavTab; label: string }[] = [
    { id: 'home', label: t('nav_home') },
    { id: 'buy', label: t('nav_buy') },
    { id: 'promos', label: t('nav_promos') },
    { id: 'secret', label: t('nav_secret') },
    { id: 'orders', label: t('nav_orders') },
  ];

  const allDrawerTabs: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: t('nav_home'), icon: <Home className="w-4 h-4" /> },
    { id: 'buy', label: t('nav_buy'), icon: <Coins className="w-4 h-4" /> },
    { id: 'promos', label: t('nav_promos'), icon: <Sparkles className="w-4 h-4" /> },
    { id: 'secret', label: t('nav_secret'), icon: <Gift className="w-4 h-4" /> },
    { id: 'orders', label: t('nav_orders'), icon: <ShoppingBag className="w-4 h-4" /> },
    { id: 'promocodes', label: t('nav_promocodes'), icon: <Tag className="w-4 h-4" /> },
    { id: 'reviews', label: t('nav_reviews'), icon: <Star className="w-4 h-4" /> },
    { id: 'chat', label: t('nav_chat'), icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'support', label: t('nav_support'), icon: <LifeBuoy className="w-4 h-4" /> },
    { id: 'extra_support', label: t('nav_extra_support'), icon: <Send className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: t('nav_notifications'),
      icon: <Bell className="w-4 h-4" />,
      badge: unreadNotificationsCount,
    },
    { id: 'account', label: t('nav_account'), icon: <UserIcon className="w-4 h-4" /> },
  ];

  const secondaryTabs = allDrawerTabs.slice(5);

  const go = (tab: NavTab) => {
    navigate(tab);
    setMoreOpen(false);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-[#090912]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          onClick={() => go('home')}
          className="cursor-pointer flex items-center whitespace-nowrap shrink-0"
          aria-label="StarPay Home"
        >
          <BrandLogo size="md" />
        </button>

        {/* Zone 2: Clean single-line navigation links + Sections dropdown */}
        <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          {primaryTabs.map((item) => (
            <button
              key={item.id}
              onClick={() => go(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 ${
                activeTab === item.id
                  ? 'border-teal-600 dark:border-teal-400 text-slate-950 dark:text-white font-semibold'
                  : 'border-transparent hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}

          {isAdmin && (
            <button
              onClick={() => go('admin')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 ${
                activeTab === 'admin'
                  ? 'border-amber-400 text-amber-600 dark:text-amber-400 font-semibold'
                  : 'border-transparent text-amber-600 dark:text-amber-400 hover:text-amber-500'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{t('nav_admin')}</span>
            </button>
          )}

          {/* Dropdown for remaining 7 tabs + Admin */}
          <div className="relative" ref={moreRef}>
            <button
              onClick={() => setMoreOpen((v) => !v)}
              className={`flex items-center gap-1 whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                secondaryTabs.some((st) => st.id === activeTab) || activeTab === 'admin'
                  ? 'text-teal-600 dark:text-teal-400 font-semibold'
                  : 'hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <span>{t('nav_more')}</span>
              {unreadNotificationsCount > 0 && (
                <span className="ml-0.5 text-xs font-mono-num text-amber-500 font-bold">
                  ({unreadNotificationsCount})
                </span>
              )}
              <ChevronDown className="w-4 h-4" />
            </button>

            {moreOpen && (
              <div className="absolute right-0 mt-3 w-64 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12121F] shadow-2xl p-2 z-50">
                <div className="space-y-0.5">
                  {secondaryTabs.map((st) => (
                    <button
                      key={st.id}
                      onClick={() => go(st.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer ${
                        activeTab === st.id
                          ? 'bg-teal-600/15 text-teal-700 dark:text-teal-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {st.icon}
                        <span className="whitespace-nowrap">{st.label}</span>
                      </span>
                      {st.badge ? (
                        <span className="text-xs font-mono-num font-bold text-amber-500">
                          {st.badge}
                        </span>
                      ) : null}
                    </button>
                  ))}

                  {isAdmin && (
                    <button
                      onClick={() => go('admin')}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer ${
                        activeTab === 'admin'
                          ? 'bg-amber-500/20 text-amber-400 font-semibold'
                          : 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{t('nav_admin')}</span>
                    </button>
                  )}
                </div>

                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-white/10 space-y-2 px-2 py-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {(['ru', 'uz', 'en'] as Language[]).map((lang) => (
                        <button
                          key={lang}
                          onClick={() => setLanguage(lang)}
                          className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            language === lang
                              ? 'bg-teal-600 text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10'
                          }`}
                        >
                          {lang.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                      aria-label="Toggle theme"
                      className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {t('calc_currency')}
                    </span>
                    <div className="flex items-center gap-1">
                      {(['UZS', 'USD', 'RUB'] as CurrencyCode[]).map((cur) => (
                        <button
                          key={cur}
                          onClick={() => setCurrency(cur)}
                          className={`px-2 py-1 text-xs font-mono-num font-semibold rounded-lg transition-colors cursor-pointer ${
                            currency === cur
                              ? 'bg-teal-600 text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10'
                          }`}
                        >
                          {cur}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Single Primary Action + Mobile Menu Trigger */}
        <div className="flex items-center gap-2.5 shrink-0">
          {user ? (
            <button
              onClick={() => go('account')}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 hover:from-teal-600 hover:to-teal-500 text-white text-sm font-semibold shadow-md shadow-teal-600/20 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserIcon className="w-4 h-4" />
              <span className="max-w-[120px] truncate">{profile?.username || user.displayName || t('nav_account')}</span>
            </button>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 hover:from-teal-600 hover:to-teal-500 text-white text-sm font-semibold shadow-md shadow-teal-600/20 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('auth_sign_in')}</span>
            </button>
          )}

          <button
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Open menu"
            className="lg:hidden p-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B0B14] px-4 py-4 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-2 mb-4">
            {allDrawerTabs.map((item) => (
              <button
                key={item.id}
                onClick={() => go(item.id)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-teal-600 text-white font-semibold'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="ml-1 text-xs font-mono-num font-bold">{item.badge}</span>
                ) : null}
              </button>
            ))}

            {isAdmin && (
              <button
                onClick={() => go('admin')}
                className="col-span-2 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-amber-500/20 text-amber-500 font-semibold text-sm cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t('nav_admin')}</span>
              </button>
            )}
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(['ru', 'uz', 'en'] as Language[]).map((lang) => (
                  <button
                    key={lang}
                    onClick={() => setLanguage(lang)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      language === lang
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                {(['UZS', 'USD', 'RUB'] as CurrencyCode[]).map((cur) => (
                  <button
                    key={cur}
                    onClick={() => setCurrency(cur)}
                    className={`px-2.5 py-1.5 text-xs font-mono-num font-semibold rounded-lg cursor-pointer ${
                      currency === cur
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">

            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <button
              onClick={() => {
                setMobileOpen(false);
                if (user) openCheckout(400);
                else setAuthModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              {user ? t('calc_buy_btn') : t('auth_sign_in')}
            </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
