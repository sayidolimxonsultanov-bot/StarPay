import { Send, LifeBuoy, MessageSquare, Bot, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function SupportPage({ onOpenAi }: { onOpenAi: () => void }) {
  const { navigate, siteSettings, t } = useApp();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="text-center">
        <LifeBuoy className="w-12 h-12 mx-auto text-teal-500 mb-3" />
        <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
          {t('nav_support')}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Выберите удобный способ связи: мгновенный помощник StarPay AI, живой чат или Telegram.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 flex flex-col justify-between gap-4">
          <div>
            <Bot className="w-8 h-8 text-teal-500 mb-3" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              StarPay AI
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Ответит на вопросы о калькуляторе, акциях, промокодах и отправке чека за секунды.
            </p>
          </div>
          <button
            onClick={onOpenAi}
            className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold text-sm cursor-pointer"
          >
            Открыть ИИ-помощника
          </button>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 flex flex-col justify-between gap-4">
          <div>
            <MessageSquare className="w-8 h-8 text-blue-500 mb-3" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Чат на сайте
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Прямой диалог с администратором в реальном времени с поддержкой отправки файлов и чеков.
            </p>
          </div>
          <button
            onClick={() => navigate('chat')}
            className="w-full py-2.5 rounded-xl bg-blue-600 text-white font-semibold text-sm cursor-pointer"
          >
            Перейти в чат
          </button>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 flex flex-col justify-between gap-4">
          <div>
            <Send className="w-8 h-8 text-sky-500 mb-3" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Telegram поддержка
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Рабочий канал поддержки магазина ({siteSettings.supportTelegram}) по вопросам заказов и чеков.
            </p>
          </div>
          <button
            onClick={() => navigate('extra_support')}
            className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white font-semibold text-sm cursor-pointer"
          >
            {t('nav_extra_support')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ExtraSupportPage() {
  const { siteSettings, navigate, t, telegramBotUsername } = useApp();
  const handle = (siteSettings.supportTelegram || '@robuxuz_support').replace(/^@/, '');
  const telegramUrl = `https://t.me/${handle}`;
  const botUrl = telegramBotUsername ? `https://t.me/${telegramBotUsername.replace(/^@/, '')}` : '';

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
      <div className="rounded-3xl border border-sky-500/30 bg-gradient-to-br from-[#0E182B] via-[#101226] to-[#080810] p-8 sm:p-10 text-center text-white shadow-2xl space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center mx-auto">
          <svg className="w-9 h-9 text-sky-400" viewBox="0 0 24 24" fill="currentColor">
            <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
          </svg>
        </div>

        <div>
          <h1 className="font-display text-3xl font-extrabold">{t('nav_extra_support')}</h1>
          <p className="mt-2 text-sm text-slate-300 max-w-md mx-auto">
            Официальный рабочий аккаунт поддержки и Telegram-бот магазина StarPay для заказов и чеков.
          </p>
        </div>

        <div className="font-mono-num text-lg font-bold text-sky-300">
          @{handle}
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          {botUrl && (
            <a
              href={botUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#2E7472] to-teal-500 hover:brightness-110 text-white font-display font-bold text-sm shadow-lg"
            >
              <Send className="w-4 h-4" />
              <span>Открыть Telegram-бота (@{telegramBotUsername.replace(/^@/, '')})</span>
            </a>
          )}

          <a
            href={telegramUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm shadow-lg"
          >
            <Send className="w-4 h-4" />
            <span>Написать в поддержку</span>
          </a>

          <button
            onClick={() => navigate('chat')}
            className="px-6 py-3.5 rounded-2xl border border-white/15 bg-white/5 hover:bg-white/10 text-white font-semibold text-sm cursor-pointer"
          >
            Открыть чат на сайте
          </button>
        </div>

        <p className="text-xs text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Администрация никогда не запрашивает пароль от Roblox или Gmail.</span>
        </p>
      </div>
    </div>
  );
}

export function LegalPage({ type }: { type: 'privacy' | 'terms' | 'refund' }) {
  const titles = {
    privacy: 'Политика конфиденциальности StarPay',
    terms: 'Правила использования StarPay',
    refund: 'Политика возврата средств StarPay',
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] p-6 sm:p-8 space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          {titles[type]}
        </h1>

        {type === 'privacy' && (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p>
              StarPay хранит только минимальные данные, необходимые для работы аккаунта, истории заказов и поддержки: ваш email, выбранный никнейм, публичный Roblox Username / User ID и загруженные чеки.
            </p>
            <p>
              Мы никогда не запрашиваем, не собираем и не храним пароли от Roblox, cookie-файлы `.ROBLOSECURITY` или коды двухфакторной аутентификации Roblox и Gmail.
            </p>
            <p>
              Загруженные чеки и вложения хранятся в закрытом хранилище и доступны исключительно владельцу заказа и уполномоченному администратору.
            </p>
          </div>
        )}

        {type === 'terms' && (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p>
              Магазин StarPay принимает заказы на покупку Robux с оплатой в узбекских сумах (UZS) через Click, Payme и Paynet. Зачисление выполняется без запроса пароля или cookie от аккаунта Roblox.
            </p>
            <p>
              Сам факт загрузки чека не является автоматическим подтверждением оплаты — каждый заказ проходит обязательную проверку администратором.
            </p>
            <p>
              Пользователь несёт ответственность за корректность указанного публичного Roblox Username перед подтверждением заказа.
            </p>
          </div>
        )}

        {type === 'refund' && (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p>
              Возврат средств осуществляется в случае, если оплаченный заказ не был выполнен по технической причине или был отклонён администратором до начала начисления.
            </p>
            <p>
              Для оформления запроса на возврат или уточнения статуса обратитесь в раздел «Чат» на сайте или в официальную поддержку Telegram с номером заказа и чеком.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
