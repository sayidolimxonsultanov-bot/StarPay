import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  ADMIN_EMAILS,
  createServerDb,
  sanitizeUser,
  toAuthUser,
  type AuthUser,
  type OrderStatus,
  type PaymentMethod,
} from './serverDb.ts';
import { createTelegramBotService, type TelegramDeliveryMode, type TelegramNotifyEvent } from './telegramBot.ts';

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.resolve(ROOT_DIR, '.private_uploads');
const UPLOADS_META_DIR = path.resolve(UPLOADS_DIR, 'meta');
const UPLOADS_FILES_DIR = path.resolve(UPLOADS_DIR, 'files');
const PRIVATE_DATA_DIR = path.resolve(ROOT_DIR, '.private_data');

for (const dir of [UPLOADS_DIR, UPLOADS_META_DIR, UPLOADS_FILES_DIR, PRIVATE_DATA_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const ADMIN_AUTH_FILE = path.resolve(PRIVATE_DATA_DIR, 'admin_auth.json');
const PAYMENT_CONFIG_FILE = path.resolve(PRIVATE_DATA_DIR, 'payment_config.json');

// Initialize server-side persistent store & custom scrypt auth
const serverDb = createServerDb(PRIVATE_DATA_DIR);

// Gemini AI client (server-side only)
const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const SESSION_SIGNING_KEY = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'starpay_session';

interface AuthRequest extends Request {
  user?: AuthUser;
  authToken?: string;
}

interface StoredFileMeta {
  fileId: string;
  ownerUid: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storedName: string;
  createdAt: string;
}

interface AdminAuthRecord {
  passwordHash: string;
  salt: string;
  totpSecret: string;
  claimedByEmail: string;
  claimedAt: string;
}

interface PaymentConfigRecord {
  paymentCardNumber: string;
  paymentPhone: string;
  paymentHolderName: string;
  supportTelegram: string;
  updatedAt: string;
}

// --- Rate limiting (in-memory sliding window) ---
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimitBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

// --- Session & Cookie Helpers ---
function createUserSessionToken(uid: string, rememberMe: boolean): string {
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      exp: Date.now() + ttlMs,
      jti: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyUserSessionToken(token: string): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || Date.now() >= parsed.exp) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || forwardedProto === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string, rememberMe: boolean) {
  const parts = [`${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`, 'HttpOnly', 'Path=/'];
  if (rememberMe) {
    parts.push(`Max-Age=${30 * 24 * 60 * 60}`);
  }
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractAuthToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}

function isAdminUser(user?: AuthUser): boolean {
  if (!user || !user.email || user.emailVerified !== true) {
    return false;
  }
  return ADMIN_EMAILS.has(user.email.toLowerCase()) && user.role === 'admin';
}

function isSafeId(value: string): boolean {
  return /^[a-zA-Z0-9_\-]{1,128}$/.test(value);
}

function resolveInside(baseDir: string, targetName: string): string {
  const resolved = path.resolve(baseDir, targetName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

function readUploadMetaForUser(fileId: string, uid: string, allowAdmin = false): StoredFileMeta | null {
  if (!isSafeId(fileId)) return null;
  try {
    const metaPath = resolveInside(UPLOADS_META_DIR, `${fileId}.json`);
    if (!fs.existsSync(metaPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredFileMeta;
    if (meta.ownerUid !== uid && !allowAdmin) return null;
    return meta;
  } catch {
    return null;
  }
}

function detectMimeMagic(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function signAdminSessionToken(uid: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      email,
      exp: Date.now() + 4 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSessionToken(token: string, expectedUid: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  if (sig.length !== expectedSig.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed.uid === expectedUid && typeof parsed.exp === 'number' && Date.now() < parsed.exp;
  } catch {
    return false;
  }
}

function readAdminAuthRecord(): AdminAuthRecord | null {
  if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8')) as AdminAuthRecord;
  } catch {
    return null;
  }
}

function getPaymentConfig(): PaymentConfigRecord {
  const envCard = process.env.PAYMENT_CARD_NUMBER?.trim();
  const envPhone = process.env.PAYMENT_PHONE?.trim();
  const envTelegram = process.env.SUPPORT_TELEGRAM?.trim();

  let saved: Partial<PaymentConfigRecord> = {};
  if (fs.existsSync(PAYMENT_CONFIG_FILE)) {
    try {
      saved = JSON.parse(fs.readFileSync(PAYMENT_CONFIG_FILE, 'utf8'));
    } catch {
      saved = {};
    }
  }

  return {
    paymentCardNumber: saved.paymentCardNumber || envCard || '4140 8400 0495 6894',
    paymentPhone: saved.paymentPhone || envPhone || '+998 93 934 02 08',
    paymentHolderName: saved.paymentHolderName || 'продавец',
    supportTelegram: saved.supportTelegram || envTelegram || '@robuxuz_support',
    updatedAt: saved.updatedAt || new Date().toISOString(),
  };
}

const telegramBot = createTelegramBotService({
  privateDataDir: PRIVATE_DATA_DIR,
  getSupportTelegram: () => getPaymentConfig().supportTelegram,
});

// --- Express Auth & CSRF Middlewares ---
function verifyCsrf(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (req.path === '/api/telegram/webhook') {
    next();
    return;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  if (req.headers['x-requested-with'] === 'StarPay') {
    next();
    return;
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(':')[0].toLowerCase();
  const originHeader = String(req.headers.origin || req.headers.referer || '');
  if (originHeader && host) {
    try {
      const originHost = new URL(originHeader).hostname.toLowerCase();
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // Ignore malformed origin
    }
  }
  res.status(403).json({ error: 'Forbidden: Invalid request origin' });
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractAuthToken(req);
  if (!token) {
    res.status(401).json({ error: 'Требуется авторизация.' });
    return;
  }
  const uid = verifyUserSessionToken(token);
  if (!uid) {
    res.status(401).json({ error: 'Сессия истекла. Войдите снова.' });
    return;
  }
  const stored = serverDb.getUserByUid(uid);
  if (!stored) {
    res.status(401).json({ error: 'Аккаунт не найден. Войдите снова.' });
    return;
  }
  req.user = toAuthUser(stored);
  req.authToken = token;
  next();
}

function requireAdminUser(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isAdminUser(req.user)) {
    res.status(403).json({ error: 'Forbidden: Admin access required' });
    return;
  }
  next();
}

function requireAdmin2FA(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isAdminUser(req.user) || !req.user) {
    res.status(403).json({ error: 'Forbidden: Admin access required' });
    return;
  }
  const sessionToken = String(req.headers['x-admin-session'] || '');
  if (!sessionToken || !verifyAdminSessionToken(sessionToken, req.user.uid)) {
    res.status(401).json({ error: 'Admin password session required' });
    return;
  }
  next();
}

// --- Multer Upload Config ---
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

// --- Express App & HTTP + WebSocket Server ---
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use('/api', verifyCsrf);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'StarPay' });
});

// Public store support config (non-sensitive)
app.get('/api/config/public', (_req, res) => {
  const cfg = getPaymentConfig();
  const tgStatus = telegramBot.getStatus();
  res.json({
    supportTelegram: cfg.supportTelegram,
    googleOAuthConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
    ),
    robloxOAuthConfigured: Boolean(
      process.env.ROBLOX_CLIENT_ID?.trim() && process.env.ROBLOX_CLIENT_SECRET?.trim()
    ),
    telegramLoginConfigured: Boolean(tgStatus.configured && tgStatus.botUsername),
    telegramBotUsername: tgStatus.botUsername || '',
    demoMode: false,
  });
});

// Public bootstrap (store settings, +100 Robux promo, verified reviews)
app.get('/api/bootstrap/public', (_req, res) => {
  const cfg = getPaymentConfig();
  res.json(serverDb.getPublicBootstrap(cfg.supportTelegram));
});

// --- OAuth State & Popup Helpers (Google + Roblox) ---
interface PendingOAuthState {
  provider: 'google' | 'roblox';
  redirectUri: string;
  codeVerifier?: string;
  rememberMe: boolean;
  createdAt: number;
}

const pendingOAuthStates = new Map<string, PendingOAuthState>();

function pruneOAuthStates() {
  const cutoff = Date.now() - 10 * 60_000;
  for (const [k, v] of pendingOAuthStates.entries()) {
    if (v.createdAt < cutoff) pendingOAuthStates.delete(k);
  }
}

function isAllowedOAuthOrigin(originUrl: string, req: Request): boolean {
  try {
    const parsed = new URL(originUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(':')[0]
      .toLowerCase();
    if (reqHost && host === reqHost) return true;

    for (const envCandidate of [process.env.APP_URL, process.env.RENDER_EXTERNAL_URL]) {
      if (!envCandidate) continue;
      try {
        if (new URL(envCandidate).hostname.toLowerCase() === host) return true;
      } catch {
        // Ignore invalid env URL
      }
    }

    if (
      host.endsWith('.run.app') ||
      host.endsWith('.onrender.com') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function resolveOAuthCallbackUrl(req: Request, callbackPath: string): string {
  const queryOrigin = typeof req.query?.origin === 'string' ? req.query.origin.trim() : '';
  if (queryOrigin && isAllowedOAuthOrigin(queryOrigin, req)) {
    return `${queryOrigin.replace(/\/+$/, '')}${callbackPath}`;
  }
  const envOrigin = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || '').trim();
  if (envOrigin && isAllowedOAuthOrigin(envOrigin, req)) {
    return `${envOrigin.replace(/\/+$/, '')}${callbackPath}`;
  }
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `127.0.0.1:${PORT}`).trim();
  return `${proto}://${host}${callbackPath}`;
}

function sendOAuthPopupResponse(
  res: Response,
  payload: { type: 'OAUTH_AUTH_SUCCESS'; provider: 'google' | 'roblox'; token: string } | { type: 'OAUTH_AUTH_ERROR'; error: string }
) {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const title = payload.type === 'OAUTH_AUTH_SUCCESS' ? 'Вход выполнен' : 'Ошибка авторизации';
  const bodyMsg =
    payload.type === 'OAUTH_AUTH_SUCCESS'
      ? 'Авторизация успешна. Это окно закроется автоматически...'
      : String(payload.error || 'Не удалось завершить вход.').replace(/[<>&"]/g, '');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <title>${title} — StarPay</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #080810; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; text-align: center; padding: 24px; }
    .card { max-width: 380px; background: #10101C; border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; padding: 28px; }
    a { color: #2dd4bf; font-weight: 600; text-decoration: none; display: inline-block; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <p>${bodyMsg}</p>
    <a href="/">Вернуться в StarPay</a>
  </div>
  <script>
    (function() {
      var data = ${safeJson};
      try {
        if (window.opener) {
          window.opener.postMessage(data, '*');
          setTimeout(function() { window.close(); }, 150);
          return;
        }
      } catch (e) {}
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        window.location.href = '/';
      }
    })();
  </script>
</body>
</html>`);
}

function verifyTelegramWebAppInitData(
  initData: string,
  botToken: string
): { telegramId: string; username?: string; firstName?: string; lastName?: string; photoUrl?: string } {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') || '';
  if (!hash) {
    throw new Error('Отсутствует подпись Telegram WebApp.');
  }

  const authDate = Number(params.get('auth_date') || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || Math.abs(nowSec - authDate) > 86400) {
    throw new Error('Данные сессии Telegram устарели. Перезапустите мини-приложение.');
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') {
      pairs.push(`${key}=${value}`);
    }
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHash, 'utf8');
  const b = Buffer.from(hash.toLowerCase(), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('Недействительная подпись Telegram.');
  }

  const userJson = params.get('user');
  if (!userJson) {
    throw new Error('Telegram не передал данные пользователя.');
  }
  const parsedUser = JSON.parse(userJson) as {
    id?: number;
    username?: string;
    first_name?: string;
    last_name?: string;
    photo_url?: string;
  };
  if (!parsedUser?.id) {
    throw new Error('Некорректный профиль Telegram.');
  }

  return {
    telegramId: String(parsedUser.id),
    username: parsedUser.username || '',
    firstName: parsedUser.first_name || '',
    lastName: parsedUser.last_name || '',
    photoUrl: parsedUser.photo_url || '',
  };
}

// --- Custom Server Authentication Routes ---
app.post('/api/auth/register', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`auth-reg:${ip}`, 15, 15 * 60_000)) {
    res.status(429).json({ error: 'Слишком много попыток регистрации. Попробуйте позже.' });
    return;
  }

  const username = String(req.body?.username || '');
  const email = String(req.body?.email || '');
  const password = String(req.body?.password || '');
  const rememberMe = req.body?.rememberMe !== false;
  const language = req.body?.language;
  const theme = req.body?.theme;

  try {
    const { user, profile } = serverDb.registerUser({
      username,
      email,
      password,
      rememberMe,
      language,
      theme,
    });
    const token = createUserSessionToken(user.uid, rememberMe);
    setSessionCookie(req, res, token, rememberMe);
    broadcastAll({ type: 'data:sync', scope: 'public' });
    res.json({
      token,
      userRecord: sanitizeUser(user),
      profile,
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка регистрации.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`auth-login:${ip}`, 25, 15 * 60_000)) {
    res.status(429).json({ error: 'Слишком много попыток входа. Попробуйте через 15 минут.' });
    return;
  }

  const email = String(req.body?.email || '');
  const password = String(req.body?.password || '');
  const rememberMe = req.body?.rememberMe !== false;

  try {
    const { user, profile } = serverDb.loginUser({ email, password, rememberMe });
    const token = createUserSessionToken(user.uid, rememberMe);
    setSessionCookie(req, res, token, rememberMe);
    res.json({
      token,
      userRecord: sanitizeUser(user),
      profile,
    });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Неверный Email или пароль.' });
  }
});

// Roblox Username + Password registration & login (no OAuth keys needed)
app.post('/api/auth/roblox/register', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`auth-rblx-reg:${ip}`, 15, 15 * 60_000)) {
    res.status(429).json({ error: 'Слишком много попыток регистрации. Попробуйте позже.' });
    return;
  }
  try {
    const rememberMe = req.body?.rememberMe !== false;
    const { user, profile } = serverDb.registerWithRobloxPassword({
      robloxUsername: String(req.body?.robloxUsername || ''),
      robloxUserId: String(req.body?.robloxUserId || ''),
      robloxDisplayName: req.body?.robloxDisplayName,
      robloxAvatar: req.body?.robloxAvatar,
      password: String(req.body?.password || ''),
      rememberMe,
      language: req.body?.language,
      theme: req.body?.theme,
    });
    const token = createUserSessionToken(user.uid, rememberMe);
    setSessionCookie(req, res, token, rememberMe);
    broadcastAll({ type: 'data:sync', scope: 'public' });
    res.json({
      token,
      userRecord: sanitizeUser(user),
      profile,
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось зарегистрироваться через Roblox.' });
  }
});

app.post('/api/auth/roblox/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`auth-rblx-login:${ip}`, 25, 15 * 60_000)) {
    res.status(429).json({ error: 'Слишком много попыток входа. Попробуйте позже.' });
    return;
  }
  try {
    const rememberMe = req.body?.rememberMe !== false;
    const { user, profile } = serverDb.loginWithRobloxPassword({
      robloxUsername: String(req.body?.robloxUsername || ''),
      robloxUserId: req.body?.robloxUserId,
      robloxAvatar: req.body?.robloxAvatar,
      password: String(req.body?.password || ''),
      rememberMe,
    });
    const token = createUserSessionToken(user.uid, rememberMe);
    setSessionCookie(req, res, token, rememberMe);
    res.json({
      token,
      userRecord: sanitizeUser(user),
      profile,
    });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Неверный ник Roblox или пароль.' });
  }
});

// Google OAuth 2.0 URL & Callback
app.get('/api/auth/google/url', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = resolveOAuthCallbackUrl(req, '/auth/google/callback');

  if (!clientId || !clientSecret) {
    res.status(501).json({
      code: 'OAUTH_NOT_CONFIGURED',
      callbackUrl: redirectUri,
      error: 'Google OAuth ещё не подключён. Добавьте GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в Render.',
    });
    return;
  }

  pruneOAuthStates();
  const state = crypto.randomBytes(24).toString('base64url');
  const rememberMe = req.query?.rememberMe !== 'false';
  pendingOAuthStates.set(state, {
    provider: 'google',
    redirectUri,
    rememberMe,
    createdAt: Date.now(),
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
});

app.get(['/auth/google/callback', '/auth/google/callback/'], async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_ERROR',
      error: 'Google OAuth не настроен на сервере.',
    });
    return;
  }

  const code = String(req.query?.code || '');
  const state = String(req.query?.state || '');
  const stored = state ? pendingOAuthStates.get(state) : undefined;
  if (state) pendingOAuthStates.delete(state);

  if (!code || !stored || stored.provider !== 'google' || Date.now() - stored.createdAt > 10 * 60_000) {
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_ERROR',
      error: 'Сессия авторизации Google устарела или отменена.',
    });
    return;
  }

  try {
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stored.redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });

    const tokenJson = (await tokenResp.json()) as { access_token?: string; error_description?: string };
    if (!tokenResp.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || 'Не удалось обменять код Google OAuth.');
    }

    const userInfoResp = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const info = (await userInfoResp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!userInfoResp.ok || !info.sub || !info.email) {
      throw new Error('Не удалось получить профиль пользователя Google.');
    }

    const { user, isNew } = serverDb.upsertGoogleUser({
      sub: info.sub,
      email: info.email,
      emailVerified: Boolean(info.email_verified),
      name: info.name,
      picture: info.picture,
      rememberMe: stored.rememberMe,
    });

    const sessionToken = createUserSessionToken(user.uid, stored.rememberMe);
    setSessionCookie(req, res, sessionToken, stored.rememberMe);
    if (isNew) {
      broadcastAll({ type: 'data:sync', scope: 'public' });
    }
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_SUCCESS',
      provider: 'google',
      token: sessionToken,
    });
  } catch (err: any) {
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_ERROR',
      error: err?.message || 'Ошибка входа через Google.',
    });
  }
});

// Official Roblox OAuth 2.0 (PKCE + OpenID) URL & Callback
app.get('/api/auth/roblox/url', (req, res) => {
  const clientId = process.env.ROBLOX_CLIENT_ID?.trim();
  const clientSecret = process.env.ROBLOX_CLIENT_SECRET?.trim();
  const redirectUri = resolveOAuthCallbackUrl(req, '/auth/roblox/callback');

  if (!clientId || !clientSecret) {
    res.status(501).json({
      code: 'OAUTH_NOT_CONFIGURED',
      callbackUrl: redirectUri,
      error: 'Официальный Roblox OAuth ещё не настроен. Добавьте ROBLOX_CLIENT_ID и ROBLOX_CLIENT_SECRET в Render или войдите по нику Roblox.',
    });
    return;
  }

  pruneOAuthStates();
  const state = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const rememberMe = req.query?.rememberMe !== 'false';

  pendingOAuthStates.set(state, {
    provider: 'roblox',
    redirectUri,
    codeVerifier,
    rememberMe,
    createdAt: Date.now(),
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  res.json({ url: `https://apis.roblox.com/oauth/v1/authorize?${params.toString()}` });
});

app.get(['/auth/roblox/callback', '/auth/roblox/callback/'], async (req, res) => {
  const clientId = process.env.ROBLOX_CLIENT_ID?.trim();
  const clientSecret = process.env.ROBLOX_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_ERROR',
      error: 'Roblox OAuth не настроен на сервере.',
    });
    return;
  }

  const code = String(req.query?.code || '');
  const state = String(req.query?.state || '');
  const stored = state ? pendingOAuthStates.get(state) : undefined;
  if (state) pendingOAuthStates.delete(state);

  if (
    !code ||
    !stored ||
    stored.provider !== 'roblox' ||
    !stored.codeVerifier ||
    Date.now() - stored.createdAt > 10 * 60_000
  ) {
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_ERROR',
      error: 'Сессия авторизации Roblox устарела или отменена.',
    });
    return;
  }

  try {
    const tokenResp = await fetch('https://apis.roblox.com/oauth/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: stored.redirectUri,
        code_verifier: stored.codeVerifier,
      }).toString(),
    });

    const tokenJson = (await tokenResp.json()) as { access_token?: string; error_description?: string };
    if (!tokenResp.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || 'Не удалось обменять код Roblox OAuth.');
    }

    const infoResp = await fetch('https://apis.roblox.com/oauth/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const info = (await infoResp.json()) as {
      sub?: string;
      preferred_username?: string;
      name?: string;
      nickname?: string;
      picture?: string;
    };
    if (!infoResp.ok || !info.sub || (!info.preferred_username && !info.name)) {
      throw new Error('Roblox не вернул данные аккаунта.');
    }

    let avatarPicture = info.picture || '';
    if (!avatarPicture) {
      try {
        const thumbResp = await fetch(
          `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${encodeURIComponent(info.sub)}&size=150x150&format=Png&isCircular=false`
        );
        if (thumbResp.ok) {
          const thumbData = (await thumbResp.json()) as { data?: Array<{ imageUrl?: string }> };
          avatarPicture = thumbData.data?.[0]?.imageUrl || '';
        }
      } catch {
        // Ignore thumbnail fallback failure
      }
    }

    const { user, isNew } = serverDb.upsertRobloxOAuthUser({
      sub: info.sub,
      preferredUsername: info.preferred_username || info.name || `user_${info.sub}`,
      name: info.name || info.nickname,
      picture: avatarPicture,
      rememberMe: stored.rememberMe,
    });

    const sessionToken = createUserSessionToken(user.uid, stored.rememberMe);
    setSessionCookie(req, res, sessionToken, stored.rememberMe);
    if (isNew) {
      broadcastAll({ type: 'data:sync', scope: 'public' });
    }
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_SUCCESS',
      provider: 'roblox',
      token: sessionToken,
    });
  } catch (err: any) {
    sendOAuthPopupResponse(res, {
      type: 'OAUTH_AUTH_ERROR',
      error: err?.message || 'Ошибка входа через Roblox OAuth.',
    });
  }
});

// Telegram 1-Click Login (Mini App initData & Browser Bot Deep-Link)
app.post('/api/auth/telegram/webapp', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`auth-tg-wa:${ip}`, 30, 15 * 60_000)) {
    res.status(429).json({ error: 'Слишком много попыток входа.' });
    return;
  }

  const botToken = telegramBot.getConfig().botToken;
  if (!botToken) {
    res.status(503).json({ error: 'Telegram-бот не подключён на сервере.' });
    return;
  }

  const initData = String(req.body?.initData || '');
  const rememberMe = req.body?.rememberMe !== false;

  try {
    const tgUser = verifyTelegramWebAppInitData(initData, botToken);
    const { user, profile, isNew } = serverDb.upsertTelegramUser({
      ...tgUser,
      rememberMe,
    });
    const token = createUserSessionToken(user.uid, rememberMe);
    setSessionCookie(req, res, token, rememberMe);
    if (isNew) {
      broadcastAll({ type: 'data:sync', scope: 'public' });
    }
    res.json({
      token,
      userRecord: sanitizeUser(user),
      profile,
    });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Ошибка проверки Telegram Mini App.' });
  }
});

app.post('/api/auth/telegram/bot-login/start', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`auth-tg-start:${ip}`, 25, 15 * 60_000)) {
    res.status(429).json({ error: 'Слишком много запросов. Подождите немного.' });
    return;
  }

  try {
    const session = telegramBot.createBrowserLoginSession();
    res.json(session);
  } catch (err: any) {
    res.status(503).json({ error: err?.message || 'Telegram-бот ещё не запущен на сервере.' });
  }
});

app.post('/api/auth/telegram/bot-login/complete', (req, res) => {
  const nonce = String(req.body?.nonce || '').trim();
  const claimSecret = String(req.body?.claimSecret || '').trim();
  const rememberMe = req.body?.rememberMe !== false;

  if (!nonce || !claimSecret) {
    res.status(400).json({ error: 'Недостаточно данных для проверки входа.' });
    return;
  }

  const result = telegramBot.consumeBrowserLoginSession(nonce, claimSecret);
  if (result.status === 'pending') {
    res.json({ status: 'pending' });
    return;
  }
  if (result.status === 'expired') {
    res.status(410).json({ status: 'expired', error: 'Ссылка подтверждения истекла. Попробуйте снова.' });
    return;
  }

  const { user, profile, isNew } = serverDb.upsertTelegramUser({
    ...result.user,
    rememberMe,
  });
  const token = createUserSessionToken(user.uid, rememberMe);
  setSessionCookie(req, res, token, rememberMe);
  if (isNew) {
    broadcastAll({ type: 'data:sync', scope: 'public' });
  }
  res.json({
    status: 'ready',
    token,
    userRecord: sanitizeUser(user),
    profile,
  });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const token = extractAuthToken(req);
  if (!token) {
    res.json({ authenticated: false, userRecord: null, token: null });
    return;
  }
  const uid = verifyUserSessionToken(token);
  if (!uid) {
    clearSessionCookie(req, res);
    res.json({ authenticated: false, userRecord: null, token: null });
    return;
  }
  const stored = serverDb.getUserByUid(uid);
  if (!stored) {
    clearSessionCookie(req, res);
    res.json({ authenticated: false, userRecord: null, token: null });
    return;
  }
  res.json({
    authenticated: true,
    userRecord: sanitizeUser(stored),
    token,
  });
});

// Authenticated user bootstrap & profile
app.get('/api/bootstrap/user', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  const data = serverDb.getUserBootstrap(req.user.uid, isAdminUser(req.user));
  if (!data) {
    res.status(404).json({ error: 'Профиль не найден' });
    return;
  }
  res.json(data);
});

app.patch('/api/profile', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const profile = serverDb.updateProfile(req.user.uid, {
      username: typeof req.body?.username === 'string' ? req.body.username : undefined,
      language: req.body?.language,
      theme: req.body?.theme,
      marketingNotifications:
        typeof req.body?.marketingNotifications === 'boolean'
          ? req.body.marketingNotifications
          : undefined,
    });
    res.json({ profile });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка обновления профиля' });
  }
});

// Authenticated checkout payment requisites
app.get('/api/config/payment', requireAuth, (_req, res) => {
  res.json(getPaymentConfig());
});
app.get('/api/payment-config', requireAuth, (_req, res) => {
  res.json(getPaymentConfig());
});

// --- Orders & Receipts ---
app.post('/api/orders', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  if (!checkRateLimit(`order-create:${req.user.uid}`, 20, 10 * 60_000)) {
    res.status(429).json({ error: 'Слишком много заказов за короткое время.' });
    return;
  }

  try {
    const result = serverDb.createOrder(req.user.uid, {
      amount: Number(req.body?.amount || 0),
      robloxUsername: String(req.body?.robloxUsername || ''),
      robloxUserId: String(req.body?.robloxUserId || ''),
      robloxDisplayName: req.body?.robloxDisplayName,
      robloxAvatar: req.body?.robloxAvatar,
      paymentMethod: req.body?.paymentMethod as PaymentMethod,
      promoCode: req.body?.promoCode,
    });

    sendToAdmins({
      type: 'order:new',
      orderNumber: result.order.orderNumber,
      userId: req.user.uid,
    });
    sendToUser(req.user.uid, { type: 'data:sync', scope: 'user' });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось создать заказ.' });
  }
});

app.post('/api/orders/:orderId/receipt', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  const orderId = String(req.params.orderId || '');
  const fileId = String(req.body?.fileId || '');
  const meta = readUploadMetaForUser(fileId, req.user.uid, isAdminUser(req.user));
  if (!meta) {
    res.status(400).json({ error: 'Загруженный файл чека не найден.' });
    return;
  }

  try {
    const order = serverDb.attachOrderReceipt(req.user.uid, orderId, {
      fileId: meta.fileId,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      fileSize: meta.fileSize,
    });
    sendToAdmins({
      type: 'order:receipt',
      orderNumber: order.orderNumber,
      userId: req.user.uid,
    });
    sendToUser(req.user.uid, { type: 'data:sync', scope: 'user' });
    res.json({ order });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось прикрепить чек.' });
  }
});

// --- Promo Codes & Referral Withdrawals ---
app.post('/api/promocodes/check', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const promo = serverDb.checkPromoCode(String(req.body?.code || ''), req.user.uid);
    res.json({ promo });
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'Промокод не найден.' });
  }
});

app.get('/api/promocodes/mine', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  res.json(serverDb.getMyPromosAndWithdrawals(req.user.uid));
});

app.post('/api/promocodes/create', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const promo = serverDb.createPaidPromoCode(req.user.uid, {
      code: String(req.body?.code || ''),
      minOrderRobux: Number(req.body?.minOrderRobux || 40),
      paymentMethod: req.body?.paymentMethod as PaymentMethod,
    });
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    sendToUser(req.user.uid, { type: 'data:sync', scope: 'promos' });
    res.json({ promo });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось создать промокод.' });
  }
});

app.post('/api/promocodes/:code/receipt', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  const code = String(req.params.code || '');
  const fileId = String(req.body?.fileId || '');
  const meta = readUploadMetaForUser(fileId, req.user.uid, isAdminUser(req.user));
  if (!meta) {
    res.status(400).json({ error: 'Загруженный файл чека не найден.' });
    return;
  }
  try {
    const promo = serverDb.attachPromoReceipt(req.user.uid, code, {
      fileId: meta.fileId,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
    });
    sendToAdmins({
      type: 'order:receipt',
      orderNumber: `PROMO-${promo.code}`,
      userId: req.user.uid,
    });
    sendToUser(req.user.uid, { type: 'data:sync', scope: 'promos' });
    res.json({ promo });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось прикрепить чек.' });
  }
});

app.post('/api/promocodes/:code/withdraw', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const withdrawal = serverDb.requestPromoWithdrawal(req.user.uid, {
      code: String(req.params.code || ''),
      robloxUsername: String(req.body?.robloxUsername || ''),
      robloxUserId: String(req.body?.robloxUserId || ''),
    });
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    sendToUser(req.user.uid, { type: 'data:sync', scope: 'promos' });
    res.json({ withdrawal });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось создать заявку на вывод.' });
  }
});

// --- Secret Bonus, Chat, Notifications, Reviews ---
app.post('/api/bonuses/secret', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const result = serverDb.claimSecretBonus(req.user.uid);
    sendToUser(req.user.uid, { type: 'data:sync', scope: 'user' });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось получить бонус.' });
  }
});

app.get('/api/messages', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  const messages = serverDb.getUserMessages(req.user.uid);
  res.json({ messages });
});

app.post('/api/messages', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  if (!checkRateLimit(`chat:${req.user.uid}`, 40, 60_000)) {
    res.status(429).json({ error: 'Слишком много сообщений. Подождите немного.' });
    return;
  }

  let attachmentMeta: StoredFileMeta | null = null;
  if (req.body?.attachmentId) {
    attachmentMeta = readUploadMetaForUser(
      String(req.body.attachmentId),
      req.user.uid,
      isAdminUser(req.user)
    );
    if (!attachmentMeta) {
      res.status(400).json({ error: 'Вложение не найдено.' });
      return;
    }
  }

  try {
    const message = serverDb.sendChatMessage({
      senderUid: req.user.uid,
      senderRole: 'user',
      chatUserId: req.user.uid,
      text: String(req.body?.text || ''),
      attachmentId: attachmentMeta?.fileId,
      attachmentName: attachmentMeta?.fileName,
      attachmentMime: attachmentMeta?.mimeType,
    });
    sendToAdmins({ type: 'chat:message', chatUserId: req.user.uid });
    sendToUser(req.user.uid, { type: 'chat:message', chatUserId: req.user.uid });
    res.json({ message });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось отправить сообщение.' });
  }
});

app.post('/api/notifications/read', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  const idOrAll = String(req.body?.id || 'all');
  serverDb.markNotificationsRead(req.user.uid, idOrAll);
  sendToUser(req.user.uid, { type: 'data:sync', scope: 'user' });
  res.json({ ok: true });
});

app.post('/api/reviews', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) return;
  let imageId: string | undefined;
  if (req.body?.imageId) {
    const meta = readUploadMetaForUser(String(req.body.imageId), req.user.uid, isAdminUser(req.user));
    if (meta) imageId = meta.fileId;
  }
  try {
    const review = serverDb.createReview(req.user.uid, {
      orderId: String(req.body?.orderId || ''),
      rating: Number(req.body?.rating || 5),
      text: String(req.body?.text || ''),
      imageId,
    });
    broadcastAll({ type: 'data:sync', scope: 'public' });
    res.json({ review });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось опубликовать отзыв.' });
  }
});

// Roblox Public User Lookup Proxy (never requests password/cookie/codes)
app.get('/api/roblox/user', async (req, res) => {
  const username = String(req.query.username || '').trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    res.status(400).json({ error: 'Invalid Roblox username format (3-20 chars, letters, numbers, underscore).' });
    return;
  }

  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(`roblox:${clientIp}`, 30, 60_000)) {
    res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    return;
  }

  try {
    const userResp = await fetch('https://users.roblox.com/v1/usernames/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: false }),
    });

    if (!userResp.ok) {
      res.status(502).json({ error: 'Roblox API temporarily unavailable.' });
      return;
    }

    const userData = (await userResp.json()) as {
      data?: Array<{ id: number; name: string; displayName: string; hasVerifiedBadge?: boolean }>;
    };

    const match = userData.data?.[0];
    if (!match) {
      res.status(404).json({ error: 'Roblox account not found.' });
      return;
    }

    let avatarUrl = '';
    try {
      const thumbResp = await fetch(
        `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${match.id}&size=150x150&format=Png&isCircular=false`
      );
      if (thumbResp.ok) {
        const thumbData = (await thumbResp.json()) as {
          data?: Array<{ imageUrl?: string; state?: string }>;
        };
        avatarUrl = thumbData.data?.[0]?.imageUrl || '';
      }
    } catch {
      avatarUrl = '';
    }

    res.json({
      userId: String(match.id),
      username: match.name,
      displayName: match.displayName || match.name,
      avatarUrl,
      hasVerifiedBadge: Boolean(match.hasVerifiedBadge),
    });
  } catch (err) {
    console.error('Roblox lookup error:', err);
    res.status(502).json({ error: 'Failed to reach Roblox public API.' });
  }
});

// Secure Upload (Receipts & Chat/Review Images)
app.post('/api/uploads', requireAuth, upload.single('file'), (req: AuthRequest, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (!checkRateLimit(`upload:${req.user.uid}`, 20, 10 * 60_000)) {
    res.status(429).json({ error: 'Upload rate limit reached. Try again later.' });
    return;
  }

  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }

  const detectedMime = detectMimeMagic(file.buffer);
  const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
  if (!detectedMime || !allowedMimes.has(detectedMime)) {
    res.status(400).json({ error: 'Unsupported or invalid file format. Allowed: PNG, JPG, JPEG, WEBP, PDF.' });
    return;
  }

  const extMap: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'application/pdf': '.pdf',
  };

  const fileId = `f_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
  const storedName = `${fileId}${extMap[detectedMime]}`;
  const safeOriginalName = path.basename(file.originalname || `upload${extMap[detectedMime]}`).slice(0, 180);

  const meta: StoredFileMeta = {
    fileId,
    ownerUid: req.user.uid,
    fileName: safeOriginalName,
    mimeType: detectedMime,
    fileSize: file.size,
    storedName,
    createdAt: new Date().toISOString(),
  };

  try {
    const fileDest = resolveInside(UPLOADS_FILES_DIR, storedName);
    const metaDest = resolveInside(UPLOADS_META_DIR, `${fileId}.json`);
    fs.writeFileSync(fileDest, file.buffer);
    fs.writeFileSync(metaDest, JSON.stringify(meta, null, 2));
    res.json({
      fileId,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      fileSize: meta.fileSize,
    });
  } catch (err) {
    console.error('Upload save failed:', err);
    res.status(500).json({ error: 'Failed to store uploaded file securely' });
  }
});

// Private Authenticated File Download (Owner, Admin, or Public Review Image)
app.get('/api/uploads/:fileId', (req: AuthRequest, res) => {
  const fileId = String(req.params.fileId || '');
  if (!isSafeId(fileId)) {
    res.status(400).json({ error: 'Invalid file ID' });
    return;
  }

  const isReviewImage = req.query.scope === 'review';
  const token = extractAuthToken(req);
  const uid = token ? verifyUserSessionToken(token) : null;
  const storedUser = uid ? serverDb.getUserByUid(uid) : undefined;
  const authUser = storedUser ? toAuthUser(storedUser) : undefined;

  if (!isReviewImage && !authUser) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const metaPath = resolveInside(UPLOADS_META_DIR, `${fileId}.json`);
    if (!fs.existsSync(metaPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredFileMeta;
    const allowed =
      isReviewImage ||
      (authUser && (meta.ownerUid === authUser.uid || isAdminUser(authUser)));

    if (!allowed) {
      res.status(403).json({ error: 'Forbidden: You do not have permission to view this file' });
      return;
    }

    const filePath = resolveInside(UPLOADS_FILES_DIR, meta.storedName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored binary missing' });
      return;
    }

    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${meta.fileName.replace(/["\\]/g, '_')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  } catch (err) {
    console.error('File read error:', err);
    res.status(500).json({ error: 'Failed to read file' });
  }
});

// --- Admin Auth Routes (2nd-factor admin passcode for verified admin email) ---
app.get('/api/admin/auth/status', requireAuth, requireAdminUser, (req: AuthRequest, res) => {
  const hasEnvPass = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const savedRecord = readAdminAuthRecord();
  const needsBootstrap = !hasEnvPass && !savedRecord;
  const sessionToken = String(req.headers['x-admin-session'] || '');
  const sessionValid = Boolean(req.user && sessionToken && verifyAdminSessionToken(sessionToken, req.user.uid));

  res.json({
    isAdminEmail: true,
    needsBootstrap,
    hasTotpConfigured: false,
    sessionValid,
  });
});

app.post('/api/admin/auth/bootstrap', requireAuth, requireAdminUser, (req: AuthRequest, res) => {
  if (!req.user) return;
  const hasEnvPass = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const savedRecord = readAdminAuthRecord();

  if (hasEnvPass || savedRecord) {
    res.status(409).json({ error: 'Admin credentials are already configured.' });
    return;
  }

  const password = String(req.body?.password || '');
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);

  const record: AdminAuthRecord = {
    passwordHash,
    salt,
    totpSecret: '',
    claimedByEmail: req.user.email || '',
    claimedAt: new Date().toISOString(),
  };

  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2));
  const sessionToken = signAdminSessionToken(req.user.uid, req.user.email || '');

  res.json({
    ok: true,
    sessionToken,
  });
});

app.post('/api/admin/auth/verify', requireAuth, requireAdminUser, (req: AuthRequest, res) => {
  if (!req.user) return;

  if (!checkRateLimit(`admin-login:${req.user.uid}`, 15, 15 * 60_000)) {
    res.status(429).json({ error: 'Too many failed login attempts. Try again in 15 minutes.' });
    return;
  }

  const password = String(req.body?.password || '');
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const savedRecord = readAdminAuthRecord();

  let passwordOk = false;
  if (envPass) {
    const a = Buffer.from(password);
    const b = Buffer.from(envPass);
    passwordOk = a.length === b.length && crypto.timingSafeEqual(a, b);
  } else if (savedRecord) {
    const computed = hashPassword(password, savedRecord.salt);
    passwordOk = crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(savedRecord.passwordHash));
  } else {
    res.status(400).json({ error: 'Admin credentials not initialized yet.' });
    return;
  }

  if (!passwordOk) {
    res.status(401).json({ error: 'Неверный пароль администратора.' });
    return;
  }

  const sessionToken = signAdminSessionToken(req.user.uid, req.user.email || '');
  res.json({ ok: true, sessionToken });
});

// --- Admin Operations (requireAuth + requireAdmin2FA) ---
app.get('/api/admin/data', requireAuth, requireAdmin2FA, (_req: AuthRequest, res) => {
  res.json(serverDb.getAdminDataset());
});

app.patch('/api/admin/orders/:orderId/status', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  const orderId = String(req.params.orderId || '');
  const status = String(req.body?.status || '') as OrderStatus;
  const allowedStatuses = new Set<OrderStatus>([
    'pending_payment',
    'receipt_sent',
    'under_review',
    'payment_confirmed',
    'processing',
    'completed',
    'rejected',
  ]);
  if (!allowedStatuses.has(status)) {
    res.status(400).json({ error: 'Недопустимый статус заказа.' });
    return;
  }
  const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined;

  try {
    const { order, secretJustUnlocked } = serverDb.updateOrderStatus(
      req.user,
      orderId,
      status,
      adminNote
    );
    sendToUser(order.userId, {
      type: 'order:updated',
      orderNumber: order.orderNumber,
      status: order.status,
    });
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    if (secretJustUnlocked) {
      broadcastAll({ type: 'secret_bonus:unlocked' });
    } else if (status === 'completed') {
      broadcastAll({ type: 'data:sync', scope: 'public' });
    }
    res.json({ order });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка обновления заказа.' });
  }
});

app.post('/api/admin/messages', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  const chatUserId = String(req.body?.chatUserId || '').trim();
  const text = String(req.body?.text || '').trim();
  if (!chatUserId || !text) {
    res.status(400).json({ error: 'Укажите получателя и текст сообщения.' });
    return;
  }

  try {
    const message = serverDb.sendChatMessage({
      senderUid: req.user.uid,
      senderRole: 'admin',
      chatUserId,
      text,
    });
    sendToUser(chatUserId, { type: 'chat:message', chatUserId });
    sendToAdmins({ type: 'chat:message', chatUserId });
    res.json({ message });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка отправки сообщения.' });
  }
});

app.post('/api/admin/promocodes', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const promo = serverDb.createAdminPromoCode(req.user, {
      code: String(req.body?.code || ''),
      discountPercent: Number(req.body?.discountPercent || 0),
      discountFixedUzs: Number(req.body?.discountFixedUzs || 0),
      bonusRobux: Number(req.body?.bonusRobux || 0),
      maxUses: Number(req.body?.maxUses || 1),
      expiresAt: typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : undefined,
    });
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    res.json({ promo });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка создания промокода.' });
  }
});

app.post('/api/admin/promocodes/:code/verify', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  const action = req.body?.action === 'reject' ? 'reject' : 'approve';
  try {
    const promo = serverDb.verifyPaidPromo(req.user, String(req.params.code || ''), action);
    if (promo.creatorUid) {
      sendToUser(promo.creatorUid, { type: 'data:sync', scope: 'promos' });
    }
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    res.json({ promo });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка проверки промокода.' });
  }
});

app.patch('/api/admin/promocodes/:code/toggle', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const promo = serverDb.togglePromoCode(req.user, String(req.params.code || ''));
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    res.json({ promo });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка переключения промокода.' });
  }
});

app.delete('/api/admin/promocodes/:code', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    serverDb.deletePromoCode(req.user, String(req.params.code || ''));
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка удаления промокода.' });
  }
});

app.post('/api/admin/withdrawals/:id/resolve', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  const nextStatus = req.body?.status === 'rejected' ? 'rejected' : 'completed';
  try {
    const withdrawal = serverDb.processPromoWithdrawal(
      req.user,
      String(req.params.id || ''),
      nextStatus
    );
    sendToUser(withdrawal.userId, { type: 'data:sync', scope: 'promos' });
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    res.json({ withdrawal });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Ошибка обработки заявки.' });
  }
});

app.post('/api/admin/pricing', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  const settings = serverDb.updatePricingSettings(req.user, {
    minRobuxLimit: Number(req.body?.minRobuxLimit || 40),
    maxRobuxLimit: Number(req.body?.maxRobuxLimit || 100000),
    pricePer80: Number(req.body?.pricePer80 || 15000),
    rateLow: Number(req.body?.rateLow || 200),
    rateHigh: Number(req.body?.rateHigh || 175),
  });
  broadcastAll({ type: 'data:sync', scope: 'public' });
  res.json({ siteSettings: settings });
});

app.post('/api/admin/promotions', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  const result = serverDb.updatePromotionsSettings(req.user, {
    oldPriceUzs: Number(req.body?.oldPriceUzs || 75000),
    promoPriceUzs: Number(req.body?.promoPriceUzs || 67000),
    bonusAmount: Number(req.body?.bonusAmount || 100),
    expiresAt: String(req.body?.expiresAt || ''),
    isActive: Boolean(req.body?.isActive),
    secretTargetUsers: Number(req.body?.secretTargetUsers || 100),
    secretTargetOrders: Number(req.body?.secretTargetOrders || 100),
    secretBonusRobux: Number(req.body?.secretBonusRobux || 100),
  });
  broadcastAll({ type: 'data:sync', scope: 'public' });
  res.json(result);
});

app.post('/api/admin/payment-config', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  const paymentCardNumber = String(req.body?.paymentCardNumber || '').trim().slice(0, 64);
  const paymentPhone = String(req.body?.paymentPhone || '').trim().slice(0, 64);
  const paymentHolderName = String(req.body?.paymentHolderName || '').trim().slice(0, 64);
  const supportTelegram = String(req.body?.supportTelegram || '').trim().slice(0, 64);

  const nextConfig: PaymentConfigRecord = {
    paymentCardNumber: paymentCardNumber || '4140 8400 0495 6894',
    paymentPhone: paymentPhone || '+998 93 934 02 08',
    paymentHolderName: paymentHolderName || 'продавец',
    supportTelegram: supportTelegram || '@robuxuz_support',
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(PAYMENT_CONFIG_FILE, JSON.stringify(nextConfig, null, 2));
  serverDb.updateSupportTelegram(nextConfig.supportTelegram);
  broadcastAll({ type: 'data:sync', scope: 'public' });
  res.json(nextConfig);
});

app.post('/api/admin/backup', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  const dbSnapshot = serverDb.exportSafeBackup(req.user);
  const snapshot = {
    ...dbSnapshot,
    paymentConfig: getPaymentConfig(),
    uploadsCount: fs.readdirSync(UPLOADS_META_DIR).length,
  };
  res.json(snapshot);
});

app.post('/api/admin/restore', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  if (!req.user) return;
  try {
    const summary = serverDb.restoreFromBackup(req.user, req.body?.snapshot || req.body);
    if (req.body?.paymentConfig && typeof req.body.paymentConfig === 'object') {
      const pc = req.body.paymentConfig as Partial<PaymentConfigRecord>;
      const nextConfig: PaymentConfigRecord = {
        paymentCardNumber: String(pc.paymentCardNumber || '4140 8400 0495 6894').slice(0, 64),
        paymentPhone: String(pc.paymentPhone || '+998 93 934 02 08').slice(0, 64),
        paymentHolderName: String(pc.paymentHolderName || 'продавец').slice(0, 64),
        supportTelegram: String(pc.supportTelegram || '@robuxuz_support').slice(0, 64),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(PAYMENT_CONFIG_FILE, JSON.stringify(nextConfig, null, 2));
      serverDb.updateSupportTelegram(nextConfig.supportTelegram);
    }
    broadcastAll({ type: 'data:sync', scope: 'public' });
    sendToAdmins({ type: 'data:sync', scope: 'admin' });
    res.json({ ok: true, ...summary });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Не удалось восстановить из резервной копии.' });
  }
});

// --- Telegram Bot & Notifications ---
app.post('/api/telegram/notify', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user) return;
  if (!checkRateLimit(`tg-notify:${req.user.uid}`, 25, 60_000)) {
    res.status(429).json({ error: 'Too many notifications.' });
    return;
  }

  const rawEvent = String(req.body?.event || '').trim();
  const userEmail = String(req.user.email || req.body?.userEmail || '').trim().slice(0, 120);

  let eventPayload: TelegramNotifyEvent | null = null;
  if (rawEvent === 'order_new') {
    const orderNumber = String(req.body?.orderNumber || '').trim().slice(0, 64);
    const robloxUsername = String(req.body?.robloxUsername || '').trim().slice(0, 40);
    const totalRobux = Number(req.body?.totalRobux || 0);
    const totalPriceUzs = Number(req.body?.totalPriceUzs || 0);
    const paymentMethod = String(req.body?.paymentMethod || 'paynet').trim().slice(0, 32);
    if (orderNumber && robloxUsername) {
      eventPayload = {
        event: 'order_new',
        orderNumber,
        robloxUsername,
        totalRobux: Number.isFinite(totalRobux) ? totalRobux : 0,
        totalPriceUzs: Number.isFinite(totalPriceUzs) ? totalPriceUzs : 0,
        paymentMethod,
        userEmail,
      };
    }
  } else if (rawEvent === 'order_receipt') {
    const orderNumber = String(req.body?.orderNumber || '').trim().slice(0, 64);
    const fileName = String(req.body?.fileName || '').trim().slice(0, 120);
    const amountLabel = String(req.body?.amountLabel || '').trim().slice(0, 64);
    const paymentMethod = String(req.body?.paymentMethod || '').trim().slice(0, 32);
    if (orderNumber) {
      eventPayload = {
        event: 'order_receipt',
        orderNumber,
        fileName,
        amountLabel,
        paymentMethod,
        userEmail,
      };
    }
  } else if (rawEvent === 'promo_created') {
    const promoCode = String(req.body?.promoCode || '').trim().slice(0, 32);
    const discountPercent = Number(req.body?.discountPercent || 0);
    const minOrderRobux = Number(req.body?.minOrderRobux || 40);
    if (promoCode) {
      eventPayload = {
        event: 'promo_created',
        promoCode,
        discountPercent: Number.isFinite(discountPercent) ? discountPercent : 0,
        minOrderRobux: Number.isFinite(minOrderRobux) ? minOrderRobux : 40,
        userEmail,
      };
    }
  } else if (rawEvent === 'promo_withdrawal') {
    const promoCode = String(req.body?.promoCode || '').trim().slice(0, 32);
    const robloxUsername = String(req.body?.robloxUsername || '').trim().slice(0, 40);
    const amountRobux = Number(req.body?.amountRobux || 0);
    if (promoCode && robloxUsername && Number.isFinite(amountRobux) && amountRobux > 0) {
      eventPayload = {
        event: 'promo_withdrawal',
        promoCode,
        robloxUsername,
        amountRobux,
        userEmail,
      };
    }
  }

  if (!eventPayload) {
    res.status(400).json({ error: 'Invalid Telegram notification payload.' });
    return;
  }

  const sent = await telegramBot.notifyAdmin(eventPayload);
  res.json({ ok: true, sent });
});

app.post('/api/telegram/webhook', async (req, res) => {
  const secret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
  const result = await telegramBot.handleWebhookUpdate(req.body, secret);
  res.status(result.status).json({ ok: result.ok });
});

app.get('/api/admin/telegram', requireAuth, requireAdmin2FA, (_req: AuthRequest, res) => {
  res.json(telegramBot.getStatus());
});

app.post('/api/admin/telegram/config', requireAuth, requireAdmin2FA, async (req: AuthRequest, res) => {
  const newToken = typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
  const adminChatId = typeof req.body?.adminChatId === 'string' ? req.body.adminChatId.trim().slice(0, 64) : undefined;
  const miniAppUrl = typeof req.body?.miniAppUrl === 'string' ? req.body.miniAppUrl.trim().slice(0, 256) : undefined;
  const rawMode = typeof req.body?.deliveryMode === 'string' ? req.body.deliveryMode.trim() : undefined;
  const deliveryMode: TelegramDeliveryMode | undefined =
    rawMode === 'auto' || rawMode === 'webhook' || rawMode === 'polling' ? rawMode : undefined;

  if (miniAppUrl && !telegramBot.isValidHttpsMiniAppUrl(miniAppUrl)) {
    res.status(400).json({ error: 'Mini App URL должен начинаться с https:// и указывать на публичный адрес.' });
    return;
  }

  telegramBot.saveConfig({
    ...(newToken ? { botToken: newToken } : {}),
    ...(adminChatId !== undefined ? { adminChatId } : {}),
    ...(miniAppUrl !== undefined ? { miniAppUrl } : {}),
    ...(deliveryMode !== undefined ? { deliveryMode } : {}),
  });

  const status = await telegramBot.startOrRefresh();
  res.json(status);
});

app.post('/api/admin/telegram/link-code', requireAuth, requireAdmin2FA, (_req: AuthRequest, res) => {
  res.json(telegramBot.generateAdminLinkCode());
});

app.post('/api/admin/telegram/test', requireAuth, requireAdmin2FA, async (_req: AuthRequest, res) => {
  const result = await telegramBot.sendTestNotification();
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

// --- StarPay AI Support Assistant (@google/genai, server-side) ---
app.post('/api/ai/support', async (req, res) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(`ai:${clientIp}`, 25, 10 * 60_000)) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ-помощнику. Попробуйте чуть позже.' });
    return;
  }

  const message = String(req.body?.message || '').trim();
  const language = String(req.body?.language || 'ru');
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

  if (!message || message.length > 1000) {
    res.status(400).json({ error: 'Message must be between 1 and 1000 characters.' });
    return;
  }

  if (!aiClient) {
    res.status(503).json({
      error: 'AI assistant is currently unavailable because GEMINI_API_KEY is not configured in Secrets.',
    });
    return;
  }

  const cfg = getPaymentConfig();
  const systemInstruction = `Ты — официальный ИИ-помощник магазина StarPay для пользователей из Узбекистана (язык ответа пользователя: ${language}; отвечай на том языке, на котором спрашивает пользователь: русский, узбекский o'zbekcha или английский).

Ключевые правила и факты магазина StarPay:
1. Как оформить заказ: выбрать количество Robux в калькуляторе (минимум 40), нажать «Купить», ввести свой Roblox Username (мы проверяем публичный профиль через официальный API: аватар, Display Name, User ID — пароль или cookie Roblox НИКОГДА не запрашиваются!), выбрать способ оплаты (Click, Payme или Paynet — над Paynet есть отметка «Самый лучший»), оплатить по реквизитам и загрузить чек.
2. Формула расчёта стоимости (в узбекских сумах UZS, без скрытых комиссий):
   q = floor(amount / 80), r = amount % 80, price = q * 15000 + min(r, 40) * 200 + max(r - 40, 0) * 175.
   Примеры: 40 R$ = 8 000 сум, 80 R$ = 15 000 сум, 400 R$ = 75 000 сум, 1000 R$ = 188 000 сум.
3. Акция «+100 Robux»: пакет 400 + 100 Robux стоит 67 000 сум вместо 75 000 сум; при покупке от 400+ Robux добавляется +100 бонусных Robux (акция действует ровно 1 месяц — до 04.01.2027).
4. Отправка чека: поддерживаются форматы PNG, JPG, JPEG, WEBP, PDF (до 10 МБ). После загрузки нужно нажать «Отправить на проверку». Сама загрузка чека не подтверждает оплату — чек проверяет администратор.
5. Промокоды: вводятся при оформлении заказа или во вкладке «Промокоды». Пользователь также может создать свой реферальный промокод за 5 000 сум, выбрав минимальный порог Robux для скидки (от 40 R$ — 3%, от 160 R$ — 5%, от 400 R$ — 7%, от 800 R$ — 10%, от 1 500 R$ — 12%). За каждого друга, оплатившего заказ по коду, создатель получает +10 Robux, а вывести их на свой Roblox-аккаунт можно начиная с 3-го использования (от 30 R$).
6. Секретный бонус: разблокируется автоматически для всех, когда сайт достигнет 100 зарегистрированных пользователей И 100 выполненных заказов.
7. Проверка статуса: в разделе «Мои покупки» есть шкала прогресса со статусами (Ожидает оплаты -> Чек отправлен -> На проверке -> Оплата подтверждена -> Заказ выполняется -> Заказ выполнен / Отклонён).
8. Связь с администрацией: встроенный раздел «Чат» на сайте в реальном времени или Telegram поддержки (${cfg.supportTelegram}) во вкладке «Дополнительная поддержка».
9. СТРОГИЙ ЗАПРЕТ: НИКОГДА не выдумывай статусы конкретных заказов, не подтверждай несуществующие платежи, не обещай несуществующие бонусы и не проси пароли/cookie. Если вопрос требует проверки реального заказа, чека или спорной ситуации, прямо предложи пользователю перейти во вкладку «Чат» или написать администратору в Telegram (${cfg.supportTelegram}).`;

  const conversationLines = history
    .map((item: { role?: string; text?: string }) => {
      const roleLabel = item.role === 'assistant' ? 'StarPay AI' : 'Пользователь';
      return `${roleLabel}: ${String(item.text || '').slice(0, 500)}`;
    })
    .join('\n');

  const prompt = conversationLines
    ? `${conversationLines}\nПользователь: ${message}`
    : message;

  try {
    const response = await aiClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
      },
    });
    res.json({
      reply: response.text || 'Пожалуйста, обратитесь к администратору во вкладке «Чат».',
    });
  } catch (err) {
    console.error('Gemini AI support error:', err);
    res.status(502).json({
      error: 'Не удалось получить ответ от ИИ-помощника. Пожалуйста, напишите администратору в разделе «Чат».',
    });
  }
});

// --- HTTP & WebSocket Real-Time Server ---
const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

interface ConnectedClient {
  ws: WebSocket;
  uid: string;
  email: string;
  isAdmin: boolean;
}

const clients = new Set<ConnectedClient>();

function broadcastPresence() {
  const adminOnline = Array.from(clients).some((c) => c.isAdmin && c.ws.readyState === WebSocket.OPEN);
  const payload = JSON.stringify({ type: 'presence:admin', online: adminOnline });
  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function broadcastAll(payloadObj: Record<string, unknown>) {
  const payload = JSON.stringify(payloadObj);
  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function sendToAdmins(payloadObj: Record<string, unknown>) {
  const payload = JSON.stringify(payloadObj);
  for (const client of clients) {
    if (client.isAdmin && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function sendToUser(targetUid: string, payloadObj: Record<string, unknown>) {
  const payload = JSON.stringify(payloadObj);
  for (const client of clients) {
    if (client.uid === targetUid && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

wss.on('connection', (ws, req) => {
  try {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const queryToken = url.searchParams.get('token') || '';
    const cookies = parseCookies(req.headers.cookie);
    const token = queryToken || cookies[SESSION_COOKIE_NAME] || '';

    const uid = token ? verifyUserSessionToken(token) : null;
    const stored = uid ? serverDb.getUserByUid(uid) : undefined;
    if (!stored) {
      ws.close(1008, 'Authentication required');
      return;
    }

    const authUser = toAuthUser(stored);
    const clientInfo: ConnectedClient = {
      ws,
      uid: authUser.uid,
      email: authUser.email,
      isAdmin: isAdminUser(authUser),
    };
    clients.add(clientInfo);
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          chatUserId?: string;
          orderNumber?: string;
          status?: string;
        };

        if (msg.type === 'chat:message' && msg.chatUserId) {
          if (clientInfo.isAdmin) {
            sendToUser(msg.chatUserId, { type: 'chat:message', chatUserId: msg.chatUserId });
            sendToAdmins({ type: 'chat:message', chatUserId: msg.chatUserId });
          } else if (msg.chatUserId === clientInfo.uid) {
            sendToAdmins({ type: 'chat:message', chatUserId: clientInfo.uid });
          }
        } else if (msg.type === 'chat:read' && msg.chatUserId) {
          if (clientInfo.isAdmin) {
            serverDb.markChatRead('admin', msg.chatUserId);
            sendToUser(msg.chatUserId, { type: 'chat:read', chatUserId: msg.chatUserId });
          } else if (msg.chatUserId === clientInfo.uid) {
            serverDb.markChatRead('user', clientInfo.uid);
            sendToAdmins({ type: 'chat:read', chatUserId: clientInfo.uid });
          }
        }
      } catch {
        // Ignore malformed socket messages
      }
    });

    ws.on('close', () => {
      clients.delete(clientInfo);
      broadcastPresence();
    });
  } catch {
    ws.close(1008, 'Invalid session');
  }
});

// --- Vite / Static Assets Serving ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`StarPay server listening on http://0.0.0.0:${PORT}`);
    void telegramBot.startOrRefresh();
  });
}

startServer().catch((err) => {
  console.error('Failed to start StarPay server:', err);
  process.exit(1);
});
