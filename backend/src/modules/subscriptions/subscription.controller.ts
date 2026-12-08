import { Body, Controller, Get, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../../legacy/security/security.ts';
import { StaffAuthGuard, requireStaffPermissions } from '../auth/guards/staff.guard.ts';
import { SubscriptionService } from './subscription.service.ts';
import type {
  SubscriptionPlan,
  SubscriptionPlanCatalog,
} from '../../../../shared/types.ts';
import { SUBSCRIPTION_PLAN_CATALOG, VALID_SUBSCRIPTION_PLANS } from '../../../../shared/types.ts';

const SubscriptionGuard = requireStaffPermissions('subscriptions.manage');

@Controller('api/v1/subscriptions')
export class SubscriptionController {
  constructor(@Inject(SubscriptionService) private readonly subscriptions: SubscriptionService) {}

  @Get('catalog')
  catalog() {
    return this.subscriptions.catalog();
  }

  @Get()
  @UseGuards(StaffAuthGuard, SubscriptionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.subscriptions.list(request);
  }

  @Get('me')
  @UseGuards(StaffAuthGuard)
  me(@Req() request: AuthenticatedRequest, @Res() response: Response): void {
    const subscription = this.subscriptions.me(request);
    response.json({ subscription: subscription ?? null, catalog: SUBSCRIPTION_PLAN_CATALOG });
  }

  @Post('me/upgrade')
  @UseGuards(StaffAuthGuard)
  upgrade(
    @Req() request: AuthenticatedRequest,
    @Body() body: { plan?: string; cycle?: 'monthly' | 'annual' },
    @Res() response: Response,
  ): void {
    const plan = String(body?.plan ?? '');
    const cycle = body?.cycle === 'annual' ? 'annual' : 'monthly';
    if (!VALID_SUBSCRIPTION_PLANS.includes(plan as SubscriptionPlan)) {
      response.status(400).json({ error: 'Plan invalide.' });
      return;
    }
    const result = this.subscriptions.upgrade(request, plan as SubscriptionPlan, cycle);
    if (!result.ok) {
      response.status(400).json({ error: result.error });
      return;
    }
    response.json({ subscription: result.subscription });
  }

  @Post()
  @UseGuards(StaffAuthGuard, SubscriptionGuard)
  upsert(
    @Req() request: AuthenticatedRequest,
    @Body() body: {
      id?: string;
      storeId?: string;
      plan?: string;
      monthlyFee?: number;
      annualFee?: number;
      status?: string;
      renewalDate?: string;
      trialEndsAt?: string;
      quotaUsers?: number;
      quotaProducts?: number | null;
      quotaSales?: number | null;
      billingNote?: string;
    },
    @Res() response: Response,
  ): void {
    const result = this.subscriptions.upsert(request, body ?? {});
    if (!result.ok) {
      response.status(result.status).json({ error: result.error });
      return;
    }
    response.status(result.status).json({ subscription: result.subscription });
  }
}
