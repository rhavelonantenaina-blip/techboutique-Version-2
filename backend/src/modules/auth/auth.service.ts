import { Inject, Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import { sanitizeUser } from '../../../../shared/rules.ts';
import type { PublicStaffUser } from '../../../../shared/types.ts';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../../legacy/security/security.ts';
import { StoreRepository } from '../../infrastructure/persistence/store.repository.ts';
import type { StaffLoginDto } from './dto/staff-login.dto.ts';

type AuthenticationFailure = { ok: false; status: 400 | 401 | 429 | 503; error: string; retryAfterSec?: number };
type AuthenticationSuccess = {
  ok: true;
  user: PublicStaffUser;
  token: string;
  csrfToken: string;
};

@Injectable()
export class AuthService {
  constructor(@Inject(StoreRepository) private readonly storeRepository: StoreRepository) {}

  async login(input: StaffLoginDto, context: { ipAddress: string; deviceLabel: string }): Promise<AuthenticationSuccess | AuthenticationFailure> {
    const email = String(input.email ?? '').trim().toLowerCase().slice(0, 160);
    const password = String(input.password ?? '');
    if (!email || !password) {
      return { ok: false, status: 400, error: 'Email et mot de passe requis.' };
    }

    const rateKey = `staff:${email}:${context.ipAddress}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      return {
        ok: false,
        status: 429,
        error: `Trop de tentatives staff échouées. Réessayez dans ${limit.retryAfterSec} seconde(s).`,
        retryAfterSec: limit.retryAfterSec,
      };
    }

    const user = this.storeRepository.findActiveStaffByEmail(email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      const failure = recordLoginFailure(rateKey);
      return {
        ok: false,
        status: failure.blocked ? 429 : 401,
        error: failure.blocked
          ? 'Accès temporairement verrouillé suite à plusieurs tentatives incorrectes.'
          : `Identifiants invalides (${failure.remaining} essai(s) restant(s)).`,
      };
    }

    const mfaFactor = this.storeRepository.getMfaFactor(user.id);
    const privileged = user.role === 'SUPERADMIN' || user.role === 'ADMIN';
    if (privileged && mfaFactor && (mfaFactor.status === 'VERIFIED' || mfaFactor.status === 'PENDING')) {
      const code = String(input.mfaCode ?? '').trim().slice(0, 12);
      if (!code || !this.storeRepository.verifyMfaFactor(user.id, code).ok) {
        return { ok: false, status: 401, error: 'Code MFA requis.' };
      }
    }

    clearLoginFailures(rateKey);
    const session = this.storeRepository.createStaffSession(user, context.deviceLabel, context.ipAddress);
    try {
      // Do not issue a session token until it is durable. This is essential for
      // a restart or a second API instance: otherwise the next request sees a
      // valid signature but cannot find its server-side session record.
      await this.storeRepository.flushRemoteSync();
    } catch {
      this.storeRepository.revokeStaffSession(session.id);
      return { ok: false, status: 503, error: 'Connexion indisponible : la session n’a pas pu être enregistrée.' };
    }
    return {
      ok: true,
      user: sanitizeUser(user),
      token: signSessionToken({ userId: user.id, role: user.role, sessionId: session.id }),
      csrfToken: crypto.randomBytes(24).toString('hex'),
    };
  }

  async resolveAuthenticatedStaff(token: string | undefined): Promise<PublicStaffUser | null> {
    if (!token) return null;
    const payload = verifySessionToken(token);
    if (!payload || payload.role === 'CLIENT') return null;
    const user = this.storeRepository.getPublicStaffUser(payload.userId);
    if (!user || !user.active || !(await this.storeRepository.resolveStaffSession(payload.userId, payload.sessionId))) {
      return null;
    }
    return user;
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const payload = verifySessionToken(token);
    if (!payload?.sessionId) return;
    this.storeRepository.revokeStaffSession(payload.sessionId);
    await this.storeRepository.flushRemoteSync();
  }
}
