import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';

const INTRO_STORAGE_KEY = 'starpay_intro_seen';
const INTRO_DURATION_MS = 1500;

export function IntroSplash() {
  const [visible, setVisible] = useState(() => {
    const hasDeepTab =
      typeof window !== 'undefined' &&
      (new URLSearchParams(window.location.search).has('tab') ||
        window.location.pathname === '/admin');
    if (hasDeepTab) return false;
    return !sessionStorage.getItem(INTRO_STORAGE_KEY);
  });

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      sessionStorage.setItem(INTRO_STORAGE_KEY, '1');
      setVisible(false);
    }, INTRO_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  const dismiss = () => {
    sessionStorage.setItem(INTRO_STORAGE_KEY, '1');
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] } }}
          onClick={dismiss}
          role="dialog"
          aria-modal="true"
          aria-label="StarPay"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 backdrop-blur-md p-4 cursor-pointer select-none"
        >
          {/* Skip Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismiss();
            }}
            className="absolute top-5 right-5 z-10 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-teal-400/35 bg-teal-950/70 hover:bg-teal-900/80 text-teal-100 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            <span>Пропустить</span>
            <X className="w-4 h-4" />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex flex-col items-center max-w-sm w-full"
          >
            {/* Teal Ambient Glow */}
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="absolute -inset-12 rounded-full bg-gradient-to-tr from-[#2E7472]/45 via-teal-500/25 to-emerald-400/20 blur-3xl pointer-events-none"
            />

            {/* Attached StarPay Graphic */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full rounded-3xl overflow-hidden border border-teal-500/40 bg-black shadow-2xl shadow-teal-500/25 coin-sheen"
            >
              <img
                src="/assets/aistudio/Screenshot_2026-12-04_222054_7ae9d74b.png"
                alt="StarPay — Сайт для покупки робуксов в Узбекистане"
                className="w-full h-auto object-contain block"
              />
            </motion.div>

            {/* 1.5s Smooth Progress Sweep */}
            <div className="mt-4 w-48 h-1 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1.45, ease: 'linear' }}
                style={{ transformOrigin: 'left' }}
                className="h-full w-full bg-gradient-to-r from-[#2E7472] via-teal-400 to-emerald-300"
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
