import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type TelegramDeliveryMode = 'auto' | 'webhook' | 'polling';

export interface TelegramConfigRecord {
  botToken: string;
  adminChatId: string;
  adminUsername: string;
  miniAppUrl: string;
  deliveryMode: TelegramDeliveryMode;
  webhookSecret: string;
  updatedAt: string;
}

export interface TelegramBotStatus {
  configured: boolean;
  botRunning: boolean;
  botId: number | null;
  botUsername: string;
  botName: string;
  maskedToken: string;
  adminChatId: string;
  adminUsername: string;
  miniAppUrl: string;
  miniAppHttpsValid: boolean;
  deliveryMode: TelegramDeliveryMode;
  activeMode: 'webhook' | 'polling' | 'stopped';
  webhookUrl: string;
  lastError: string;
}

export type TelegramNotifyEvent =
  | {
      event: 'order_new';
      orderNumber: string;
      robloxUsername: string;
      totalRobux: number;
      totalPriceUzs: number;
      paymentMethod: string;
      userEmail?: string;
    }
  | {
      event: 'order_receipt';
      orderNumber: string;
      fileName?: string;
      amountLabel?: string;
      paymentMethod?: string;
      userEmail?: string;
    }
  | {
      event: 'promo_created';
      promoCode: string;
      discountPercent: number;
      minOrderRobux: number;
      userEmail?: string;
    }
  | {
      event: 'promo_withdrawal';
      promoCode: string;
      robloxUsername: string;
      amountRobux: number;
      userEmail?: string;
    };

interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramMessage {
  message_id: number;
  chat: { id: number; type: string };
  from?: TelegramUser;
  text?: string;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isValidHttpsMiniAppUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function withTabUrl(baseUrl: string, tab: string): string {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set('tab', tab);
  return parsed.toString();
}

function getWebhookEndpointUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);
  parsed.pathname = '/api/telegram/webhook';
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 10) return '***';
  return `${token.slice(0, 6)}***${token.slice(-4)}`;
}

function formatNum(val: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(val)));
}

export function createTelegramBotService(options: {
  privateDataDir: string;
  getSupportTelegram: () => string;
}) {
  const configPath = path.resolve(options.privateDataDir, 'telegram_config.json');

  let botRunning = false;
  let activeMode: 'webhook' | 'polling' | 'stopped' = 'stopped';
  let activeWebhookUrl = '';
  let botInfo: TelegramUser | null = null;
  let lastError = '';
  let pollingActive = false;
  let pollingAbort: AbortController | null = null;
  let updateOffset = 0;

  let pendingLinkCode: { code: string; expiresAt: number } | null = null;
  const pendingBrowserLogins = new Map<
    string,
    {
      claimSecret: string;
      expiresAt: number;
      authorizedUser?: {
        telegramId: string;
        username?: string;
        firstName?: string;
        lastName?: string;
      };
    }
  >();

  function pruneExpiredBrowserLogins() {
    const now = Date.now();
    for (const [key, entry] of pendingBrowserLogins.entries()) {
      if (now >= entry.expiresAt) {
        pendingBrowserLogins.delete(key);
      }
    }
  }

  function readSavedConfig(): Partial<TelegramConfigRecord> {
    if (!fs.existsSync(configPath)) return {};
    try {
      return JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<TelegramConfigRecord>;
    } catch {
      return {};
    }
  }

  function deriveWebhookSecret(botToken: string, savedSecret?: string): string {
    const envSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (envSecret) return envSecret;
    if (savedSecret && savedSecret.trim()) return savedSecret.trim();
    if (!botToken) return '';
    return crypto
      .createHmac('sha256', botToken)
      .update('starpay-telegram-webhook-v1')
      .digest('hex')
      .slice(0, 40);
  }

  function getConfig(): TelegramConfigRecord {
    const saved = readSavedConfig();
    const envToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
    const envAdminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || '';
    const renderUrl = (process.env.RENDER_EXTERNAL_URL || '').trim();
    const envAppUrl = (renderUrl || process.env.APP_URL || '').trim();
    const envMode = process.env.TELEGRAM_DELIVERY_MODE?.trim();

    const botToken = envToken || String(saved.botToken || '').trim();
    const rawMode =
      envMode === 'auto' || envMode === 'webhook' || envMode === 'polling'
        ? envMode
        : saved.deliveryMode;
    const deliveryMode: TelegramDeliveryMode =
      rawMode === 'webhook' || rawMode === 'polling' ? rawMode : 'auto';
    const savedUrl = String(saved.miniAppUrl || '').trim();
    const rawUrl =
      renderUrl && (!savedUrl || savedUrl.includes('ais-dev-'))
        ? renderUrl
        : savedUrl || envAppUrl;

    return {
      botToken,
      adminChatId: envAdminChatId || String(saved.adminChatId || '').trim(),
      adminUsername: String(saved.adminUsername || '').trim(),
      miniAppUrl: rawUrl,
      deliveryMode,
      webhookSecret: deriveWebhookSecret(botToken, saved.webhookSecret),
      updatedAt: saved.updatedAt || new Date().toISOString(),
    };
  }

  function saveConfig(partial: Partial<TelegramConfigRecord>): TelegramConfigRecord {
    const current = readSavedConfig();
    const nextMode = partial.deliveryMode ?? current.deliveryMode;
    const deliveryMode: TelegramDeliveryMode =
      nextMode === 'webhook' || nextMode === 'polling' ? nextMode : 'auto';

    const merged: TelegramConfigRecord = {
      botToken:
        typeof partial.botToken === 'string'
          ? partial.botToken.trim()
          : String(current.botToken || '').trim(),
      adminChatId:
        typeof partial.adminChatId === 'string'
          ? partial.adminChatId.trim()
          : String(current.adminChatId || '').trim(),
      adminUsername:
        typeof partial.adminUsername === 'string'
          ? partial.adminUsername.trim()
          : String(current.adminUsername || '').trim(),
      miniAppUrl:
        typeof partial.miniAppUrl === 'string'
          ? partial.miniAppUrl.trim()
          : String(current.miniAppUrl || '').trim(),
      deliveryMode,
      webhookSecret: String(current.webhookSecret || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(configPath, JSON.stringify(merged, null, 2), { mode: 0o600 });
    return getConfig();
  }

  async function probePublicAppReachable(baseUrl: string): Promise<boolean> {
    if (!isValidHttpsMiniAppUrl(baseUrl)) return false;
    try {
      const parsed = new URL(baseUrl);
      // AI Studio dev proxy URLs require browser auth cookies and cannot accept Telegram webhooks
      if (parsed.hostname.startsWith('ais-dev-')) return false;
      parsed.pathname = '/api/health';
      parsed.search = '';

      for (let attempt = 0; attempt < 3; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        try {
          const resp = await fetch(parsed.toString(), {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
          });
          if (resp.status === 200) {
            const json = (await resp.json().catch(() => null)) as { status?: string } | null;
            return json?.status === 'ok';
          }
          // Immediate bailout for auth cookie redirects or 4xx errors
          if (resp.status >= 300 && resp.status < 500) {
            return false;
          }
        } catch {
          // Transient startup error while Render/Cloud Run load balancer routes traffic
        } finally {
          clearTimeout(timer);
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  async function callApi<T = unknown>(
    token: string,
    method: string,
    payload?: Record<string, unknown>,
    timeoutMs = 12_000,
    externalSignal?: AbortSignal
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      });
      const json = (await resp.json()) as {
        ok: boolean;
        result?: T;
        description?: string;
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.description || `Telegram API error (${resp.status})`);
      }
      return json.result as T;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  function buildMainKeyboard(miniAppUrl: string) {
    const rows: Record<string, unknown>[][] = [];
    if (isValidHttpsMiniAppUrl(miniAppUrl)) {
      rows.push([
        {
          text: '🚀 Открыть StarPay',
          web_app: { url: miniAppUrl },
        },
      ]);
      rows.push([
        {
          text: '💎 Купить Robux',
          web_app: { url: withTabUrl(miniAppUrl, 'buy') },
        },
        {
          text: '🎁 Акции',
          web_app: { url: withTabUrl(miniAppUrl, 'promos') },
        },
      ]);
      rows.push([
        {
          text: '📦 Мои покупки',
          web_app: { url: withTabUrl(miniAppUrl, 'orders') },
        },
        {
          text: '🎟 Промокоды',
          web_app: { url: withTabUrl(miniAppUrl, 'promocodes') },
        },
      ]);
    }
    rows.push([
      { text: '📊 Тарифы и курс', callback_data: 'menu:rates' },
      { text: '💳 Click / Payme / Paynet', callback_data: 'menu:payment' },
    ]);
    rows.push([
      { text: '🎁 Акция +100 R$', callback_data: 'menu:promos' },
      { text: '🛟 Поддержка', callback_data: 'menu:support' },
    ]);
    return { inline_keyboard: rows };
  }

  function buildSubKeyboard(miniAppUrl: string, tab: string, ctaLabel: string) {
    const rows: Record<string, unknown>[][] = [];
    if (isValidHttpsMiniAppUrl(miniAppUrl)) {
      rows.push([
        {
          text: ctaLabel,
          web_app: { url: withTabUrl(miniAppUrl, tab) },
        },
      ]);
    }
    rows.push([{ text: '« Главное меню', callback_data: 'menu:home' }]);
    return { inline_keyboard: rows };
  }

  function getWelcomeText(): string {
    return (
      `<b>Добро пожаловать в StarPay!</b>\n\n` +
      `Покупка Robux в Узбекистане без пароля и cookie — только по публичному Roblox Username.\n\n` +
      `• Оплата в сумах через <b>Click</b>, <b>Payme</b> и <b>Paynet</b>\n` +
      `• Акция <b>400 + 100 Robux</b> за 67 000 сум (действует 1 месяц)\n` +
      `• Реферальные промокоды: <b>+10 R$</b> с каждого друга\n\n` +
      `Нажмите <b>«Открыть StarPay»</b> ниже или выберите раздел в меню:`
    );
  }

  function getRatesText(): string {
    return (
      `<b>📊 Тарифы и курс StarPay</b>\n\n` +
      `• <b>40 Robux</b> — 8 000 сум\n` +
      `• <b>80 Robux</b> — 15 000 сум\n` +
      `• <b>400 Robux</b> — 75 000 сум\n` +
      `• <b>400 + 100 Robux (Акция)</b> — 67 000 сум\n` +
      `• <b>1 000 Robux</b> — 188 000 сум\n\n` +
      `Точный расчёт любого количества в UZS, USD и RUB доступен в калькуляторе.`
    );
  }

  function getPaymentText(): string {
    return (
      `<b>💳 Как оплатить через Click, Payme или Paynet</b>\n\n` +
      `1. Откройте магазин и укажите публичный <b>Roblox Username</b>.\n` +
      `2. Выберите удобный способ оплаты (Click, Payme или Paynet).\n` +
      `3. Переведите точную сумму в сумах по реквизитам заказа.\n` +
      `4. Загрузите скриншот или PDF-чек и нажмите «Отправить на проверку».\n\n` +
      `Администратор проверит чек и выполнит зачисление Robux.`
    );
  }

  function getPromosText(): string {
    return (
      `<b>🎁 Акции и промокоды StarPay</b>\n\n` +
      `<b>1. Акция «+100 Robux» (на 1 месяц):</b>\n` +
      `При заказе от 400 Robux начисляется +100 бонусных Robux, а пакет 400 + 100 R$ стоит 67 000 сум вместо 75 000 сум.\n\n` +
      `<b>2. Свой реферальный промокод:</b>\n` +
      `Создание за 5 000 сум со скидкой для друзей от 3% до 12%. За каждое подтверждённое использование другом вы получаете <b>+10 R$</b> (вывод открывается с 3-го раза).`
    );
  }

  function getOrdersText(): string {
    return (
      `<b>📦 Мои покупки и отслеживание статуса</b>\n\n` +
      `Все заказы проходят прозрачные этапы:\n` +
      `Ожидает оплаты → Чек отправлен → На проверке → Оплата подтверждена → Выполняется → Заказ выполнен.\n\n` +
      `Откройте раздел «Мои покупки», чтобы посмотреть статусы или загрузить чек.`
    );
  }

  function getSupportText(): string {
    const supportTg = escapeHtml(options.getSupportTelegram());
    return (
      `<b>🛟 Поддержка StarPay</b>\n\n` +
      `• Встроенный чат с администратором и ИИ-помощником доступен прямо внутри приложения.\n` +
      `• Telegram поддержки: ${supportTg}\n\n` +
      `⚠️ Мы <b>никогда</b> не запрашиваем пароль, cookie или 2FA-коды от Roblox и Gmail.`
    );
  }

  async function handleIncomingMessage(token: string, cfg: TelegramConfigRecord, msg: TelegramMessage) {
    const chatId = msg.chat.id;
    const rawText = String(msg.text || '').trim();
    if (!rawText) return;

    const [rawCmd, arg1 = ''] = rawText.split(/\s+/);
    const cmd = rawCmd.toLowerCase().split('@')[0];

    if (cmd === '/start' && arg1.startsWith('login_')) {
      pruneExpiredBrowserLogins();
      const nonce = arg1.slice('login_'.length).trim();
      const pending = pendingBrowserLogins.get(nonce);
      if (pending && Date.now() < pending.expiresAt && msg.from && !msg.from.is_bot) {
        pending.authorizedUser = {
          telegramId: String(msg.from.id),
          username: msg.from.username || '',
          firstName: msg.from.first_name || '',
          lastName: msg.from.last_name || '',
        };
        await callApi(token, 'sendMessage', {
          chat_id: chatId,
          text:
            `✅ <b>Вход в StarPay подтверждён!</b>\n\n` +
            `Вернитесь в браузер — ваш аккаунт откроется автоматически через пару секунд.`,
          parse_mode: 'HTML',
          ...(isValidHttpsMiniAppUrl(cfg.miniAppUrl)
            ? {
                reply_markup: {
                  inline_keyboard: [
                    [{ text: '🚀 Открыть StarPay', web_app: { url: cfg.miniAppUrl } }],
                  ],
                },
              }
            : {}),
        });
        return;
      }

      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: '⌛ Ссылка для входа устарела или уже использована. Запросите новую в окне входа на сайте StarPay.',
      });
      return;
    }

    if (cmd === '/adminlink' || cmd === '/link') {
      const provided = arg1.trim().toUpperCase();
      if (
        pendingLinkCode &&
        Date.now() < pendingLinkCode.expiresAt &&
        provided.length === pendingLinkCode.code.length &&
        crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(pendingLinkCode.code))
      ) {
        pendingLinkCode = null;
        const username = msg.from?.username
          ? `@${msg.from.username}`
          : msg.from?.first_name || 'Admin';
        saveConfig({
          adminChatId: String(chatId),
          adminUsername: username,
        });
        await callApi(token, 'sendMessage', {
          chat_id: chatId,
          text:
            `✅ <b>Чат привязан к админ-кабинету StarPay!</b>\n\n` +
            `Сюда будут приходить уведомления о новых заказах, загруженных чеках и заявках на вывод промокодов.`,
          parse_mode: 'HTML',
        });
        return;
      }

      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: '❌ Код привязки недействителен или истёк. Сгенерируйте новый код в разделе «Настройки сайта» админ-кабинета StarPay.',
      });
      return;
    }

    if (cmd === '/myid') {
      const uname = msg.from?.username ? `@${escapeHtml(msg.from.username)}` : 'не указан';
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: `🆔 Ваш Telegram Chat ID: <code>${chatId}</code>\nUsername: ${uname}`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (cmd === '/buy') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getRatesText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'buy', '💎 Открыть калькулятор Robux'),
      });
      return;
    }

    if (cmd === '/promos') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getPromosText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'promos', '🎁 Открыть акции в StarPay'),
      });
      return;
    }

    if (cmd === '/orders') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getOrdersText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'orders', '📦 Открыть «Мои покупки»'),
      });
      return;
    }

    if (cmd === '/support') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getSupportText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'chat', '💬 Открыть чат с поддержкой'),
      });
      return;
    }

    await callApi(token, 'sendMessage', {
      chat_id: chatId,
      text: getWelcomeText(),
      parse_mode: 'HTML',
      reply_markup: buildMainKeyboard(cfg.miniAppUrl),
    });
  }

  async function handleCallbackQuery(token: string, cfg: TelegramConfigRecord, query: TelegramCallbackQuery) {
    try {
      await callApi(token, 'answerCallbackQuery', { callback_query_id: query.id });
    } catch {
      // Non-critical
    }
    const chatId = query.message?.chat.id;
    if (!chatId) return;

    const action = query.data || '';
    if (action === 'menu:home') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getWelcomeText(),
        parse_mode: 'HTML',
        reply_markup: buildMainKeyboard(cfg.miniAppUrl),
      });
    } else if (action === 'menu:rates') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getRatesText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'buy', '💎 Рассчитать и купить'),
      });
    } else if (action === 'menu:payment') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getPaymentText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'buy', '🛒 Перейти к заказу'),
      });
    } else if (action === 'menu:promos') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getPromosText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'promocodes', '🎟 Открыть промокоды'),
      });
    } else if (action === 'menu:support') {
      await callApi(token, 'sendMessage', {
        chat_id: chatId,
        text: getSupportText(),
        parse_mode: 'HTML',
        reply_markup: buildSubKeyboard(cfg.miniAppUrl, 'chat', '💬 Написать в поддержку'),
      });
    }
  }

  async function processSingleUpdate(token: string, cfg: TelegramConfigRecord, upd: TelegramUpdate) {
    if (upd.message) {
      await handleIncomingMessage(token, cfg, upd.message);
    } else if (upd.callback_query) {
      await handleCallbackQuery(token, cfg, upd.callback_query);
    }
  }

  async function runPollingLoop(token: string, controller: AbortController) {
    while (!controller.signal.aborted && pollingActive) {
      try {
        const updates = await callApi<TelegramUpdate[]>(
          token,
          'getUpdates',
          {
            offset: updateOffset,
            timeout: 20,
            allowed_updates: ['message', 'callback_query'],
          },
          28_000,
          controller.signal
        );

        const cfg = getConfig();
        for (const upd of updates) {
          updateOffset = Math.max(updateOffset, upd.update_id + 1);
          await processSingleUpdate(token, cfg, upd).catch((err) => {
            console.error('Telegram update handler error:', err instanceof Error ? err.message : err);
          });
        }
        lastError = '';
      } catch (err) {
        if (controller.signal.aborted) break;
        const msg = err instanceof Error ? err.message : String(err);
        lastError = msg;
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  }

  function stopPolling() {
    pollingActive = false;
    botRunning = false;
    activeMode = 'stopped';
    activeWebhookUrl = '';
    if (pollingAbort) {
      pollingAbort.abort();
      pollingAbort = null;
    }
  }

  async function startOrRefresh(): Promise<TelegramBotStatus> {
    stopPolling();
    const cfg = getConfig();
    if (!cfg.botToken) {
      botInfo = null;
      lastError = '';
      return getStatus();
    }

    try {
      const me = await callApi<TelegramUser>(cfg.botToken, 'getMe');
      botInfo = me;

      const isRenderHost = Boolean(process.env.RENDER_EXTERNAL_URL?.trim());
      const isAiStudioDevPreview =
        !isRenderHost &&
        (!cfg.miniAppUrl || cfg.miniAppUrl.includes('ais-dev-') || !isValidHttpsMiniAppUrl(cfg.miniAppUrl));

      // If running inside AI Studio preview/local dev, NEVER delete an active production webhook (e.g. Render)
      if (isAiStudioDevPreview && cfg.deliveryMode === 'auto') {
        try {
          const whInfo = await callApi<{ url?: string }>(cfg.botToken, 'getWebhookInfo');
          const existingWh = String(whInfo?.url || '').trim();
          if (existingWh && !existingWh.includes('ais-dev-')) {
            activeMode = 'webhook';
            activeWebhookUrl = existingWh;
            botRunning = true;
            lastError = '';
            console.log(
              `Telegram bot @${me.username || me.id} preserving production webhook (${existingWh}) — preview polling skipped.`
            );
            return getStatus();
          }
        } catch {
          // Continue to standard startup if getWebhookInfo fails
        }
      }

      await callApi(cfg.botToken, 'setMyCommands', {
        commands: [
          { command: 'start', description: 'Главное меню и кнопка StarPay' },
          { command: 'buy', description: 'Купить Robux (калькулятор)' },
          { command: 'promos', description: 'Акция 400 + 100 и промокоды' },
          { command: 'orders', description: 'Мои покупки и статусы' },
          { command: 'support', description: 'Поддержка и способы оплаты' },
          { command: 'myid', description: 'Показать мой Telegram ID' },
        ],
      });

      if (isValidHttpsMiniAppUrl(cfg.miniAppUrl) && !cfg.miniAppUrl.includes('ais-dev-')) {
        await callApi(cfg.botToken, 'setChatMenuButton', {
          menu_button: {
            type: 'web_app',
            text: 'Открыть StarPay',
            web_app: { url: cfg.miniAppUrl },
          },
        });
      }

      let useWebhook = false;
      if (cfg.deliveryMode === 'webhook') {
        if (!isValidHttpsMiniAppUrl(cfg.miniAppUrl)) {
          throw new Error('Для режима Webhook 24/7 необходим публичный HTTPS URL приложения.');
        }
        useWebhook = true;
      } else if (cfg.deliveryMode === 'auto') {
        if (isRenderHost && isValidHttpsMiniAppUrl(cfg.miniAppUrl)) {
          useWebhook = true;
        } else {
          useWebhook = await probePublicAppReachable(cfg.miniAppUrl);
        }
      }

      if (useWebhook) {
        const webhookUrl = getWebhookEndpointUrl(cfg.miniAppUrl);
        await callApi(cfg.botToken, 'setWebhook', {
          url: webhookUrl,
          secret_token: cfg.webhookSecret,
          allowed_updates: ['message', 'callback_query'],
          drop_pending_updates: false,
        });
        activeMode = 'webhook';
        activeWebhookUrl = webhookUrl;
        botRunning = true;
        lastError = '';
        console.log(`Telegram bot @${me.username || me.id} active in 24/7 Webhook mode (${webhookUrl}).`);
      } else {
        await callApi(cfg.botToken, 'deleteWebhook', { drop_pending_updates: false });
        pollingActive = true;
        activeMode = 'polling';
        activeWebhookUrl = '';
        botRunning = true;
        lastError = '';
        pollingAbort = new AbortController();
        void runPollingLoop(cfg.botToken, pollingAbort);
        console.log(`Telegram bot @${me.username || me.id} started (long polling).`);
      }
    } catch (err) {
      botRunning = false;
      activeMode = 'stopped';
      activeWebhookUrl = '';
      botInfo = null;
      lastError = err instanceof Error ? err.message : 'Failed to initialize Telegram bot';
      console.error('Telegram bot startup failed:', lastError);
    }

    return getStatus();
  }

  async function handleWebhookUpdate(
    rawUpdate: unknown,
    secretHeader: string
  ): Promise<{ ok: boolean; status: number }> {
    const cfg = getConfig();
    if (!cfg.botToken || !cfg.webhookSecret) {
      return { ok: false, status: 503 };
    }

    const a = Buffer.from(secretHeader.trim());
    const b = Buffer.from(cfg.webhookSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, status: 403 };
    }

    const upd = rawUpdate as TelegramUpdate | null;
    if (!upd || typeof upd.update_id !== 'number') {
      return { ok: false, status: 400 };
    }

    await processSingleUpdate(cfg.botToken, cfg, upd).catch((err) => {
      console.error('Telegram webhook update error:', err instanceof Error ? err.message : err);
    });
    return { ok: true, status: 200 };
  }

  function getStatus(): TelegramBotStatus {
    const cfg = getConfig();
    return {
      configured: Boolean(cfg.botToken),
      botRunning,
      botId: botInfo?.id ?? null,
      botUsername: botInfo?.username || '',
      botName: botInfo?.first_name || '',
      maskedToken: maskToken(cfg.botToken),
      adminChatId: cfg.adminChatId,
      adminUsername: cfg.adminUsername,
      miniAppUrl: cfg.miniAppUrl,
      miniAppHttpsValid: isValidHttpsMiniAppUrl(cfg.miniAppUrl),
      deliveryMode: cfg.deliveryMode,
      activeMode,
      webhookUrl: activeWebhookUrl,
      lastError,
    };
  }

  function generateAdminLinkCode(): { code: string; expiresInSec: number } {
    const code = crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
    pendingLinkCode = {
      code,
      expiresAt: Date.now() + 10 * 60 * 1000,
    };
    return { code, expiresInSec: 600 };
  }

  async function notifyAdmin(payload: TelegramNotifyEvent): Promise<boolean> {
    const cfg = getConfig();
    if (!cfg.botToken || !cfg.adminChatId) {
      return false;
    }

    let text = '';
    if (payload.event === 'order_new') {
      text =
        `🛒 <b>Новый заказ ${escapeHtml(payload.orderNumber)}</b>\n\n` +
        `• Roblox: <code>@${escapeHtml(payload.robloxUsername)}</code>\n` +
        `• К зачислению: <b>${formatNum(payload.totalRobux)} R$</b>\n` +
        `• Сумма: <b>${formatNum(payload.totalPriceUzs)} сум</b>\n` +
        `• Способ: <b>${escapeHtml(payload.paymentMethod.toUpperCase())}</b>\n` +
        (payload.userEmail ? `• Покупатель: ${escapeHtml(payload.userEmail)}\n` : '');
    } else if (payload.event === 'order_receipt') {
      text =
        `🧾 <b>Загружен чек на проверку</b>\n\n` +
        `• Заказ / Код: <code>${escapeHtml(payload.orderNumber)}</code>\n` +
        (payload.amountLabel ? `• Сумма: <b>${escapeHtml(payload.amountLabel)}</b>\n` : '') +
        (payload.paymentMethod ? `• Способ: ${escapeHtml(payload.paymentMethod.toUpperCase())}\n` : '') +
        (payload.fileName ? `• Файл: ${escapeHtml(payload.fileName)}\n` : '') +
        (payload.userEmail ? `• От: ${escapeHtml(payload.userEmail)}\n` : '');
    } else if (payload.event === 'promo_created') {
      text =
        `🎟 <b>Создан платный промокод</b>\n\n` +
        `• Код: <code>${escapeHtml(payload.promoCode)}</code>\n` +
        `• Скидка другу: <b>${formatNum(payload.discountPercent)}%</b> (от ${formatNum(payload.minOrderRobux)} R$)\n` +
        `• Стоимость активации: <b>5 000 сум</b>\n` +
        (payload.userEmail ? `• Создатель: ${escapeHtml(payload.userEmail)}\n` : '');
    } else if (payload.event === 'promo_withdrawal') {
      text =
        `💸 <b>Новая заявка на вывод промо-бонуса</b>\n\n` +
        `• Промокод: <code>${escapeHtml(payload.promoCode)}</code>\n` +
        `• Roblox: <code>@${escapeHtml(payload.robloxUsername)}</code>\n` +
        `• К выводу: <b>${formatNum(payload.amountRobux)} R$</b>\n` +
        (payload.userEmail ? `• Пользователь: ${escapeHtml(payload.userEmail)}\n` : '');
    }

    if (!text) return false;

    const replyMarkup = isValidHttpsMiniAppUrl(cfg.miniAppUrl)
      ? {
          inline_keyboard: [
            [
              {
                text: '🛡 Открыть Админ-кабинет',
                web_app: { url: withTabUrl(cfg.miniAppUrl, 'admin') },
              },
            ],
          ],
        }
      : undefined;

    try {
      await callApi(cfg.botToken, 'sendMessage', {
        chat_id: cfg.adminChatId,
        text,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
      return true;
    } catch (err) {
      console.error('Telegram admin notification error:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  async function sendTestNotification(): Promise<{ ok: boolean; error?: string }> {
    const cfg = getConfig();
    if (!cfg.botToken) return { ok: false, error: 'Токен бота не настроен.' };
    if (!cfg.adminChatId) return { ok: false, error: 'Чат администратора ещё не привязан.' };
    try {
      await callApi(cfg.botToken, 'sendMessage', {
        chat_id: cfg.adminChatId,
        text: `✅ <b>Тестовое уведомление StarPay</b>\n\nСвязь с админ-кабинетом работает исправно.`,
        parse_mode: 'HTML',
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Ошибка отправки в Telegram',
      };
    }
  }

  function createBrowserLoginSession(): {
    nonce: string;
    claimSecret: string;
    botUsername: string;
    botUrl: string;
    expiresInSec: number;
  } {
    pruneExpiredBrowserLogins();
    const cfg = getConfig();
    if (!cfg.botToken || !botInfo?.username) {
      throw new Error('Telegram-бот ещё не подключён.');
    }
    const nonce = crypto.randomBytes(12).toString('hex');
    const claimSecret = crypto.randomBytes(24).toString('hex');
    pendingBrowserLogins.set(nonce, {
      claimSecret,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return {
      nonce,
      claimSecret,
      botUsername: botInfo.username,
      botUrl: `https://t.me/${botInfo.username}?start=login_${nonce}`,
      expiresInSec: 300,
    };
  }

  function consumeBrowserLoginSession(
    nonce: string,
    claimSecret: string
  ):
    | { status: 'pending' }
    | { status: 'expired' }
    | {
        status: 'ready';
        user: {
          telegramId: string;
          username?: string;
          firstName?: string;
          lastName?: string;
        };
      } {
    pruneExpiredBrowserLogins();
    const entry = pendingBrowserLogins.get(nonce);
    if (!entry || Date.now() >= entry.expiresAt) {
      pendingBrowserLogins.delete(nonce);
      return { status: 'expired' };
    }
    const a = Buffer.from(claimSecret);
    const b = Buffer.from(entry.claimSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { status: 'expired' };
    }
    if (!entry.authorizedUser) {
      return { status: 'pending' };
    }
    pendingBrowserLogins.delete(nonce);
    return { status: 'ready', user: entry.authorizedUser };
  }

  return {
    getConfig,
    saveConfig,
    getStatus,
    startOrRefresh,
    stopPolling,
    handleWebhookUpdate,
    generateAdminLinkCode,
    createBrowserLoginSession,
    consumeBrowserLoginSession,
    notifyAdmin,
    sendTestNotification,
    isValidHttpsMiniAppUrl,
  };
}
