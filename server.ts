import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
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

// Initialize Firebase Admin strictly for verifying ID tokens (no IAM required)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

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

const ADMIN_EMAILS = new Set([
  'sayidolimxon.sultanov@gmail.com',
]);

interface AuthRequest extends Request {
  user?: DecodedIdToken;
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

// --- Helpers ---
function isAdminToken(user?: DecodedIdToken): boolean {
  if (!user || !user.email || user.email_verified !== true) {
    return false;
  }
  return ADMIN_EMAILS.has(user.email.toLowerCase());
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

function detectMimeMagic(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

// --- RFC 6238 TOTP (Base32 + HMAC-SHA1) ---
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateBase32Secret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let bits = '';
  for (const byte of buf) {
    bits += byte.toString(2).padStart(8, '0');
  }
  let output = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) {
    output += BASE32_ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of cleaned) {
    const val = BASE32_ALPHABET.indexOf(ch);
    if (val >= 0) {
      bits += val.toString(2).padStart(5, '0');
    }
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function computeTotp(secret: string, counter: number): string {
  const key = decodeBase32(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function verifyTotp(secret: string, code: string): boolean {
  const cleaned = code.trim();
  if (!/^\d{6}$/.test(cleaned)) return false;
  const step = Math.floor(Date.now() / 30_000);
  for (let delta = -1; delta <= 1; delta += 1) {
    const expected = computeTotp(secret, step + delta);
    if (crypto.timingSafeEqual(Buffer.from(cleaned), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function signAdminSessionToken(uid: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      email,
      exp: Date.now() + 4 * 60 * 60 * 1000, // 4 hours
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

// --- Express Auth Middlewares ---
async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }
  const token = authHeader.slice(7).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
}

function requireAdminUser(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isAdminToken(req.user)) {
    res.status(403).json({ error: 'Forbidden: Admin access required' });
    return;
  }
  next();
}

function requireAdmin2FA(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isAdminToken(req.user) || !req.user) {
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
    fileSize: 10 * 1024 * 1024, // 10MB max
  },
});

// --- Express App & HTTP + WebSocket Server ---
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'StarPay' });
});

// Public store support config (non-sensitive)
app.get('/api/config/public', (_req, res) => {
  const cfg = getPaymentConfig();
  res.json({
    supportTelegram: cfg.supportTelegram,
    robloxOAuthConfigured: Boolean(process.env.ROBLOX_CLIENT_ID && process.env.ROBLOX_CLIENT_SECRET),
    telegramBotUsername: telegramBot.getStatus().botUsername || '',
    demoMode: false,
  });
});

// Authenticated checkout payment requisites
app.get('/api/config/payment', requireAuth, (_req, res) => {
  res.json(getPaymentConfig());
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

// Private Authenticated File Download (Owner or Admin only)
app.get('/api/uploads/:fileId', requireAuth, (req: AuthRequest, res) => {
  const fileId = String(req.params.fileId || '');
  if (!isSafeId(fileId)) {
    res.status(400).json({ error: 'Invalid file ID' });
    return;
  }

  try {
    const metaPath = resolveInside(UPLOADS_META_DIR, `${fileId}.json`);
    if (!fs.existsSync(metaPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredFileMeta;
    const isReviewImage = req.query.scope === 'review';
    const allowed = isReviewImage || meta.ownerUid === req.user?.uid || isAdminToken(req.user);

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

// --- Admin Auth Routes (Password-only for verified admin email) ---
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
  res.json(nextConfig);
});

app.post('/api/admin/backup', requireAuth, requireAdmin2FA, (req: AuthRequest, res) => {
  const snapshot = {
    exportedAt: new Date().toISOString(),
    exportedBy: req.user?.email,
    paymentConfig: getPaymentConfig(),
    uploadsCount: fs.readdirSync(UPLOADS_META_DIR).length,
    clientExport: req.body?.snapshot || null,
  };
  res.json(snapshot);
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

wss.on('connection', async (ws, req) => {
  try {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const token = url.searchParams.get('token') || '';
    if (!token) {
      ws.close(1008, 'Authentication required');
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const clientInfo: ConnectedClient = {
      ws,
      uid: decoded.uid,
      email: decoded.email || '',
      isAdmin: isAdminToken(decoded),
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
          messageId?: string;
        };

        if (msg.type === 'chat:message' && msg.chatUserId) {
          if (clientInfo.isAdmin) {
            sendToUser(msg.chatUserId, { type: 'chat:message', chatUserId: msg.chatUserId });
            sendToAdmins({ type: 'chat:message', chatUserId: msg.chatUserId });
          } else if (msg.chatUserId === clientInfo.uid) {
            sendToAdmins({ type: 'chat:message', chatUserId: clientInfo.uid });
          }
        } else if (msg.type === 'chat:read' && msg.chatUserId) {
          sendToUser(msg.chatUserId, { type: 'chat:read', chatUserId: msg.chatUserId });
          sendToAdmins({ type: 'chat:read', chatUserId: msg.chatUserId });
        } else if (msg.type === 'order:new') {
          sendToAdmins({
            type: 'order:new',
            orderNumber: msg.orderNumber || '',
            userId: clientInfo.uid,
          });
        } else if (msg.type === 'order:receipt') {
          sendToAdmins({
            type: 'order:receipt',
            orderNumber: msg.orderNumber || '',
            userId: clientInfo.uid,
          });
        } else if (msg.type === 'order:updated' && clientInfo.isAdmin && msg.chatUserId) {
          sendToUser(msg.chatUserId, {
            type: 'order:updated',
            orderNumber: msg.orderNumber || '',
            status: msg.status || '',
          });
        } else if (msg.type === 'secret_bonus:unlocked' && clientInfo.isAdmin) {
          const payload = JSON.stringify({ type: 'secret_bonus:unlocked' });
          for (const c of clients) {
            if (c.ws.readyState === WebSocket.OPEN) c.ws.send(payload);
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
    ws.close(1008, 'Invalid token');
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
