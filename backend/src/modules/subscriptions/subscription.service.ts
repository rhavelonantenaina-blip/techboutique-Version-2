import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../legacy/security/security.ts';
import { StoreRepository } from '../../infrastructure/persistence/store.repository.ts';
import type {
  SubscriptionPlan,
  SubscriptionPlanCatalog,
  SubscriptionRecord,
  SubscriptionStatus,
} from '../../../../shared/types.ts';
import {
  SUBSCRIPTION_PLAN_CATALOG,
  getSubscriptionPlanCatalog,
} from '../../../../shared/types.ts';

const VALID_PLANS: SubscriptionPlan[] = ['trial', 'essentiel', 'professionnel', 'entreprise'];
const VALID_STATUSES: SubscriptionStatus[] = ['trial', 'active', 'past_due', 'suspended'];

function planPrice(plan: SubscriptionPlan): { monthly: number; annual: number } {
  const catalog = getSubscriptionPlanCatalog(plan);
  if (!catalog) return { monthly: 0, annual: 0 };
  return { monthly: catalog.monthlyFee, annual: catalog.annualFee };
}

function defaultsForPlan(plan: SubscriptionPlan): Omit<SubscriptionRecord, 'id' | 'storeId' | 'storeName' | 'createdAt' | 'updatedAt'> {
  const { monthly, annual } = planPrice(plan);
  const catalog = getSubscriptionPlanCatalog(plan);
  return {
    plan,
    monthlyFee: monthly,
    annualFee: annual,
    status: plan === 'trial' ? 'trial' : 'active',
    renewalDate: '',
    trialEndsAt: plan === 'trial' ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() : undefined,
    quotaUsers: catalog?.quotaUsers ?? 0,
    quotaProducts: catalog?.quotaProducts ?? null,
    quotaSales: catalog?.quotaSales ?? null,
    billingNote: undefined,
  };
}

@Injectable()
export class SubscriptionService {
  constructor(@Inject(StoreRepository) private readonly storeRepository: StoreRepository) {}

  list(req: AuthenticatedRequest) {
    return { subscriptions: this.storeRepository.listSubscriptions(req.staffUser!) };
  }

  upsert(
    req: AuthenticatedRequest,
    input: {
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
  ) {
    const plan =
      VALID_PLANS.includes(input?.plan as SubscriptionPlan) ? (input.plan as SubscriptionPlan) : 'trial';
    const status =
      VALID_STATUSES.includes(input?.status as SubscriptionStatus)
        ? (input.status as SubscriptionStatus)
        : plan === 'trial'
          ? 'trial'
          : 'active';
    const catalog = getSubscriptionPlanCatalog(plan);
    const monthlyFee = input?.monthlyFee ?? catalog?.monthlyFee ?? 0;
    const annualFee = input?.annualFee ?? catalog?.annualFee ?? 0;

    const result = this.storeRepository.runAtomic(() =>
      this.storeRepository.upsertSubscription(req.staffUser!, {
        id: input?.id,
        storeId: String(input?.storeId ?? ''),
        plan,
        monthlyFee,
        annualFee,
        status,
        renewalDate: String(input?.renewalDate ?? ''),
        trialEndsAt: input?.trialEndsAt,
        quotaUsers: input?.quotaUsers ?? catalog?.quotaUsers ?? 0,
        quotaProducts: input?.quotaProducts ?? catalog?.quotaProducts ?? null,
        quotaSales: input?.quotaSales ?? catalog?.quotaSales ?? null,
        billingNote: input?.billingNote,
      }),
    );
    if (!result.ok) return { ok: false as const, error: result.error, status: 403 };
    return { ok: true as const, subscription: result.subscription, status: input?.id ? 200 : 201 };
  }

  catalog() {
    return { plans: SUBSCRIPTION_PLAN_CATALOG };
  }

  me(req: AuthenticatedRequest): SubscriptionRecord | undefined {
    return this.storeRepository.getSubscriptionForStaff(req.staffUser!);
  }

  upgrade(
    req: AuthenticatedRequest,
    plan: SubscriptionPlan,
    cycle: 'monthly' | 'annual',
  ): { ok: true; subscription: SubscriptionRecord } | { ok: false; error: string } {
    return this.storeRepository.upgradeSubscription(req.staffUser!, plan, cycle);
  }
}
