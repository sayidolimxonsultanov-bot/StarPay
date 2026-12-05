import { useState, useRef, useEffect } from 'react';
import { Bot, X, Send, MessageSquare } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { StarPayIcon } from './BrandLogo';

interface AiMsg {
  role: 'user' | 'assistant';
  text: string;
}

const QUICK_QUESTIONS = [
  'Как оформить заказ?',
  'Как рассчитывается стоимость?',
  'Как отправить чек?',
  'Как использовать промокод?',
  'Как проверить статус заказа?',
];

export function AiAssistantWidget({
  externalOpen,
  onExternalClose,
}: {
  externalOpen?: boolean;
  onExternalClose?: () => void;
}) {
  const { language, navigate } = useApp();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AiMsg[]>([
    {
      role: 'assistant',
      text: 'Привет! Я StarPay AI. Подскажу по калькулятору, акции +100 Robux, загрузке чека и проверке статуса заказа.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (externalOpen) setOpen(true);
  }, [externalOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, open]);

  const close = () => {
    setOpen(false);
    onExternalClose?.();
  };

  const ask = async (question: string) => {
    const clean = question.trim();
    if (!clean || loading) return;

    const nextHistory = [...messages, { role: 'user' as const, text: clean }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const resp = await fetch('/api/ai/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          language,
          history: nextHistory.slice(-6),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.error || 'ИИ-помощник временно недоступен. Обратитесь к администратору в разделе «Чат».',
          },
        ]);
      } else {
        setMessages((prev) => [...prev, { role: 'assistant', text: data.reply }]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Ошибка соединения. Пожалуйста, перейдите во вкладку «Чат» для связи с администратором.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating Support Button in bottom-right */}
      {!open && (
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => setOpen(true)}
          aria-label="Open StarPay AI Support"
          className="fixed bottom-5 right-5 z-40 px-4 py-3 rounded-2xl bg-gradient-to-r from-[#2E7472] to-teal-600 text-white shadow-2xl shadow-teal-600/35 flex items-center gap-2 font-display font-bold text-sm cursor-pointer"
        >
          <StarPayIcon className="w-5 h-5" />
          <span>StarPay AI</span>
        </motion.button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            className="fixed bottom-5 right-5 z-50 w-[calc(100vw-2.5rem)] sm:w-96 rounded-3xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#10101C] shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
          >
            <div className="px-4 py-3.5 bg-gradient-to-r from-[#2E7472] to-teal-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5" />
                <div>
                  <div className="font-display font-bold text-sm">StarPay AI</div>
                  <div className="text-[11px] text-white/80">Поддержка и подсказки</div>
                </div>
              </div>
              <button
                onClick={close}
                aria-label="Close AI assistant"
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50 dark:bg-[#080810]">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-teal-600 text-white'
                        : 'bg-white dark:bg-[#151525] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="text-xs text-slate-400">StarPay AI печатает...</div>
              )}
              <div ref={endRef} />
            </div>

            {/* Quick Prompt Chips */}
            <div className="px-3 py-2 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] flex gap-1.5 overflow-x-auto">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => ask(q)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-teal-500/15 text-[11px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] space-y-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(input);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Задайте вопрос..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="p-2.5 rounded-xl bg-teal-600 text-white disabled:opacity-45 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate('chat');
                }}
                className="w-full py-1.5 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Написать живому администратору</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
