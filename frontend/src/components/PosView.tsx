import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Store as StoreIcon,
  Trash2,
  UserPlus,
  Wallet,
  WifiOff,
} from 'lucide-react';
import {
  canPrintOrderInvoice,
  formatAriary,
  getVariantAvailableStock,
  hasPermission,
  searchCatalog,
} from '../../../shared/rules.ts';
import type {
  CatalogSnapshot,
  Customer,
  Order,
  PaymentMethod,
  PosSession,
  Product,
  ProductVariant,
  PublicStaffUser,
} from '../../../shared/types.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { apiRequest } from '../lib/api.ts';
import { enqueueSale, registerOfflineAutoSync } from '../lib/posOfflineQueue.ts';
import { StaffLoginGate } from './StaffLoginGate.tsx';
import { MobileMoneyReviewsPanel } from './MobileMoneyReviewsPanel.tsx';
import { PrintableInvoiceModal } from './PrintableInvoiceModal.tsx';

interface PosViewProps {
  snapshot: CatalogSnapshot;
  staffUser: PublicStaffUser | null;
  onAuthenticated: (user: PublicStaffUser) => void;
  onExitToStorefront?: () => void;
  onRefreshSnapshot: () => Promise<void>;
}

interface PosCartLine {
  product: Product;
  variant: ProductVariant;
  quantity: number;
}

/*──────────────────────────────────────────────────────────────────────────────
  MetricCard — carte de métrique style Youcare (POS)
  ─────────────────────────────────────────────────────────────────────────────*/
interface PosMetricCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  trend?: string;
  trendUp?: boolean;
  bg: string;
  border: string;
  text: string;
}

function PosMetricCard({ title, value, icon, trend, trendUp, bg, border, text }: PosMetricCardProps) {
  return (
    <div className="tb-metric-card tb-metric-card-hover tb-fade-in">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 tb-metric-icon bg-${border.replace('#', '')}20 text-${text}">
          {icon}
        </div>
        <div className="flex items-end gap-1">
          <span className="tb-metric-value text-${text}">{value}</span>
          {trend && (
            <span className={`tb-metric-trend ${trendUp ? '' : 'down'}`}>
              {trend}
            </span>
          )}
        </div>
      </div>
      <p className="tb-metric-label text-${text}">{title}</p>
    </div>
  );
}

export const PosView: React.FC<PosViewProps> = ({
  snapshot,
  staffUser,
  onAuthenticated,
  onExitToStorefront,
  onRefreshSnapshot,
}) => {
  const [sessions, setSessions] = useState<PosSession[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [openingFloat, setOpeningFloat] = useState('200000');
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [showQuickCust, setShowQuickCust] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lastPrintableOrder, setLastPrintableOrder] = useState<Order | null>(null);
  const [invoiceModalOrder, setInvoiceModalOrder] = useState<Order | null>(null);
  const isOnline = useOnlineStatus();

  const authorizedStores = useMemo(() => {
    if (!staffUser) return [];
    return snapshot.stores.filter((s) => staffUser.storeIds.includes(s.id));
  }, [snapshot.stores, staffUser]);

  useEffect(() => {
    if (authorizedStores.length > 0 && !authorizedStores.some((s) => s.id === selectedStoreId)) {
      setSelectedStoreId(authorizedStores[0].id);
    }
  }, [authorizedStores, selectedStoreId]);

  const loadPosData = useCallback(async () => {
    if (!staffUser || !hasPermission(staffUser, 'pos.sell')) return;
    try {
      const [sessRes, custRes, ordRes] = await Promise.all([
        apiRequest<{ sessions: PosSession[] }>('/pos/sessions'),
        apiRequest<{ customers: Customer[] }>('/customers'),
        apiRequest<{ orders: Order[] }>('/orders'),
      ]);
      setSessions(sessRes.sessions);
      setCustomers(custRes.customers.filter((c) => c.status !== 'archived'));
      setRecentOrders(ordRes.orders.filter((o) => o.source === 'pos').slice(0, 8));
    } catch {
      // handled cleanly in UI
    }
  }, [staffUser]);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  useEffect(() => {
    if (!staffUser || !hasPermission(staffUser, 'pos.sell')) return;
    return registerOfflineAutoSync((result) => {
      if (result.synced > 0) {
        void Promise.all([loadPosData(), onRefreshSnapshot()]);
        setNotice({ type: 'ok', text: `${result.synced} vente(s) hors-ligne synchronisée(s).` });
      }
      if (result.failed > 0) {
        setNotice({ type: 'err', text: `${result.failed} vente(s) hors-ligne restent à synchroniser.` });
      }
    });
  }, [loadPosData, onRefreshSnapshot, staffUser]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.storeId === selectedStoreId && s.status === 'open') ?? null,
    [sessions, selectedStoreId],
  );

  const activeStore = useMemo(
    () => authorizedStores.find((s) => s.id === selectedStoreId),
    [authorizedStores, selectedStoreId],
  );

  const catalogItems = useMemo(() => {
    if (!activeStore) return [];
    return searchCatalog(snapshot, {
      query: searchQuery,
      storeSlug: activeStore.slug,
      page: 1,
      pageSize: 16,
      hideOutOfStock: false,
    }).items;
  }, [snapshot, activeStore, searchQuery]);

  const stockByVariant = useMemo(
    () => new Map(snapshot.stock.map((s) => [s.variantId, s])),
    [snapshot.stock],
  );

  const cartTotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.variant.price * line.quantity, 0),
    [cart],
  );

  if (!staffUser) {
    return (
      <StaffLoginGate
        title="Caisse Employés TechBoutique"
        subtitle="Connectez-vous avec votre compte Caissier, Manager ou Admin autorisé."
        onAuthenticated={onAuthenticated}
      />
    );
  }

  if (!hasPermission(staffUser, 'pos.sell')) {
    return (
      <div className="tb-dash-canvas min-h-[calc(100vh-65px)] px-4 py-14">
        <div className="mx-auto max-w-xl text-center">
          <div className="tb-dash-card p-8">
            <h2 className="font-display text-xl font-bold text-[#0A2540] dark:text-slate-100">
              Accès caisse non autorisé
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Votre profil ({staffUser.role}) ne dispose pas de la permission{' '}
              <span className="font-mono">pos.sell</span>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  function addVariantToPosCart(product: Product, variant: ProductVariant) {
    setCart((prev) => {
      const existing = prev.find((l) => l.variant.id === variant.id);
      if (existing) {
        return prev.map((l) => (l.variant.id === variant.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { product, variant, quantity: 1 }];
    });
  }

  async function handleOpenSession() {
    if (!selectedStoreId) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest('/pos/sessions', {
        method: 'POST',
        body: JSON.stringify({ storeId: selectedStoreId, openingFloat: Number(openingFloat || 0) }),
      });
      await loadPosData();
      setNotice({ type: 'ok', text: 'Session de caisse ouverte.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Erreur ouverture caisse.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseSession() {
    if (!activeSession) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/pos/sessions/${activeSession.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ closingFloat: activeSession.openingFloat + activeSession.totalCash }),
      });
      await loadPosData();
      setNotice({ type: 'ok', text: 'Session de caisse clôturée.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Erreur clôture.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!quickCustName.trim()) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ customer: Customer }>('/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: quickCustName,
          phone: quickCustPhone,
          type: 'individual',
          storeIds: [selectedStoreId],
        }),
      });
      setCustomers((prev) => [res.customer, ...prev]);
      setSelectedCustomerId(res.customer.id);
      setQuickCustName('');
      setQuickCustPhone('');
      setShowQuickCust(false);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Erreur création client.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckoutSale() {
    if (!activeSession || cart.length === 0) return;
    setBusy(true);
    setNotice(null);
    const customer = customers.find((c) => c.id === selectedCustomerId);
    const idempotencyKey = `pos-${activeSession.id}-${crypto.randomUUID()}`;
    const sale = {
      sessionId: activeSession.id,
      idempotencyKey,
      customerId: customer?.id,
      customerName: customer?.name || 'Client Comptoir',
      customerPhone: customer?.phone || '',
      paymentMethod,
      items: cart.map((line) => ({ variantId: line.variant.id, quantity: line.quantity })),
    };

    try {
      if (!isOnline) {
        const queued = await enqueueSale(sale);
        if (!queued) {
          throw new Error('Le stockage hors-ligne est indisponible : la vente n’a pas été enregistrée.');
        }
        setCart([]);
        setNotice({ type: 'ok', text: 'Vente enregistrée hors-ligne. Elle sera synchronisée au retour de la connexion.' });
        return;
      }

      const res = await apiRequest<{ order: Order }>('/pos/sales', {
        method: 'POST',
        body: JSON.stringify(sale),
      });
      setCart([]);
      setLastPrintableOrder(canPrintOrderInvoice(res.order) ? res.order : null);
      await Promise.all([loadPosData(), onRefreshSnapshot()]);
      setNotice({
        type: 'ok',
        text: `Ticket ${res.order.orderNumber} encaissé (${formatAriary(res.order.totalAmount)}).`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Vente refusée par le serveur.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRefundSale(orderId: string) {
    if (!isOnline) {
      setNotice({
        type: 'err',
        text: 'Connexion perdue : remboursement indisponible hors-ligne.',
      });
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/orders/${orderId}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Retour comptoir POS' }),
      });
      await Promise.all([loadPosData(), onRefreshSnapshot()]);
      setNotice({ type: 'ok', text: 'Vente annulée / remboursée et stock réintégré.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Erreur remboursement.' });
    } finally {
      setBusy(false);
    }
  }

  const cashDrawerTotal = activeSession ? activeSession.openingFloat + activeSession.totalCash : 0;
  const sessionSalesVolume = activeSession
    ? activeSession.totalCash + activeSession.totalCard + activeSession.totalMobileMoney + activeSession.totalCredit
    : 0;
  const staffInitials = staffUser.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="tb-dash-canvas min-h-screen p-2 sm:p-4 lg:p-6">
      <div className="tb-dash-shell p-0 space-y-4">
        {/* Top 3-Zone Workspace Bar (Youcare clean slate + royal blue) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8EDF5] pb-5 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#3B6AF7] text-white shadow-sm">
              <StoreIcon className="h-5 w-5" />
            </span>
            <div>
              <span className="block font-display text-lg font-bold text-[#0A2540] dark:text-slate-100">
                Bonjour, {staffUser.name?.split(' ')[0] || 'Utilisateur'}!
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Caisse POS · {staffUser.role}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedStoreId}
              onChange={(e) => {
                setSelectedStoreId(e.target.value);
                setCart([]);
              }}
              aria-label="Boutique active"
              className="rounded-full border border-[#E8EDF5] bg-white px-4 py-2 text-xs font-semibold text-[#0A2540] focus:border-[#3B6AF7] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {authorizedStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadPosData()}
              aria-label="Actualiser la session caisse"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8EDF5] bg-white text-slate-600 transition-colors hover:border-[#DBEAFE] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin text-[#3B6AF7]' : ''}`} />
            </button>

            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DBEAFE] font-display text-xs font-bold text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300">
              {staffInitials || 'CA'}
            </div>

            <button
              type="button"
              onClick={onExitToStorefront}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-4 py-2 text-xs font-semibold text-[#2563EB] transition-colors hover:border-[#2563EB]/50 hover:bg-[#DBEAFE] dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
            >
              <StoreIcon className="h-3.5 w-3.5" />
              Boutiques
            </button>
          </div>
        </div>

        {/* Youcare-style Metrics Grid */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <PosMetricCard title="Session" value={activeSession ? 'Ouverte' : 'Fermée'} icon={<StoreIcon className="h-5 w-5" />} trend={activeSession ? 'Active' : 'Inactive'} trendUp={!!activeSession} bg="#F0FDF4" border="#D1FAE5" text="#16A34A" />
          <PosMetricCard title="Articles panier" value={cart.length} icon={<ShoppingBag className="h-5 w-5" />} trend="En attente" trendUp={false} bg="#F3F4F6" border="#E5E7EB" text="#6B7280" />
          <PosMetricCard title="Commandes récentes" value={recentOrders.length} icon={<ShoppingCart className="h-5 w-5" />} trend="À traiter" trendUp={false} bg="#F5F3FF" border="#DDD6FE" text="#7C3AED" />
          <PosMetricCard title="Caisse du jour" value="0 Ar" icon={<CreditCard className="h-5 w-5" />} trend="Encaissements" bg="#EFF6FF" border="#DBEAFE" text="#2563EB" />
        </div>

        {/* Greeting & Session Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0A2540] dark:text-slate-100 sm:text-[30px]">
              Bonjour, <span className="text-[#3B6AF7]">{staffUser.name}!</span>
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {activeStore ? `${activeStore.name} · ${activeStore.city}` : 'Sélectionnez une boutique'}
              {' · '}
              {activeSession ? 'Caisse ouverte et prête à encaisser' : 'Session de caisse fermée'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeSession ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleCloseSession}
                className="whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0A2540] transition-colors hover:border-[#DC2626] hover:text-[#DC2626] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                Clôturer la caisse
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  placeholder="Fond de caisse"
                  className="w-36 rounded-full border border-[#DBEAFE] bg-white px-4 py-2 text-xs font-medium text-[#0A2540] tabular-nums focus:border-[#3B6AF7] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleOpenSession}
                  className="tb-dash-pill-active whitespace-nowrap px-5 py-2 text-xs font-semibold"
                >
                  + Ouvrir la caisse
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 4-Column Session Bento KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="tb-dash-card p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Statut de session</p>
            <p className={`mt-1.5 font-display text-lg font-bold ${activeSession ? 'text-[#16A34A] dark:text-emerald-400' : 'text-slate-500'}`}>
              {activeSession ? 'Caisse Ouverte' : 'Fermée'}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              {activeSession ? `Ouverte à ${new Date(activeSession.openedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'Saisir le fond de caisse'}
            </p>
          </div>

          <div className="tb-dash-spotlight p-4">
            <p className="text-xs font-medium text-[#DBEAFE]">Encaissements session</p>
            <p className="mt-1.5 font-display text-xl font-bold tabular-nums text-white">
              {formatAriary(sessionSalesVolume)}
            </p>
            <p className="mt-1 text-[11px] text-[#DBEAFE] tabular-nums">
              {activeSession ? `${activeSession.salesCount} ticket(s) validé(s)` : '0 ticket sur la session'}
            </p>
          </div>

          <div className="tb-dash-card p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Espèces en tiroir</p>
            <p className="mt-1.5 font-display text-xl font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
              {formatAriary(cashDrawerTotal)}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
              Fond initial : {formatAriary(activeSession?.openingFloat ?? 0)}
            </p>
          </div>

          <div className="tb-dash-card p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Panier comptoir</p>
            <p className="mt-1.5 font-display text-xl font-bold tabular-nums text-[#3B6AF7] dark:text-blue-400">
              {formatAriary(cartTotal)}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
              {cart.reduce((s, l) => s + l.quantity, 0)} article(s) scanné(s)
            </p>
          </div>
        </div>

        {notice && (
          <div
            className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
              notice.type === 'ok'
                ? 'border-[#22C55E]/40 bg-emerald-50 text-[#16A34A] dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-[#EF4444]/40 bg-red-50 text-[#DC2626] dark:bg-red-950/50 dark:text-red-300'
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Product Search & Catalog */}
          <div className="space-y-4 lg:col-span-7">
            <div className="relative">
              <Search className="pointer-events-none absolute top-3.5 left-4 h-4 w-4 text-[#3B6AF7]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Scanner code-barres, SKU, référence ou nom produit..."
                className="w-full rounded-2xl border border-[#E8EDF5] bg-white py-3 pr-4 pl-11 text-sm text-[#0A2540] shadow-[0_4px_16px_rgba(15,23,42,0.04)] focus:border-[#3B6AF7] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {catalogItems.map(({ product, variants }) =>
                variants.map((variant) => {
                  const avail = getVariantAvailableStock(variant, product, stockByVariant);
                  const isDigital = product.type === 'digital' || product.type === 'service';
                  const outOfStock = !isDigital && avail <= 0;
                  const lowStock = !isDigital && avail > 0 && avail <= 3;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={!activeSession || outOfStock}
                      onClick={() => addVariantToPosCart(product, variant)}
                      className="tb-dash-card tb-dash-card-hover flex items-center justify-between gap-3 p-4 text-left disabled:opacity-45 disabled:hover:transform-none"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-[#0A2540] dark:text-slate-100">{product.name}</p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {variant.name} · <span className="font-mono">{variant.sku}</span>
                        </p>
                        <p
                          className={`mt-1.5 text-xs font-semibold tabular-nums ${
                            outOfStock
                              ? 'text-[#DC2626] dark:text-red-400'
                              : lowStock
                                ? 'text-[#EA580C] dark:text-orange-400'
                                : 'text-[#16A34A] dark:text-emerald-400'
                          }`}
                        >
                          {isDigital ? 'Offre numérique active' : outOfStock ? 'Rupture de stock' : `En stock : ${avail}`}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-sm font-bold tabular-nums text-[#3B6AF7] dark:text-blue-400">
                        {formatAriary(variant.price)}
                      </span>
                    </button>
                  );
                }),
              )}
            </div>
          </div>

          {/* Right: Ticket / Cart & Payment */}
          <div className="space-y-5 lg:col-span-5">
            <div className="tb-dash-card p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540] dark:text-slate-100">
                  <Receipt className="h-4 w-4 text-[#3B6AF7]" />
                  Ticket en cours
                </h2>
                <button
                  type="button"
                  onClick={() => setShowQuickCust((v) => !v)}
                  className="tb-dash-outline-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Nouveau client
                </button>
              </div>

              {showQuickCust && (
                <form
                  onSubmit={handleQuickCreateCustomer}
                  className="mb-4 space-y-2 rounded-2xl border border-[#DBEAFE] bg-[#EFF6FF] p-3.5 dark:border-blue-900/60 dark:bg-blue-950/30"
                >
                  <input
                    type="text"
                    required
                    placeholder="Nom client"
                    value={quickCustName}
                    onChange={(e) => setQuickCustName(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0A2540] focus:border-[#3B6AF7] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      placeholder="Téléphone"
                      value={quickCustPhone}
                      onChange={(e) => setQuickCustPhone(e.target.value)}
                      className="flex-1 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0A2540] focus:border-[#3B6AF7] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="tb-dash-pill-active px-4 py-2 text-xs font-semibold"
                    >
                      Créer
                    </button>
                  </div>
                </form>
              )}

              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                aria-label="Client associé au ticket"
                className="mb-4 w-full rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-3 py-2.5 text-xs font-medium text-[#0A2540] focus:border-[#3B6AF7] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">Client Comptoir (Anonyme)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>

              <div className="max-h-64 space-y-2.5 overflow-y-auto border-y border-[#E8EDF5] py-3 dark:border-slate-800">
                {cart.length === 0 ? (
                  <div className="flex flex-col items-center py-6 text-center text-xs text-slate-400">
                    <ShoppingBag className="mb-1.5 h-6 w-6 opacity-50" />
                    <p>{activeSession ? 'Sélectionnez des articles à gauche.' : 'Ouvrez la caisse pour démarrer une vente.'}</p>
                  </div>
                ) : (
                  cart.map((line) => (
                    <div key={line.variant.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#0A2540] dark:text-slate-100">{line.product.name}</p>
                        <p className="text-slate-500 dark:text-slate-400">{line.variant.name}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((l) => (l.variant.id === line.variant.id ? { ...l, quantity: l.quantity - 1 } : l))
                                .filter((l) => l.quantity > 0),
                            )
                          }
                          aria-label="Réduire la quantité"
                          className="rounded-lg border border-[#E2E8F0] p-1 text-[#0A2540] hover:bg-[#EFF6FF] dark:border-slate-700 dark:text-slate-200"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center font-semibold tabular-nums text-[#0A2540] dark:text-slate-100">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((l) => (l.variant.id === line.variant.id ? { ...l, quantity: l.quantity + 1 } : l)),
                            )
                          }
                          aria-label="Augmenter la quantité"
                          className="rounded-lg border border-[#E2E8F0] p-1 text-[#0A2540] hover:bg-[#EFF6FF] dark:border-slate-700 dark:text-slate-200"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((l) => l.variant.id !== line.variant.id))}
                          aria-label="Retirer la ligne"
                          className="ml-1 text-slate-400 hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="w-20 text-right font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
                        {formatAriary(line.variant.price * line.quantity)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  { id: 'cash', label: 'Espèces', icon: Banknote },
                  { id: 'card', label: 'Carte', icon: CreditCard },
                  { id: 'mobile_money', label: 'Mobile Money', icon: Smartphone },
                  { id: 'credit', label: 'Crédit client', icon: Wallet },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id as PaymentMethod)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all duration-180 ${
                        paymentMethod === m.id
                          ? 'border-[#3B6AF7] bg-[#3B6AF7] text-white shadow-sm'
                          : 'border-[#E2E8F0] bg-white text-[#0A2540] hover:bg-[#EFF6FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#FAFBFD] border border-[#E8EDF5] px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                <span className="text-sm font-semibold text-[#0A2540] dark:text-slate-100">Total à encaisser</span>
                <span className="font-display text-xl font-bold tabular-nums text-[#3B6AF7] dark:text-blue-400">
                  {formatAriary(cartTotal)}
                </span>
              </div>

              {!isOnline && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  <span>Hors-ligne — encaissement suspendu.</span>
                </div>
              )}

              <button
                type="button"
                disabled={!activeSession || cart.length === 0 || busy || !isOnline}
                onClick={handleCheckoutSale}
                className="mt-4 w-full rounded-full bg-[#16A34A] px-4 py-3 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(22,163,74,0.28)] transition-all duration-180 hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {!isOnline ? 'Vente bloquée (hors-ligne)' : 'Encaisser la vente'}
              </button>

              {lastPrintableOrder && canPrintOrderInvoice(lastPrintableOrder) && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  <span>
                    Facture prête pour <strong className="font-mono">{lastPrintableOrder.orderNumber}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setInvoiceModalOrder(lastPrintableOrder)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimer facture
                  </button>
                </div>
              )}
            </div>

            {/* Recent POS Tickets with Return/Refund */}
            <div className="tb-dash-card p-5">
              <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-slate-100">Ventes POS récentes</h3>
              {recentOrders.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">Aucune vente enregistrée sur cette session.</p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {recentOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8EDF5] pb-2.5 text-xs last:border-b-0 dark:border-slate-800"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#0A2540] dark:text-slate-100">{ord.orderNumber}</span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">{ord.customerName}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold tabular-nums text-[#16A34A] dark:text-emerald-400">
                          {formatAriary(ord.totalAmount)}
                        </span>
                        {canPrintOrderInvoice(ord) && (
                          <button
                            type="button"
                            onClick={() => setInvoiceModalOrder(ord)}
                            title="Imprimer la facture"
                            className="inline-flex items-center gap-1 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-medium text-[#2563EB] transition-colors hover:bg-[#DBEAFE]"
                          >
                            <Printer className="h-3 w-3" />
                            Facture
                          </button>
                        )}
                        {ord.status !== 'refunded' ? (
                          <button
                            type="button"
                            onClick={() => handleRefundSale(ord.id)}
                            title="Rembourser et réintégrer le stock"
                            className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] px-2.5 py-1 text-[11px] font-medium text-[#0A2540] transition-colors hover:border-[#DC2626] hover:bg-red-50 hover:text-[#DC2626] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-red-950/40"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Avoir
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-[#DC2626] dark:text-red-400">
                            Remboursée
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {staffUser && hasPermission(staffUser, 'payment.verify') && (
              <MobileMoneyReviewsPanel
                stores={snapshot.stores}
                orders={recentOrders}
                compact
                onPaymentChanged={async () => {
                  await Promise.all([loadPosData(), onRefreshSnapshot()]);
                }}
                onNotify={setNotice}
              />
            )}
          </div>
        </div>
      </div>

      {invoiceModalOrder && (
        <PrintableInvoiceModal
          order={invoiceModalOrder}
          onClose={() => setInvoiceModalOrder(null)}
        />
      )}
    </div>
  );
};
