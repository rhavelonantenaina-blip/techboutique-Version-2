import React, { useMemo, useState } from 'react';
import {
  Box,
  ChevronRight,
  ClipboardList,
  Clock,
  Coins,
  CreditCard,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Store as StoreIcon,
  User,
} from 'lucide-react';
import type {
  AuditLog,
  CatalogSnapshot,
  Customer,
  Order,
  Product,
  PublicStaffUser,
  StockRecord,
  Store,
  SubscriptionRecord,
} from '../../../shared/types.ts';
import { formatAriary, hasPermission } from '../../../shared/rules.ts';
import { SalesAnalyticsDashboard } from './SalesAnalyticsDashboard.tsx';

interface BackOfficeDashboardProps {
  staffUser: PublicStaffUser;
  snapshot: CatalogSnapshot;
  orders: Order[];
  products: Product[];
  stock: StockRecord[];
  customers: Customer[];
  stores?: Store[];
  subscriptions?: SubscriptionRecord[];
  auditLogs?: AuditLog[];
  onSelectModule: (module: string) => void;
}

const ROLE_LABELS: Record<string, string> = {
  SUPERADMIN: 'Superadmin',
  ADMIN: 'Admin',
  MANAGER: 'Responsable',
  CASHIER: 'Caissier',
  STOCK_KEEPER: 'Magasinier',
  SUPPORT: 'Support',
};

function EmptyPanelState({
  icon: Icon,
  message = 'Aucune donnée à afficher',
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  message?: string;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-10 sm:py-12 text-center">
      <div className="relative flex h-20 w-20 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-[42%_58%_52%_48%/48%_42%_58%_52%] bg-[#EEF1FC] dark:bg-indigo-950/60"
        />
        <Icon className="relative h-8 w-8 text-[#6366F1] dark:text-indigo-400" strokeWidth={1.7} />
      </div>
      <p className="mt-4 text-sm font-medium text-slate-600 dark:text-slate-400">{message}</p>
    </div>
  );
}

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tileClassName: string;
  onClick?: () => void;
}

function DashboardKpiCard({ label, value, icon: Icon, tileClassName, onClick }: KpiCardProps) {
  const interactive = Boolean(onClick);
  const baseClass =
    'group flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E4E9F4] bg-white p-4 sm:p-5 text-left shadow-[0_4px_18px_rgba(15,23,42,0.035)] transition-all duration-150 dark:border-slate-800 dark:bg-[#0F1A2E]';
  const interactiveClass = interactive
    ? 'hover:border-[#C7D7FE] hover:shadow-[0_8px_24px_rgba(37,99,235,0.09)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] cursor-pointer'
    : 'cursor-default';

  const content = (
    <>
      <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
        <span className={`flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl ${tileClassName}`}>
          <Icon className="h-5 w-5" strokeWidth={1.85} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs sm:text-[13px] font-medium text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-0.5 truncate font-display text-lg sm:text-[22px] font-bold tracking-tight tabular-nums text-[#0B162C] dark:text-white">
            {value}
          </p>
        </div>
      </div>
      {interactive && (
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#2563EB] dark:text-slate-500" />
      )}
    </>
  );

  if (interactive) {
    return (
      <button type="button" onClick={onClick} className={`${baseClass} ${interactiveClass}`}>
        {content}
      </button>
    );
  }
  return <div className={`${baseClass} ${interactiveClass}`}>{content}</div>;
}

interface BarDatum {
  label: string;
  value: number;
  displayValue: string;
  detailText: string;
  highlight?: boolean;
}

function InlineCapsuleBars({ items }: { items: BarDatum[] }) {
  const defaultFocus = Math.max(0, items.findIndex((i) => i.highlight));
  const [activeIdx, setActiveIdx] = useState(defaultFocus);
  const clampedIdx = Math.min(activeIdx, Math.max(0, items.length - 1));
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  const activeItem = items[clampedIdx] ?? items[0];

  return (
    <div className="flex flex-1 flex-col justify-between pt-3">
      {activeItem && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[#F4F7FC] px-3.5 py-2 text-xs dark:bg-slate-800/70">
          <div className="min-w-0 truncate text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-[#0B162C] dark:text-white">{activeItem.label}</span>
            <span className="mx-1.5 text-slate-400" aria-hidden="true">·</span>
            <span>{activeItem.detailText}</span>
          </div>
          <span className="shrink-0 font-display font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
            {activeItem.displayValue}
          </span>
        </div>
      )}

      <div className="mt-5 flex h-36 items-end justify-between gap-2.5 border-b border-dashed border-[#E2E8F0] pb-2 dark:border-slate-700">
        {items.map((bar, idx) => {
          const pct = Math.max(18, Math.round((bar.value / maxVal) * 100));
          const isSelected = idx === clampedIdx;
          const isHighlighted = bar.highlight || isSelected;
          return (
            <button
              key={bar.label}
              type="button"
              onClick={() => setActiveIdx(idx)}
              aria-label={`${bar.label} : ${bar.displayValue}`}
              className="group flex h-full flex-1 flex-col items-center justify-end focus-visible:outline-none"
            >
              <div
                style={{ height: `${pct}%` }}
                className={`w-full max-w-[44px] rounded-[12px] border transition-all duration-200 ${
                  isHighlighted
                    ? 'border-[#2563EB]/25 bg-gradient-to-b from-[#2563EB] via-[#4F7DF9] to-[#DCE8FF] shadow-[0_6px_16px_rgba(37,99,235,0.2)] dark:to-blue-900/70'
                    : 'border-[#E2E8F0] bg-[#EEF2FA] group-hover:border-[#BFDBFE] group-hover:bg-[#E0EAFF] dark:border-slate-700 dark:bg-slate-800'
                }`}
              />
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        {items.map((bar, idx) => (
          <button
            key={bar.label}
            type="button"
            onClick={() => setActiveIdx(idx)}
            className={`flex-1 truncate text-center ${
              idx === clampedIdx ? 'font-semibold text-[#0B162C] dark:text-white' : ''
            }`}
          >
            {bar.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function BackOfficeDashboard({
  staffUser,
  snapshot,
  orders,
  products,
  stock,
  customers,
  stores = [],
  subscriptions = [],
  auditLogs = [],
  onSelectModule,
}: BackOfficeDashboardProps) {
  const isSuperadmin = staffUser.role === 'SUPERADMIN';
  const canViewOrders = hasPermission(staffUser, 'orders.view');
  const canViewCatalog = hasPermission(staffUser, 'catalog.view');
  const canViewStock = hasPermission(staffUser, 'stock.view');
  const canViewReports = hasPermission(staffUser, 'reports.view');
  const canViewCustomers = hasPermission(staffUser, 'customers.view');

  // Derived store-scoped / order data
  const paidOrders = useMemo(() => orders.filter((o) => o.paymentStatus === 'paid'), [orders]);
  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'pending' || o.status === 'preparing'),
    [orders],
  );
  const paidRevenue = useMemo(
    () => paidOrders.reduce((sum, o) => sum + o.totalAmount, 0),
    [paidOrders],
  );
  const lowStock = useMemo(
    () => stock.filter((s) => s.available < s.alertThreshold).length,
    [stock],
  );
  const totalStock = useMemo(
    () => stock.reduce((sum, s) => sum + s.available, 0),
    [stock],
  );

  // Derived platform-wide Superadmin analytics
  const platformStores = useMemo(
    () => (stores.length > 0 ? stores : snapshot.stores),
    [stores, snapshot.stores],
  );
  const publishedStores = useMemo(
    () => platformStores.filter((s) => s.published && s.status === 'active'),
    [platformStores],
  );
  const attentionStores = useMemo(
    () => platformStores.filter((s) => !s.published || s.status !== 'active'),
    [platformStores],
  );
  const activeSubs = useMemo(
    () => subscriptions.filter((s) => s.status === 'active'),
    [subscriptions],
  );
  const alertSubs = useMemo(
    () => subscriptions.filter((s) => s.status === 'past_due' || s.status === 'suspended'),
    [subscriptions],
  );
  const mrr = useMemo(
    () => activeSubs.reduce((sum, s) => sum + (s.monthlyFee || 0), 0),
    [activeSubs],
  );

  const visibleStores = useMemo(
    () => snapshot.stores.filter((store) => isSuperadmin || staffUser.storeIds.includes(store.id)),
    [snapshot.stores, isSuperadmin, staffUser.storeIds],
  );

  const storeScopeLabel = useMemo(() => {
    if (isSuperadmin) return `${platformStores.length} boutique(s)`;
    if (visibleStores.length === 1) return visibleStores[0].name;
    if (visibleStores.length > 1) return `${visibleStores.length} boutiques`;
    return `${staffUser.storeIds.length} boutique(s)`;
  }, [isSuperadmin, platformStores.length, visibleStores, staffUser.storeIds.length]);

  const topStores = useMemo(
    () =>
      visibleStores
        .map((store) => ({
          store,
          revenue: paidOrders.reduce((total, order) => {
            const allocation = order.storeAllocations.find((item) => item.storeId === store.id);
            return total + (allocation?.subtotal ?? 0);
          }, 0),
        }))
        .filter((item) => item.revenue > 0)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 6),
    [visibleStores, paidOrders],
  );

  const storeBarItems = useMemo<BarDatum[]>(() => {
    if (isSuperadmin) {
      return platformStores.slice(0, 6).map((store) => {
        const sub = subscriptions.find((s) => s.storeId === store.id);
        const prodCount = snapshot.products.filter((p) => p.storeId === store.id).length;
        const val = sub ? sub.monthlyFee : prodCount;
        return {
          label: store.name.split(' ')[0],
          value: val,
          displayValue: sub ? formatAriary(sub.monthlyFee) : `${prodCount} prod.`,
          detailText: `${store.name} · ${store.subscriptionPlan} · ${prodCount} produit(s)`,
          highlight: !store.published || store.status !== 'active',
        };
      });
    }
    return topStores.map(({ store, revenue }) => ({
      label: store.name.split(' ')[0],
      value: revenue,
      displayValue: formatAriary(revenue),
      detailText: `${store.name} · ${store.city}`,
      highlight: false,
    }));
  }, [isSuperadmin, platformStores, subscriptions, snapshot.products, topStores]);

  const recentOrders = orders.slice(0, 5);
  const orderProgress = (o: Order) => {
    const statuses = ['pending', 'confirmed', 'preparing', 'ready', 'completed'];
    const idx = statuses.indexOf(o.status);
    return idx >= 0 ? ((idx + 1) / statuses.length) * 100 : 0;
  };

  const roleLabel = ROLE_LABELS[staffUser.role] ?? staffUser.role;
  const alertsCount = alertSubs.length + attentionStores.length;

  return (
    <div className="space-y-5">
      {/* Row 1 : 4 KPI Cards */}
      {isSuperadmin ? (
        <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
          <DashboardKpiCard
            label="Boutiques publiées"
            value={`${publishedStores.length} / ${platformStores.length}`}
            icon={StoreIcon}
            tileClassName="bg-[#EEF4FF] text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400"
            onClick={() => onSelectModule('stores')}
          />
          <DashboardKpiCard
            label="Abonnements actifs"
            value={activeSubs.length}
            icon={CreditCard}
            tileClassName="bg-[#F3EEFF] text-[#6D28D9] dark:bg-violet-950/60 dark:text-violet-400"
            onClick={() => onSelectModule('subscriptions')}
          />
          <DashboardKpiCard
            label="MRR SaaS"
            value={formatAriary(mrr)}
            icon={Coins}
            tileClassName="bg-[#EAF6FF] text-[#0284C7] dark:bg-sky-950/60 dark:text-sky-400"
            onClick={() => onSelectModule('subscriptions')}
          />
          <DashboardKpiCard
            label="Alertes"
            value={alertsCount}
            icon={ShieldAlert}
            tileClassName={
              alertsCount > 0
                ? 'bg-[#FFF3EB] text-[#EA580C] dark:bg-orange-950/60 dark:text-orange-400'
                : 'bg-[#F3EEFF] text-[#6D28D9] dark:bg-violet-950/60 dark:text-violet-400'
            }
            onClick={() => onSelectModule(alertSubs.length > 0 ? 'subscriptions' : 'stores')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
          <DashboardKpiCard
            label="Commandes payées"
            value={canViewOrders ? paidOrders.length : '—'}
            icon={ShoppingCart}
            tileClassName="bg-[#EEF4FF] text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400"
            onClick={canViewOrders ? () => onSelectModule('orders') : undefined}
          />
          <DashboardKpiCard
            label="Commandes en cours"
            value={canViewOrders ? pendingOrders.length : '—'}
            icon={Clock}
            tileClassName="bg-[#F3EEFF] text-[#6D28D9] dark:bg-violet-950/60 dark:text-violet-400"
            onClick={canViewOrders ? () => onSelectModule('orders') : undefined}
          />
          <DashboardKpiCard
            label="Chiffre d'affaires"
            value={canViewOrders ? formatAriary(paidRevenue) : '—'}
            icon={Coins}
            tileClassName="bg-[#EAF6FF] text-[#0284C7] dark:bg-sky-950/60 dark:text-sky-400"
            onClick={
              canViewReports
                ? () => onSelectModule('pos_reports')
                : canViewOrders
                  ? () => onSelectModule('orders')
                  : undefined
            }
          />
          <DashboardKpiCard
            label="Produits"
            value={canViewCatalog ? products.length : '—'}
            icon={Box}
            tileClassName="bg-[#F3EEFF] text-[#6D28D9] dark:bg-violet-950/60 dark:text-violet-400"
            onClick={canViewCatalog ? () => onSelectModule('products') : undefined}
          />
        </div>
      )}

      {/* Row 1.5 : Recharts Sales Evolution (Daily / Monthly) */}
      {canViewReports && (
        <SalesAnalyticsDashboard
          compact
          onOpenFullView={() => onSelectModule('analytics')}
        />
      )}

      {/* Row 2 : 2-Column Analytics Panels */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2 items-stretch">
        {/* Left Panel */}
        {isSuperadmin ? (
          <section className="flex min-h-[280px] flex-col rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldAlert className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
                <h3 className="truncate font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                  Alertes plateforme
                </h3>
              </div>
              {alertsCount > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectModule(alertSubs.length > 0 ? 'subscriptions' : 'stores')}
                  className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  Gérer
                </button>
              )}
            </div>

            {alertsCount > 0 ? (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {alertSubs.slice(0, 3).map((sub) => (
                  <div key={sub.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                      <ShieldAlert className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#0B162C] dark:text-white">{sub.storeName}</p>
                      <p className="truncate text-xs text-red-600 dark:text-red-400">Abonnement {sub.status}</p>
                    </div>
                  </div>
                ))}
                {attentionStores.slice(0, 3).map((st) => (
                  <div key={st.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                      <StoreIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#0B162C] dark:text-white">{st.name}</p>
                      <p className="truncate text-xs text-amber-700 dark:text-amber-400">
                        {st.status !== 'active' ? 'Boutique suspendue' : 'Brouillon non publié'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyPanelState icon={ShieldCheck} message="Aucune alerte active" />
            )}
          </section>
        ) : (
          <section className="flex min-h-[280px] flex-col rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Box className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
                <h3 className="truncate font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                  Suivi des commandes
                </h3>
              </div>
              {canViewOrders && recentOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectModule('orders')}
                  className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  Voir tout
                </button>
              )}
            </div>

            {canViewOrders && recentOrders.length > 0 ? (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {recentOrders.map((o) => (
                  <div key={o.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#2563EB] dark:bg-blue-950/50 dark:text-blue-400">
                      <ShoppingCart className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#0B162C] dark:text-white">{o.orderNumber}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{o.customerName}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-xs font-bold tabular-nums text-[#0B162C] dark:text-white">
                        {formatAriary(o.totalAmount)}
                      </span>
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-[#2563EB]"
                          style={{ width: `${orderProgress(o)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyPanelState icon={ClipboardList} />
            )}
          </section>
        )}

        {/* Right Panel */}
        <section className="flex min-h-[280px] flex-col rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <StoreIcon className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
              <h3 className="truncate font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                {isSuperadmin ? 'Mensualités SaaS par boutique' : 'Ventes des boutiques de votre périmètre'}
              </h3>
            </div>
            {storeBarItems.length > 0 && (isSuperadmin || canViewReports) && (
              <button
                type="button"
                onClick={() => onSelectModule(isSuperadmin ? 'subscriptions' : 'pos_reports')}
                className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
              >
                {isSuperadmin ? 'Abonnements' : 'Rapports'}
              </button>
            )}
          </div>

          {storeBarItems.length > 0 ? (
            <InlineCapsuleBars items={storeBarItems} />
          ) : (
            <EmptyPanelState icon={StoreIcon} />
          )}
        </section>
      </div>

      {/* Row 3 : Profil & périmètre (+ Boutiques partenaires for Superadmin) */}
      <div className={isSuperadmin ? 'grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 items-start' : 'w-full'}>
        <section
          className={`rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E] ${
            isSuperadmin ? 'lg:col-span-5' : 'w-full lg:max-w-[460px]'
          }`}
        >
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
            <User className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
            <h3 className="font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
              Profil &amp; périmètre
            </h3>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <div className="flex items-center gap-3.5 py-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-400">
                <StoreIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">Boutique</p>
                <p className="truncate text-sm font-semibold text-[#0B162C] dark:text-white">{storeScopeLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-3.5 py-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-400">
                <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">Rôle</p>
                <p className="truncate text-sm font-semibold text-[#0B162C] dark:text-white">{roleLabel}</p>
              </div>
            </div>
          </div>

          {isSuperadmin ? (
            <div className="mt-2 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Publiées : <strong className="text-[#0B162C] dark:text-white">{publishedStores.length}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Abonnements : <strong className="text-[#0B162C] dark:text-white">{subscriptions.length}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Audit : <strong className="text-[#0B162C] dark:text-white">{auditLogs.length}</strong></span>
            </div>
          ) : (canViewCustomers || canViewStock) && (customers.length > 0 || totalStock > 0 || lowStock > 0) ? (
            <div className="mt-2 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {canViewCustomers && (
                <span>Clients : <strong className="text-[#0B162C] dark:text-white">{customers.length}</strong></span>
              )}
              {canViewCustomers && canViewStock && <span aria-hidden="true">·</span>}
              {canViewStock && (
                <span>Stock : <strong className="text-[#0B162C] dark:text-white">{totalStock}</strong></span>
              )}
              {canViewStock && lowStock > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onSelectModule('stock')}
                    className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
                  >
                    {lowStock} alerte(s) stock
                  </button>
                </>
              )}
            </div>
          ) : null}
        </section>

        {isSuperadmin && (
          <section className="lg:col-span-7 rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <StoreIcon className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
                <h3 className="truncate font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                  Boutiques partenaires
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectModule('stores')}
                className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
              >
                Voir tout
              </button>
            </div>

            {platformStores.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {platformStores.slice(0, 5).map((store, idx) => {
                  const sub = subscriptions.find((s) => s.storeId === store.id);
                  return (
                    <div key={store.id} className="flex items-center gap-3 py-3 first:pt-3 last:pb-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] font-display text-xs font-bold tabular-nums text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-400">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#0B162C] dark:text-white">{store.name}</p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {store.subscriptionPlan} · {store.published ? 'Publiée' : 'Brouillon'} · {sub ? sub.status : 'sans abonnement'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectModule('stores')}
                        className="shrink-0 whitespace-nowrap rounded-lg border border-[#E4E9F4] px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:text-slate-300 dark:hover:border-blue-400 dark:hover:text-blue-400"
                      >
                        Gérer
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyPanelState icon={StoreIcon} message="Aucune boutique enregistrée" />
            )}
          </section>
        )}
      </div>
    </div>
  );
}