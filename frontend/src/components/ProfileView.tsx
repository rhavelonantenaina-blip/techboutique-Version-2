import React, { useCallback, useEffect, useState } from 'react';
import { Store as StoreIcon, LogOut, RefreshCw, CreditCard, Activity, Shield } from 'lucide-react';
import type { PublicStaffUser, Store, SubscriptionRecord } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api';

interface ProfileViewProps {
  staffUser: PublicStaffUser;
  onLogout: (warning?: string) => void;
}

export function ProfileView({ staffUser, onLogout }: ProfileViewProps) {
  const storeId = staffUser.storeIds[0] ?? '';
  const [store, setStore] = useState<Store | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!storeId) { setError('Aucune boutique associée.'); return; }
    setLoading(true);
    try {
      const [sRes, subRes] = await Promise.all([
        apiRequest<{ store: Store }>(`/boutiques/${storeId}/info`).catch(() => ({ store: null as unknown as Store })),
        apiRequest<{ subscription: SubscriptionRecord | null }>('/subscriptions/me').catch(() => ({ subscription: null as unknown as SubscriptionRecord | null })),
      ]);
      setStore(sRes.store ?? null);
      setSubscription(subRes.subscription ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du profil.');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const daysRemaining = subscription?.renewalDate
    ? Math.max(0, Math.ceil((new Date(subscription.renewalDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)))
    : null;

  const isExpired = subscription
    ? subscription.status === 'past_due' || subscription.status === 'suspended' || (daysRemaining === 0)
    : false;

  async function handleLogout() {
    let warning: string | undefined;
    setLoading(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (err) {
      warning = err instanceof Error ? err.message : 'La révocation de la session a échoué.';
    } finally {
      setLoading(false);
      onLogout(warning);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0A2540]" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* En-tête profil */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 shadow-sm">
        <div className="flex items-center gap-4 mb-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0A2540]/10 text-[#0A2540] dark:bg-[#0A2540]/20 dark:text-[#0A2540] font-bold text-xl">
            <StoreIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#0A2540] dark:text-white">{store?.name || 'Ma boutique'}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{store?.city || ''} · {store?.specialty || ''}</p>
          </div>
        </div>

        {/* Cartes infos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="tb-dash-card p-3">
            <div className="text-slate-500 text-[10px] font-semibold uppercase">Statut boutique</div>
            <div className={`text-sm font-medium ${store?.published && !isExpired ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
              {isExpired ? 'Suspendue (abonnement expiré)' : store?.published ? 'Active' : 'Inactive'}
            </div>
          </div>
          <div className="tb-dash-card p-3">
            <div className="text-slate-500 text-[10px] font-semibold uppercase">Plan</div>
            <div className="text-sm font-medium text-[#0A2540] dark:text-white">{subscription?.plan ?? '—'}</div>
          </div>
          <div className="tb-dash-card p-3">
            <div className="text-slate-500 text-[10px] font-semibold uppercase">Cycle</div>
            <div className="text-sm font-medium text-[#0A2540] dark:text-white">{subscription?.cycle === 'annual' ? 'Annuel' : 'Mensuel'}</div>
          </div>
          <div className={`tb-dash-card p-3 ${isExpired ? 'border-l-4 border-red-500' : 'border-l-4 border-emerald-500'}`}>
            <div className="text-slate-500 text-[10px] font-semibold uppercase">Jours restants</div>
            <div className={`text-sm font-medium ${isExpired ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
              {daysRemaining === null ? '—' : daysRemaining + ' j'}
            </div>
          </div>
        </div>

        {/* Détails boutique */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="tb-dash-card p-4">
            <div className="text-slate-500 text-[10px] font-semibold uppercase mb-2">Description</div>
            <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">{store?.description || '—'}</p>
          </div>
          <div className="tb-dash-card p-4">
            <div className="text-slate-500 text-[10px] font-semibold uppercase mb-2">Adresse</div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{store?.address || '—'}</p>
          </div>
          <div className="tb-dash-card p-4">
            <div className="text-slate-500 text-[10px] font-semibold uppercase mb-2">Téléphone</div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{store?.phone || '—'}</p>
          </div>
          <div className="tb-dash-card p-4">
            <div className="text-slate-500 text-[10px] font-semibold uppercase mb-2">Email / Contact</div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{staffUser.email || '—'}</p>
          </div>
        </div>

        {error && <div className="rounded-xl px-4 py-2 text-xs font-medium bg-red-50 text-red-700">{error}</div>}
        {notice && <div className="rounded-xl px-4 py-2 text-xs font-medium bg-emerald-50 text-emerald-700">{notice}</div>}
      </div>

      {/* Action déconnexion */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">Compte</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Rôle : {staffUser.role}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-red-600 border border-red-200 bg-red-50 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-400 transition-colors disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" /> Déconnexion
          </button>
        </div>
      </div>
    </div>
  );
}
