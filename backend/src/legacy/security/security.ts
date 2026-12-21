import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { hasPermission } from '../../../../shared/rules.ts';
import type { Permission, PublicClientAccount, PublicStaffUser } from '../../../../shared/types.ts';

let secretProvider: (() => string) | null = null;
const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function setSessionSecretProvider(provider: () => string): void {
  secretProvider = provider;
}

let ephemeralSecret: string | null = null;

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }
  if (secretProvider) {
    return secretProvider();
  }
  // Production : jamais de secret public de repli. Générer un secret éphémère
  // (32 octets) au démarrage → les jetons sont invalidés au redémarrage, mais
  // aucun secret connu ne permet de forger une identité.
  if (process.env.NODE_ENV === 'production') {
    if (!ephemeralSecret) {
      ephemeralSecret = crypto.randomBytes(32).toString('hex');
      console.warn('[security] SESSION_SECRET absent en production : secret éphémère généré (jetons invalidés au redémarrage).');
    }
    return ephemeralSecret;
  }
  return FALLBACK_SECRET;
}

/** Encrypts small application secrets at rest using the server session secret. */
export function encryptApplicationSecret(value: string): string {
  const key = crypto.createHash('sha256').update(getSessionSecret()).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${ciphertext.toString('base64url')}`;
}

/** Returns null when the value was encrypted with another key or was tampered with. */
export function decryptApplicationSecret(value: string): string | null {
  const parts = value.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const key = crypto.createHash('sha256').update(getSessionSecret()).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[1], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function sanitizeText(value: unknown, maxLength = 500): string {
  const str = String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return str.length > maxLength ? str.slice(0, maxLength) : str;
}

export function sanitizeSafeImageUrl(
  value: unknown,
  maxLength = 500,
): { ok: true; url?: string } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true };
  if (typeof value !== 'string') {
    return { ok: false, error: 'URL d’image invalide.' };
  }
  const clean = value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  if (!clean) return { ok: true };
  if (clean.length > maxLength) {
    return { ok: false, error: 'URL d’image trop longue.' };
  }
  if (clean.startsWith('/')) {
    if (clean.startsWith('//') || clean.includes('\\')) {
      return { ok: false, error: 'URL d’image relative invalide.' };
    }
    return { ok: true, url: clean };
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return { ok: false, error: 'URL d’image invalide.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Schéma d’URL d’image interdit.' };
  }
  return { ok: true, url: parsed.toString().slice(0, maxLength) };
}

export function validatePasswordStrength(password: string): { ok: true } | { ok: false; error: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { ok: false, error: 'Le mot de passe doit contenir au moins 8 caractères.' };
  }
  if (!/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(password) || !/[0-9]/.test(password)) {
    return {
      ok: false,
      error: 'Le mot de passe doit combiner au moins une lettre et un chiffre.',
    };
  }
  return { ok: true };
}

export function maskEmail(email?: string): string | undefined {
  if (!email) return undefined;
  const clean = email.trim();
  const at = clean.indexOf('@');
  if (at <= 1) return '***@***';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  return `${local[0]}***${local.slice(-1)}@${domain}`;
}

export function maskPhone(phone?: string): string {
  if (!phone) return '';
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 4)} •••• ${clean.slice(-2)}`;
}

export function maskReference(ref?: string): string {
  if (!ref) return '';
  const clean = ref.trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 3)}***${clean.slice(-2)}`;
}

export function safeDownloadFileName(name: string): string {
  const sanitized = name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 80);
  return sanitized || 'document.txt';
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface SessionPayload {
  userId: string;
  role: string;
  sessionId?: string;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds = 8 * 3600): string {
  const body: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = decodeURIComponent(part.slice(0, idx).trim());
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

// Brute-force / repeated attempt protection
interface RateAttemptState {
  count: number;
  firstAttemptAt: number;
  blockedUntil: number;
}

const loginAttempts = new Map<string, RateAttemptState>();
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const LOCKOUT_MS = 5 * 60 * 1000;

function cleanupAttemptMaps(now: number): void {
  if (loginAttempts.size > 500) {
    for (const [k, v] of loginAttempts.entries()) {
      if (v.blockedUntil < now && now - v.firstAttemptAt > ATTEMPT_WINDOW_MS) {
        loginAttempts.delete(k);
      }
    }
  }
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  if (process.env.NODE_ENV === 'test') return { allowed: true };
  const now = Date.now();
  cleanupAttemptMaps(now);
  const entry = loginAttempts.get(key);
  if (!entry) return { allowed: true };
  if (entry.blockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.blockedUntil - now) / 1000) };
  }
  if (now - entry.firstAttemptAt > ATTEMPT_WINDOW_MS) {
    loginAttempts.delete(key);
  }
  return { allowed: true };
}

export function recordLoginFailure(key: string): { blocked: boolean; remaining: number } {
  const now = Date.now();
  const prev = loginAttempts.get(key);
  if (!prev || now - prev.firstAttemptAt > ATTEMPT_WINDOW_MS) {
    loginAttempts.set(key, { count: 1, firstAttemptAt: now, blockedUntil: 0 });
    return { blocked: false, remaining: MAX_FAILED_ATTEMPTS - 1 };
  }
  const nextCount = prev.count + 1;
  if (nextCount >= MAX_FAILED_ATTEMPTS) {
    loginAttempts.set(key, { count: nextCount, firstAttemptAt: prev.firstAttemptAt, blockedUntil: now + LOCKOUT_MS });
    return { blocked: true, remaining: 0 };
  }
  loginAttempts.set(key, { ...prev, count: nextCount });
  return { blocked: false, remaining: MAX_FAILED_ATTEMPTS - nextCount };
}

export function clearLoginFailures(key: string): void {
  loginAttempts.delete(key);
}

const slidingWindowBuckets = new Map<string, number[]>();

export function createSlidingWindowRateLimiter(scope: string, maxRequests: number, windowMs: number) {
  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();
    const key = `${scope}:${req.ip || 'local'}`;
    const prev = slidingWindowBuckets.get(key) ?? [];
    const recent = prev.filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Trop de requêtes sur cette action. Réessayez dans ${retryAfterSec} seconde(s).`,
        retryAfterSec,
      });
      return;
    }
    recent.push(now);
    slidingWindowBuckets.set(key, recent);
    if (slidingWindowBuckets.size > 1000) {
      for (const [bucketKey, timestamps] of slidingWindowBuckets.entries()) {
        if (timestamps.every((t) => now - t >= windowMs)) {
          slidingWindowBuckets.delete(bucketKey);
        }
      }
    }
    next();
  };
}

export interface AuthenticatedRequest extends Request {
  staffUser?: PublicStaffUser;
  staffSessionId?: string;
  authTransport?: 'bearer' | 'cookie';
}

export interface ClientAuthenticatedRequest extends Request {
  clientAccount?: PublicClientAccount;
  clientSessionId?: string;
  authTransport?: 'bearer' | 'cookie';
}

export function isSecureRequest(req?: Request): boolean {
  if (process.env.NODE_ENV === 'production') return true;
  if (!req) return false;
  if (req.secure) return true;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

export function sessionCookieOptions(
  req: Request | undefined,
  opts: { httpOnly: boolean; maxAge?: number },
) {
  const secure = isSecureRequest(req);
  return {
    httpOnly: opts.httpOnly,
    sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
    secure,
    path: '/',
    ...(secure ? { partitioned: true } : {}),
    ...(opts.maxAge !== undefined ? { maxAge: opts.maxAge } : {}),
  };
}

export function clearStaffSessionCookies(res: Response, req?: Request): void {
  res.clearCookie('tb_session', sessionCookieOptions(req, { httpOnly: true }));
  res.clearCookie('tb_csrf', sessionCookieOptions(req, { httpOnly: false }));
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (req.path.startsWith('/auth') || req.path.startsWith('/client')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.basemaps.cartocdn.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; worker-src 'self' blob:; child-src blob:; connect-src 'self' https://*.tile.openstreetmap.org https://*.basemaps.cartocdn.com;",
    );
  }
  next();
}

export function explicitCors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  const isProd = process.env.NODE_ENV === 'production';
  // Capacitor Android is served from this secure local origin. Keep the list
  // explicit: native clients share the API with the web app without opening
  // CORS to arbitrary websites.
  const capacitorOrigins = (process.env.CAPACITOR_ALLOWED_ORIGINS ?? 'https://localhost,capacitor://localhost')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const allowedOrigins = new Set(
    [
      process.env.APP_URL,
      ...capacitorOrigins,
      ...(isProd
        ? []
        : [
            'http://127.0.0.1:3000',
            'http://localhost:3000',
            'http://127.0.0.1:5173',
            'http://localhost:5173',
          ]),
    ].filter((v): v is string => Boolean(v)),
  );

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

export function createStaffAuthGuard(
  findPublicUserById: (id: string) => PublicStaffUser | null,
  resolveStaffSession?: (userId: string, sessionId?: string) => boolean | Promise<boolean>,
) {
  return async function staffAuthGuard(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    // Strictly ignore X-User-Id header to prevent spoofing
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);

    const candidates: Array<{ token: string; transport: 'bearer' | 'cookie' }> = [];
    if (authHeader?.startsWith('Bearer ')) {
      candidates.push({ token: authHeader.slice(7).trim(), transport: 'bearer' });
    }
    if (cookies.tb_session) {
      candidates.push({ token: cookies.tb_session, transport: 'cookie' });
    }

    if (candidates.length === 0) {
      res.status(401).json({ error: 'Session authentifiée requise.' });
      return;
    }

    // A web session uses an HttpOnly cookie. A stale token left by an older
    // mobile/web build must not lock that browser out when its current cookie
    // is still valid. Prefer Bearer when it is valid, otherwise try the cookie.
    let resolved: (typeof candidates)[number] | undefined;
    try {
      for (const candidate of candidates) {
        const payload = verifySessionToken(candidate.token);
        if (!payload || payload.role === 'CLIENT') continue;
        const user = findPublicUserById(payload.userId);
        if (!user || !user.active) continue;
        if (resolveStaffSession && !(await resolveStaffSession(payload.userId, payload.sessionId))) continue;
        resolved = candidate;
        break;
      }
    } catch (error) {
      console.error('[auth] Staff session verification failed:', error);
      res.status(503).json({ error: 'Vérification de la session temporairement indisponible.' });
      return;
    }
    if (!resolved) {
      res.status(401).json({ error: 'Session invalide, révoquée ou expirée.' });
      return;
    }

    const payload = verifySessionToken(resolved.token)!;
    const user = findPublicUserById(payload.userId)!;
    const transport = resolved.transport;

    // CSRF validation for cookie-authenticated state-changing requests
    if (transport === 'cookie' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const csrfCookie = cookies.tb_csrf;
      const csrfHeader = req.headers['x-csrf-token'];
      if (!csrfCookie || typeof csrfHeader !== 'string' || csrfHeader !== csrfCookie) {
        res.status(403).json({ error: 'Jeton CSRF invalide ou manquant.' });
        return;
      }
    }

    req.staffUser = user;
    req.staffSessionId = payload.sessionId;
    req.authTransport = transport;
    next();
  };
}

export function createClientAuthGuard(
  resolveClient: (clientId: string, sessionId?: string) => PublicClientAccount | null,
) {
  return function clientAuthGuard(req: ClientAuthenticatedRequest, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);

    let token: string | null = null;
    let transport: 'bearer' | 'cookie' | null = null;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
      transport = 'bearer';
    } else if (cookies.tb_client_session) {
      token = cookies.tb_client_session;
      transport = 'cookie';
    }

    if (!token || !transport) {
      res.status(401).json({ error: 'Connexion client requise.' });
      return;
    }

    const payload = verifySessionToken(token);
    if (!payload || payload.role !== 'CLIENT') {
      res.status(401).json({ error: 'Session client invalide ou expirée.' });
      return;
    }

    const account = resolveClient(payload.userId, payload.sessionId);
    if (!account) {
      res.status(401).json({ error: 'Session client révoquée ou compte introuvable.' });
      return;
    }

    if (transport === 'cookie' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const csrfCookie = cookies.tb_csrf;
      const csrfHeader = req.headers['x-csrf-token'];
      if (!csrfCookie || typeof csrfHeader !== 'string' || csrfHeader !== csrfCookie) {
        res.status(403).json({ error: 'Jeton CSRF invalide ou manquant.' });
        return;
      }
    }

    req.clientAccount = account;
    req.clientSessionId = payload.sessionId;
    req.authTransport = transport;
    next();
  };
}

export function requirePermissions(...required: Permission[]) {
  return function permissionsGuard(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    const ok = required.every((perm) => hasPermission(user, perm));
    if (!ok) {
      res.status(403).json({
        error: 'Permissions insuffisantes pour cette opération.',
        requiredPermissions: required,
      });
      return;
    }

    next();
  };
}

export function requireSuperadmin() {
  return function superadminGuard(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!user.active || user.role !== 'SUPERADMIN') {
      res.status(403).json({ error: 'Opération strictement réservée au superadmin.' });
      return;
    }
    next();
  };
}
