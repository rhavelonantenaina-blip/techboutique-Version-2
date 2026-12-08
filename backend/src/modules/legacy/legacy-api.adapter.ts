import { Injectable } from '@nestjs/common';
import type { Express } from 'express';
import { createApiRouter } from '../../legacy/api/legacy-api.router.ts';

/** Bridges unported Express endpoints while feature modules are migrated to NestJS. */
@Injectable()
export class LegacyApiAdapter {
  private readonly nestHandledRoutes = new Map<string, Set<string>>([
    ['/health', new Set(['GET'])],
    ['/public/snapshot', new Set(['GET'])],
    ['/public/catalog', new Set(['GET'])],
    ['/auth/login', new Set(['POST'])],
    ['/auth/logout', new Set(['POST'])],
    ['/auth/me', new Set(['GET'])],
    ['/staff/catalog/summary', new Set(['GET'])],
    ['/public/cart/reserve', new Set(['POST'])],
    ['/public/orders', new Set(['POST'])],
    ['/public/payments', new Set(['POST'])],
    ['/users', new Set(['GET', 'POST'])],
    ['/subscriptions/me', new Set(['GET'])],
    ['/subscriptions/me/upgrade', new Set(['POST'])],
    ['/pos/sessions', new Set(['GET', 'POST'])],
    ['/pos/sales', new Set(['POST'])],
  ]);

  private isHandledByNest(path: string, method: string): boolean {
    if (this.nestHandledRoutes.get(path)?.has(method)) return true;
    // POS close route: /pos/sessions/:id/close
    if (method === 'POST' && /^\/pos\/sessions\/[^/]+\/close$/.test(path)) return true;
    return false;
  }

  mount(application: Express): void {
    const legacyRouter = createApiRouter();
    application.use('/api/v1', (request, response, next) => {
      if (this.isHandledByNest(request.path, request.method)) {
        next();
        return;
      }
      legacyRouter(request, response, next);
    });
  }
}
