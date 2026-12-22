import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Box,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Folder,
  Home,
  LayoutGrid,
  Trash2,
  Upload,
  Edit as EditIcon,
  Eye,
  FolderTree,
  Layers,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Ruler,
  Scale,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Store as StoreIcon,
  Tag,
  TrendingUp,
  Users,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  canPrintOrderInvoice,
  categorySupportsSizes,
  formatAriary,
  getEffectiveCategoryAttributes,
  hasPermission,
  slugify,
  validateCategoryDeletion,
} from '../../../shared/rules.ts';
import type {
  AuditLog,
  CatalogSnapshot,
  Category,
  CategoryStatus,
  Customer,
  Order,
  OrderStatus,
  ReturnRequest,
  ShipmentStatus,
  PosSession,
  Product,
  ProductVariant,
  Brand,
  PromoCampaign,
  PublicStaffUser,
  SearchAnalyticsSummary,
  StaffRole,
  StockMovement,
  StockRecord,
  Store,
  SubscriptionRecord,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../../../shared/types.ts';
import { getSubscriptionPlanCatalog } from '../../../shared/types.ts';
import { getOrderSla } from '../../../shared/order-operations.ts';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import { DashCapsuleBarChartCard, DashLineChartCard, DashTrendAreaCard } from './DashboardWidgets.tsx';
import { PromoCalendar } from './PromoCalendar.tsx';
import { StaffLoginGate } from './StaffLoginGate.tsx';
import { ProductWizard } from './ProductWizard.tsx';
import { AttributesSection } from './AttributesSection.tsx';
import { UnitsSection } from './UnitsSection.tsx';
import { RangesSection } from './RangesSection.tsx';
import { CatalogSettingsSection } from './CatalogSettingsSection.tsx';
import { ImportExportSection } from './ImportExportSection.tsx';
import { SalesChannelsSection } from './SalesChannelsSection.tsx';
import { getStoredStaffToken } from '../lib/api.ts';
import { BackOfficeDashboard } from './BackOfficeDashboard.tsx';
import { SalesAnalyticsDashboard } from './SalesAnalyticsDashboard.tsx';
import { ContextSwitcher } from './ContextSwitcher.tsx';
import { MessengerView } from './MessengerView.tsx';
import { RolesPermissionsView } from './RolesPermissionsView.tsx';
import { BoutiquesView } from './BoutiquesView.tsx';
import { ConformiteView } from './ConformiteView.tsx';
import { LifecycleView } from './LifecycleView.tsx';
import { MonAbonnementView } from './MonAbonnementView.tsx';
import { FacturationView } from './FacturationView.tsx';
import { PersonnelView } from './PersonnelView.tsx';
import { MediaView } from './MediaView.tsx';
import { MaBoutiqueView } from './MaBoutiqueView.tsx';
import { SettingsView } from './SettingsView.tsx';
import { ProfileView } from './ProfileView.tsx';
import { MobileMoneyReviewsPanel } from './MobileMoneyReviewsPanel.tsx';
import { PrintableInvoiceModal } from './PrintableInvoiceModal.tsx';
import './dashboard-design.css';

interface BackOfficeViewProps {
  snapshot: CatalogSnapshot;
  staffUser: PublicStaffUser | null;
  initialSection?: string;
  onAuthenticated: (user: PublicStaffUser) => void;
  onLogout: (warning?: string) => void;
  onExitToStorefront?: () => void;
  onRefreshSnapshot: () => Promise<void>;
}

type ModuleId =
  | 'dashboard'
  | 'analytics'
  | 'catalogue'
  | 'categories'
  | 'attributes'
  | 'units'
  | 'ranges'
  | 'factures'
  | 'paiements'
  | 'avoirs'
  | 'settings'
  | 'import_export'
  | 'sales_channels'
  | 'products'
  | 'stock'
  | 'orders'
  | 'promotions'
  | 'customers'
  | 'pos_reports'
  | 'users'
  | 'stores'
  | 'subscriptions'
  | 'messenger'
  | 'rbac'
  | 'lifecycle'
  | 'abonnement'
  | 'maboutique'
  | 'facturation'
  | 'personnel'
  | 'medias'
  | 'conformite'
  | 'parametres'
  | 'audit'
  | 'profile';

export const BackOfficeView: React.FC<BackOfficeViewProps> = ({
  snapshot,
  staffUser,
  initialSection,
  onAuthenticated,
  onLogout,
  onExitToStorefront,
  onRefreshSnapshot,
}) => {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moduleSearch, setModuleSearch] = useState('');
  const [showAllModules, setShowAllModules] = useState(false);
  const [messengerDrawerOpen, setMessengerDrawerOpen] = useState(false);
  const [unreadMessenger, setUnreadMessenger] = useState(0);

  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [stock, setStock] = useState<StockRecord[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [duplicates, setDuplicates] = useState<{ primary: Customer; duplicate: Customer; reason: string }[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [users, setUsers] = useState<PublicStaffUser[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [posSessions, setPosSessions] = useState<PosSession[]>([]);
  const [promotions, setPromotions] = useState<PromoCampaign[]>([]);
  const [loading, setLoading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [subscriptionExpired, setSubscriptionExpired] = useState(false);
  const loadVersion = useRef(0);
  const staffScopeKey = staffUser
    ? `${staffUser.id}:${staffUser.role}:${staffUser.storeIds.slice().sort().join(',')}`
    : null;

  useEffect(() => {
    loadVersion.current += 1;
    setCategories([]);
    setBrands([]);
    setProducts([]);
    setVariants([]);
    setStock([]);
    setMovements([]);
    setCustomers([]);
    setDuplicates([]);
    setOrders([]);
    setReturnRequests([]);
    setUsers([]);
    setStores([]);
    setSubscriptions([]);
    setAuditLogs([]);
    setPosSessions([]);
    setPromotions([]);
    setBannerMsg(null);
    setLoading(false);
  }, [staffScopeKey]);

  const loadBackOfficeData = useCallback(async () => {
    if (!staffUser) return;
    const requestVersion = ++loadVersion.current;
    setLoading(true);
    try {
      const tasks: Array<{ label: string; promise: Promise<void> }> = [];
      const addTask = <T,>(label: string, request: Promise<T>, apply: (response: T) => void) => {
        tasks.push({
          label,
          promise: request.then((response) => {
            if (loadVersion.current === requestVersion) apply(response);
          }),
        });
      };

      if (hasPermission(staffUser, 'catalog.view')) {
        addTask('catégories', apiRequest<{ categories: Category[] }>('/categories'), (r) => setCategories(r.categories));
        addTask('marques', apiRequest<{ brands: Brand[] }>('/brands'), (r) => setBrands(r.brands));
        if (staffUser.role !== 'SUPERADMIN') {
          addTask('produits', apiRequest<{ products: Product[]; variants: ProductVariant[] }>('/products'), (r) => {
            setProducts(r.products);
            setVariants(r.variants);
          });
        }
      }

      if (hasPermission(staffUser, 'stock.view')) {
        addTask('stocks', apiRequest<{ stock: StockRecord[]; movements: StockMovement[] }>('/stock'), (r) => {
          setStock(r.stock);
          setMovements(r.movements);
        });
      }

      if (hasPermission(staffUser, 'customers.view')) {
        addTask('clients', apiRequest<{ customers: Customer[] }>('/customers'), (r) => setCustomers(r.customers));
        addTask(
          'doublons clients',
          apiRequest<{ duplicates: { primary: Customer; duplicate: Customer; reason: string }[] }>('/customers/duplicates'),
          (r) => setDuplicates(r.duplicates),
        );
      }

      if (hasPermission(staffUser, 'orders.view')) {
        addTask('commandes', apiRequest<{ orders: Order[]; returnRequests: ReturnRequest[] }>('/orders'), (r) => {
          setOrders(r.orders);
          setReturnRequests(r.returnRequests);
        });
      }

      if (hasPermission(staffUser, 'pos.sell')) {
        addTask('sessions de caisse', apiRequest<{ sessions: PosSession[] }>('/pos/sessions'), (r) => setPosSessions(r.sessions));
      }

      if (staffUser.role === 'ADMIN' && hasPermission(staffUser, 'users.manage')) {
        addTask('utilisateurs', apiRequest<{ users: PublicStaffUser[] }>('/users'), (r) => setUsers(r.users));
      }

      if (hasPermission(staffUser, 'stores.manage')) {
        addTask('boutiques', apiRequest<{ stores: Store[] }>('/stores'), (r) => setStores(r.stores));
      }

      if (hasPermission(staffUser, 'subscriptions.manage')) {
        addTask(
          'abonnements',
          apiRequest<{ subscriptions: SubscriptionRecord[] }>('/subscriptions'),
          (r) => setSubscriptions(r.subscriptions),
        );
      }

      if (staffUser.role === 'SUPERADMIN') {
        setSubscription(null);
        setSubscriptionExpired(false);
      } else {
        addTask(
          'mon abonnement',
          apiRequest<{ subscription: SubscriptionRecord | null }>('/subscriptions/me'),
          (r) => {
            setSubscription(r.subscription ?? null);
            const sub = r.subscription;
            const now = new Date();
            const expired = sub
              ? sub.status === 'past_due' || sub.status === 'suspended' || new Date(sub.renewalDate) < now
              : false;
            setSubscriptionExpired(expired);
          },
        );
      }

      if (hasPermission(staffUser, 'reports.view')) {
        addTask('journal d’audit', apiRequest<{ logs: AuditLog[] }>('/audit'), (r) => setAuditLogs(r.logs));
        addTask('promotions', apiRequest<{ promotions: PromoCampaign[] }>('/promotions'), (r) => setPromotions(r.promotions));
      }

      const results = await Promise.allSettled(tasks.map((task) => task.promise));
      if (loadVersion.current !== requestVersion) return;
      const failed = results.flatMap((result, index) =>
        result.status === 'rejected' ? [tasks[index].label] : [],
      );
      setBannerMsg(failed.length > 0
        ? { type: 'err', text: `Chargement incomplet : ${failed.join(', ')}. Les données affichées peuvent être incomplètes ; actualisez pour réessayer.` }
        : null);
    } finally {
      if (loadVersion.current === requestVersion) setLoading(false);
    }
  }, [staffUser]);

  useEffect(() => {
    void loadBackOfficeData();
  }, [loadBackOfficeData]);

  useEffect(() => {
    if (staffUser?.role !== 'SUPERADMIN' && subscriptionExpired && activeModule !== 'messenger') {
      setActiveModule('messenger');
    }
  }, [subscriptionExpired, activeModule, staffUser]);

  // Poll unread Messenger count so topbar and sidebar badges stay live
  useEffect(() => {
    if (!staffUser) return;
    let cancelled = false;
    const refreshUnread = () => {
      void apiRequest<{ unread?: number }>('/messaging/messenger/notifications')
        .then((res) => {
          if (!cancelled && typeof res.unread === 'number') setUnreadMessenger(res.unread);
        })
        .catch(() => undefined);
    };
    refreshUnread();
    const timer = window.setInterval(refreshUnread, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [staffUser]);

  const navItems = useMemo(() => {
    if (!staffUser) return [];
    if (subscriptionExpired) {
      return [{ id: 'messenger', label: 'Messagerie', icon: MessageSquare }];
    }
    const items: { id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }>; isSuperadmin?: boolean; children?: { id: string; label: string; icon: React.ComponentType<{ className?: string }> }[] }[] = [
      { id: 'dashboard', label: 'Tableau de bord', icon: BarChart3 },
    ];
    if (hasPermission(staffUser, 'reports.view')) {
      items.push({ id: 'analytics', label: 'Analytique', icon: TrendingUp });
    }
    // Always expose Messagerie near the top so ADMIN, SUPERADMIN and staff can discuss anytime
    items.push({ id: 'messenger', label: 'Messagerie', icon: MessageSquare });

    // ---- Groupe Catalogue & Produit (ADMIN / MANAGER / STOCK_KEEPER) ----
    if (staffUser.role !== 'SUPERADMIN' && hasPermission(staffUser, 'catalog.view')) {
      items.push({
        id: 'catalogue',
        label: 'Catalogue & produits',
        icon: Layers,
        children: [
          { id: 'catalogue', label: "Vue d'ensemble", icon: LayoutGrid },
          { id: 'products', label: 'Produits & variantes', icon: Box },
          { id: 'categories', label: 'Catégories', icon: Folder },
          { id: 'attributes', label: 'Attributs', icon: Tag },
          { id: 'units', label: 'Unités', icon: Scale },
          { id: 'ranges', label: 'Gammes', icon: Layers },
        ],
      });
    }

    // ---- Groupe Facturation SaaS (ADMIN / SUPERADMIN) ----
    if (staffUser.role === 'ADMIN' && staffUser.storeIds.length > 0) {
      items.push({
        id: 'facturation',
        label: 'Facturation SaaS',
        icon: Receipt,
        children: [
          { id: 'factures', label: 'Factures', icon: FileText },
          { id: 'paiements', label: 'Paiements', icon: CreditCard },
          { id: 'avoirs', label: 'Avoirs', icon: Trash2 },
        ],
      });
      items.push({ id: 'abonnement', label: 'Mon abonnement', icon: CreditCard });
    }
    if (staffUser.role === 'SUPERADMIN') {
      items.push({ id: 'facturation', label: 'Facturation SaaS', icon: Receipt });
    }

    // ---- Groupe Stock / Ventes / Clients / Équipe ----
    if (staffUser.role !== 'SUPERADMIN' && hasPermission(staffUser, 'stock.view')) {
      items.push({ id: 'stock', label: 'Stocks & Mouvements', icon: Boxes });
    }
    if (hasPermission(staffUser, 'orders.view')) {
      items.push({ id: 'orders', label: 'Commandes & Paiements', icon: ShoppingCart });
    }
    if (hasPermission(staffUser, 'reports.view')) {
      items.push({ id: 'promotions', label: 'Promotions', icon: CalendarDays });
    }
    if (hasPermission(staffUser, 'customers.view')) {
      items.push({ id: 'customers', label: 'CRM Clients', icon: Users });
    }
    if (hasPermission(staffUser, 'pos.sell') || hasPermission(staffUser, 'reports.view')) {
      items.push({ id: 'pos_reports', label: 'Caisse & Rapports', icon: CreditCard });
    }
    if (hasPermission(staffUser, 'media.manage')) {
      items.push({ id: 'medias', label: 'Médias', icon: UploadCloud });
    }
    if (staffUser.role === 'ADMIN' && hasPermission(staffUser, 'users.manage')) {
      items.push({ id: 'users', label: 'Utilisateurs & Rôles', icon: Shield });
      items.push({ id: 'personnel', label: 'Personnel', icon: Users });
      items.push({ id: 'rbac', label: 'Rôles & Permissions', icon: Shield });
    }
    // Strictly hidden for store ADMIN / MANAGER / CASHIER — visible ONLY to SUPERADMIN
    if (staffUser.role === 'SUPERADMIN' && hasPermission(staffUser, 'stores.manage')) {
      items.push({ id: 'stores', label: 'Boutiques (Superadmin)', icon: StoreIcon, isSuperadmin: true });
      items.push({ id: 'lifecycle', label: 'Cycle de vie', icon: Activity, isSuperadmin: true });
    }
    if (staffUser.role === 'SUPERADMIN' && hasPermission(staffUser, 'subscriptions.manage')) {
      items.push({ id: 'subscriptions', label: 'Abonnements (Superadmin)', icon: Layers, isSuperadmin: true });
    }
    if (hasPermission(staffUser, 'reports.view')) {
      items.push({ id: 'audit', label: 'Audit & Système', icon: Archive });
    }
    if (hasPermission(staffUser, 'exploitant.read')) {
      items.push({ id: 'conformite', label: 'Conformité', icon: Shield });
    }
    // ---- Groupe Profil ----
    if (staffUser.role === 'ADMIN' && staffUser.storeIds.length > 0) {
      items.push({ id: 'maboutique', label: 'Ma boutique', icon: StoreIcon });
      items.push({ id: 'parametres', label: 'Paramètres', icon: Settings });
    }
    return items;
  }, [staffUser, subscriptionExpired]);

  const visibleNavItems = useMemo(() => {
    const query = moduleSearch.trim().toLocaleLowerCase();
    return query ? navItems.filter((item) => item.label.toLocaleLowerCase().includes(query)) : navItems;
  }, [moduleSearch, navItems]);

  const GROUP_OF: Record<string, string> = {
    dashboard: 'Pilotage', analytics: 'Pilotage',
    catalogue: 'Catalogue & Produit', categories: 'Catalogue & Produit', attributes: 'Catalogue & Produit', units: 'Catalogue & Produit', ranges: 'Catalogue & Produit', products: 'Catalogue & Produit', import_export: 'Catalogue & Produit', sales_channels: 'Catalogue & Produit', medias: 'Catalogue & Produit',
    facturation: 'Facturation SaaS', factures: 'Facturation SaaS', paiements: 'Facturation SaaS', avoirs: 'Facturation SaaS', abonnement: 'Facturation SaaS', subscriptions: 'Facturation SaaS',
    messenger: 'Profil', maboutique: 'Profil', parametres: 'Profil',
    stock: 'Ventes & Stock', orders: 'Ventes & Stock', promotions: 'Ventes & Stock', pos_reports: 'Ventes & Stock',
    customers: 'Clients', audit: 'Clients',
    users: 'Équipe', personnel: 'Équipe', rbac: 'Équipe', conformite: 'Équipe', lifecycle: 'Équipe', stores: 'Équipe',
  };

  type NavItem = {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    isSuperadmin?: boolean;
    children?: NavItem[];
  };

  const renderNavItems = (items: NavItem[]) => {
    const groups = new Map<string, NavItem[]>();
    for (const it of items) { const g = GROUP_OF[it.id] ?? 'Autres'; const arr = groups.get(g) ?? []; arr.push(it); groups.set(g, arr); }
    return Array.from(groups.entries()).map(([group, arr]) => {
      const activeClass = 'bg-[#0A2540] text-white';
      const inactiveClass = 'bg-slate-100 text-slate-600 hover:bg-slate-200';
      const darkActive = 'dark:bg-slate-800 dark:text-white';
      const darkInactive = 'dark:bg-slate-800 dark:text-slate-300';
      return (
        <div key={group} className="w-full space-y-1.5">
          <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{group}</p>
          <div className="flex flex-wrap flex-col gap-1">
            {arr.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id || (item.children && item.children.some((c) => activeModule === c.id));
              const btnClass = `w-full inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-semibold transition-colors ${isActive ? activeClass + ' ' + darkActive : inactiveClass + ' ' + darkInactive}`;
              return (
                <div key={item.id}>
                  <button type="button" onClick={() => setActiveModule(item.id as ModuleId)} className={btnClass}>
                    <Icon className="h-3.5 w-3.5" />{item.label}
                    {item.children && <ChevronRight className="ml-auto h-3 w-3" />}
                  </button>
                  {item.children && activeModule === item.id && (
                    <div className="ml-3 flex flex-col gap-0.5 border-l border-slate-200 pl-2 dark:border-slate-700">
                      {item.children.map((child) => {
                        const CIcon = child.icon;
                        const childActive = activeModule === child.id;
                        const childClass = `inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors ${childActive ? 'bg-[#0A2540]/20 text-[#0A2540]' : 'text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800'}`;
                        return (
                          <button key={child.id} type="button" onClick={() => setActiveModule(child.id as ModuleId)} className={childClass}>
                            <CIcon className="h-3 w-3" /> {child.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    });
  };

  useEffect(() => {
    if (!staffUser) return;
    if (initialSection) {
      setActiveModule(
        navItems.some((item) => item.id === initialSection)
          ? initialSection as ModuleId
          : 'dashboard',
      );
      return;
    }
    setActiveModule((current) => navItems.some((item) => item.id === current) ? current : 'dashboard');
  }, [initialSection, navItems, staffUser]);

  if (!staffUser) {
    return (
      <StaffLoginGate
        title="Back-Office TechBoutique"
        subtitle="Accès sécurisé par rôle et permissions explicites."
        onAuthenticated={onAuthenticated}
      />
    );
  }

  async function handleLogout() {
    let warning: string | undefined;
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (error) {
      warning = error instanceof Error ? error.message : 'La révocation de la session a échoué.';
    } finally {
      setAuthToken(null);
      onLogout(warning);
    }
  }

  const isSuperadmin = staffUser.role === 'SUPERADMIN';
  const isEmployeeRole = staffUser.role === 'CASHIER' || staffUser.role === 'MANAGER';
  const staffInitials = staffUser.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const activeStoreNames = snapshot.stores
    .filter((store) => staffUser.storeIds.includes(store.id))
    .map((store) => store.name);
  const activeStoreLabel = isSuperadmin
    ? 'Toutes les boutiques'
    : activeStoreNames.length === 1
      ? activeStoreNames[0]
      : activeStoreNames.length > 1
        ? `${activeStoreNames.length} boutiques`
        : 'TechBoutique';
  const typedNavItems = navItems as NavItem[];
  const activeModuleMeta = (() => {
    for (const item of typedNavItems) {
      if (item.id === activeModule) return item;
      const child = item.children?.find((c) => c.id === activeModule);
      if (child) return child;
    }
    return typedNavItems[0];
  })();
  const pageTitle = activeModule === 'profile' ? 'Mon profil' : (activeModuleMeta?.label ?? 'Tableau de bord');

  const sidebarItems = (
    showAllModules || moduleSearch.trim().length > 0
      ? visibleNavItems
      : visibleNavItems.slice(0, 10)
  ) as NavItem[];

  const renderSidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col bg-[#0B162C] text-slate-200">
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-4">
        <button
          type="button"
          onClick={() => {
            setActiveModule('dashboard');
            onNavigate?.();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_6px_16px_rgba(37,99,235,0.35)]">
            <StoreIcon className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-sm font-bold tracking-tight text-white">
              {!isSuperadmin && activeStoreNames.length === 1 ? activeStoreNames[0].split(' ')[0] : 'TechBoutique'}
            </span>
            <span className="block truncate text-[11px] text-slate-400">
              {isSuperadmin ? 'Superadmin' : 'Administration'}
            </span>
          </span>
        </button>
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Fermer le menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Store scope summary */}
      <div className="px-4 pb-3">
        <button
          type="button"
          onClick={() => {
            const target = isSuperadmin
              ? navItems.find((i) => i.id === 'stores')
              : navItems.find((i) => i.id === 'maboutique');
            if (target) setActiveModule(target.id as ModuleId);
            onNavigate?.();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.08]"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-blue-300">
            <StoreIcon className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-medium text-slate-400">Boutique</span>
            <span className="block truncate text-xs font-semibold text-white">{activeStoreLabel}</span>
          </span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>
      </div>

      {/* Module search */}
      <div className="px-4 pb-3">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={moduleSearch}
            onChange={(event) => setModuleSearch(event.target.value)}
            placeholder="Rechercher un module"
            aria-label="Rechercher un module du back-office"
            className="w-full rounded-xl border border-white/10 bg-[#13223D] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
          />
        </label>
      </div>

      {/* Vertical nav list */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-1" aria-label="Navigation du back-office">
        {sidebarItems.map((item) => {
          const Icon = item.icon;
          const hasChildren = Boolean(item.children && item.children.length > 0);
          const isChildActive = Boolean(item.children?.some((child) => activeModule === child.id));
          const isActive = activeModule === item.id || isChildActive;
          return (
            <div
              key={item.id}
              className={hasChildren && isActive ? 'rounded-xl bg-[#112242] p-1 space-y-1' : 'space-y-0.5'}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveModule(item.id as ModuleId);
                  if (!hasChildren) onNavigate?.();
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-colors duration-150 ${
                  hasChildren && isActive
                    ? 'bg-[#1B335E] text-white'
                    : isActive
                      ? 'bg-[#2563EB] text-white shadow-[0_6px_18px_rgba(37,99,235,0.35)]'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.id === 'messenger' && unreadMessenger > 0 && (
                  <span className="rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                    {unreadMessenger > 99 ? '99+' : unreadMessenger}
                  </span>
                )}
                {hasChildren && (
                  isActive
                    ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                    : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
              </button>
              {hasChildren && isActive && (
                <div className="space-y-0.5 px-1 pb-1">
                  {item.children!.map((child) => {
                    const CIcon = child.icon;
                    const childActive = activeModule === child.id;
                    return (
                      <button
                        key={`${item.id}-${child.id}`}
                        type="button"
                        onClick={() => {
                          setActiveModule(child.id as ModuleId);
                          onNavigate?.();
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12.5px] font-medium transition-colors ${
                          childActive
                            ? 'bg-[#2563EB] text-white shadow-[0_4px_14px_rgba(37,99,235,0.35)]'
                            : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <CIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{child.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {visibleNavItems.length === 0 && (
          <p className="px-3 py-4 text-xs text-slate-400">Aucun module trouvé.</p>
        )}

        {visibleNavItems.length > 10 && moduleSearch.trim().length === 0 && (
          <button
            type="button"
            onClick={() => setShowAllModules((v) => !v)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-200"
          >
            {showAllModules ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
            <span>{showAllModules ? 'Voir moins' : 'Voir plus'}</span>
          </button>
        )}
      </nav>

      {/* Footer actions */}
      <div className="border-t border-white/10 p-3 space-y-1">
        {onExitToStorefront && (
          <button
            type="button"
            onClick={() => {
              onExitToStorefront();
              onNavigate?.();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            <span>Voir la boutique</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-red-500/15 hover:text-red-300"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span>Déconnexion</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F2F5FC] dark:bg-[#071021]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen border-r border-slate-800/80 z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Fermer le menu"
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[272px] max-w-[85vw] flex-col shadow-2xl">
            {renderSidebarContent(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Slide-over instant Messenger drawer */}
      {messengerDrawerOpen && activeModule !== 'messenger' && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Fermer la messagerie"
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
            onClick={() => setMessengerDrawerOpen(false)}
          />
          <div className="relative z-10 flex h-full w-full max-w-[440px] flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <MessengerView
              staffUser={staffUser}
              stores={stores.length > 0 ? stores : snapshot.stores}
              compact
              onUnreadChange={setUnreadMessenger}
              onClose={() => setMessengerDrawerOpen(false)}
              onExpand={() => {
                setMessengerDrawerOpen(false);
                setActiveModule('messenger');
              }}
            />
          </div>
        </div>
      )}

      {/* Main app shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E4E9F4] bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-[#0B162C]/90">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E4E9F4] bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate font-display text-lg font-bold tracking-tight text-[#0B162C] sm:text-xl dark:text-white">
              {pageTitle}
            </h1>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMessengerDrawerOpen(true)}
              aria-label="Ouvrir la messagerie instantanée"
              title="Messagerie instantanée"
              className="relative flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E9F4] bg-white px-2.5 sm:px-3 text-xs font-semibold text-[#0A2540] transition-colors hover:border-[#2B4EA2]/40 hover:bg-[#EEF3FC] hover:text-[#2B4EA2] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500"
            >
              <MessageSquare className="h-4 w-4" />
              <span className="hidden sm:inline">Messagerie</span>
              {unreadMessenger > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadMessenger > 99 ? '99+' : unreadMessenger}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void loadBackOfficeData()}
              aria-label="Actualiser les données"
              disabled={loading}
              title={loading ? 'Actualisation en cours' : 'Actualiser les données'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E4E9F4] bg-white text-slate-600 transition-colors hover:border-[#BFDBFE] hover:text-[#2563EB] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-500"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-[#2563EB]' : ''}`} />
            </button>
            <ContextSwitcher staffUser={staffUser} />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Déconnexion"
              title="Déconnexion"
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-[#E4E9F4] bg-white text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            >
              <LogOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('profile')}
              title={staffUser.name}
              aria-label="Ouvrir mon profil"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold transition-transform hover:scale-105 ${
                isSuperadmin
                  ? 'bg-[#6D28D9] text-white shadow-[0_4px_12px_rgba(109,40,217,0.3)]'
                  : 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.3)]'
              }`}
            >
              {staffInitials || 'BO'}
            </button>
          </div>
        </header>

        {/* Bandeau d'avertissement abonnement expiré */}
        {subscriptionExpired && (
          <div className="mx-4 mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:mx-6 lg:mx-8 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200 shadow-sm">
            <div className="flex items-start gap-2">
              <span className="shrink-0 mt-0.5">⚠️</span>
              <div>
                <p className="font-semibold">Abonnement expiré ou suspendu.</p>
                <p className="text-xs mt-1 text-red-700 dark:text-red-400">
                  Toutes les fonctionnalités sont bloquées sauf la messagerie. Votre boutique est masquée aux clients.
                  Renouvelez votre abonnement dans « Mon abonnement » ou contactez le superadmin via la messagerie pour réactiver votre boutique.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Main content */}
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8 pb-20">
          <div className="mx-auto max-w-[1400px] w-full space-y-5">
            {activeModule === 'dashboard' && (
              <section className="relative overflow-hidden rounded-2xl border border-[#E4E9F4] bg-white px-5 py-4 sm:px-6 sm:py-5 shadow-[0_6px_24px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-[#0F1A2E]">
                {/* Soft decorative lavender accent */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-16 h-48 w-80 rounded-full bg-gradient-to-br from-[#EEF2FF] via-[#E0E7FF]/70 to-transparent opacity-80 blur-2xl dark:from-indigo-900/30 dark:via-blue-900/20"
                />
                <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300">
                      <StoreIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-bold tracking-tight text-[#0B162C] sm:text-xl lg:text-2xl dark:text-white truncate">
                        Bonjour, {staffUser.name} !
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                        {isSuperadmin
                          ? 'Supervision multi-boutiques, abonnements et audit système.'
                          : isEmployeeRole
                            ? 'Suivi quotidien des opérations, ventes et préparation des commandes.'
                            : 'Bienvenue sur votre espace d\'administration.'}
                      </p>
                    </div>
                  </div>
                  {navItems.some((item) => item.id === 'stores') ? (
                    <button
                      type="button"
                      onClick={() => setActiveModule('stores')}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#1D4ED8]"
                    >
                      <StoreIcon className="h-4 w-4" />
                      <span>Gérer les boutiques</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : navItems.some((item) => item.id === 'orders') ? (
                    <button
                      type="button"
                      onClick={() => setActiveModule('orders')}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#1D4ED8]"
                    >
                      <ShoppingCart className="h-4 w-4" />
                      <span>Voir les commandes</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : navItems.some((item) => item.id === 'products') ? (
                    <button
                      type="button"
                      onClick={() => setActiveModule('products')}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#1D4ED8]"
                    >
                      <Package className="h-4 w-4" />
                      <span>Voir le catalogue</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : navItems.some((item) => item.id === 'stock') ? (
                    <button
                      type="button"
                      onClick={() => setActiveModule('stock')}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#1D4ED8]"
                    >
                      <Boxes className="h-4 w-4" />
                      <span>Voir le stock</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </section>
            )}

            {bannerMsg && (
              <div
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-medium ${
                  bannerMsg.type === 'ok'
                    ? 'border-[#22C55E]/40 bg-emerald-50 text-[#16A34A] dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-[#EF4444]/40 bg-red-50 text-[#DC2626] dark:bg-red-950/50 dark:text-red-300'
                }`}
              >
                <span>{bannerMsg.text}</span>
                <button type="button" onClick={() => setBannerMsg(null)} aria-label="Fermer le message">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {loading && (
              <div className="rounded-2xl border border-[#C4B5FD] bg-[#FAF5FF] px-4 py-2.5 text-xs font-medium text-[#4C1D95] dark:border-violet-900/50 dark:bg-violet-900/50 dark:text-violet-300">
                Synchronisation des données back-office...
              </div>
            )}

            {activeModule === 'profile' && (
              <ProfileView staffUser={staffUser} onLogout={onLogout} />
            )}

            {activeModule === 'dashboard' && (
              <BackOfficeDashboard
                staffUser={staffUser}
                snapshot={snapshot}
                products={products}
                stock={stock}
                orders={orders}
                customers={customers}
                stores={stores}
                subscriptions={subscriptions}
                auditLogs={auditLogs}
                onSelectModule={(module) => {
                  const availableModule = navItems.find((item) => item.id === module);
                  if (availableModule) {
                    setActiveModule(availableModule.id as ModuleId);
                    return;
                  }
                  setBannerMsg({ type: 'err', text: 'Ce module n’est pas disponible pour votre rôle.' });
                }}
              />
            )}

            {activeModule === 'analytics' && hasPermission(staffUser, 'reports.view') && (
              <SalesAnalyticsDashboard />
            )}

            {activeModule === 'catalogue' && (
              <CatalogueOverviewSection
                snapshot={snapshot}
                products={products}
                categories={categories}
                stock={stock}
                onSelectModule={(module) => setActiveModule(module as ModuleId)}
              />
            )}

            {activeModule === 'messenger' && (
              <MessengerView
                staffUser={staffUser}
                stores={stores.length > 0 ? stores : snapshot.stores}
                onUnreadChange={setUnreadMessenger}
              />
            )}

            {activeModule === 'rbac' && staffUser.role === 'ADMIN' && (
              <RolesPermissionsView staffUser={staffUser} />
            )}

            {activeModule === 'stores' && staffUser.role !== 'SUPERADMIN' && (
              <BoutiquesView staffUser={staffUser} />
            )}

            {activeModule === 'medias' && (
              <MediaView staffUser={staffUser} />
            )}

            {activeModule === 'personnel' && staffUser.role === 'ADMIN' && (
              <PersonnelView staffUser={staffUser} />
            )}

            {activeModule === 'facturation' && (
              <FacturationView staffUser={staffUser} />
            )}

            {activeModule === 'abonnement' && (
              <MonAbonnementView staffUser={staffUser} />
            )}

            {activeModule === 'lifecycle' && (
              <LifecycleView staffUser={staffUser} />
            )}

            {activeModule === 'conformite' && (
              <ConformiteView staffUser={staffUser} />
            )}

            {activeModule === 'categories' && (
              <CategoriesSection
                categories={categories}
                products={products.length ? products : snapshot.products}
                canManage={hasPermission(staffUser, 'categories.manage')}
                hideSizeOption={staffUser.role === 'ADMIN' && staffUser.storeIds.some((storeId) => snapshot.stores.some((store) => store.id === storeId && store.slug === 'techzone-it-solution'))}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'attributes' && (
              <AttributesSection
                staffUser={staffUser}
                categories={categories}
                products={products.length ? products : snapshot.products}
                canManage={hasPermission(staffUser, 'attribute.create')}
                canEdit={hasPermission(staffUser, 'attribute.update')}
                canDelete={hasPermission(staffUser, 'attribute.delete')}
                canManageValues={hasPermission(staffUser, 'attribute.manage_values')}
                canToggleStatus={
                  hasPermission(staffUser, 'attribute.activate') ||
                  hasPermission(staffUser, 'attribute.deactivate')
                }
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'units' && (
              <UnitsSection
                staffUser={staffUser}
                canManage={hasPermission(staffUser, 'attribute.manage_units')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'ranges' && (
              <RangesSection
                staffUser={staffUser}
                brands={brands}
                products={products.length ? products : snapshot.products}
                categories={categories}
                canManage={hasPermission(staffUser, 'catalog.range.create')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'settings' && (
              <CatalogSettingsSection
                staffUser={staffUser}
                canManage={hasPermission(staffUser, 'catalog.settings.update')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'import_export' && (
              <ImportExportSection
                staffUser={staffUser}
                canManage={hasPermission(staffUser, 'catalog.import.create')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'sales_channels' && (
              <SalesChannelsSection
                staffUser={staffUser}
                canManage={hasPermission(staffUser, 'sales_channel.create')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'products' && (
              <ProductsSection
                staffUser={staffUser}
                stores={snapshot.stores}
                categories={categories.length ? categories : snapshot.categories}
                products={products}
                variants={variants}
                canEdit={hasPermission(staffUser, 'catalog.edit')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'stock' && (
              <StockSection
                stock={stock}
                movements={movements}
                products={products.length ? products : snapshot.products}
                variants={variants.length ? variants : snapshot.variants}
                stores={snapshot.stores}
                canEdit={hasPermission(staffUser, 'stock.edit')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'orders' && (
              <OrdersSection
                orders={orders}
                returnRequests={returnRequests}
                stores={snapshot.stores}
                canManage={hasPermission(staffUser, 'orders.manage')}
                canVerifyPayment={hasPermission(staffUser, 'payment.verify')}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'promotions' && hasPermission(staffUser, 'reports.view') && (
              <PromoCalendar
                promotions={promotions}
                stores={stores.length ? stores : snapshot.stores}
                staffUser={staffUser}
                canManage={hasPermission(staffUser, 'settings.edit')}
                onReload={loadBackOfficeData}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'customers' && (
              <CustomersSection
                customers={customers}
                duplicates={duplicates}
                canEdit={hasPermission(staffUser, 'customers.edit')}
                onReload={loadBackOfficeData}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'pos_reports' && <PosReportsSection sessions={posSessions} orders={orders} />}

            {activeModule === 'users' && staffUser.role === 'ADMIN' && (
              <UsersSection
                staffUser={staffUser}
                users={users}
                stores={snapshot.stores}
                onReload={loadBackOfficeData}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'stores' && staffUser.role === 'SUPERADMIN' && (
              <SuperadminStoresSection
                staffUser={staffUser}
                stores={stores}
                snapshot={snapshot}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'subscriptions' && staffUser.role === 'SUPERADMIN' && (
              <SuperadminSubscriptionsSection
                stores={stores}
                subscriptions={subscriptions}
                onReload={async () => {
                  await Promise.all([loadBackOfficeData(), onRefreshSnapshot()]);
                }}
                onNotify={setBannerMsg}
              />
            )}

            {activeModule === 'audit' && <AuditSection logs={auditLogs} />}
          </div>
        </main>
      </div>
    </div>
  );
};

/* ============================================================================
 * SUB-MODULES
 * ========================================================================== */

const DashboardSection: React.FC<{
  staffUser: PublicStaffUser;
  snapshot: CatalogSnapshot;
  products: Product[];
  stock: StockRecord[];
  orders: Order[];
  customers: Customer[];
  users: PublicStaffUser[];
  promotions: PromoCampaign[];
  canManagePromotions: boolean;
  onReloadPromotions: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
  onSelectModule: (m: ModuleId) => void;
}> = ({
  staffUser,
  snapshot,
  products,
  stock,
  orders,
  customers,
  users,
  promotions,
  canManagePromotions,
  onReloadPromotions,
  onNotify,
  onSelectModule,
}) => {
  const [spotIdx, setSpotIdx] = useState(0);
  const [channelFilter, setChannelFilter] = useState<'all' | 'marketplace' | 'pos' | 'b2b'>('all');
  const [storeFilter, setStoreFilter] = useState<string>('all');
  const [dashQuery, setDashQuery] = useState('');
  const [rosterTab, setRosterTab] = useState<'stores' | 'team'>('stores');

  const isSuperadmin = staffUser.role === 'SUPERADMIN';

  const scopedStores = useMemo(
    () => (isSuperadmin ? snapshot.stores : snapshot.stores.filter((s) => staffUser.storeIds.includes(s.id))),
    [isSuperadmin, snapshot.stores, staffUser.storeIds],
  );

  const filteredOrders = useMemo(() => {
    const q = dashQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (channelFilter !== 'all' && o.source !== channelFilter) return false;
      if (storeFilter !== 'all' && !o.storeAllocations.some((a) => a.storeId === storeFilter)) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.customerName} ${o.storeAllocations.map((a) => a.storeName).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, channelFilter, storeFilter, dashQuery]);

  const scopedStock = useMemo(() => {
    if (storeFilter === 'all') return stock;
    return stock.filter((s) => s.storeId === storeFilter);
  }, [stock, storeFilter]);

  const lowStock = scopedStock.filter((s) => s.available <= s.alertThreshold).length;
  const healthyStockPct =
    scopedStock.length > 0 ? Math.round(((scopedStock.length - lowStock) / scopedStock.length) * 100) : 100;
  const paidOrders = filteredOrders.filter((o) => o.paymentStatus === 'paid');
  const pendingOrders = filteredOrders.filter((o) => o.paymentStatus !== 'paid');
  const paidRatePct = filteredOrders.length > 0 ? Math.round((paidOrders.length / filteredOrders.length) * 100) : 100;
  const fulfilledCount = filteredOrders.filter(
    (o) => o.status === 'ready' || o.status === 'completed',
  ).length;
  const fulfillmentPct = filteredOrders.length > 0 ? Math.round((fulfilledCount / filteredOrders.length) * 100) : 0;
  const paidRevenue = paidOrders.reduce((s, o) => s + o.totalAmount, 0);

  const initials = staffUser.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const spotlightCards = [
    {
      tag: isSuperadmin ? 'Supervision' : 'Opérations',
      title: isSuperadmin
        ? `${scopedStores.length} boutiques actives`
        : `${filteredOrders.length} commandes suivies`,
      body: isSuperadmin
        ? `Gouvernance multi-enseignes active sur ${snapshot.categories.length} catégories et ${snapshot.products.length} fiches produits.`
        : `${paidOrders.length} commande(s) encaissée(s) et ${lowStock} alerte(s) de réapprovisionnement sur votre périmètre.`,
      action: () => onSelectModule(isSuperadmin ? 'stores' : 'orders'),
    },
    {
      tag: 'CRM & Ventes',
      title: `${customers.length} clients actifs`,
      body: `Total encaissé : ${formatAriary(paidRevenue)} sur les canaux sélectionnés.`,
      action: () => onSelectModule(hasPermission(staffUser, 'customers.view') ? 'customers' : 'pos_reports'),
    },
    {
      tag: 'Conformité',
      title: 'Journal d’audit vérifié',
      body: 'Contrôle RBAC strict et traçabilité de chaque action back-office et encaissement.',
      action: () => onSelectModule(hasPermission(staffUser, 'reports.view') ? 'audit' : 'dashboard'),
    },
  ];
  const currentSpot = spotlightCards[spotIdx % spotlightCards.length];

  const barSourceStores = scopedStores.length > 0 ? scopedStores : snapshot.stores;
  const storeRevenueBars =
    barSourceStores.length >= 2 && storeFilter === 'all'
      ? barSourceStores.slice(0, 6).map((st) => {
          const rev = paidOrders.reduce((sum, o) => {
            const alloc = o.storeAllocations.find((a) => a.storeId === st.id);
            return sum + (alloc?.subtotal ?? 0);
          }, 0);
          return {
            label: st.name.split(' ')[0],
            value: rev,
            displayValue: rev > 0 ? formatAriary(rev) : '0 Ar encaissé',
            detailText: `${st.name} · ${st.city}`,
            highlight: rev > 0,
          };
        })
      : [
          {
            label: 'Mkt',
            value: paidOrders.filter((o) => o.source === 'marketplace').reduce((s, o) => s + o.totalAmount, 0),
            displayValue: formatAriary(
              paidOrders.filter((o) => o.source === 'marketplace').reduce((s, o) => s + o.totalAmount, 0),
            ),
            detailText: 'Commandes Marketplace',
            highlight: true,
          },
          {
            label: 'POS',
            value: paidOrders.filter((o) => o.source === 'pos').reduce((s, o) => s + o.totalAmount, 0),
            displayValue: formatAriary(
              paidOrders.filter((o) => o.source === 'pos').reduce((s, o) => s + o.totalAmount, 0),
            ),
            detailText: 'Ventes Caisse Comptoir',
          },
          {
            label: 'B2B',
            value: paidOrders.filter((o) => o.source === 'b2b').reduce((s, o) => s + o.totalAmount, 0),
            displayValue: formatAriary(
              paidOrders.filter((o) => o.source === 'b2b').reduce((s, o) => s + o.totalAmount, 0),
            ),
            detailText: 'Devis & Commandes Pro',
          },
          {
            label: 'Prêtes',
            value: filteredOrders.filter((o) => o.status === 'ready').reduce((s, o) => s + o.totalAmount, 0),
            displayValue: formatAriary(
              filteredOrders.filter((o) => o.status === 'ready').reduce((s, o) => s + o.totalAmount, 0),
            ),
            detailText: 'Expédiées / Retrait prêt',
          },
          {
            label: 'Livrées',
            value: filteredOrders.filter((o) => o.status === 'completed').reduce((s, o) => s + o.totalAmount, 0),
            displayValue: formatAriary(
              filteredOrders.filter((o) => o.status === 'completed').reduce((s, o) => s + o.totalAmount, 0),
            ),
            detailText: 'Commandes clôturées',
          },
        ];

  const orderLinePoints =
    filteredOrders.length >= 2
      ? filteredOrders
          .slice(0, 4)
          .reverse()
          .map((o, i) => ({
            label: o.orderNumber.replace('CMD-', '#'),
            primary: Math.max(1, Math.round(o.totalAmount / 100000)),
            secondary: i + 1,
          }))
      : [
          {
            label: 'Mkt',
            primary: filteredOrders.filter((o) => o.source === 'marketplace').length,
            secondary: filteredOrders.filter((o) => o.source === 'marketplace' && o.paymentStatus === 'paid').length,
          },
          {
            label: 'POS',
            primary: filteredOrders.filter((o) => o.source === 'pos').length,
            secondary: filteredOrders.filter((o) => o.source === 'pos' && o.paymentStatus === 'paid').length,
          },
          {
            label: 'B2B',
            primary: filteredOrders.filter((o) => o.source === 'b2b').length,
            secondary: filteredOrders.filter((o) => o.source === 'b2b' && o.paymentStatus === 'paid').length,
          },
          {
            label: 'Total',
            primary: filteredOrders.length,
            secondary: pendingOrders.length,
          },
        ];

  function handleExportSummaryCsv() {
    const rows = [
      ['Commande', 'Canal', 'Client', 'Statut', 'Paiement', 'Montant Ar', 'Date'].join(';'),
      ...filteredOrders.map((o) =>
        [
          o.orderNumber,
          o.source,
          `"${o.customerName}"`,
          o.status,
          o.paymentStatus,
          o.totalAmount,
          o.createdAt,
        ].join(';'),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `techboutique-dashboard-${staffUser.role.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Section header */}
      <div className="tb-section-head">
        <div className="tb-title">
          <BarChart3 className="h-5 w-5" />
          <div>
            <h2>Tableau de bord</h2>
            <p>Vue d'ensemble de votre activité commerciale</p>
          </div>
        </div>
        <div className="tb-section-actions">
          <button
            type="button"
            onClick={handleExportSummaryCsv}
            className="tb-btn-secondary px-3 py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" /> Exporter CSV
          </button>
          <button
            type="button"
            onClick={onReloadPromotions}
            className="tb-btn-primary px-3 py-1.5 text-xs"
          >
            Actualiser
          </button>
        </div>
      </div>

      {/* KPI row */}
      <div className="tb-bento md:grid-cols-4 gap-5">
        <div className="tb-stat-card tb-stat-card-violet">
          <span className="tb-stat-label">Commandes payées</span>
          <span className="tb-stat-value">{paidOrders.length}</span>
          <span className="tb-stat-sub">{paidRatePct}% du total</span>
          <div className="tb-stat-icon tb-stat-icon-violet"><CreditCard className="h-5 w-5" /></div>
        </div>
        <div className="tb-stat-card tb-stat-card-emerald">
          <span className="tb-stat-label">Chiffre d'affaires</span>
          <span className="tb-stat-value">{formatAriary(paidRevenue)}</span>
          <span className="tb-stat-sub">{fulfillmentPct}% traitées</span>
          <div className="tb-stat-icon tb-stat-icon-emerald"><ShoppingCart className="h-5 w-5" /></div>
        </div>
        <div className="tb-stat-card tb-stat-card-amber">
          <span className="tb-stat-label">En attente</span>
          <span className="tb-stat-value">{pendingOrders.length}</span>
          <span className="tb-stat-sub">À traiter</span>
          <div className="tb-stat-icon tb-stat-icon-amber"><Clock className="h-5 w-5" /></div>
        </div>
        <div className="tb-stat-card tb-stat-card-cyan">
          <span className="tb-stat-label">Alertes stock</span>
          <span className="tb-stat-value">{lowStock}</span>
          <span className="tb-stat-sub">{healthyStockPct}% sain</span>
          <div className="tb-stat-icon tb-stat-icon-cyan"><Boxes className="h-5 w-5" /></div>
        </div>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <DashLineChartCard
            title="Flux Commandes"
            actionLabel="Détails"
            onAction={() => onSelectModule('orders')}
            primaryLabel={`${paidOrders.length} Payées`}
            secondaryLabel={`${pendingOrders.length} Attente`}
            points={orderLinePoints}
          />
        </div>
        <div className="lg:col-span-5">
          <DashTrendAreaCard
            title="Chiffre d’Affaires"
            headlineValue={formatAriary(paidRevenue)}
            deltaText={`${paidRatePct}% encaissé`}
            values={
              paidOrders.length >= 2
                ? paidOrders.slice(0, 5).reverse().map((o) => o.totalAmount)
                : paidOrders.length === 1
                  ? [0, paidOrders[0].totalAmount]
                  : [0, 0]
            }
            labels={
              paidOrders.length >= 2
                ? paidOrders.slice(0, 5).reverse().map((o) => o.orderNumber.replace('CMD-', '#'))
                : paidOrders.length === 1
                  ? ['Départ', paidOrders[0].orderNumber.replace('CMD-', '#')]
                  : ['Départ', 'Total']
            }
            onMore={() => onSelectModule('pos_reports')}
          />
        </div>
      </div>

      {/* Performance bar + operations */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <DashCapsuleBarChartCard
            title="Rapport Performance Ventes"
            actionLabel="Rapports POS"
            onAction={() => onSelectModule('pos_reports')}
            legendLeft="Référence"
            legendRight="Encaissé"
            items={storeRevenueBars}
          />
        </div>
        <div className="lg:col-span-5 tb-dash-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#4C1D95] dark:text-violet-200">Avancement Opérations</h3>
            <button
              type="button"
              onClick={() => onSelectModule(isSuperadmin ? 'subscriptions' : 'stock')}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-violet-200/60 text-xs font-bold text-violet-500 hover:bg-violet-50 hover:text-violet-700 dark:border-violet-900/30 dark:text-violet-400 dark:hover:bg-violet-900/20"
            >
              •••
            </button>
          </div>
          <div className="mt-4 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3E8FF] text-[#8b5cf6] dark:bg-violet-900/30 dark:text-violet-400">
                <Boxes className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-xs font-semibold text-[#4C1D95] dark:text-violet-200">
                  <span className="truncate">{isSuperadmin ? 'Boutiques actives' : 'Stocks disponibles'}</span>
                  <span className="ml-2 tabular-nums text-[#8b5cf6] dark:text-violet-400">
                    {isSuperadmin ? '100%' : `${healthyStockPct}%`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F3E8FF] dark:bg-violet-900/30">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#8b5cf6] to-[#ec4899]"
                    style={{ width: `${isSuperadmin ? 100 : Math.max(12, healthyStockPct)}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3E8FF] text-[#8b5cf6] dark:bg-violet-900/30 dark:text-violet-400">
                <Package className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-xs font-semibold text-[#4C1D95] dark:text-violet-200">
                  <span className="truncate">
                    {isSuperadmin ? `Catégories (${snapshot.categories.length})` : 'Expéditions / Prêtes'}
                  </span>
                  <span className="ml-2 tabular-nums text-[#8b5cf6] dark:text-violet-400">
                    {isSuperadmin ? `${products.length || snapshot.products.length} fiches` : `${fulfillmentPct}%`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F3E8FF] dark:bg-violet-900/30">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#ec4899] to-[#06b6d4]"
                    style={{ width: `${isSuperadmin ? 85 : Math.max(14, fulfillmentPct)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectModule(isSuperadmin ? 'stores' : 'stock')}
            className="tb-dash-outline-btn mt-4 w-full py-1.5 text-[11px]"
          >
            {isSuperadmin ? 'Superviser les boutiques' : `Alertes réapprovisionnement (${lowStock})`}
          </button>
        </div>
      </div>

      {/* Recent orders */}
      <div className="tb-recent-card tb-card">
        <div className="tb-section-head">
          <div className="tb-title">
            <ShoppingCart className="h-5 w-5" />
            <div>
              <h2>Commandes récentes</h2>
              <p>Dernières transactions sur vos canaux</p>
            </div>
          </div>
          <div className="tb-section-actions">
            <button type="button" onClick={() => onSelectModule('orders')} className="tb-btn-secondary px-3 py-1.5 text-xs">
              Voir tout
            </button>
          </div>
        </div>
        <div className="tb-table-wrap">
          <table className="tb-table-recent">
            <thead>
              <tr>
                <th>Commande</th>
                <th>Client</th>
                <th>Canal</th>
                <th>Statut</th>
                <th>Paiement</th>
                <th>Montant</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.slice(0, 6).map((o) => (
                <tr key={o.orderNumber}>
                  <td className="font-semibold text-[#4C1D95] dark:text-violet-200">{o.orderNumber}</td>
                  <td>{o.customerName}</td>
                  <td>
                    <span
                      className={`tb-pill ${
                        o.source === 'marketplace'
                          ? 'tb-pill-pending'
                          : o.source === 'pos'
                            ? 'tb-pill-ready'
                            : 'tb-pill-info'
                      }`}
                    >
                      {o.source}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`tb-pill ${
                        o.status === 'completed'
                          ? 'tb-pill-completed'
                          : o.status === 'ready'
                            ? 'tb-pill-ready'
                            : 'tb-pill-pending'
                      }`}
                    >
                      {o.status}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`tb-pill ${o.paymentStatus === 'paid' ? 'tb-pill-paid' : 'tb-pill-pending'}`}
                    >
                      {o.paymentStatus}
                    </span>
                  </td>
                  <td className="font-semibold tabular-nums text-[#4C1D95] dark:text-violet-200">
                    {formatAriary(o.totalAmount)}
                  </td>
                </tr>
              ))}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-slate-400 text-xs py-4">
                    Aucune commande récente
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const CategoriesSection: React.FC<{
  categories: Category[];
  products: Product[];
  canManage: boolean;
  hideSizeOption: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ categories, products, canManage, hideSizeOption, onReload, onNotify }) => {
  const [viewMode, setViewMode] = useState<'table' | 'tree'>('table');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CategoryStatus>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [hasProductsFilter, setHasProductsFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [previewCat, setPreviewCat] = useState<Category | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [newSupportsSize, setNewSupportsSize] = useState(false);

  // Helper : chemin hiérarchique complet d'une catégorie
  const getCategoryPath = useCallback(
    (catId: string): Category[] => {
      const path: Category[] = [];
      let current = categories.find((c) => c.id === catId);
      const visited = new Set<string>();
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        path.unshift(current);
        current = current.parentId ? categories.find((c) => c.id === current!.parentId) : undefined;
      }
      return path;
    },
    [categories],
  );

  const prodCountByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    }
    return map;
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (levelFilter !== 'all' && c.level !== Number(levelFilter)) return false;
      const count = prodCountByCat.get(c.id) ?? 0;
      if (hasProductsFilter === 'yes' && count === 0) return false;
      if (hasProductsFilter === 'no' && count > 0) return false;
      if (q && !`${c.name} ${c.code} ${c.slug}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categories, query, statusFilter, levelFilter, hasProductsFilter, prodCountByCat]);

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          slug: slugify(newName),
          parentId: newParentId || null,
          supportsSize: hideSizeOption ? false : newSupportsSize,
        }),
      });
      setNewName('');
      setNewSupportsSize(false);
      setShowCreate(false);
      await onReload();
      onNotify({ type: 'ok', text: 'Catégorie créée avec succès.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur création catégorie.' });
    }
  }

  async function handleStatusChange(cat: Category, status: CategoryStatus) {
    try {
      await apiRequest(`/categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      await onReload();
      onNotify({ type: 'ok', text: `Statut de "${cat.name}" mis à jour (${status}).` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur mise à jour.' });
    }
  }

  async function handleDelete(cat: Category) {
    const check = validateCategoryDeletion(cat.id, categories, products);
    if (!check.allowed) {
      onNotify({ type: 'err', text: check.reason || 'Suppression bloquée par les dépendances.' });
      return;
    }
    try {
      await apiRequest(`/categories/${cat.id}`, { method: 'DELETE' });
      await onReload();
      onNotify({ type: 'ok', text: `Catégorie "${cat.name}" supprimée.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Suppression refusée.' });
    }
  }

  function exportCsv() {
    const rows = [
      ['Code', 'Nom', 'Slug', 'Niveau', 'Statut', 'Produits'].join(';'),
      ...filtered.map((c) =>
        [c.code, `"${c.name}"`, c.slug, c.level, c.status, prodCountByCat.get(c.id) ?? 0].join(';'),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'techboutique-categories.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#4C1D95]">Catégories ({categories.length})</h1>
          <p className="text-sm text-slate-600">
            Arborescence hiérarchique, héritage d’attributs, SEO, canaux et validation de dépendances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'table' ? 'tree' : 'table')}
            className="rounded-[12px] border border-[#E9D7FF] bg-white px-3.5 py-2 text-xs font-semibold text-[#4C1D95] transition-colors hover:bg-[#FAF5FF]"
          >
            {viewMode === 'table' ? 'Vue arborescente' : 'Vue tableau'}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-[12px] border border-[#E9D7FF] bg-white px-3.5 py-2 text-xs font-semibold text-[#4C1D95] transition-colors hover:bg-[#FAF5FF]"
          >
            <Download className="h-3.5 w-3.5 text-[#4C1D95]" />
            Exporter CSV
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="tb-active-btn inline-flex items-center gap-1.5 rounded-[12px] px-4 py-2 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              Nouvelle catégorie
            </button>
          )}
        </div>
      </div>

      {showCreate && canManage && (
        <form onSubmit={handleCreateCategory} className="tb-dash-card border-[#DBEAFE] p-5">
          <h2 className="text-sm font-bold text-[#4C1D95]">Créer une catégorie</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Nom (ex: Moniteurs Gaming)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={newParentId}
              onChange={(e) => setNewParentId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Racine (niveau 0)</option>
              {categories
                .slice()
                .sort((a, b) => a.level - b.level || a.order - b.order || a.name.localeCompare(b.name))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            {!hideSizeOption && (
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={newSupportsSize}
                  onChange={(e) => setNewSupportsSize(e.target.checked)}
                />
                Tailles (vêtements/chaussures)
              </label>
            )}
          </div>

          {/* Aperçu du chemin hiérarchique */}
          {newName && (
            <div className="mt-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 px-4 py-3">
              <p className="text-[10px] font-bold text-slate-500 uppercase mb-1">Aperçu du chemin</p>
              <div className="flex flex-wrap items-center gap-1 text-xs font-semibold text-[#0A2540] dark:text-slate-100">
                {newParentId ? (
                  <>
                    {getCategoryPath(newParentId).map((c, idx, arr) => (
                      <React.Fragment key={c.id}>
                        <button
                          type="button"
                          onClick={() => setPreviewCat(c)}
                          className="hover:text-[#3B6AF7] hover:underline transition-colors"
                        >
                          {c.name}
                        </button>
                        {idx < arr.length - 1 && (
                          <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
                        )}
                      </React.Fragment>
                    ))}
                    <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
                  </>
                ) : null}
                <span className="text-[#3B6AF7] font-bold">{newName}</span>
              </div>
              <p className="mt-1.5 text-[10px] text-slate-500">
                Code attribué automatiquement à l’enregistrement · Slug généré : <span className="font-mono">{slugify(newName)}</span> · Canaux par défaut : POS, Web, Mobile, Marketplace.
              </p>
            </div>
          )}

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              Annuler
            </button>
            <button type="submit" className="tb-active-btn rounded-[12px] px-4 py-1.5 text-xs font-semibold">
              Enregistrer
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="tb-dash-card flex flex-wrap items-center gap-3 p-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#4C1D95]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher par nom, code ou slug..."
            className="w-full rounded-[12px] border border-[#E9D7FF] py-1.5 pr-3 pl-8 text-xs text-[#4C1D95] focus:border-[#4C1D95] focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | CategoryStatus)}
          className="rounded-[12px] border border-[#E9D7FF] px-3 py-1.5 text-xs text-[#4C1D95]"
        >
          <option value="all">Tous statuts</option>
          <option value="active">Actives</option>
          <option value="inactive">Inactives</option>
          <option value="archived">Archivées</option>
        </select>
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          className="rounded-[12px] border border-[#E9D7FF] px-3 py-1.5 text-xs text-[#4C1D95]"
        >
          <option value="all">Tous niveaux</option>
          <option value="0">Niveau 0 (Racines)</option>
          <option value="1">Niveau 1</option>
          <option value="2">Niveau 2 (Feuilles)</option>
        </select>
        <select
          value={hasProductsFilter}
          onChange={(e) => setHasProductsFilter(e.target.value as 'all' | 'yes' | 'no')}
          className="rounded-[12px] border border-[#E9D7FF] px-3 py-1.5 text-xs text-[#4C1D95]"
        >
          <option value="all">Avec ou sans produits</option>
          <option value="yes">Avec produits</option>
          <option value="no">Vides</option>
        </select>
      </div>

      {viewMode === 'tree' ? (
        <div className="tb-dash-card p-5">
          <div className="space-y-2">
            {filtered.map((c) => (
              <div
                key={c.id}
                style={{ paddingLeft: `${c.level * 24}px` }}
                className="flex items-center justify-between border-b border-[#E9D7FF] py-2 text-xs last:border-b-0"
              >
                <div>
                  <span className="font-mono text-slate-400">{c.code}</span>{' '}
                  <span className="font-semibold text-[#4C1D95]">{c.name}</span>{' '}
                  <span className="text-slate-400">/{c.slug}</span>
                </div>
                <span className="tabular-nums font-medium text-[#4C1D95]">{prodCountByCat.get(c.id) ?? 0} produit(s)</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="tb-dash-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E9D7FF] bg-[#FAF5FF] text-[#4C1D95]">
              <tr>
                <th className="px-4 py-3 font-bold">Code</th>
                <th className="px-4 py-3 font-bold">Nom &amp; Slug</th>
                <th className="px-4 py-3 font-bold">Niveau</th>
                <th className="px-4 py-3 font-bold text-right">Produits</th>
                <th className="px-4 py-3 font-bold">Statut</th>
                <th className="px-4 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((c) => (
                <tr key={c.id} className="transition-colors hover:bg-[#FAF5FF]/40">
                  <td className="px-4 py-2.5 font-mono text-slate-600">{c.code}</td>
                  <td className="px-4 py-2.5">
                    <p className="font-semibold text-[#4C1D95]">{c.name}</p>
                    <p className="font-mono text-[11px] text-slate-400">/{c.slug}</p>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-600">Niv. {c.level}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#4C1D95]">
                    {prodCountByCat.get(c.id) ?? 0}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex rounded-[12px] px-2.5 py-0.5 text-[11px] font-semibold ${
                        c.status === 'active'
                          ? 'bg-emerald-50 text-[#16A34A]'
                          : c.status === 'inactive'
                            ? 'bg-orange-50 text-[#F97316]'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-2.5 font-semibold">
                      <button
                        type="button"
                        onClick={() => setPreviewCat(c)}
                        className="text-[#4C1D95] hover:underline"
                      >
                        Aperçu
                      </button>
                      {canManage && c.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(c, 'inactive')}
                          className="text-[#F97316] hover:underline"
                        >
                          Désactiver
                        </button>
                      )}
                      {canManage && c.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(c, 'active')}
                          className="text-[#16A34A] hover:underline"
                        >
                          Activer
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="text-[#DC2626] hover:underline"
                        >
                          Supprimer
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {previewCat && (
        <div className="tb-dash-card border-[#C4B5FD] bg-[#FAF5FF]/60 p-5">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[#4C1D95]">
                Prévisualisation : {previewCat.name}
              </h3>
              <p className="text-xs text-slate-600">
                SEO : {previewCat.seoTitle} · Canaux : {previewCat.channels.join(', ')}
              </p>
            </div>
            <button type="button" onClick={() => setPreviewCat(null)} className="text-slate-400 hover:text-[#4C1D95]">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 text-xs text-slate-600">
            {(() => {
              const eff = getEffectiveCategoryAttributes(previewCat.id, categories);
              return (
                <p>
                  Attributs propres : {eff.own.map((a) => a.label).join(', ') || 'Aucun'} · Attributs hérités du
                  parent : {eff.inherited.map((a) => a.label).join(', ') || 'Aucun'}
                </p>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};

const ProductsSection: React.FC<{
  staffUser: PublicStaffUser;
  stores: Store[];
  categories: Category[];
  products: Product[];
  variants: ProductVariant[];
  canEdit: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ staffUser, stores, categories, products, variants, canEdit, onReload, onNotify }) => {
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [sku, setSku] = useState('');
  const [reference, setReference] = useState('');
  const [storeId, setStoreId] = useState(staffUser.storeIds[0] || '');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [price, setPrice] = useState('150000');
  const [color, setColor] = useState('Noir Mat');
  const [size, setSize] = useState('');
  const [initialStock, setInitialStock] = useState('10');

  const allowSizes = useMemo(() => categorySupportsSizes(categoryId, categories), [categoryId, categories]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => !q || `${p.name} ${p.sku} ${p.brand} ${p.reference}`.toLowerCase().includes(q));
  }, [products, query]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/products', {
        method: 'POST',
        body: JSON.stringify({
          product: {
            name,
            brand,
            sku,
            reference,
            storeId,
            categoryId,
            price: Number(price),
            published: true,
            status: 'active',
          },
          variants: [
            {
              color,
              ...(allowSizes && size ? { size } : {}),
              price: Number(price),
            },
          ],
          initialStock: Number(initialStock),
        }),
      });
      setShowForm(false);
      setName('');
      setSku('');
      setReference('');
      await onReload();
      onNotify({ type: 'ok', text: 'Produit créé et publié dans le catalogue.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur création produit.' });
    }
  }

  async function handleDuplicate(id: string) {
    try {
      await apiRequest(`/products/${id}/duplicate`, { method: 'POST' });
      await onReload();
      onNotify({ type: 'ok', text: 'Produit dupliqué en brouillon.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur duplication.' });
    }
  }

  async function togglePublish(p: Product) {
    try {
      await apiRequest(`/products/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({ published: !p.published }),
      });
      await onReload();
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur publication.' });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#4C1D95]">Produits ({products.length})</h1>
          <p className="text-sm text-slate-600">
            Gestion des fiches produits, variantes ({variants.length}), codes-barres et canaux de publication.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[12px] bg-[#6D28D9] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(109,40,217,0.25)] transition-all duration-180 hover:bg-[#5B21B6]"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau produit
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <div className="mx-auto w-full max-w-4xl">
          <ProductWizard
            staffUser={staffUser}
            stores={stores}
            categories={categories}
            onSave={async (product, variants, initialStock) => {
              await apiRequest('/products', {
                method: 'POST',
                body: JSON.stringify({
                  product: {
                    ...product,
                    published: (product as any).published ?? false,
                    status: (product as any).status ?? 'draft',
                  },
                  variants: variants.length > 0 ? variants : undefined,
                  initialStock,
                }),
              });
              setShowForm(false);
              setName('');
              setSku('');
              setReference('');
              setBrand('');
              await onReload();
              onNotify({ type: 'ok', text: 'Produit créé avec succès.' });
            }}
            onCancel={() => setShowForm(false)}
          />
        </div>
      )}

      <div className="tb-dash-card p-4">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#4C1D95]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrer produits par nom, SKU, marque..."
            className="w-full rounded-[12px] border border-[#E9D7FF] py-1.5 pr-3 pl-8 text-xs text-[#4C1D95] focus:border-[#4C1D95] focus:outline-none"
          />
        </div>
      </div>

      <div className="tb-dash-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9D7FF] bg-[#FAF5FF] text-[#4C1D95]">
            <tr>
              <th className="px-4 py-3 font-bold">SKU / Réf.</th>
              <th className="px-4 py-3 font-bold">Produit</th>
              <th className="px-4 py-3 font-bold">Type</th>
              <th className="px-4 py-3 font-bold text-right">Prix</th>
              <th className="px-4 py-3 font-bold">Publication</th>
              <th className="px-4 py-3 font-bold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {filtered.slice(0, 40).map((p) => (
              <tr key={p.id} className="transition-colors hover:bg-[#FAF5FF]/40">
                <td className="px-4 py-2.5 font-mono text-slate-600">{p.sku}</td>
                <td className="px-4 py-2.5">
                  <p className="font-semibold text-[#4C1D95]">{p.name}</p>
                  <p className="text-[11px] text-slate-400">{p.brand}</p>
                </td>
                <td className="px-4 py-2.5 text-slate-600">{p.type}</td>
                <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#4C1D95]">{formatAriary(p.price)}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`rounded-[12px] px-2.5 py-0.5 text-[11px] font-semibold ${
                      p.published ? 'bg-emerald-50 text-[#16A34A]' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {p.published ? 'Publié' : 'Brouillon'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  {canEdit && (
                    <div className="inline-flex items-center gap-2.5 font-semibold">
                      <button type="button" onClick={() => togglePublish(p)} className="text-[#4C1D95] hover:underline">
                        <Eye className="inline h-3.5 w-3.5 mr-0.5" />
                        {p.published ? 'Masquer' : 'Publier'}
                      </button>
                      <button type="button" onClick={() => handleDuplicate(p.id)} className="text-[#6D28D9] hover:underline">
                        <Copy className="inline h-3.5 w-3.5 mr-0.5" />
                        Dupliquer
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const StockSection: React.FC<{
  stock: StockRecord[];
  movements: StockMovement[];
  products: Product[];
  variants: ProductVariant[];
  stores: Store[];
  canEdit: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ stock, movements, products, variants, stores, canEdit, onReload, onNotify }) => {
  const [variantId, setVariantId] = useState(stock[0]?.variantId || '');
  const [type, setType] = useState<StockMovement['type']>('in');
  const [quantity, setQuantity] = useState('5');
  const [reference, setReference] = useState('MVT-2026');
  const [note, setNote] = useState('Réapprovisionnement boutique');

  const prodMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const varMap = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores]);

  async function handleMovement(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/stock/movements', {
        method: 'POST',
        body: JSON.stringify({
          variantId: variantId || stock[0]?.variantId,
          type,
          quantity: Number(quantity),
          reference,
          note,
        }),
      });
      await onReload();
      onNotify({ type: 'ok', text: 'Mouvement de stock enregistré.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur mouvement stock.' });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#4C1D95]">Stock &amp; Mouvements</h1>
        <p className="text-sm text-slate-600">
          Stock disponible, réservé, en réception et bloqué par boutique et variante (aucun stock fictif numérique).
        </p>
      </div>

      {canEdit && stock.length > 0 && (
        <form onSubmit={handleMovement} className="tb-dash-card grid grid-cols-1 gap-3 border-[#F97316]/30 p-4 sm:grid-cols-5">
          <select
            value={variantId || stock[0]?.variantId}
            onChange={(e) => setVariantId(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95] sm:col-span-2"
          >
            {stock.slice(0, 40).map((s) => {
              const p = prodMap.get(s.productId);
              const v = varMap.get(s.variantId);
              return (
                <option key={s.id} value={s.variantId}>
                  {p?.name} — {v?.name} (Dispo: {s.available})
                </option>
              );
            })}
          </select>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as StockMovement['type'])}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          >
            <option value="in">Entrée (+)</option>
            <option value="out">Sortie (-)</option>
            <option value="adjustment">Ajustement (=)</option>
            <option value="transfer">Transfert (-)</option>
          </select>
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs tabular-nums text-[#4C1D95]"
          />
          <button
            type="submit"
            className="rounded-[12px] bg-[#F97316] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#EA580C]"
          >
            Enregistrer
          </button>
        </form>
      )}

      <div className="tb-dash-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9D7FF] bg-[#FAF5FF] text-[#4C1D95]">
            <tr>
              <th className="px-4 py-3 font-bold">Produit / Variante</th>
              <th className="px-4 py-3 font-bold">Boutique</th>
              <th className="px-4 py-3 font-bold text-right">Disponible</th>
              <th className="px-4 py-3 font-bold text-right">Réservé</th>
              <th className="px-4 py-3 font-bold text-right">Réception</th>
              <th className="px-4 py-3 font-bold text-right">Seuil alerte</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {stock.slice(0, 30).map((s) => (
              <tr key={s.id} className="transition-colors hover:bg-[#FAF5FF]/40">
                <td className="px-4 py-2.5">
                  <p className="font-semibold text-[#4C1D95]">{prodMap.get(s.productId)?.name}</p>
                  <p className="text-[11px] text-slate-400">{varMap.get(s.variantId)?.name}</p>
                </td>
                <td className="px-4 py-2.5 text-slate-600">{storeMap.get(s.storeId)?.name}</td>
                <td
                  className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                    s.available <= 0
                      ? 'text-[#DC2626]'
                      : s.available <= s.alertThreshold
                        ? 'text-[#F97316]'
                        : 'text-[#16A34A]'
                  }`}
                >
                  {s.available}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{s.reserved}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{s.incoming}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">{s.alertThreshold}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="tb-dash-card p-5">
        <h3 className="text-sm font-bold text-[#4C1D95]">Derniers mouvements ({movements.length})</h3>
        <div className="mt-3 space-y-2 text-xs">
          {movements.slice(0, 8).map((m) => (
            <div key={m.id} className="flex items-center justify-between border-b border-[#E9D7FF] pb-2 last:border-b-0">
              <span>
                <span className="font-mono font-bold text-[#4C1D95]">{m.reference}</span> · {m.type} ({m.quantity}) ·{' '}
                {m.note}
              </span>
              <span className="text-slate-400">{m.userName}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const OrdersSection: React.FC<{
  orders: Order[];
  returnRequests: ReturnRequest[];
  stores: Store[];
  canManage: boolean;
  canVerifyPayment: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ orders, returnRequests, stores, canManage, canVerifyPayment, onReload, onNotify }) => {
  const [invoiceModalOrder, setInvoiceModalOrder] = useState<Order | null>(null);
  const nextOrderStatuses: Record<OrderStatus, OrderStatus[]> = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
    refunded: [],
  };
  const shipmentOperations = useMemo(() => {
    const now = Date.now();
    const shipments = orders.flatMap((order) => order.shipments ?? []);
    const scheduled = shipments.filter((shipment) => shipment.expectedDeliveryAt);
    const alerts = scheduled.filter((shipment) => !['delivered', 'cancelled'].includes(shipment.status) && new Date(shipment.expectedDeliveryAt!).getTime() <= now + 60 * 60_000);
    const completed = scheduled.filter((shipment) => shipment.status === 'delivered');
    const onTime = completed.filter((shipment) => {
      const deliveredAt = shipment.events.find((event) => event.status === 'delivered')?.occurredAt;
      return Boolean(deliveredAt && new Date(deliveredAt).getTime() <= new Date(shipment.expectedDeliveryAt!).getTime());
    });
    return { alerts, completionRate: completed.length ? Math.round((onTime.length / completed.length) * 100) : null };
  }, [orders]);
  async function handleConfirmPayment(order: Order) {
    try {
      await apiRequest(`/orders/${order.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: `admin-pay-${order.id}`,
          method: 'card',
          amount: order.totalAmount,
        }),
      });
      await onReload();
      onNotify({ type: 'ok', text: `Paiement confirmé pour ${order.orderNumber}.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur confirmation.' });
    }
  }

  async function handleStatusChange(order: Order, nextStatus: OrderStatus) {
    try {
      await apiRequest(`/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await onReload();
      onNotify({ type: 'ok', text: `Statut de ${order.orderNumber} mis à jour (${nextStatus}).` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur mise à jour du statut.' });
    }
  }

  const nextShipmentStatuses: Record<ShipmentStatus, ShipmentStatus[]> = {
    ready_for_dispatch: ['handed_to_carrier', 'cancelled'],
    handed_to_carrier: ['in_transit', 'cancelled'],
    in_transit: ['delivered', 'delivery_failed'],
    delivery_failed: ['handed_to_carrier', 'cancelled'],
    delivered: [],
    cancelled: [],
  };

  async function handleShipmentStatusChange(shipmentId: string, nextStatus: ShipmentStatus) {
    const proofReference = nextStatus === 'delivered'
      ? window.prompt('Référence de preuve de livraison (signature, photo privée ou OTP) :')
      : null;
    if (nextStatus === 'delivered' && !proofReference?.trim()) return;
    try {
      await apiRequest(`/shipments/${shipmentId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, ...(proofReference ? { proof: { type: 'signature', reference: proofReference } } : {}) }),
      });
      await onReload();
      onNotify({ type: 'ok', text: `Expédition mise à jour (${nextStatus}).` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Mise à jour de l’expédition impossible.' });
    }
  }

  async function handleRefund(order: Order) {
    try {
      await apiRequest(`/orders/${order.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Remboursement back-office' }),
      });
      await onReload();
      onNotify({ type: 'ok', text: `Commande ${order.orderNumber} remboursée.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur remboursement.' });
    }
  }

  async function handleReturnDecision(request: ReturnRequest, decision: 'approved' | 'rejected') {
    const reason = window.prompt(
      decision === 'approved' ? 'Motif de validation du retour :' : 'Motif du refus :',
      decision === 'approved' ? 'Retour validé par le service opérations' : '',
    );
    if (!reason) return;
    try {
      await apiRequest(`/orders/returns/${request.id}/decision`, { method: 'POST', body: JSON.stringify({ decision, reason }) });
      await onReload();
      onNotify({ type: 'ok', text: `Retour ${decision === 'approved' ? 'approuvé' : 'refusé'}.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Décision impossible.' });
    }
  }

  async function handleReturnRefund(request: ReturnRequest) {
    const reason = window.prompt('Motif du remboursement :', 'Retour réceptionné et remboursé');
    if (!reason) return;
    try {
      await apiRequest(`/orders/returns/${request.id}/refund`, { method: 'POST', body: JSON.stringify({ reason }) });
      await onReload();
      onNotify({ type: 'ok', text: `Retour ${request.orderNumber} remboursé.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Remboursement impossible.' });
    }
  }

  async function handleReturnReceived(request: ReturnRequest) {
    try {
      await apiRequest(`/orders/returns/${request.id}/received`, { method: 'POST' });
      await onReload();
      onNotify({ type: 'ok', text: `Colis de retour ${request.orderNumber} réceptionné.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Réception du retour impossible.' });
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#4C1D95]">Commandes &amp; Paiements ({orders.length})</h1>
        <p className="text-sm text-slate-600">
          Ventilation multi-boutiques, confirmation séparée des paiements, avancement et avoirs.
        </p>
      </div>

      {canVerifyPayment && (
        <MobileMoneyReviewsPanel
          stores={stores}
          orders={orders}
          onPaymentChanged={onReload}
          onNotify={onNotify}
        />
      )}

      {shipmentOperations.alerts.length > 0 && (
        <section className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-900">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{shipmentOperations.alerts.length} expédition(s) à surveiller</strong><span>Conformité livraisons : {shipmentOperations.completionRate === null ? '—' : `${shipmentOperations.completionRate}%`}</span></div>
          <p className="mt-1">{shipmentOperations.alerts.slice(0, 3).map((shipment) => shipment.trackingNumber).join(', ')}{shipmentOperations.alerts.length > 3 ? '…' : ''}</p>
        </section>
      )}

      {returnRequests.length > 0 && (
        <section className="tb-dash-card overflow-x-auto">
          <div className="flex items-center justify-between border-b border-[#E9D7FF] bg-[#FAF5FF] px-4 py-3">
            <div><h2 className="font-display text-sm font-bold text-[#4C1D95]">File retours &amp; remboursements</h2><p className="text-[11px] text-slate-600">Chaque décision est journalisée et limitée à votre périmètre boutique.</p></div>
            <span className="rounded-full bg-orange-100 px-2 py-1 text-xs font-bold text-orange-700">{returnRequests.filter((request) => request.status === 'requested').length} à traiter</span>
          </div>
          <table className="w-full text-left text-xs"><thead className="border-b border-[#E9D7FF] text-[#4C1D95]"><tr><th className="px-4 py-3">Commande</th><th className="px-4 py-3">Motif</th><th className="px-4 py-3">Statut</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-[#E2E8F0]">{returnRequests.map((request) => <tr key={request.id}><td className="px-4 py-3 font-mono font-bold text-[#4C1D95]">{request.orderNumber}</td><td className="px-4 py-3">{request.reason}</td><td className="px-4 py-3">{request.status}{request.shipmentId && !request.returnReceivedAt ? ' · colis attendu' : request.returnReceivedAt ? ' · colis reçu' : ''}</td><td className="px-4 py-3 text-right">{canManage && request.status === 'requested' && <><button type="button" onClick={() => void handleReturnDecision(request, 'approved')} className="mr-3 text-emerald-700 hover:underline">Approuver</button><button type="button" onClick={() => void handleReturnDecision(request, 'rejected')} className="text-red-700 hover:underline">Refuser</button></>}{canManage && request.status === 'approved' && request.shipmentId && !request.returnReceivedAt && <button type="button" onClick={() => void handleReturnReceived(request)} className="mr-3 text-orange-700 hover:underline">Réceptionner</button>}{canManage && request.status === 'approved' && (!request.shipmentId || request.returnReceivedAt) && <button type="button" onClick={() => void handleReturnRefund(request)} className="text-[#4C1D95] hover:underline">Rembourser</button>}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      {orders.length === 0 ? (
        <div className="tb-dash-card p-10 text-center text-sm text-slate-500">
          Aucune commande enregistrée pour le moment.
        </div>
      ) : (
        <div className="tb-dash-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E9D7FF] bg-[#FAF5FF] text-[#4C1D95]">
              <tr>
                <th className="px-4 py-3 font-bold">N° Commande</th>
                <th className="px-4 py-3 font-bold">Client</th>
                <th className="px-4 py-3 font-bold">Boutiques</th>
                <th className="px-4 py-3 font-bold text-right">Total</th>
                <th className="px-4 py-3 font-bold">Statut</th>
                <th className="px-4 py-3 font-bold">Paiement</th>
                <th className="px-4 py-3 font-bold">Expédition</th>
                <th className="px-4 py-3 font-bold">SLA</th>
                <th className="px-4 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {orders.map((o) => (
                <tr key={o.id} className="transition-colors hover:bg-[#FAF5FF]/40">
                  <td className="px-4 py-3 font-mono font-bold text-[#4C1D95]">{o.orderNumber}</td>
                  <td className="px-4 py-3">{o.customerName}</td>
                  <td className="px-4 py-3 text-slate-600">{o.storeAllocations.map((a) => a.storeName).join(', ')}</td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-[#4C1D95]">
                    {formatAriary(o.totalAmount)}
                  </td>
                  <td className="px-4 py-3">
                    {canManage && nextOrderStatuses[o.status].length > 0 ? (
                      <select
                        value={o.status}
                        aria-label={`Statut commande ${o.orderNumber}`}
                        onChange={(e) => void handleStatusChange(o, e.target.value as OrderStatus)}
                        className="rounded-lg border border-[#E9D7FF] bg-white px-2 py-1 text-[11px] font-semibold text-[#4C1D95]"
                      >
                        <option value={o.status} disabled>{o.status}</option>
                        {nextOrderStatuses[o.status].map((status) => <option key={status} value={status}>{status}</option>)}
                      </select>
                    ) : (
                      <span className="rounded-[12px] bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {o.status}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-[12px] px-2.5 py-0.5 text-[11px] font-semibold ${
                        o.paymentStatus === 'paid'
                          ? 'bg-emerald-50 text-[#16A34A]'
                          : o.paymentStatus === 'refunded'
                            ? 'bg-red-50 text-[#DC2626]'
                            : 'bg-orange-50 text-[#F97316]'
                      }`}
                    >
                      {o.paymentStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {o.shipments?.length ? <div className="space-y-1.5">{o.shipments.map((shipment) => (
                      <div key={shipment.id} className="flex items-center gap-1.5 whitespace-nowrap">
                        {canManage && nextShipmentStatuses[shipment.status].length > 0 ? (
                          <select value={shipment.status} aria-label={`Statut expédition ${shipment.trackingNumber}`} onChange={(event) => void handleShipmentStatusChange(shipment.id, event.target.value as ShipmentStatus)} className="max-w-36 rounded-lg border border-[#E9D7FF] bg-white px-1.5 py-1 text-[10px] font-semibold text-[#4C1D95]">
                            <option value={shipment.status} disabled>{shipment.status}</option>
                            {nextShipmentStatuses[shipment.status].map((status) => <option key={status} value={status}>{status}</option>)}
                          </select>
                        ) : <span className="rounded-[12px] bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">{shipment.status}</span>}
                        <span className="font-mono text-[10px] text-slate-400">{shipment.trackingNumber}</span>
                      </div>
                    ))}</div> : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    {(() => {
                      const sla = getOrderSla(o, stores);
                      if (sla.state === 'not_applicable') return <span className="text-slate-400">—</span>;
                      const tone = sla.state === 'breached' ? 'bg-red-50 text-[#DC2626]' : sla.state === 'at_risk' ? 'bg-orange-50 text-[#F97316]' : 'bg-emerald-50 text-[#16A34A]';
                      const label = sla.state === 'breached' ? 'Dépassé' : sla.state === 'at_risk' ? 'À risque' : `Dans les temps · ${Math.max(0, sla.remainingMinutes ?? 0)} min`;
                      return <span title={`${sla.stage} · objectif ${sla.targetMinutes} min`} className={`rounded-[12px] px-2.5 py-0.5 text-[11px] font-semibold ${tone}`}>{label}</span>;
                    })()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2.5 font-semibold">
                      {canPrintOrderInvoice(o) && (
                        <button
                          type="button"
                          onClick={() => setInvoiceModalOrder(o)}
                          className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Facture
                        </button>
                      )}
                      {canManage && o.paymentStatus === 'pending' && o.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => handleConfirmPayment(o)}
                          className="text-[#4C1D95] hover:underline"
                        >
                          Confirmer paiement
                        </button>
                      )}
                      {canManage && o.status !== 'refunded' && (
                        <button type="button" onClick={() => handleRefund(o)} className="text-[#DC2626] hover:underline">
                          Rembourser
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {invoiceModalOrder && (
        <PrintableInvoiceModal
          order={invoiceModalOrder}
          onClose={() => setInvoiceModalOrder(null)}
        />
      )}
    </div>
  );
};

const CustomersSection: React.FC<{
  customers: Customer[];
  duplicates: { primary: Customer; duplicate: Customer; reason: string }[];
  canEdit: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ customers, duplicates, canEdit, onReload, onNotify }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState<'individual' | 'business'>('individual');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/customers', {
        method: 'POST',
        body: JSON.stringify({ name, email, phone, type }),
      });
      setName('');
      setEmail('');
      setPhone('');
      await onReload();
      onNotify({ type: 'ok', text: 'Client ajouté au CRM.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur création client.' });
    }
  }

  async function handleMerge(primaryId: string, duplicateId: string) {
    try {
      await apiRequest('/customers/merge', {
        method: 'POST',
        body: JSON.stringify({ primaryId, duplicateId }),
      });
      await onReload();
      onNotify({ type: 'ok', text: 'Doublons fusionnés avec conservation de l’historique.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur fusion.' });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#4C1D95]">CRM Clients ({customers.length})</h1>
        <p className="text-sm text-slate-600">
          Fiches particuliers/professionnels, adresses multiples, détection de doublons et fusion contrôlée.
        </p>
      </div>

      {duplicates.length > 0 && canEdit && (
        <div className="rounded-[16px] border border-[#F97316]/40 bg-orange-50 p-4">
          <h3 className="text-xs font-bold text-[#F97316]">Doublons détectés ({duplicates.length})</h3>
          <div className="mt-2 space-y-2 text-xs">
            {duplicates.map((d, idx) => (
              <div key={idx} className="flex items-center justify-between text-[#4C1D95]">
                <span>
                  {d.primary.name} ↔ {d.duplicate.name} ({d.reason})
                </span>
                <button
                  type="button"
                  onClick={() => handleMerge(d.primary.id, d.duplicate.id)}
                  className="rounded-[12px] bg-[#F97316] px-3 py-1 font-semibold text-white hover:bg-[#EA580C]"
                >
                  Fusionner
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {canEdit && (
        <form onSubmit={handleCreate} className="tb-dash-card grid grid-cols-1 gap-3 p-4 sm:grid-cols-5">
          <input
            type="text"
            required
            placeholder="Nom / Raison sociale"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          />
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          />
          <input
            type="tel"
            placeholder="Téléphone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'individual' | 'business')}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          >
            <option value="individual">Particulier</option>
            <option value="business">Professionnel</option>
          </select>
          <button
            type="submit"
            className="rounded-[12px] bg-[#6D28D9] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#5B21B6]"
          >
            Ajouter client
          </button>
        </form>
      )}

      <div className="tb-dash-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9D7FF] bg-[#FAF5FF] text-[#4C1D95]">
            <tr>
              <th className="px-4 py-3 font-bold">Client</th>
              <th className="px-4 py-3 font-bold">Contact</th>
              <th className="px-4 py-3 font-bold">Type</th>
              <th className="px-4 py-3 font-bold text-right">Commandes</th>
              <th className="px-4 py-3 font-bold text-right">CA Total</th>
              <th className="px-4 py-3 font-bold">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {customers.map((c) => (
              <tr key={c.id} className="transition-colors hover:bg-[#FAF5FF]/40">
                <td className="px-4 py-3 font-semibold text-[#4C1D95]">{c.name}</td>
                <td className="px-4 py-3 text-slate-600">
                  {c.phone} · {c.email}
                </td>
                <td className="px-4 py-3 text-slate-600">{c.type === 'business' ? 'Pro' : 'Particulier'}</td>
                <td className="px-4 py-3 text-right tabular-nums">{c.orderCount}</td>
                <td className="px-4 py-3 text-right font-bold tabular-nums text-[#4C1D95]">
                  {formatAriary(c.totalSpent)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-[12px] px-2.5 py-0.5 text-[11px] font-semibold ${
                      c.status === 'active' ? 'bg-emerald-50 text-[#16A34A]' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {c.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface ReportsSummaryResponse {
  revenueTotal: number;
  avgBasket: number;
  lowStockCount: number;
  searchAnalytics: SearchAnalyticsSummary;
  avgStoreResponseRate: number;
  activeReservationsCount: number;
  afterSalesOpenCount: number;
  b2bRfqsCount: number;
}

const PosReportsSection: React.FC<{ sessions: PosSession[]; orders: Order[] }> = ({ sessions, orders }) => {
  const [summary, setSummary] = useState<ReportsSummaryResponse | null>(null);

  useEffect(() => {
    void apiRequest<ReportsSummaryResponse>('/reports/summary')
      .then((res) => setSummary(res))
      .catch(() => undefined);
  }, []);

  function exportOrdersCsv() {
    const header = ['OrderNumber', 'Date', 'Source', 'Client', 'Status', 'Payment', 'TotalAr'];
    const rows = orders.map((o) => [
      o.orderNumber,
      o.createdAt,
      o.source,
      `"${o.customerName.replace(/"/g, '""')}"`,
      o.status,
      o.paymentStatus,
      String(o.totalAmount),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `techboutique-commandes-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#4C1D95]">Caisse, KPI Marketplace &amp; Rapports</h1>
          <p className="text-sm text-slate-600">
            Suivi des encaissements POS, performance recherche, réservations stock et activité B2B / SAV.
          </p>
        </div>
        <button
          type="button"
          onClick={exportOrdersCsv}
          className="tb-active-btn inline-flex items-center gap-1.5 rounded-[12px] px-4 py-2 text-xs font-semibold"
        >
          <Download className="h-3.5 w-3.5" />
          Exporter commandes CSV ({orders.length})
        </button>
      </div>

      {summary && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="tb-dash-card p-4">
              <p className="text-xs text-slate-500">CA confirmé (GMV)</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#4C1D95]">
                {formatAriary(summary.revenueTotal)}
              </p>
            </div>
            <div className="tb-dash-card p-4">
              <p className="text-xs text-slate-500">Panier moyen</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#4C1D95]">
                {formatAriary(summary.avgBasket)}
              </p>
            </div>
            <div className="tb-dash-card p-4">
              <p className="text-xs text-slate-500">Recherches sans résultat</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#F97316]">
                {summary.searchAnalytics.zeroResultRate}% ({summary.searchAnalytics.zeroResultCount}/
                {summary.searchAnalytics.totalSearches})
              </p>
            </div>
            <div className="tb-dash-card p-4">
              <p className="text-xs text-slate-500">Taux réponse moyen boutiques</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#16A34A]">
                {summary.avgStoreResponseRate}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="tb-dash-card p-4 text-xs">
              <p className="text-slate-500">Réservations panier actives (15 min)</p>
              <p className="mt-1 font-display text-lg font-bold text-[#4C1D95]">{summary.activeReservationsCount}</p>
            </div>
            <div className="tb-dash-card p-4 text-xs">
              <p className="text-slate-500">Dossiers SAV ouverts</p>
              <p className="mt-1 font-display text-lg font-bold text-[#6D28D9]">{summary.afterSalesOpenCount}</p>
            </div>
            <div className="tb-dash-card p-4 text-xs">
              <p className="text-slate-500">Appels d’offres B2B (RFQ)</p>
              <p className="mt-1 font-display text-lg font-bold text-[#4C1D95]">{summary.b2bRfqsCount}</p>
            </div>
          </div>

          {summary.searchAnalytics.topZeroQueries.length > 0 && (
            <div className="tb-dash-card p-4 text-xs">
              <h2 className="font-bold text-[#4C1D95]">Top requêtes sans résultat (opportunités catalogue)</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {summary.searchAnalytics.topZeroQueries.map((item) => (
                  <span
                    key={item.query}
                    className="rounded-xl border border-[#F97316]/30 bg-orange-50 px-3 py-1 font-semibold text-[#F97316]"
                  >
                    « {item.query} » · {item.count}×
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {sessions.map((s) => (
          <div key={s.id} className="tb-dash-card p-5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#4C1D95]">{s.cashierName}</span>
              <span
                className={`rounded-[12px] px-2.5 py-0.5 font-semibold ${
                  s.status === 'open' ? 'bg-emerald-50 text-[#16A34A]' : 'bg-[#FAF5FF] text-[#4C1D95]'
                }`}
              >
                {s.status}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-slate-600">
              <span>Fond initial : {formatAriary(s.openingFloat)}</span>
              <span>Ventes : {s.salesCount}</span>
              <span>Espèces : {formatAriary(s.totalCash)}</span>
              <span>Mobile Money : {formatAriary(s.totalMobileMoney)}</span>
              <span>Carte : {formatAriary(s.totalCard)}</span>
              <span>Crédit : {formatAriary(s.totalCredit)}</span>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs font-medium text-slate-500 tabular-nums">Total commandes traitées : {orders.length}</p>
    </div>
  );
};

const UsersSection: React.FC<{
  staffUser: PublicStaffUser;
  users: PublicStaffUser[];
  stores: Store[];
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ staffUser, users, stores, onReload, onNotify }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('CASHIER');
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Stores an ADMIN can assign are limited to their own; a SUPERADMIN can assign any.
  const assignableStores = useMemo(
    () => (staffUser.role === 'SUPERADMIN' ? stores : stores.filter((s) => staffUser.storeIds.includes(s.id))),
    [stores, staffUser],
  );

  function toggleStore(storeId: string) {
    setSelectedStoreIds((prev) =>
      prev.includes(storeId) ? prev.filter((id) => id !== storeId) : [...prev, storeId],
    );
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (selectedStoreIds.length === 0) {
      onNotify({ type: 'err', text: 'Sélectionnez au moins une boutique à attribuer.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, role, storeIds: selectedStoreIds }),
      });
      setName('');
      setEmail('');
      setPassword('');
      setSelectedStoreIds([]);
      setRole('CASHIER');
      await onReload();
      onNotify({ type: 'ok', text: 'Compte créé avec mot de passe haché et boutiques attribuées.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur création utilisateur.' });
    } finally {
      setSubmitting(false);
    }
  }

  const storeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of stores) map.set(s.id, s.name);
    return map;
  }, [stores]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#4C1D95]">Utilisateurs &amp; Permissions RBAC</h1>
        <p className="text-sm text-slate-600">
          Gestion des accès par boutique et permissions explicites.
          {staffUser.role === 'ADMIN' && ' Vous pouvez créer uniquement des comptes Manager et Caissier pour vos boutiques.'}
        </p>
      </div>

      <form onSubmit={handleCreateUser} className="tb-dash-card space-y-3 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Nom complet"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          />
          <input
            type="email"
            required
            placeholder="email@techboutique.mg"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          />
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="Mot de passe (8+ car., lettres & chiffres)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as StaffRole)}
            className="rounded-[12px] border border-[#E9D7FF] px-3 py-2 text-xs text-[#4C1D95]"
          >
            <option value="CASHIER">CASHIER</option>
            <option value="MANAGER">MANAGER</option>
          </select>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-semibold text-[#4C1D95]">Boutiques attribuées</p>
          <div className="flex flex-wrap gap-2">
            {assignableStores.map((s) => {
              const active = selectedStoreIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleStore(s.id)}
                  className={`rounded-[12px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#4C1D95] bg-[#4C1D95] text-white'
                      : 'border-[#E9D7FF] bg-white text-[#4C1D95] hover:bg-[#FAF5FF]'
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
            {assignableStores.length === 0 && (
              <span className="text-xs text-slate-400">Aucune boutique disponible à attribuer.</span>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="tb-active-btn rounded-[12px] px-4 py-2 text-xs font-semibold disabled:opacity-50"
        >
          {submitting ? 'Création…' : 'Créer compte'}
        </button>
      </form>

      <div className="tb-dash-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9D7FF] bg-[#FAF5FF] text-[#4C1D95]">
            <tr>
              <th className="px-4 py-3 font-bold">Nom</th>
              <th className="px-4 py-3 font-bold">Email</th>
              <th className="px-4 py-3 font-bold">Rôle</th>
              <th className="px-4 py-3 font-bold">Boutiques</th>
              <th className="px-4 py-3 font-bold">Permissions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {users.map((u) => (
              <tr key={u.id} className="transition-colors hover:bg-[#FAF5FF]/40">
                <td className="px-4 py-3 font-semibold text-[#4C1D95]">{u.name}</td>
                <td className="px-4 py-3 font-mono text-slate-600">{u.email}</td>
                <td className="px-4 py-3 font-bold text-[#4C1D95]">{u.role}</td>
                <td className="px-4 py-3 text-slate-600">
                  {u.storeIds.map((id) => storeNameById.get(id) ?? id).join(', ')}
                </td>
                <td className="px-4 py-3 text-slate-500">{u.permissions.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const SuperadminStoresSection: React.FC<{
  staffUser: PublicStaffUser;
  stores: Store[];
  snapshot: CatalogSnapshot;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ staffUser, stores, snapshot, onReload, onNotify }) => {
  const [viewMode, setViewMode] = useState<'governance' | 'directory'>('governance');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Antananarivo');
  const [specialty, setSpecialty] = useState('');
  const [initialPlan, setInitialPlan] = useState<SubscriptionPlan>('trial');
  const [query, setQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'published' | 'draft' | 'suspended'>('all');
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const setBusy = (id: string, active: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (active) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const isStoreSuspended = (s: Store) => s.lifecycle === 'SUSPENDUE' || s.status === 'inactive';

  const filteredStores = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stores.filter((s) => {
      const suspended = isStoreSuspended(s);
      if (filterStatus === 'published' && (!s.published || suspended)) return false;
      if (filterStatus === 'draft' && (s.published || suspended)) return false;
      if (filterStatus === 'suspended' && !suspended) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.specialty || '').toLowerCase().includes(q)
      );
    });
  }, [stores, query, filterStatus]);

  async function handleCreateStore(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/stores', {
        method: 'POST',
        body: JSON.stringify({ name, city, specialty, subscriptionPlan: initialPlan }),
      });
      setName('');
      setSpecialty('');
      await onReload();
      onNotify({ type: 'ok', text: 'Nouvelle boutique créée (brouillon) — publiez-la pour la rendre visible.' });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur création boutique.' });
    }
  }

  async function togglePublish(store: Store) {
    setBusy(store.id, true);
    try {
      await apiRequest(`/stores/${store.id}/publish`, { method: 'PUT' });
      await onReload();
      onNotify({ type: 'ok', text: store.published ? `${store.name} dépubliée.` : `${store.name} publiée.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur publication.' });
    } finally {
      setBusy(store.id, false);
    }
  }

  async function updateStoreGovernance(
    store: Store,
    patch: { status?: 'active' | 'inactive'; verified?: boolean; subscriptionPlan?: SubscriptionPlan },
    okMessage: string,
  ) {
    setBusy(store.id, true);
    try {
      await apiRequest(`/stores/${store.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await onReload();
      onNotify({ type: 'ok', text: okMessage });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur mise à jour boutique.' });
    } finally {
      setBusy(store.id, false);
    }
  }

  const publishedCount = stores.filter((s) => s.published && !isStoreSuspended(s)).length;
  const suspendedCount = stores.filter((s) => isStoreSuspended(s)).length;
  const draftCount = stores.filter((s) => !s.published && !isStoreSuspended(s)).length;

  return (
    <div className="space-y-6">
      <div className="rounded-[16px] bg-gradient-to-r from-[#5B21B6] via-[#7C3AED] to-[#0891B2] p-6 text-white shadow-[0_6px_18px_rgba(109,40,217,0.25)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex rounded-[12px] bg-[#FACC15] px-2.5 py-0.5 text-[11px] font-bold text-[#061A2C]">
              Console Superadmin
            </span>
            <h1 className="mt-2 font-display text-2xl font-bold">Boutiques partenaires ({stores.length})</h1>
            <p className="mt-1 text-sm text-slate-200">
              {publishedCount} publiée(s) · {draftCount} brouillon(s) · {suspendedCount} suspendue(s)
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-white/10 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('governance')}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                viewMode === 'governance' ? 'bg-white text-[#5B21B6]' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              Gouvernance &amp; Statuts
            </button>
            <button
              type="button"
              onClick={() => setViewMode('directory')}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                viewMode === 'directory' ? 'bg-white text-[#5B21B6]' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              Répertoire avancé
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'directory' ? (
        <BoutiquesView staffUser={staffUser} />
      ) : (
        <>
          <form onSubmit={handleCreateStore} className="tb-dash-card grid grid-cols-1 gap-3 border-[#8B5CF6]/40 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              required
              placeholder="Nom de la boutique"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-[12px] border border-[#E9D7FF] bg-white px-3 py-2 text-xs text-[#4C1D95] dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              placeholder="Ville"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-[12px] border border-[#E9D7FF] bg-white px-3 py-2 text-xs text-[#4C1D95] dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              placeholder="Spécialité"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="rounded-[12px] border border-[#E9D7FF] bg-white px-3 py-2 text-xs text-[#4C1D95] dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              value={initialPlan}
              onChange={(e) => setInitialPlan(e.target.value as SubscriptionPlan)}
              className="rounded-[12px] border border-[#E9D7FF] bg-white px-3 py-2 text-xs text-[#4C1D95] dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="trial">Plan Essai (0 Ar)</option>
              <option value="essentiel">Plan Essentiel</option>
              <option value="professionnel">Plan Professionnel</option>
              <option value="entreprise">Plan Entreprise</option>
            </select>
            <button
              type="submit"
              className="rounded-[12px] bg-[#6D28D9] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(109,40,217,0.28)] transition-all duration-180 hover:bg-[#5B21B6]"
            >
              Créer boutique (brouillon)
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher une boutique, ville ou spécialité..."
                className="w-full rounded-xl border border-[#E5E7EB] bg-white py-2 pr-3 pl-8 text-xs focus:border-[#6D28D9] focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {([
                { id: 'all', label: `Toutes (${stores.length})` },
                { id: 'published', label: `Publiées (${publishedCount})` },
                { id: 'draft', label: `Brouillons (${draftCount})` },
                { id: 'suspended', label: `Suspendues (${suspendedCount})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterStatus(tab.id)}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                    filterStatus === tab.id
                      ? 'bg-[#6D28D9] text-white'
                      : 'border border-[#E5E7EB] bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {filteredStores.map((s) => {
              const isBusy = busyIds.has(s.id);
              const suspended = isStoreSuspended(s);
              const productCount = snapshot.products.filter((p) => p.storeId === s.id).length;
              return (
                <div key={s.id} className="tb-dash-card tb-dash-card-hover flex flex-col gap-4 p-4 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                        {s.image ? (
                          <img src={s.image} alt={s.name} className="h-full w-full object-cover" />
                        ) : (
                          <StoreIcon className="h-5 w-5 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className={`truncate font-bold text-sm ${suspended ? 'text-red-600' : s.published ? 'text-[#4C1D95] dark:text-white' : 'text-[#92400E]'}`}>
                          {s.name}
                        </p>
                        <p className="truncate text-slate-500 dark:text-slate-400">
                          {s.city} · {s.specialty || 'Commerce général'} · {productCount} produit(s)
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        suspended
                          ? 'bg-red-100 text-red-700'
                          : s.published
                            ? 'bg-[#D1FAE5] text-[#166534]'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}>
                        {suspended ? 'Suspendue' : s.published ? 'Publiée' : 'Brouillon'}
                      </span>
                      {s.verified && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#061A2C] px-2.5 py-0.5 text-[10px] font-bold text-[#FACC15]">
                          <CheckCircle2 className="h-3 w-3 text-[#22C55E]" />
                          Vérifiée
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Plan :</span>
                      <select
                        value={s.subscriptionPlan}
                        disabled={isBusy}
                        onChange={(e) =>
                          void updateStoreGovernance(
                            s,
                            { subscriptionPlan: e.target.value as SubscriptionPlan },
                            `Plan de ${s.name} mis à jour.`,
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#0A2540] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="trial">Essai</option>
                        <option value="essentiel">Essentiel</option>
                        <option value="professionnel">Professionnel</option>
                        <option value="entreprise">Entreprise</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateStoreGovernance(
                            s,
                            { verified: !s.verified },
                            s.verified ? `Badge vérifié retiré pour ${s.name}.` : `${s.name} marquée comme vérifiée.`,
                          )
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        {s.verified ? 'Retirer vérif.' : 'Vérifier'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateStoreGovernance(
                            s,
                            { status: suspended ? 'active' : 'inactive' },
                            suspended ? `${s.name} réactivée.` : `${s.name} suspendue.`,
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                          suspended
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                        }`}
                      >
                        {suspended ? 'Réactiver' : 'Suspendre'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || suspended}
                        onClick={() => void togglePublish(s)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                          s.published
                            ? 'bg-red-50 text-[#DC2626] hover:bg-red-100'
                            : 'bg-[#D1FAE5] text-[#166534] hover:bg-emerald-200'
                        }`}
                      >
                        {isBusy ? '…' : s.published ? 'Dépublier' : 'Publier'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredStores.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                Aucune boutique ne correspond à ces filtres.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const SuperadminSubscriptionsSection: React.FC<{
  stores: Store[];
  subscriptions: SubscriptionRecord[];
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ stores, subscriptions, onReload, onNotify }) => {
  const [showForm, setShowForm] = useState(false);
  const [editSub, setEditSub] = useState<SubscriptionRecord | null>(null);
  const [newPlan, setNewPlan] = useState<SubscriptionPlan>('essentiel');
  const [newStoreId, setNewStoreId] = useState('');
  const [newMonthlyFee, setNewMonthlyFee] = useState('45000');
  const [newStatus, setNewStatus] = useState<SubscriptionStatus>('active');
  const [newRenewalDate, setNewRenewalDate] = useState('');
  const [saving, setSaving] = useState(false);

  const planCatalog = useMemo(() => {
    const map = new Map<SubscriptionPlan, ReturnType<typeof getSubscriptionPlanCatalog>>();
    for (const p of ['trial', 'essentiel', 'professionnel', 'entreprise'] as const) {
      map.set(p, getSubscriptionPlanCatalog(p));
    }
    return map;
  }, []);

  const summary = useMemo(() => {
    const active = subscriptions.filter((s) => s.status === 'active');
    const trial = subscriptions.filter((s) => s.status === 'trial');
    const alerts = subscriptions.filter((s) => s.status === 'past_due' || s.status === 'suspended');
    const mrr = active.reduce((sum, s) => sum + (s.monthlyFee || 0), 0);
    return { activeCount: active.length, trialCount: trial.length, alertCount: alerts.length, mrr };
  }, [subscriptions]);

  function openCreateForm() {
    const withoutSub = stores.find((st) => !subscriptions.some((sub) => sub.storeId === st.id));
    const defaultPlan: SubscriptionPlan = 'essentiel';
    const cat = planCatalog.get(defaultPlan);
    setEditSub(null);
    setNewStoreId(withoutSub?.id ?? stores[0]?.id ?? '');
    setNewPlan(defaultPlan);
    setNewMonthlyFee(String(cat?.monthlyFee ?? 0));
    setNewStatus('active');
    setNewRenewalDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
    setShowForm(true);
  }

  function openEditForm(sub: SubscriptionRecord) {
    setEditSub(sub);
    setNewStoreId(sub.storeId);
    setNewPlan(sub.plan);
    setNewMonthlyFee(String(sub.monthlyFee));
    setNewStatus(sub.status);
    setNewRenewalDate(sub.renewalDate);
    setShowForm(true);
  }

  async function saveSubscription() {
    setSaving(true);
    try {
      const body = {
        storeId: newStoreId,
        plan: newPlan,
        monthlyFee: Number(newMonthlyFee) || 0,
        status: newStatus,
        renewalDate: newRenewalDate || undefined,
      };
      if (editSub) {
        await apiRequest(`/subscriptions/${editSub.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        onNotify({ type: 'ok', text: `Abonnement ${editSub.storeName} mis à jour.` });
      } else {
        await apiRequest('/subscriptions', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        onNotify({ type: 'ok', text: 'Nouvel abonnement créé.' });
      }
      setShowForm(false);
      setEditSub(null);
      await onReload();
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur enregistrement abonnement.' });
    } finally {
      setSaving(false);
    }
  }

  async function quickUpdateSub(sub: SubscriptionRecord, patch: { status?: SubscriptionStatus; renewalDate?: string }, label: string) {
    try {
      await apiRequest(`/subscriptions/${sub.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await onReload();
      onNotify({ type: 'ok', text: `${sub.storeName} : ${label}` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur mise à jour statut.' });
    }
  }

  function planBadge(plan: SubscriptionPlan) {
    const cat = planCatalog.get(plan);
    const colors: Record<SubscriptionPlan, string> = {
      trial: 'bg-[#FEF3C7] text-[#92400E]',
      essentiel: 'bg-[#DBEAFE] text-[#1D4ED8]',
      professionnel: 'bg-[#EDE9FE] text-[#5B21B6]',
      entreprise: 'bg-[#FCE7F3] text-[#BE185D]',
    };
    return (
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${colors[plan]}`}>
        {cat?.label || plan}
      </span>
    );
  }

  function statusBadge(status: SubscriptionStatus) {
    const colors: Record<SubscriptionStatus, string> = {
      trial: 'bg-[#FEF3C7] text-[#92400E]',
      active: 'bg-[#D1FAE5] text-[#166534]',
      past_due: 'bg-[#FEE2E2] text-[#991B1B]',
      suspended: 'bg-[#F3F4F6] text-[#4B5563]',
    };
    const labels: Record<SubscriptionStatus, string> = {
      trial: 'Essai',
      active: 'Actif',
      past_due: 'Impayé',
      suspended: 'Suspendu',
    };
    return (
      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${colors[status]}`}>
        {labels[status] || status}
      </span>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-[16px] bg-gradient-to-r from-[#5B21B6] via-[#7C3AED] to-[#0891B2] p-6 text-white shadow-[0_6px_18px_rgba(109,40,217,0.25)]">
        <span className="inline-flex rounded-[12px] bg-[#FACC15] px-2.5 py-0.5 text-[11px] font-bold text-[#061A2C]">
          Console Superadmin
        </span>
        <h1 className="mt-2 font-display text-2xl font-bold">Abonnements SaaS</h1>
        <p className="mt-1 text-sm text-slate-200">Facturation, renouvellements et plans des boutiques TechBoutique.</p>
      </div>

      {/* KPIs Abonnements */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase text-slate-400">MRR Actif</p>
          <p className="mt-1 font-display text-xl font-bold text-[#0A2540] dark:text-white">{formatAriary(summary.mrr)}</p>
        </div>
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase text-slate-400">Actifs</p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-600">{summary.activeCount}</p>
        </div>
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase text-slate-400">En essai</p>
          <p className="mt-1 font-display text-xl font-bold text-amber-600">{summary.trialCount}</p>
        </div>
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase text-slate-400">Impayés / Suspendus</p>
          <p className="mt-1 font-display text-xl font-bold text-red-600">{summary.alertCount}</p>
        </div>
      </div>

      {/* Catalogue des plans CDC */}
      <div className="tb-dash-card">
        <h2 className="font-display text-sm font-bold text-[#0A2540] mb-3">Catalogue des offres</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {(['trial', 'essentiel', 'professionnel', 'entreprise'] as const).map((plan) => {
            const cat = planCatalog.get(plan);
            if (!cat) return null;
            return (
              <div
                key={plan}
                className={`rounded-xl border p-3 ${
                  plan === 'trial' ? 'border-[#F59E0B]/40 bg-[#FFFBEB]' : 'border-[#E5E7EB] bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-[#0A2540]">{cat.label}</span>
                  {plan === 'trial' && (
                    <span className="text-[10px] font-bold text-[#92400E] bg-[#FEF3C7] px-1.5 py-0.5 rounded">Essai</span>
                  )}
                </div>
                <div className="text-2xl font-bold text-[#0A2540] mb-1">{formatAriary(cat.monthlyFee)} /mois</div>
                {cat.annualFee > 0 && (
                  <div className="text-xs text-slate-500 mb-1">
                    {formatAriary(cat.annualFee)} /an
                  </div>
                )}
                <ul className="text-xs text-slate-600 space-y-0.5 mb-2">
                  <li>• {cat.quotaUsers} utilisateur(s)</li>
                  <li>• {cat.quotaProducts === null ? 'Catalogue illimité' : cat.quotaProducts + ' produit(s)'}</li>
                  <li>• {cat.quotaSales === null ? 'Ventes sans quota' : cat.quotaSales + ' vente(s)'}</li>
                </ul>
                <p className="text-[10px] text-slate-500">{cat.description}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Formulaire création / modification */}
      {showForm && (
        <div className="tb-dash-card p-4 border-[#8B5CF6]/40">
          <h2 className="font-display text-sm font-bold text-[#0A2540] mb-3">
            {editSub ? `Modifier l’abonnement — ${editSub.storeName}` : 'Créer un abonnement boutique'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Boutique</label>
              <select
                value={newStoreId}
                disabled={Boolean(editSub)}
                onChange={(e) => setNewStoreId(e.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs focus:border-[#5B21B6] focus:outline-none disabled:bg-slate-100"
              >
                {stores.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.city})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Plan</label>
              <select
                value={newPlan}
                onChange={(e) => {
                  const p = e.target.value as SubscriptionPlan;
                  setNewPlan(p);
                  const cat = planCatalog.get(p);
                  if (cat) setNewMonthlyFee(String(cat.monthlyFee));
                }}
                className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs focus:border-[#5B21B6] focus:outline-none"
              >
                {(['trial', 'essentiel', 'professionnel', 'entreprise'] as const).map((p) => {
                  const cat = planCatalog.get(p)!;
                  return (
                    <option key={p} value={p}>
                      {cat.label} ({formatAriary(cat.monthlyFee)}/mois)
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Mensualité (Ar)</label>
              <input
                type="number"
                min={0}
                value={newMonthlyFee}
                onChange={(e) => setNewMonthlyFee(e.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs focus:border-[#5B21B6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Statut</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as SubscriptionStatus)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs focus:border-[#5B21B6] focus:outline-none"
              >
                <option value="trial">Essai</option>
                <option value="active">Actif</option>
                <option value="past_due">Impayé</option>
                <option value="suspended">Suspendu</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Renouvellement</label>
              <input
                type="date"
                value={newRenewalDate}
                onChange={(e) => setNewRenewalDate(e.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs focus:border-[#5B21B6] focus:outline-none"
              />
            </div>
            <div className="md:col-span-2 lg:col-span-5 flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditSub(null);
                }}
                className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-[#F3F4F6]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={saving || !newStoreId}
                onClick={() => void saveSubscription()}
                className="rounded-xl bg-[#5B21B6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4C1D95] disabled:opacity-50"
              >
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tableau des abonnements */}
      <div className="tb-dash-card overflow-x-auto">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="font-display text-sm font-bold text-[#0A2540]">Abonnements boutiques ({subscriptions.length})</h2>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#0A2540] hover:bg-[#F3F4F6]"
          >
            <Plus className="h-3.5 w-3.5" /> Nouvel abonnement
          </button>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[#374151]">
            <tr>
              <th className="px-4 py-3 font-bold">Boutique</th>
              <th className="px-4 py-3 font-bold">Plan</th>
              <th className="px-4 py-3 font-bold text-right">Mensualité</th>
              <th className="px-4 py-3 font-bold">Renouvellement</th>
              <th className="px-4 py-3 font-bold">Statut</th>
              <th className="px-4 py-3 font-bold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {subscriptions.map((sub) => (
              <tr key={sub.id} className="transition-colors hover:bg-[#F9FAFB]">
                <td className="px-4 py-3 font-semibold text-[#0A2540]">{sub.storeName}</td>
                <td className="px-4 py-3">{planBadge(sub.plan)}</td>
                <td className="px-4 py-3 text-right font-bold tabular-nums text-[#0A2540]">
                  {formatAriary(sub.monthlyFee)}
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-500">{sub.renewalDate}</td>
                <td className="px-4 py-3">{statusBadge(sub.status)}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      const nextDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
                      void quickUpdateSub(sub, { status: 'active', renewalDate: nextDate }, `renouvelé jusqu’au ${nextDate}`);
                    }}
                    className="mr-1.5 rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    +30j
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void quickUpdateSub(
                        sub,
                        { status: sub.status === 'active' ? 'suspended' : 'active' },
                        sub.status === 'active' ? 'suspendu' : 'réactivé',
                      )
                    }
                    className={`mr-1.5 rounded-lg px-2 py-1 text-[10px] font-semibold ${
                      sub.status === 'active'
                        ? 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                        : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                    }`}
                  >
                    {sub.status === 'active' ? 'Suspendre' : 'Activer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(sub)}
                    aria-label={`Modifier ${sub.storeName}`}
                    className="rounded-full p-1.5 text-slate-400 hover:bg-[#F3F4F6] hover:text-[#5B21B6] transition-colors align-middle"
                  >
                    <EditIcon className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {subscriptions.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Aucun abonnement enregistré. Cliquez sur « Nouvel abonnement » pour en créer un.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const AuditSection: React.FC<{ logs: AuditLog[] }> = ({ logs }) => (
  <div className="space-y-5">
    <div>
      <h1 className="font-display text-2xl font-bold text-[#4C1D95]">Journal d’audit immuable</h1>
      <p className="text-sm text-slate-600">Traçabilité complète des opérations sensibles.</p>
    </div>
    <div className="tb-dash-card overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-[#E9D7FF] bg-[#FAF5FF] text-[#4C1D95]">
          <tr>
            <th className="px-4 py-3 font-bold">Horodatage</th>
            <th className="px-4 py-3 font-bold">Action</th>
            <th className="px-4 py-3 font-bold">Acteur</th>
            <th className="px-4 py-3 font-bold">Détail</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2E8F0]">
          {logs.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                Aucune entrée d’audit enregistrée pour le moment.
              </td>
            </tr>
          ) : (
            logs.map((l) => (
              <tr key={l.id} className="transition-colors hover:bg-[#FAF5FF]/40">
                <td className="px-4 py-2.5 font-mono text-slate-500">
                  {new Date(l.createdAt).toLocaleString('fr-FR')}
                </td>
                <td className="px-4 py-2.5 font-mono font-semibold text-[#4C1D95]">
                  {l.entityType}.{l.action}
                </td>
                <td className="px-4 py-2.5 text-slate-700">{l.actorName}</td>
                <td className="px-4 py-2.5 text-slate-600">{l.summary}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  </div>
);

const CatalogueOverviewSection: React.FC<{
  snapshot: CatalogSnapshot | null;
  products: Product[];
  categories: Category[];
  stock: StockRecord[];
  onSelectModule: (m: ModuleId) => void;
}> = ({ snapshot, products, categories, stock, onSelectModule }) => {
  const totalProducts = products.length;
  const totalCategories = categories.length;
  const totalAttributes = useMemo(() => {
    const keys = new Set<string>();
    for (const cat of categories) {
      for (const attr of cat.attributes ?? []) {
        const key = (attr.key || attr.label || '').trim().toLowerCase();
        if (key) keys.add(key);
      }
    }
    return keys.size;
  }, [categories]);
  const stockRecords = stock.length > 0 ? stock : (snapshot?.stock ?? []);
  const lowStock = stockRecords.filter((s) => s.available < s.alertThreshold).length;

  const moduleCards: {
    id: ModuleId;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    tileClass: string;
  }[] = [
    {
      id: 'products',
      label: 'Produits & variantes',
      subtitle: 'Gérer les articles',
      icon: Box,
      tileClass: 'bg-[#EDF3FF] text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400',
    },
    {
      id: 'categories',
      label: 'Catégories',
      subtitle: 'Organiser le catalogue',
      icon: Folder,
      tileClass: 'bg-[#F3ECFF] text-[#7C3AED] dark:bg-violet-950/60 dark:text-violet-400',
    },
    {
      id: 'attributes',
      label: 'Attributs',
      subtitle: 'Définir les caractéristiques',
      icon: Tag,
      tileClass: 'bg-[#ECF6FF] text-[#2563EB] dark:bg-sky-950/60 dark:text-sky-400',
    },
    {
      id: 'units',
      label: 'Unités',
      subtitle: 'Gérer les unités',
      icon: Scale,
      tileClass: 'bg-[#F3ECFF] text-[#7C3AED] dark:bg-violet-950/60 dark:text-violet-400',
    },
    {
      id: 'ranges',
      label: 'Gammes',
      subtitle: 'Regrouper les produits',
      icon: Layers,
      tileClass: 'bg-[#EDF3FF] text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400',
    },
  ];

  const kpiCards: {
    id: ModuleId;
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    iconClass: string;
  }[] = [
    {
      id: 'products',
      label: 'Produits',
      value: totalProducts,
      icon: Box,
      iconClass: 'bg-[#EDF3FF] text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400',
    },
    {
      id: 'categories',
      label: 'Catégories',
      value: totalCategories,
      icon: Folder,
      iconClass: 'bg-[#F3ECFF] text-[#7C3AED] dark:bg-violet-950/60 dark:text-violet-400',
    },
    {
      id: 'attributes',
      label: 'Attributs',
      value: totalAttributes,
      icon: Tag,
      iconClass: 'bg-[#ECF6FF] text-[#2563EB] dark:bg-sky-950/60 dark:text-sky-400',
    },
    {
      id: 'stock',
      label: 'Stock faible',
      value: lowStock,
      icon: AlertTriangle,
      iconClass:
        lowStock > 0
          ? 'bg-[#FFF3EB] text-[#EA580C] dark:bg-orange-950/60 dark:text-orange-400'
          : 'bg-[#F3ECFF] text-[#7C3AED] dark:bg-violet-950/60 dark:text-violet-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Fil d'Ariane" className="flex flex-wrap items-center gap-2 text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
        <button
          type="button"
          onClick={() => onSelectModule('dashboard')}
          aria-label="Accueil tableau de bord"
          className="inline-flex items-center hover:text-[#2563EB] transition-colors"
        >
          <Home className="h-4 w-4" />
        </button>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <span className="font-semibold text-[#2563EB] dark:text-blue-400">Catalogue &amp; produits</span>
        <span className="text-slate-400" aria-hidden="true">/</span>
        <span className="font-medium text-slate-700 dark:text-slate-300">Vue d&apos;ensemble</span>
      </nav>

      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-[#E9EEFD] text-[#2563EB] dark:bg-indigo-950/60 dark:text-indigo-400">
            <Layers className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={1.85} />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0B162C] dark:text-white">
              Catalogue &amp; produits
            </h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Gérez les éléments de votre catalogue
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSelectModule('products')}
          className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#1D4ED8]"
        >
          <Plus className="h-4 w-4" />
          <span>Ajouter un produit</span>
        </button>
      </div>

      {/* Module navigation cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
        {moduleCards.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectModule(item.id)}
              className="group flex items-center justify-between gap-4 rounded-2xl border border-[#E4E9F4] bg-white p-5 text-left shadow-[0_4px_18px_rgba(15,23,42,0.035)] transition-all duration-150 hover:border-[#C7D7FE] hover:shadow-[0_8px_24px_rgba(37,99,235,0.09)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] dark:border-slate-800 dark:bg-[#0F1A2E]"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${item.tileClass}`}>
                  <Icon className="h-6 w-6" strokeWidth={1.8} />
                </span>
                <div className="min-w-0">
                  <span className="block truncate font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                    {item.label}
                  </span>
                  <span className="mt-0.5 block truncate text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
                    {item.subtitle}
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#2563EB] dark:text-slate-500" />
            </button>
          );
        })}
      </div>

      {/* Bottom KPI summary cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 sm:gap-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onSelectModule(card.id)}
              className="group flex items-center gap-3.5 rounded-2xl border border-[#E4E9F4] bg-white p-4 sm:p-5 text-left shadow-[0_4px_18px_rgba(15,23,42,0.035)] transition-all duration-150 hover:border-[#C7D7FE] hover:shadow-[0_8px_24px_rgba(37,99,235,0.09)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] dark:border-slate-800 dark:bg-[#0F1A2E]"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${card.iconClass}`}>
                <Icon className="h-5 w-5" strokeWidth={1.85} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs sm:text-[13px] font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
                <p className="mt-0.5 font-display text-xl sm:text-[22px] font-bold tracking-tight tabular-nums text-[#0B162C] dark:text-white">
                  {card.value}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
