import React, { useCallback, useEffect, useState } from 'react';
import { Store as StoreIcon, LogOut, RefreshCw, CreditCard, Activity, Shield, Clock, Phone, Mail, MapPin } from 'lucide-react';
import type { PublicStaffUser, Store, SubscriptionRecord } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api';

interface ProfileViewProps {
  staffUser: PublicStaffUser;
  onLogout: (warning?: string) => void;
}

const PLAN_COLORS: Record<string, string> = {
  starter: 'from-emerald-500 to-teal-500',
  pro: 'from-blue-500 to-indigo-500',
  business: 'from-purple-500 to-pink-500',
  enterprise: 'from-orange-500 to-red-500',
  trial: 'from-slate-400 to-slate-600',
};

export function ProfileView({ staffUser, onLogout }: ProfileViewProps) {
  const storeId = staffUser.storeIds[0] ?? '';
  const [store, setStore] = useState<Store | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!storeId) { setError('Aucune boutique associée.'); setLoading(false); return; }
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

  const planGradient = PLAN_COLORS[subscription?.plan ?? 'trial'] || PLAN_COLORS.trial;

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
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin rounded-full h-10 w-10 border-4 border-[#0A2540]/20 border-t-[#0A2540]" />
          <p className="text-xs text-slate-500 dark:text-slate-400">Chargement du profil…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* En-tête avec dégradé */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0A2540] to-[#1e3a8a] p-8 text-white shadow-xl shadow-[#0A2540]/30">
        <div className="absolute inset-0 opacity-10 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')]" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm border border-white/30 shadow-lg">
              <StoreIcon className="h-8 w-8 text-[#8b5cf6]" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight">{store?.name || 'Ma boutique'}</h1>
              <div className="flex items-center gap-2 text-sm text-slate-200">
                <MapPin className="h-4 w-4" />
                <span>{store?.city || 'Non renseignée'}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className={`rounded-xl px-4 py-2 text-sm font-semibold shadow-lg ${isExpired ? 'bg-red-500/20 border border-red-500/50 text-red-100' : 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-100'}`}>
              {isExpired ? 'SUSPENDUE' : store?.published ? 'ACTIVE' : 'INACTIVE'}
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg px-3 py-2 text-xs font-medium bg-white/20 hover:bg-white/30 border border-white/30 transition-colors"
            >
              <RefreshCw className="h-4 w-4 text-slate-100" />
            </button>
          </div>
        </div>
      </div>

      {/* Cartes d'informations */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Plan',
            value: subscription?.plan ?? '—',
            icon: CreditCard,
            gradient: planGradient,
          },
          {
            label: 'Cycle',
            value: subscription?.cycle === 'annual' ? 'Annuel' : 'Mensuel',
            icon: Clock,
            gradient: 'from-blue-500 to-cyan-500',
          },
          {
            label: 'Jours restants',
            value: daysRemaining === null ? '—' : `${daysRemaining} j`,
            icon: Activity,
            gradient: isExpired ? 'from-red-500 to-orange-500' : 'from-emerald-500 to-teal-500',
          },
          {
            label: 'Rôle',
            value: staffUser.role,
            icon: Shield,
            gradient: 'from-purple-500 to-violet-500',
          },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl bg-white p-5 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-sm hover:shadow-md transition-all">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{card.label}</p>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <card.icon className="h-4 w-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-xl font-bold text-[#0A2540] dark:text-white bg-clip-text text-transparent bg-gradient-to-r from-slate-700 to-slate-400 dark:from-slate-300 dark:to-white">
                {card.value}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Détails de contact */}
      <div className="rounded-2xl bg-white p-6 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-3 mb-5">
          <Shield className="h-5 w-5 text-[#0A2540] dark:text-white" />
          <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-white">Informations de contact</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Adresse', value: store?.address || 'Non renseignée', icon: MapPin },
            { label: 'Téléphone', value: store?.phone || 'Non renseigné', icon: Phone },
            { label: 'Email', value: staffUser.email || 'Non renseigné', icon: Mail },
            { label: 'Spécialité', value: store?.specialty || 'Non renseignée', icon: StoreIcon },
          ].map((item) => (
            <div key={item.label} className="rounded-xl p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 mb-2">
                <item.icon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{item.label}</span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 break-words">{item.value}</p>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200 shadow-sm">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 shadow-sm">
          {notice}
        </div>
      )}

      {/* Action déconnexion */}
      <div className="rounded-3xl bg-white p-7 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0A2540] dark:text-white uppercase tracking-wider">Compte</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Gérez votre session et déconnectez-vous en toute sécurité.</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-red-600 border border-red-200 bg-red-50 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-400 tb-btn-elastic transition-all shadow-sm hover:shadow-md"
          >
            <LogOut className="h-4 w-4" /> Déconnexion
          </button>
        </div>
      </div>
    </div>
  );
}
