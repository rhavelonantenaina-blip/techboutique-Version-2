import { Body, Controller, Get, Inject, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { clearStaffSessionCookies, parseCookies, sessionCookieOptions } from '../../legacy/security/security.ts';
import { AuthService } from './auth.service.ts';
import { StaffLoginDto } from './dto/staff-login.dto.ts';

@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post('login')
  async login(@Body() body: StaffLoginDto, @Req() request: Request, @Res() response: Response): Promise<void> {
    const result = await this.authService.login(body, {
      ipAddress: request.ip || 'local',
      deviceLabel: String(request.headers['user-agent'] ?? 'Navigateur Back-Office').trim().slice(0, 64),
    });
    if (!result.ok) {
      if (result.retryAfterSec) response.setHeader('Retry-After', String(result.retryAfterSec));
      response.status(result.status).json({ error: result.error, ...(result.retryAfterSec ? { retryAfterSec: result.retryAfterSec } : {}) });
      return;
    }

    const maxAge = 8 * 3600 * 1000;
    response.cookie('tb_session', result.token, sessionCookieOptions(request, { httpOnly: true, maxAge }));
    response.cookie('tb_csrf', result.csrfToken, sessionCookieOptions(request, { httpOnly: false, maxAge }));
    response.status(200).json({ user: result.user, token: result.token, csrfToken: result.csrfToken });
  }

  @Post('logout')
  async logout(@Req() request: Request, @Res() response: Response): Promise<void> {
    let revocationFailed = false;
    try {
      await this.authService.logout(this.readToken(request));
    } catch (error) {
      revocationFailed = true;
      console.error('[auth] Staff logout revocation failed:', error);
    } finally {
      clearStaffSessionCookies(response, request);
    }

    if (revocationFailed) {
      response.status(503).json({ error: 'Session locale fermée, mais la révocation serveur a échoué. Réessayez lorsque la connexion sera rétablie.' });
      return;
    }
    response.status(200).json({ ok: true });
  }

  @Get('me')
  async getMe(@Req() request: Request, @Res() response: Response): Promise<void> {
    const token = this.readToken(request);
    if (!token) {
      response.json({ user: null });
      return;
    }
    const user = await this.authService.resolveAuthenticatedStaff(token);
    if (!user) {
      response.status(401).json({ error: 'Session invalide ou expirée.' });
      return;
    }
    response.json({ user });
  }

  private readToken(request: Request): string | undefined {
    const authorization = request.headers.authorization;
    if (authorization?.startsWith('Bearer ')) return authorization.slice(7).trim();
    return parseCookies(request.headers.cookie).tb_session;
  }
}
