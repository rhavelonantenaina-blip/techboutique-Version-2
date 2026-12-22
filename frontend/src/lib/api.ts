import { Capacitor } from '@capacitor/core';

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

/**
 * Base URL for API calls. Empty string = same origin (web build served by Nest).
 * Set VITE_API_BASE_URL for the Android/mobile build, which runs from a local
 * Capacitor origin and must reach the backend over HTTPS (e.g. https://api.t boutique.mg).
 */
function resolveApiBaseUrl(value: string | undefined): string {
  if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
    return '';
  }
  const raw = value?.trim() ?? '';
  if (!raw) return '';

  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    // Reject accidentally pasted commands such as
    // `https://example.com npm run sync:clients`; they must fall back to the
    // current Vercel origin rather than turning an API call into a SPA route.
    if (/\s/.test(raw)) return '';
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  } catch {
    return '';
  }
}

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL as string | undefined);
// Same-origin browsers authenticate with the HttpOnly session cookie. Keeping a
// duplicate Bearer token in localStorage both weakens XSS resistance and lets a
// revoked old token override the valid cookie. Native builds use an explicit
// API base URL and retain the Bearer transport because their cookie jar is not
// reliably shared with the remote API.
const PERSIST_STAFF_BEARER = API_BASE_URL !== '';

export function apiUrl(path: string): string {
  return `${API_BASE_URL}/api/v1${path}`;
}

let bearerToken: string | null = null;
let clientBearerToken: string | null = null;

export function setAuthToken(token: string | null): void {
  bearerToken = token;
  try {
    if (token && PERSIST_STAFF_BEARER) localStorage.setItem('tb_staff_token', token);
    else localStorage.removeItem('tb_staff_token');
  } catch {
    /* stockage indisponible */
  }
}

export function getStoredStaffToken(): string | null {
  try {
    if (!PERSIST_STAFF_BEARER) {
      // Remove a legacy web token once, then defer to the HttpOnly cookie.
      localStorage.removeItem('tb_staff_token');
      return null;
    }
    return localStorage.getItem('tb_staff_token');
  } catch {
    return null;
  }
}

export function setClientAuthToken(token: string | null): void {
  clientBearerToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const isClientPath =
    path.startsWith('/client/') ||
    path.startsWith('/public/orders') ||
    path.startsWith('/public/payments') ||
    path.startsWith('/public/b2b') ||
    path.startsWith('/public/quotes') ||
    /^\/public\/products\/[^/]+\/community(\?|$)/.test(path);
  const activeToken = isClientPath ? clientBearerToken : bearerToken;
  if (activeToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }
  const csrf = getCookie('tb_csrf');
  if (csrf && ['POST', 'PUT', 'PATCH', 'DELETE'].includes((options.method || 'GET').toUpperCase())) {
    headers.set('X-CSRF-Token', csrf);
  }

  const res = await fetch(apiUrl(path), {
    ...options,
    headers,
    credentials: 'include',
    // Dynamic catalogue, stock, price and account calls must never be served
    // from the browser HTTP cache. IndexedDB handles the intentional 5-minute
    // offline snapshot window instead.
    cache: 'no-store',
  });

  if (res.status === 401) {
    if (isClientPath) {
      clientBearerToken = null;
    } else if (!path.startsWith('/auth/login')) {
      // Avoid retrying every protected request with an already-revoked token.
      setAuthToken(null);
      // Let the application leave the protected shell immediately instead of
      // rendering every module with the same expired-session banner.
      window.dispatchEvent(new Event('tb:staff-session-expired'));
    }
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new ApiError(data.error || `Erreur serveur (${res.status})`, res.status);
  }
  return data;
}

export async function downloadAuthorizedFile(path: string, fallbackFileName: string): Promise<void> {
  const headers = new Headers();
  if (clientBearerToken) {
    headers.set('Authorization', `Bearer ${clientBearerToken}`);
  }
  const res = await fetch(apiUrl(path), {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Téléchargement refusé.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadClientFile(path: string, fallbackFileName: string): Promise<void> {
  const headers = new Headers();
  if (clientBearerToken) headers.set('Authorization', `Bearer ${clientBearerToken}`);
  const res = await fetch(apiUrl(path), { method: 'GET', headers, credentials: 'include' });
  if (!res.ok) throw new Error(`Téléchargement refusé (${res.status}).`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function fetchClientBlobUrl(path: string): Promise<string> {
  const headers = new Headers();
  if (clientBearerToken) headers.set('Authorization', `Bearer ${clientBearerToken}`);
  const res = await fetch(apiUrl(path), { headers, credentials: 'include' });
  if (!res.ok) throw new Error(`Accès refusé (${res.status}).`);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
