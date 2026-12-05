import { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IntroSplash } from './components/IntroSplash';
import { ParticleBackground } from './components/ParticleBackground';
import { Navbar } from './components/Navbar';
import { HomePage } from './components/HomePage';
import { RobuxCalculator } from './components/RobuxCalculator';
import { Promo100Card } from './components/Promo100Card';
import { SecretBonusPage } from './components/SecretBonusPage';
import { OrdersPage } from './components/OrdersPage';
import { PromoCodesPage } from './components/PromoCodesPage';
import { ReviewsPage } from './components/ReviewsPage';
import { ChatPage } from './components/ChatPage';
import { SupportPage, ExtraSupportPage, LegalPage } from './components/SupportPages';
import { NotificationsPage, AccountPage } from './components/NotificationsAndAccountPages';
import { AdminPage } from './components/AdminPage';
import { AuthModal } from './components/AuthModal';
import { CheckoutModal } from './components/CheckoutModal';
import { AiAssistantWidget } from './components/AiAssistantWidget';
import { BrandLogo } from './components/BrandLogo';

function AppContent() {
  const { activeTab, navigate, t, toasts } = useApp();
  const [aiOpenTrigger, setAiOpenTrigger] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#07070D] text-slate-900 dark:text-slate-100 relative">
      <IntroSplash />
      <ParticleBackground />
      <Navbar />

      <main className="flex-1 relative z-10">
        {activeTab === 'home' && <HomePage />}
        {activeTab === 'buy' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <RobuxCalculator />
            <Promo100Card />
          </div>
        )}
        {activeTab === 'promos' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <Promo100Card />
            <RobuxCalculator initialAmount={400} />
          </div>
        )}
        {activeTab === 'secret' && <SecretBonusPage />}
        {activeTab === 'orders' && <OrdersPage />}
        {activeTab === 'promocodes' && <PromoCodesPage />}
        {activeTab === 'reviews' && <ReviewsPage />}
        {activeTab === 'chat' && <ChatPage />}
        {activeTab === 'support' && <SupportPage onOpenAi={() => setAiOpenTrigger(true)} />}
        {activeTab === 'extra_support' && <ExtraSupportPage />}
        {activeTab === 'notifications' && <NotificationsPage />}
        {activeTab === 'account' && <AccountPage />}
        {activeTab === 'admin' && <AdminPage />}
        {(activeTab === 'privacy' || activeTab === 'terms' || activeTab === 'refund') && (
          <LegalPage type={activeTab} />
        )}
      </main>

      {/* Clean Footer */}
      <footer className="relative z-10 border-t border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#090912]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" />
            <span>© {new Date().getFullYear()} StarPay. Все права защищены!</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button onClick={() => navigate('privacy')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              {t('footer_privacy')}
            </button>
            <button onClick={() => navigate('terms')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              {t('footer_terms')}
            </button>
            <button onClick={() => navigate('refund')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              {t('footer_refund')}
            </button>
            <button onClick={() => navigate('extra_support')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              Telegram
            </button>
          </div>
        </div>
      </footer>

      {/* Toast Stack */}
      <div className="fixed top-20 right-4 z-50 space-y-2 max-w-xs w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-2xl border p-3.5 shadow-xl backdrop-blur-md text-xs ${
              toast.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
                : toast.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                : 'border-teal-500/40 bg-[#0D1A1C]/95 text-white'
            }`}
          >
            <div className="font-bold">{toast.title}</div>
            {toast.body && <div className="mt-0.5 opacity-85">{toast.body}</div>}
          </div>
        ))}
      </div>

      <AuthModal />
      <CheckoutModal />
      <AiAssistantWidget
        externalOpen={aiOpenTrigger}
        onExternalClose={() => setAiOpenTrigger(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
