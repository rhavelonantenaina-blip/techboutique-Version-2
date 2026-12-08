import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, RefreshCw, Check, ArrowUpCircle, X, ShoppingCart, Gauge } from 'lucide-react';
import type { PublicStaffUser, SubscriptionRecord, SubscriptionPlanCatalog, QuotaUsage } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';

interface MonAbonnementViewProps {
  staffUser: PublicStaffUser;
}

const PLAN_ORDER = ['trial', 'essentiel', 'professionnel', 'entreprise'] as const;

export function MonAbonnementView({ staffUser: _staffUser }: MonAbonnementViewProps) {
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [catalog, setCatalog] = useState<SubscriptionPlanCatalog[]>([]);
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [quota, setQuota] = useState<QuotaUsage | null>(null);
  const [orderPlan, setOrderPlan] = useState<SubscriptionPlanCatalog | null>(null);
  const [consent, setConsent] = useState(false);
  const [idemKey, setIdemKey] = useState('');
  const [daysRemaining, setDaysRemaining] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, q] = await Promise.all([
        apiRequest<{ subscription: SubscriptionRecord | null; catalog: SubscriptionPlanCatalog[] }>('/subscriptions/me'),
        apiRequest<{ quota: QuotaUsage }>('/subscriptions/quotas').catch(() => ({ quota: null as unknown as QuotaUsage })),
      ]);
      setSubscription(res.subscription);
      setCatalog(res.catalog);
      setCycle(res.subscription?.cycle ?? 'monthly');
      setQuota(q.quota ?? null);
      const sub = res.subscription;
      if (sub?.renewalDate) {
        const now = new Date();
        const end = new Date(sub.renewalDate);
        const days = Math.max(0, Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
        setDaysRemaining(days);
      } else {
        setDaysRemaining(null);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function upgrade(plan: SubscriptionPlanCatalog['plan']) {
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ subscription: SubscriptionRecord }>('/subscriptions/me/upgrade', {
        method: 'POST',
        body: JSON.stringify({ plan, cycle }),
      });
      setSubscription(res.subscription);
      setNotice('Abonnement mis à jour.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setSaving(false);
    }
  }

  function openOrder(p: SubscriptionPlanCatalog) {
    setOrderPlan(p);
    setConsent(false);
    setIdemKey(`idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setError(null);
  }

  async function submitOrder() {
    if (!orderPlan || !consent) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ subscription: SubscriptionRecord }>('/subscriptions/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKey },
        body: JSON.stringify({ plan: orderPlan.plan, cycle, consent }),
      });
      setSubscription(res.subscription);
      setOrderPlan(null);
      setNotice('Souscription confirmée.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Souscription impossible.');
    } finally {
      setSaving(false);
    }
  }

  const currentIdx = subscription ? PLAN_ORDER.indexOf(subscription.plan) : -1;
  const price = (p: SubscriptionPlanCatalog) => (cycle === 'annual' ? p.annualFee : p.monthlyFee);
  const fmt = (n: number) => `${n.toLocaleString('fr-FR')} Ar`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CreditCard className="h-5 w-5 text-[#2563EB]" />
          <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-white">Mon abonnement</h2>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800">M03</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(['monthly', 'annual'] as const).map((c) => (
              <button key={c} type="button" onClick={() => setCycle(c)} className={`rounded-md px-3 py-1 text-[11px] font-semibold ${cycle === c ? 'bg-white text-[#0A2540] shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500'}`}>
                {c === 'monthly' ? 'Mensuel' : 'Annuel'}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => void load()} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" aria-label="Actualiser"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </div>

      {(error || notice) && <div className={`rounded-xl px-4 py-2 text-xs font-medium ${error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{error ?? notice}</div>}

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
      ) : !subscription ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-900">
          Aucun abonnement associé à votre boutique.
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Offre actuelle</p>
                <h3 className="font-display text-xl font-bold text-[#0A2540] dark:text-white">{catalog.find((p) => p.plan === subscription.plan)?.label ?? subscription.plan}</h3>
                <p className="text-[11px] text-slate-400">Boutique : {subscription.storeName} · Statut : {subscription.status}</p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-[#2563EB]">{fmt(price(catalog.find((p) => p.plan === subscription.plan)!))}</p>
                <p className="text-[11px] text-slate-400">{cycle === 'annual' ? 'par an' : 'par mois'}</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60"><p className="text-slate-400">Utilisateurs</p><strong className="text-[#0A2540] dark:text-white">{subscription.quotaUsers}</strong></div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60"><p className="text-slate-400">Produits</p><strong className="text-[#0A2540] dark:text-white">{subscription.quotaProducts ?? '∞'}</strong></div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60"><p className="text-slate-400">Renouvellement</p><strong className="text-[#0A2540] dark:text-white">{new Date(subscription.renewalDate).toLocaleDateString()}</strong></div>
              <div className={`rounded-lg p-2 dark:bg-slate-800/60 text-center text-[11px] ${daysRemaining !== null && daysRemaining <= 7 ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300'}`}><p className="text-slate-400">Jours restants</p><strong className="text-[#0A2540] dark:text-white">{daysRemaining === null ? '—' : daysRemaining}</strong></div>
            </div>
            {daysRemaining !== null && daysRemaining <= 7 && (
              <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                Votre abonnement expire dans {daysRemaining} jour(s). Renouvelez maintenant pour éviter l'interruption de service.
              </div>
            )}
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => openOrder(catalog.find((p) => p.plan === subscription.plan)!)}
                className={`inline-flex items-center gap-1 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${saving ? 'opacity-50 cursor-not-allowed' : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'}`}
              >
                <RefreshCw className="h-3.5 w-3.5" />Renouveler maintenant
              </button>
              <span className="text-[10px] text-slate-400">· Même offre et durée actuelle</span>
            </div>
          </div>

          {quota && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 flex items-center gap-1.5 font-display text-sm font-bold text-[#0A2540] dark:text-white"><Gauge className="h-4 w-4 text-[#2563EB]" />Consommation des quotas</h3>
              <div className="space-y-3">
                {([
                  ['Utilisateurs', quota.users.used, quota.users.limit],
                  ['Produits', quota.products.used, quota.products.limit],
                  ['Ventes (ce mois)', quota.sales.used, quota.sales.limit],
                ] as [string, number, number | null][]).map(([label, used, limit]) => {
                  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                  const over = limit !== null && used > limit;
                  return (
                    <div key={label}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300">{label}</span>
                        <span className={over ? 'font-semibold text-red-600' : 'text-slate-500'}>{used} / {limit ?? '∞'}</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className={`h-full rounded-full ${over ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-[#2563EB]'}`} style={{ width: `${limit ? pct : 100}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-2 font-display text-sm font-bold text-[#0A2540] dark:text-white">Changer d'offre / de durée</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {catalog.map((p) => {
                const idx = PLAN_ORDER.indexOf(p.plan);
                const isCurrent = subscription.plan === p.plan;
                const canUpgrade = idx > currentIdx;
                return (
                  <div key={p.plan} className={`flex flex-col rounded-2xl border p-4 ${isCurrent ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/30' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
                    <p className="font-display text-sm font-bold text-[#0A2540] dark:text-white">{p.label}</p>
                    <p className="mt-1 text-lg font-bold text-[#2563EB]">{fmt(price(p))}<span className="text-[10px] font-normal text-slate-400">/{cycle === 'annual' ? 'an' : 'mois'}</span></p>
                    <p className="mt-1 flex-1 text-[10px] text-slate-500 dark:text-slate-400">{p.description}</p>
                    <button
                      type="button"
                      disabled={saving || isCurrent || !canUpgrade}
                      onClick={() => openOrder(p)}
                      className={`mt-3 inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-semibold ${isCurrent ? 'bg-[#2563EB] text-white' : canUpgrade ? 'bg-[#0A2540] text-white hover:bg-[#2563EB]' : 'cursor-not-allowed bg-slate-100 text-slate-400 dark:bg-slate-800'}`}
                    >
                      {isCurrent ? <><Check className="h-3.5 w-3.5" />Actuel</> : canUpgrade ? <><ArrowUpCircle className="h-3.5 w-3.5" />Choisir</> : 'Plan inférieur'}
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] text-slate-400">La durée (mensuel/annuel) s'applique au renouvellement. Les changements sont tracés et audités.</p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr><th className="px-3 py-2 font-semibold text-slate-500">Offre</th><th className="px-3 py-2 font-semibold text-slate-500">Prix ({cycle === 'annual' ? 'an' : 'mois'})</th><th className="px-3 py-2 font-semibold text-slate-500">Utilisateurs</th><th className="px-3 py-2 font-semibold text-slate-500">Produits</th><th className="px-3 py-2 font-semibold text-slate-500">Ventes</th></tr>
              </thead>
              <tbody>
                {catalog.map((p) => (
                  <tr key={p.plan} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2 font-semibold text-[#0A2540] dark:text-slate-100">{p.label}</td>
                    <td className="px-3 py-2 text-[#2563EB]">{fmt(price(p))}</td>
                    <td className="px-3 py-2 text-slate-500">{p.quotaUsers}</td>
                    <td className="px-3 py-2 text-slate-500">{p.quotaProducts ?? '∞'}</td>
                    <td className="px-3 py-2 text-slate-500">{p.quotaSales ?? '∞'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {orderPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setOrderPlan(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">Confirmer la souscription</h3>
              <button type="button" onClick={() => setOrderPlan(null)} className="text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
            </div>
            {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
            <div className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
              <div className="flex justify-between"><span className="text-slate-500">Offre</span><strong className="text-[#0A2540] dark:text-white">{orderPlan.label}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Durée</span><strong>{cycle === 'annual' ? 'Annuel' : 'Mensuel'}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Montant</span><strong className="text-[#2563EB]">{fmt(price(orderPlan))}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Utilisateurs / Produits</span><span>{orderPlan.quotaUsers} / {orderPlan.quotaProducts ?? '∞'}</span></div>
            </div>
            <label className="mt-3 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
              J'accepte les conditions de souscription et le renouvellement à cette durée.
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setOrderPlan(null)} className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500">Annuler</button>
              <button type="button" disabled={saving || !consent} onClick={() => void submitOrder()} className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50">
                <ShoppingCart className="h-3.5 w-3.5" />{saving ? 'Confirmation…' : 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}