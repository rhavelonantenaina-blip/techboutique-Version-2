import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Download, Menu, Moon, ShoppingBag, Sun, Wifi, WifiOff, X } from 'lucide-react';
import type {
  CatalogSnapshot,
  Customer,
  Order,
  Product,
  ProductVariant,
  PublicClientAccount,
  PublicStaffUser,
  Store,
} from '../../shared/types.ts';
import { CartDrawer, type CartItem } from './components/CartDrawer.tsx';
import { CategoryMegaMenu } from './components/CategoryMegaMenu.tsx';
import { AnimatedBackground } from './components/AnimatedBackground.tsx';
import { getStoredStaffToken, setAuthToken } from './lib/api.ts';
import { AntiCopyGuard } from './components/AntiCopyGuard.tsx';
import { InstallPrompt } from './components/InstallPrompt.tsx';
import { CompareProductsView } from './components/CompareProductsView.tsx';
import { HelpCenterView } from './components/HelpCenterView.tsx';
import { PricingView } from './components/PricingView.tsx';
import { LoginPage } from './components/LoginPage.tsx';
import { M00SecurityView } from './components/M00SecurityView.tsx';
import { DeliveryTrackingView } from './components/DeliveryTrackingView.tsx';
import { LibraryView } from './components/LibraryView.tsx';
import { LocalSeoGuideView } from './components/LocalSeoGuideView.tsx';
import { MarketplaceView } from './components/MarketplaceView.tsx';
import { NavbarLiveSearch } from './components/NavbarLiveSearch.tsx';
import { NavbarNotifications } from './components/NavbarNotifications.tsx';
import { ProductDetailView } from './components/ProductDetailView.tsx';
import { SmartAssistantWidget } from './components/SmartAssistantWidget.tsx';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { apiRequest } from './lib/api.ts';
import { useGmpQuotaExceeded } from './lib/googleMaps.ts';
import { syncCatalogWithLocalCache } from './lib/localDb.ts';
import { buildSearchUrl, canAccessStaffPortal, parseRoute, staffPortalPath, type AppRoute } from './lib/router.ts';
import { applyRouteSeo } from './lib/seo.ts';

// The staff and account spaces are not needed for a storefront visit. Loading
// them on demand keeps the first visit responsive on mobile connections.
const BackOfficeView = lazy(() => import('./components/BackOfficeView.tsx').then(({ BackOfficeView }) => ({ default: BackOfficeView })));
const B2BPortalView = lazy(() => import('./components/B2BPortalView.tsx').then(({ B2BPortalView }) => ({ default: B2BPortalView })));
const ClientAccountView = lazy(() => import('./components/ClientAccountView.tsx').then(({ ClientAccountView }) => ({ default: ClientAccountView })));
const PosView = lazy(() => import('./components/PosView.tsx').then(({ PosView }) => ({ default: PosView })));
const StoresDirectoryView = lazy(() => import('./components/StoresDirectoryView.tsx').then(({ StoresDirectoryView }) => ({ default: StoresDirectoryView })));

const CART_STORAGE_KEY = 'tb_cart_v1';
const FAV_PRODUCTS_KEY = 'tb_fav_products_v1';
const FAV_STORES_KEY = 'tb_fav_stores_v1';
const COMPARE_STORAGE_KEY = 'tb_compare_v1';
const THEME_STORAGE_KEY = 'tb_theme_v1';
const MAX_COMPARE_ITEMS = 3;

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(window.location.pathname, window.location.search),
  );
  const [snapshot, setSnapshot] = useState<CatalogSnapshot | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [staffUser, setStaffUser] = useState<PublicStaffUser | null>(null);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffLogoutNotice, setStaffLogoutNotice] = useState<string | null>(null);
  const [clientAccount, setClientAccount] = useState<PublicClientAccount | null>(null);
  const [clientCustomer, setClientCustomer] = useState<Customer | null>(null);

  const [cartOpen, setCartOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [favoriteProductIds, setFavoriteProductIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAV_PRODUCTS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [favoriteStoreIds, setFavoriteStoreIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAV_STORES_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [compareProductIds, setCompareProductIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(COMPARE_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as string[]) : [];
      return Array.isArray(parsed) ? parsed.slice(0, MAX_COMPARE_ITEMS) : [];
    } catch {
      return [];
    }
  });
  const [compareLimitNotice, setCompareLimitNotice] = useState<string | null>(null);
  const compareNoticeTimerRef = useRef<number | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [notificationsRefreshKey, setNotificationsRefreshKey] = useState(0);
  const isOnline = useOnlineStatus();
  const gmpQuotaExceeded = useGmpQuotaExceeded();
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return document.documentElement.classList.contains('dark');
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
  }, [darkMode]);

  const navigate = useCallback((url: string) => {
    window.history.pushState({}, '', url);
    setRoute(parseRoute(window.location.pathname, window.location.search));
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_PRODUCTS_KEY, JSON.stringify(favoriteProductIds));
    } catch {
      // ignore
    }
  }, [favoriteProductIds]);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_STORES_KEY, JSON.stringify(favoriteStoreIds));
    } catch {
      // ignore
    }
  }, [favoriteStoreIds]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(compareProductIds));
    } catch {
      // ignore
    }
  }, [compareProductIds]);

  useEffect(() => {
    return () => {
      if (compareNoticeTimerRef.current !== null) {
        window.clearTimeout(compareNoticeTimerRef.current);
      }
    };
  }, []);

  const refreshSnapshot = useCallback(async (forceRefresh = false) => {
    try {
      const { snapshot: loaded } = await syncCatalogWithLocalCache(
        () => apiRequest<CatalogSnapshot>('/public/snapshot'),
        forceRefresh,
      );
      const expiredStoreIds = new Set(loaded.stores.filter((s) => s.subscriptionExpired).map((s) => s.id));
      const keptProductIds = new Set(loaded.products.filter((p) => !expiredStoreIds.has(p.storeId)).map((p) => p.id));
      const filtered = {
        ...loaded,
        stores: loaded.stores.filter((s) => !s.subscriptionExpired),
        products: loaded.products.filter((p) => !expiredStoreIds.has(p.storeId)),
        offers: (loaded.offers ?? []).filter((o) => keptProductIds.has(o.productId) && !expiredStoreIds.has(o.storeId)),
      };
      setSnapshot(filtered);
      setSyncError(null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Erreur de synchronisation du catalogue.');
    }
  }, []);

  useEffect(() => {
    setAuthToken(getStoredStaffToken());
    let cancelled = false;
    void (async () => {
      await Promise.allSettled([
        refreshSnapshot(false),
        apiRequest<{ user: PublicStaffUser | null }>('/auth/me')
          .then((res) => { if (!cancelled) setStaffUser(res.user); })
          .catch(() => { if (!cancelled) setStaffUser(null); }),
        apiRequest<{ account: PublicClientAccount | null; customer: Customer | null }>('/client/auth/me')
          .then((res) => {
            if (!cancelled) {
              setClientAccount(res.account);
              setClientCustomer(res.customer);
              setFavoriteProductIds(res.account?.favoriteProductIds ?? []);
              setFavoriteStoreIds(res.account?.favoriteStoreIds ?? []);
            }
          })
          .catch(() => undefined),
      ]);
      if (!cancelled) setStaffLoading(false);
    })();
    return () => { cancelled = true; };
  }, [refreshSnapshot]);

  useEffect(() => {
    const onStaffSessionExpired = () => {
      setStaffUser(null);
      setStaffLoading(false);
    };
    window.addEventListener('tb:staff-session-expired', onStaffSessionExpired);
    return () => window.removeEventListener('tb:staff-session-expired', onStaffSessionExpired);
  }, []);

  useEffect(() => {
    applyRouteSeo(route, snapshot);
  }, [route, snapshot]);

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const handleStaffAuthenticated = useCallback((user: PublicStaffUser) => {
    setStaffUser(user);
    if (route.view === 'pos' || (route.view === 'staff_portal' && route.role !== user.role)) {
      navigate(staffPortalPath(user.role));
    }
  }, [navigate, route]);

  const handleStaffLogout = useCallback((warning?: string) => {
    setStaffUser(null);
    setStaffLogoutNotice(warning ?? null);
    navigate('/');
  }, [navigate]);

  function handleAddToCart(
    product: Product,
    variant: ProductVariant,
    store: Store,
    qty: number,
    openDrawer = true,
  ) {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.variant.id === variant.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [...prev, { product, variant, store, quantity: qty }];
    });
    if (openDrawer) setCartOpen(true);
  }

  function handleUpdateCartQty(variantId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => (item.variant.id === variantId ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    );
  }

  function handleSwitchCartVariant(oldVariantId: string, newVariant: ProductVariant) {
    setCart((prev) =>
      prev.map((item) => (item.variant.id === oldVariantId ? { ...item, variant: newVariant } : item)),
    );
  }

  function handleRemoveFromCart(variantId: string) {
    setCart((prev) => prev.filter((item) => item.variant.id !== variantId));
  }

  async function handleToggleFavoriteProduct(productId: string) {
    setFavoriteProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [productId, ...prev],
    );
    if (clientAccount) {
      await apiRequest<{ favoriteProductIds: string[] }>(`/client/favorites/products/${productId}`, {
        method: 'POST',
      })
        .then((res) => setFavoriteProductIds(res.favoriteProductIds))
        .catch(() => undefined);
    }
  }

  async function handleToggleFavoriteStore(storeId: string) {
    setFavoriteStoreIds((prev) =>
      prev.includes(storeId) ? prev.filter((id) => id !== storeId) : [storeId, ...prev],
    );
    if (clientAccount) {
      await apiRequest<{ favoriteStoreIds: string[] }>(`/client/favorites/stores/${storeId}`, {
        method: 'POST',
      })
        .then((res) => setFavoriteStoreIds(res.favoriteStoreIds))
        .catch(() => undefined);
    }
  }

  function showCompareLimitAlert(msg: string) {
    setCompareLimitNotice(msg);
    if (compareNoticeTimerRef.current !== null) {
      window.clearTimeout(compareNoticeTimerRef.current);
    }
    compareNoticeTimerRef.current = window.setTimeout(() => {
      setCompareLimitNotice(null);
    }, 3200);
  }

  function handleToggleCompareProduct(productId: string) {
    setCompareProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= MAX_COMPARE_ITEMS) {
        showCompareLimitAlert(
          'Vous pouvez comparer jusqu’à 3 produits maximum. Retirez un article pour en ajouter un autre.',
        );
        return prev;
      }
      return [...prev, productId];
    });
  }

  function handleAddCompareProduct(productId: string) {
    setCompareProductIds((prev) => {
      if (prev.includes(productId)) return prev;
      if (prev.length >= MAX_COMPARE_ITEMS) {
        showCompareLimitAlert(
          'Vous pouvez comparer jusqu’à 3 produits maximum. Retirez un article pour en ajouter un autre.',
        );
        return prev;
      }
      return [...prev, productId];
    });
  }

  function handleRemoveCompareProduct(productId: string) {
    setCompareProductIds((prev) => prev.filter((id) => id !== productId));
  }

  function handleClearCompare() {
    setCompareProductIds([]);
  }

  const navItems: { label: string; url: string; active: boolean }[] = [
    { label: 'Accueil', url: '/', active: route.view === 'marketplace' },
    { label: 'Catalogue', url: '/catalogue', active: (route.view === 'catalog' && !route.promoOnly) || route.view === 'search' || route.view === 'product' },
    { label: 'Boutiques', url: '/boutiques', active: route.view === 'stores' || route.view === 'store' },
    { label: 'B2B', url: '/b2b', active: route.view === 'b2b' },
    { label: 'Promotions', url: '/promotions', active: route.view === 'catalog' && Boolean(route.promoOnly) },
    { label: `Favoris (${favoriteProductIds.length})`, url: '/favoris', active: route.view === 'favorites' },
    { label: 'Commandes', url: '/commandes', active: route.view === 'orders' },
    { label: clientAccount ? 'Compte' : 'Connexion', url: clientAccount ? '/compte' : '/login', active: route.view === 'account' || route.view === 'login' },
    ...(clientAccount
      ? [{ label: 'Suivi livraison', url: '/suivi', active: route.view === 'suivi' }]
      : []),
    ...(clientAccount
      ? [{ label: 'Bibliothèque', url: '/bibliotheque', active: route.view === 'bibliotheque' }]
      : []),
    ...(staffUser
      ? [{ label: 'Sécurité', url: '/compte/securite', active: route.view === 'security' }]
      : []),
  ];

  const isMarketplaceHome = route.view === 'marketplace';
  const isStaffConsole = route.view === 'staff_portal' || route.view === 'pos';

  const canAccessPos = !!staffUser && ['CASHIER', 'MANAGER', 'ADMIN', 'SUPERADMIN'].includes(staffUser.role);
  const canAccessBackOffice = !!staffUser && staffUser.role !== 'CASHIER';
  const staffPortalUrl = staffUser ? staffPortalPath(staffUser.role) : '/admin';

  const handleChangeStaffAccount = async () => {
    let warning: string | undefined;
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (error) {
      warning = error instanceof Error ? error.message : 'La révocation de la session a échoué.';
    } finally {
      setAuthToken(null);
      setStaffUser(null);
      setStaffLogoutNotice(warning ?? null);
      if (route.view === 'staff_portal') navigate(staffPortalPath(route.role));
      else navigate('/login');
    }
  };

  const staffAccessView = (status: 'loading' | 'denied') => (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      <div className="tb-card p-8">
        {status === 'loading' ? (
          <div className="h-8 animate-pulse rounded-2xl bg-[#E2E8F0] dark:bg-slate-800" />
        ) : (
          <>
            <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-slate-100">
              Accès réservé au personnel
            </h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Cette adresse est réservée au rôle correspondant. Utilisez l’espace associé à votre compte.
            </p>
            <button
              type="button"
              onClick={() => navigate(staffUser ? staffPortalPath(staffUser.role) : '/login')}
              className="tb-active-btn mt-4 rounded-xl px-5 py-2.5 text-xs font-semibold"
            >
              {staffUser ? 'Ouvrir mon espace' : 'Aller à la connexion'}
            </button>
            {staffUser && (
              <button
                type="button"
                onClick={() => void handleChangeStaffAccount()}
                className="tb-active-btn mt-3 rounded-xl px-5 py-2.5 text-xs font-semibold"
              >
                Changer de compte
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );

  const renderBackOffice = (initialSection?: string) => snapshot ? (
    <BackOfficeView
      snapshot={snapshot}
      staffUser={staffUser}
      initialSection={initialSection}
      onAuthenticated={handleStaffAuthenticated}
      onLogout={handleStaffLogout}
      onExitToStorefront={() => navigate('/')}
      onRefreshSnapshot={() => refreshSnapshot(true)}
    />
  ) : staffAccessView('loading');

  const renderPos = () => snapshot ? (
    <PosView
      snapshot={snapshot}
      staffUser={staffUser}
      onAuthenticated={handleStaffAuthenticated}
      onExitToStorefront={() => navigate('/')}
      onRefreshSnapshot={() => refreshSnapshot(true)}
    />
  ) : staffAccessView('loading');

  return (
    <div
      key={route.view}
      className={
        `tb-page-enter ${isMarketplaceHome ? 'tb-home-canvas relative isolate flex min-h-screen flex-col text-[#0A2540] dark:text-slate-100 transition-colors duration-200' : 'relative isolate flex min-h-screen flex-col text-[#0A2540] dark:text-slate-100 transition-colors duration-200'}`
      }
    >
      <AnimatedBackground />
      <AntiCopyGuard />
      <InstallPrompt />
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <a
        href="/downloads/techboutique.apk"
        download="techboutique.apk"
        className="fixed bottom-4 right-4 z-40 tb-fixed-apk inline-flex items-center gap-1.5 rounded-full bg-[#0A2540] px-3.5 py-2 text-[11px] font-semibold text-white shadow-lg hover:bg-[#2563EB] transition-colors"
      >
        <Download className="h-3.5 w-3.5" />
        Télécharger l'APK
      </a>
      {/* APK Download Section */}
      <div className="fixed bottom-14 right-4 z-40 max-w-xs space-y-2">
        {/* QR Code placeholder */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/60 text-center">
          <Download className="h-8 w-8 mx-auto mb-2 text-slate-400 dark:text-slate-500" />
          <p className="text-[10px] font-semibold text-[#0A2540] dark:text-slate-100">TechBoutique APK</p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">Marketplace Multi-boutiques</p>
        </div>
        
        {/* Download Link */}
        <a
          href="/downloads/techboutique.apk"
          download="techboutique.apk"
          className="w-full rounded-xl bg-[#0A2540] px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-[#2563EB] transition-colors cursor-pointer"
          onMouseDown={() => window.alert('L\'APK Android TechBoutique est téléchargé (100 MB). Ouvrez le fichier dans le gestionnaire de fichiers de votre téléphone et cliquez sur "Installer". Autorisez les sources inconnues si demandé.')}
        >
          <Download className="h-4 w-4 mr-2" />Télécharger l'APK (100 MB)
        </a>
        
        {/* Installation Instructions */}
        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium">Installation :</span> 1. Cliquez sur "Télécharger l'APK" 2. Ouvrez le fichier dans le gestionnaire de fichiers 3. Cliquez sur "Installer" 4. Autorisez les sources inconnues si demandé
        </div>
      </div>
      {/* Slim Top Utility & Announcement Strip */}
      {!isStaffConsole && (
      <div className="border-b border-white/10 bg-[#061A2C] text-[11px] text-slate-300 dark:border-slate-800 dark:bg-slate-950">
        <div className="w-full flex items-center justify-between gap-4 px-4 py-1.5 sm:px-6 lg:px-12">
          <p className="truncate font-medium">
            <span className="font-semibold text-[#FACC15]">BIENVENUE10</span> : -10% dès 50 000 Ar · Retrait gratuit 2h à Antananarivo &amp; Fianarantsoa
          </p>
          <div className="flex shrink-0 items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/aide')}
              className="hidden sm:inline hover:text-white transition-colors"
            >
              Aide &amp; SAV
            </button>
            {canAccessPos && (
              <button
                type="button"
                onClick={() => navigate('/pos')}
                className="hidden md:inline hover:text-white transition-colors"
              >
                Caisse POS
              </button>
            )}
            {canAccessBackOffice && (
              <button
                type="button"
                onClick={() => navigate(staffPortalUrl)}
                className="hidden md:inline hover:text-white transition-colors"
              >
                Mon espace
              </button>
            )}
            <div
              data-testid="connectivity-indicator"
              role="status"
              aria-live="polite"
              title={
                isOnline
                  ? 'Connexion Internet active — commandes disponibles'
                  : 'Hors-ligne — validation de commande désactivée'
              }
              className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${
                isOnline ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {isOnline ? (
                <Wifi className="h-3 w-3 shrink-0" />
              ) : (
                <WifiOff className="h-3 w-3 shrink-0 animate-pulse" />
              )}
              <span>{isOnline ? 'En ligne' : 'Hors-ligne'}</span>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Primary Editorial Sticky Header */}
      {!isStaffConsole && (
      <header
        className={
          isMarketplaceHome
            ? 'sticky top-0 z-40 border-b border-white/90 bg-white/95 text-[#0A2540] backdrop-blur-xl shadow-[0_4px_24px_rgba(10,37,64,0.06)] transition-all duration-300'
            : darkMode
              ? 'sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 text-slate-100 backdrop-blur-md shadow-sm transition-colors duration-200'
              : 'sticky top-0 z-40 border-b border-white/10 bg-gradient-to-b from-[#0A2540] to-[#1e3a8a] text-white shadow-sm transition-colors duration-200'
        }
      >
        {/* Animated gradient accent on homepage */}
        {isMarketplaceHome && (
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#2563EB] to-transparent opacity-60 animate-pulse" />
        )}
        <div className="w-full flex items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-12 relative z-10">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Menu principal"
              className={
                isMarketplaceHome
                  ? 'rounded-xl p-2 text-[#0A2540] hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800 lg:hidden shadow-sm'
                  : 'rounded-xl p-2 text-slate-200 hover:bg-white/10 dark:hover:bg-slate-800 lg:hidden shadow-sm'
              }
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
              className={`font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0 inline-flex items-center gap-2 ${
                isMarketplaceHome ? 'text-[#0A2540] dark:text-white' : 'text-white'
              }`}
            >
              <div className="relative inline-flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-[#0A2540] to-[#2563EB] p-0.5 shadow-lg shadow-[#0A2540]/30">
                <div className="absolute -inset-0.5 bg-gradient-to-r from-[#0A2540] to-[#2563EB] rounded-xl opacity-75 blur animate-pulse" />
                <span className="relative z-10 text-white text-[10px] font-black">TB</span>
              </div>
              Tech<span className={isMarketplaceHome ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#FACC15]'}>Boutique</span>
            </a>
          </div>

          <nav
            className={`hidden lg:flex items-center gap-6 text-[13px] font-medium ${
              isMarketplaceHome ? 'text-slate-600 dark:text-slate-300' : 'text-slate-300'
            }`}
          >
            {snapshot && <CategoryMegaMenu snapshot={snapshot} onNavigate={navigate} />}
            {navItems.map((item) => (
              <a
                key={item.url}
                href={item.url}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.url);
                }}
                className={`whitespace-nowrap shrink-0 py-2 px-3 rounded-xl transition-all duration-200 ${
                  isMarketplaceHome
                    ? `hover:bg-[#0A2540]/5 hover:text-[#0A2540] dark:hover:bg-white/10 dark:hover:text-white ${
                        item.active
                          ? 'bg-[#0A2540] text-white font-semibold shadow-sm shadow-[#0A2540]/20'
                          : 'border-transparent'
                      }`
                    : `hover:bg-white/10 hover:text-white ${
                        item.active
                          ? 'bg-white/20 text-white font-semibold border-b-2 border-[#FACC15]'
                          : 'border-transparent'
                      }`
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <NavbarLiveSearch
              snapshot={snapshot}
              isLightHeader={isMarketplaceHome && !darkMode}
              onSelectProduct={(productId) => navigate(`/produit/${productId}`)}
              onOpenFullSearch={(q) => navigate(buildSearchUrl({ query: q }))}
              className="hidden md:block w-48 xl:w-64"
            />

            <NavbarNotifications
              snapshot={snapshot}
              clientAccount={clientAccount}
              recentOrders={recentOrders}
              isLightHeader={isMarketplaceHome && !darkMode}
              darkMode={darkMode}
              notificationsRefreshKey={notificationsRefreshKey}
              onNavigate={navigate}
            />

            <button
              type="button"
              data-testid="theme-toggle"
              aria-label={darkMode ? 'Activer le mode clair' : 'Activer le mode sombre'}
              aria-pressed={darkMode}
              title={darkMode ? 'Passer au mode clair' : 'Passer au mode sombre'}
              onClick={() => setDarkMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-200 ${
                darkMode
                  ? 'border-slate-700 bg-slate-800/90 text-amber-300 hover:bg-slate-700 shadow-sm'
                  : isMarketplaceHome
                    ? 'border-slate-200 bg-slate-50 text-[#0A2540] hover:bg-slate-100 shadow-sm'
                    : 'border-white/20 bg-white/10 text-slate-100 hover:bg-white/20 shadow-sm'
              }`}
            >
              {darkMode ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden xl:inline">{darkMode ? 'Clair' : 'Sombre'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className={`relative inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 ${
                isMarketplaceHome && !darkMode
                  ? 'bg-[#0A2540] text-white hover:bg-[#2563EB] shadow-md hover:shadow-lg shadow-[#0A2540]/25'
                  : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8] shadow-md hover:shadow-lg'
              }`}
            >
              <div className="relative">
                <ShoppingBag className="h-3.5 w-3.5 text-[#FACC15]" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 text-[9px] font-black text-white flex items-center justify-center border-2 border-white dark:border-[#0A2540]">
                    {cartCount > 9 ? '9+' : cartCount}
                  </span>
                )}
              </div>
              <span className="hidden sm:inline">Panier ({cartCount})</span>
            </button>
          </div>
        </div>

        {/* Mobile live search bar inside navigation header */}
        <div className="border-t border-black/5 dark:border-slate-800 px-4 py-2 md:hidden">
          <NavbarLiveSearch
            snapshot={snapshot}
            isLightHeader={isMarketplaceHome && !darkMode}
            onSelectProduct={(productId) => navigate(`/produit/${productId}`)}
            onOpenFullSearch={(q) => navigate(buildSearchUrl({ query: q }))}
          />
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div
            className={
              isMarketplaceHome
                ? 'border-t border-white/80 bg-white/90 dark:border-slate-800 dark:bg-slate-900/98 px-4 py-6 backdrop-blur-2xl lg:hidden shadow-xl'
                : 'border-t border-white/10 bg-[#0A2540] dark:border-slate-800 dark:bg-slate-900 px-4 py-6 lg:hidden shadow-xl'
            }
          >
            <div className="grid grid-cols-2 gap-3 text-xs font-semibold">
              {navItems.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => navigate(item.url)}
                  className={`rounded-2xl px-4 py-3 text-left transition-all duration-200 ${
                    item.active
                      ? 'bg-[#0A2540] text-white shadow-sm shadow-[#0A2540]/20'
                      : isMarketplaceHome
                        ? 'bg-white/70 text-[#0A2540] hover:bg-white/85 dark:bg-slate-800 dark:text-slate-100'
                        : 'bg-white/5 text-slate-200 hover:bg-white/10 dark:bg-slate-800/80'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigate('/aide')}
                className={`rounded-2xl px-4 py-3 text-left transition-all duration-200 ${
                  isMarketplaceHome
                    ? 'bg-white/70 text-[#0A2540] hover:bg-white/85 dark:bg-slate-800 dark:text-slate-100'
                    : 'bg-white/5 text-slate-200 hover:bg-white/10 dark:bg-slate-800/80'
                }`}
              >
                Aide &amp; SAV
              </button>
              <button
                type="button"
                onClick={() => navigate('/tarifs')}
                className={`rounded-2xl px-4 py-3 text-left transition-all duration-200 ${
                  isMarketplaceHome
                    ? 'bg-white/70 text-[#0A2540] hover:bg-white/85 dark:bg-slate-800 dark:text-slate-100'
                    : 'bg-white/5 text-slate-200 hover:bg-white/10 dark:bg-slate-800/80'
                }`}
              >
                Tarifs boutiques
              </button>
              {canAccessPos && (
                <button
                  type="button"
                  onClick={() => navigate('/pos')}
                  className={`rounded-2xl px-4 py-3 text-left transition-all duration-200 ${
                    isMarketplaceHome
                      ? 'bg-[#16A34A]/10 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400 hover:bg-emerald-700/10 dark:hover:bg-emerald-900/40'
                      : 'bg-white/5 text-emerald-300 hover:bg-white/10 dark:bg-slate-800/80'
                  }`}
                >
                  Caisse POS
                </button>
              )}
              {canAccessBackOffice && (
                <button
                  type="button"
                  onClick={() => navigate(staffPortalUrl)}
                  className={`rounded-2xl px-4 py-3 text-left transition-all duration-200 ${
                    isMarketplaceHome
                      ? 'bg-[#2563EB]/10 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400 hover:bg-blue-700/10 dark:hover:bg-blue-900/40'
                      : 'bg-white/5 text-blue-300 hover:bg-white/10 dark:bg-slate-800/80'
                  }`}
                >
                  Back-Office
                </button>
              )}
            </div>
          </div>
        )}

        {/* Offline Warning Banner inside Header */}
        {!isOnline && (
          <div
            data-testid="offline-banner"
            role="alert"
            className="border-t border-red-300/60 bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm dark:border-red-800 dark:bg-red-950/95 dark:text-red-100"
          >
            <div className="w-full flex items-center justify-center gap-2 text-center px-4 lg:px-12">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Connexion perdue — Vous êtes actuellement hors-ligne. Les actions de commande et de paiement sont temporairement désactivées.
              </span>
            </div>
          </div>
        )}
      </header>
      )}

      <main className="flex-1">
        <Suspense fallback={<div className="mx-auto max-w-6xl px-6 py-16"><div className="h-72 animate-pulse rounded-2xl bg-[#E2E8F0] dark:bg-slate-800" /></div>}>
        {staffLogoutNotice && (
          <div
            role="alert"
            className="mx-auto mt-4 flex max-w-3xl items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100"
          >
            <span>{staffLogoutNotice}</span>
            <button type="button" onClick={() => setStaffLogoutNotice(null)} aria-label="Fermer l’avertissement">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {syncError ? (
          <div className="mx-auto max-w-xl px-6 py-16 text-center">
            <div className="tb-card p-8">
              <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-slate-100">
                Erreur de chargement catalogue
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{syncError}</p>
              <button
                type="button"
                onClick={() => refreshSnapshot(true)}
                className="tb-active-btn mt-4 rounded-xl px-5 py-2.5 text-xs font-semibold"
              >
                Réessayer la synchronisation
              </button>
            </div>
          </div>
        ) : !snapshot ? (
          <div className="w-full px-6 py-12 lg:px-12">
            <div className="h-72 animate-pulse rounded-2xl bg-[#E2E8F0] dark:bg-slate-800" />
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-64 animate-pulse rounded-2xl bg-[#E2E8F0] dark:bg-slate-800" />
              ))}
            </div>
          </div>
        ) : route.view === 'account' || route.view === 'orders' ? (
          <ClientAccountView
            snapshot={snapshot}
            recentOrders={recentOrders}
            clientAccount={clientAccount}
            clientCustomer={clientCustomer}
            favoriteProductIds={favoriteProductIds}
            favoriteStoreIds={favoriteStoreIds}
            initialTab={route.view === 'orders' ? 'orders' : route.tab}
            onClientAuthChanged={(acc, cust) => {
              setClientAccount(acc);
              setClientCustomer(cust);
              if (acc) {
                setFavoriteProductIds(acc.favoriteProductIds);
                setFavoriteStoreIds(acc.favoriteStoreIds);
              }
              setNotificationsRefreshKey((k) => k + 1);
            }}
            onToggleFavoriteProduct={handleToggleFavoriteProduct}
            onToggleFavoriteStore={handleToggleFavoriteStore}
            onAddToCart={handleAddToCart}
            onNavigate={navigate}
          />
        ) : route.view === 'b2b' ? (
          <B2BPortalView
            snapshot={snapshot}
            clientAccount={clientAccount}
            initialProductId={route.productId}
            onNavigate={navigate}
            onClientAuthChanged={(acc, cust) => {
              setClientAccount(acc);
              setClientCustomer(cust);
              if (acc) {
                setFavoriteProductIds(acc.favoriteProductIds);
                setFavoriteStoreIds(acc.favoriteStoreIds);
              }
              setNotificationsRefreshKey((k) => k + 1);
            }}
            onOrderConverted={(order) => {
              setRecentOrders((prev) => [order, ...prev]);
              setNotificationsRefreshKey((k) => k + 1);
              void refreshSnapshot(true);
            }}
          />
        ) : route.view === 'guides' || route.view === 'local_city' ? (
          <LocalSeoGuideView
            snapshot={snapshot}
            mode={route.view}
            citySlug={route.view === 'local_city' ? route.citySlug : undefined}
            onNavigate={navigate}
          />
        ) : route.view === 'pricing' ? (
          <PricingView />
        ) : route.view === 'login' ? (
          <LoginPage
            stores={snapshot.stores}
            onAuthenticated={(account) => {
              setClientAccount(account);
              setNotificationsRefreshKey((k) => k + 1);
              navigate('/');
            }}
          />
        ) : route.view === 'security' ? (
          staffLoading ? (
            staffAccessView('loading')
          ) : !staffUser ? (
            staffAccessView('denied')
          ) : (
            <M00SecurityView onExit={() => navigate(staffPortalPath(staffUser?.role ?? 'ADMIN'))} />
          )
        ) : route.view === 'suivi' ? (
          clientAccount ? (
            <DeliveryTrackingView />
          ) : (
            <div className="mx-auto max-w-md px-4 py-16 text-center">
              <p className="mb-4 text-sm text-slate-500">Connectez-vous pour suivre vos livraisons.</p>
              <button type="button" onClick={() => navigate('/login')} className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white">Se connecter</button>
            </div>
          )
        ) : route.view === 'bibliotheque' ? (
          clientAccount ? (
            <LibraryView />
          ) : (
            <div className="mx-auto max-w-md px-4 py-16 text-center">
              <p className="mb-4 text-sm text-slate-500">Connectez-vous pour accéder à votre bibliothèque.</p>
              <button type="button" onClick={() => navigate('/login')} className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white">Se connecter</button>
            </div>
          )
        ) : route.view === 'help' ? (
          <HelpCenterView snapshot={snapshot} clientAccount={clientAccount} />
        ) : route.view === 'stores' || route.view === 'store' ? (
          <StoresDirectoryView
            snapshot={snapshot}
            selectedStoreSlug={route.view === 'store' ? route.slug : undefined}
            favoriteStoreIds={favoriteStoreIds}
            clientAccount={clientAccount}
            onToggleFavoriteStore={handleToggleFavoriteStore}
            onNavigate={navigate}
            onAddToCart={(p, v, s, q) => handleAddToCart(p, v, s, q, true)}
          />
        ) : route.view === 'compare' ? (
          <CompareProductsView
            snapshot={snapshot}
            compareProductIds={compareProductIds}
            onAddCompareProduct={handleAddCompareProduct}
            onRemoveCompareProduct={handleRemoveCompareProduct}
            onClearCompare={handleClearCompare}
            onBackToCatalog={() => navigate('/catalogue')}
            onOpenProduct={(id) => navigate(`/produit/${id}`)}
            onAddToCart={handleAddToCart}
          />
        ) : route.view === 'product' ? (
          <ProductDetailView
            snapshot={snapshot}
            productId={route.id}
            favoriteProductIds={favoriteProductIds}
            compareProductIds={compareProductIds}
            clientAccount={clientAccount}
            onToggleFavorite={handleToggleFavoriteProduct}
            onToggleCompare={handleToggleCompareProduct}
            onOpenCompare={() => navigate('/comparateur')}
            onBack={() => navigate('/catalogue')}
            onOpenStore={(slug) => navigate(`/boutique/${slug}`)}
            onOpenProduct={(id) => navigate(`/produit/${id}`)}
            onOpenAccount={() => navigate('/compte')}
            onOpenB2B={(pid) => navigate(`/b2b?produit=${pid}`)}
            onAddToCart={handleAddToCart}
          />
        ) : route.view === 'pos' ? (
          staffLoading ? (
            staffAccessView('loading')
          ) : !staffUser ? (
            renderPos()
          ) : canAccessPos ? (
            renderPos()
          ) : (
            staffAccessView('denied')
          )
        ) : route.view === 'staff_portal' ? (
          staffLoading ? (
            staffAccessView('loading')
          ) : !staffUser ? (
            route.role === 'CASHIER' ? renderPos() : renderBackOffice(route.section)
          ) : !canAccessStaffPortal(staffUser.role, route.role) ? (
            staffAccessView('denied')
          ) : (
            route.role === 'CASHIER' ? renderPos() : renderBackOffice(route.section)
          )
        ) : (
          <MarketplaceView
            snapshot={snapshot}
            activeView={route.view}
            promoOnlyInitial={
              route.view === 'catalog' || route.view === 'search' ? route.promoOnly : false
            }
            routeSlug={route.view === 'search' ? route.slug : undefined}
            routeStoreSlug={route.view === 'search' ? route.storeSlug : undefined}
            routeCategorySlug={route.view === 'search' ? route.categorySlug : undefined}
            routeCity={route.view === 'search' ? route.city : undefined}
            routeSeasonalTag={route.view === 'search' ? route.seasonalTag : undefined}
            routeSort={route.view === 'search' ? route.sort : undefined}
            routePage={route.view === 'search' ? route.page : undefined}
            favoriteProductIds={favoriteProductIds}
            compareProductIds={compareProductIds}
            onToggleFavoriteProduct={handleToggleFavoriteProduct}
            onToggleCompareProduct={handleToggleCompareProduct}
            onOpenCompare={() => navigate('/comparateur')}
            onNavigate={navigate}
            onAddToCart={(p, v, s, q) => handleAddToCart(p, v, s, q, true)}
          />
        )}
        </Suspense>
      </main>

      {!isStaffConsole && (
      <footer className="border-t border-slate-200 bg-[#F8FAFC] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 transition-colors duration-200">
        <div className="w-full px-4 py-12 sm:px-6 lg:px-12">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/');
                }}
                className="inline-block font-display text-lg font-extrabold tracking-tight text-[#0A2540] dark:text-white"
              >
                Tech<span className="text-[#2563EB] dark:text-[#60A5FA]">Boutique</span>
              </a>
              <p className="max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Marketplace multi-boutiques à Madagascar réunissant informatique professionnelle, prêt-à-porter,
                chaussures urbaines et formations numériques.
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Paiements acceptés : MVola · Orange Money · Carte Bancaire · Retrait comptoir
              </p>
            </div>

            <div>
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#0A2540] dark:text-slate-100">
                Catalogue &amp; Offres
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {[
                  { label: 'Tout le catalogue', url: '/catalogue' },
                  { label: 'Promotions & Ventes Flash', url: '/promotions' },
                  { label: 'Nouveautés', url: '/recherche?tri=newest' },
                  { label: 'Comparateur technique', url: '/comparateur' },
                  { label: 'Mes favoris', url: '/favoris' },
                ].map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(link.url);
                      }}
                      className="transition-colors hover:text-[#2563EB] dark:hover:text-[#60A5FA]"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#0A2540] dark:text-slate-100">
                Boutiques &amp; Local
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {[
                  { label: 'Annuaire & Carte interactive', url: '/boutiques' },
                  { label: 'Acheter à Antananarivo', url: '/acheter-a/antananarivo' },
                  { label: 'Acheter à Fianarantsoa', url: '/acheter-a/fianarantsoa' },
                  { label: 'Guides d’achat locaux', url: '/guides' },
                ].map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(link.url);
                      }}
                      className="transition-colors hover:text-[#2563EB] dark:hover:text-[#60A5FA]"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#0A2540] dark:text-slate-100">
                Services &amp; Espace Pro
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {[
                  { label: 'Portail B2B & Devis RFQ', url: '/b2b' },
                  { label: 'Suivi des commandes', url: '/commandes' },
                  { label: 'Centre d’aide & SAV', url: '/aide' },
                  ...(canAccessPos ? [{ label: 'Caisse POS', url: '/pos' }] : []),
                  ...(canAccessBackOffice ? [{ label: 'Mon espace', url: staffPortalUrl }] : []),
                ].map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(link.url);
                      }}
                      className="transition-colors hover:text-[#2563EB] dark:hover:text-[#60A5FA]"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <p>© {new Date().getFullYear()} TechBoutique — Techzone Madagascar. Tous droits réservés.</p>
            <p>6 enseignes vérifiées · Click &amp; Collect 2h · Livraison régionale</p>
          </div>
        </div>
      </footer>
      )}

      {snapshot && !isStaffConsole && (
        <SmartAssistantWidget snapshot={snapshot} onNavigate={navigate} />
      )}

      {compareLimitNotice && (
        <div
          role="alert"
          className="fixed top-20 right-4 z-50 flex max-w-sm items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 shadow-lg dark:border-amber-700 dark:bg-amber-950/95 dark:text-amber-100"
        >
          <span>{compareLimitNotice}</span>
          <button
            type="button"
            onClick={() => setCompareLimitNotice(null)}
            aria-label="Fermer"
            className="rounded p-0.5 hover:bg-amber-200/50 dark:hover:bg-amber-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Global Sticky Comparison Tray (up to 3 items) */}
      {snapshot &&
        compareProductIds.length > 0 &&
        route.view !== 'compare' &&
        route.view !== 'pos' &&
        route.view !== 'staff_portal' && (
          <div
            data-testid="global-compare-bar"
            className="fixed right-4 bottom-4 left-4 z-40 mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2563EB]/60 bg-[#061A2C] px-4 py-3 text-white shadow-2xl dark:border-blue-500/50 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#FACC15]">
                <Columns2 className="h-4 w-4 shrink-0" />
                Comparateur ({compareProductIds.length}/{MAX_COMPARE_ITEMS})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {compareProductIds.map((pid) => {
                  const prod = snapshot.products.find((p) => p.id === pid);
                  if (!prod) return null;
  return (
                    <span
                      key={pid}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1 text-[11px] font-medium"
                    >
                      <span className="max-w-[140px] truncate">{prod.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCompareProduct(pid)}
                        aria-label={`Retirer ${prod.name}`}
                        className="rounded p-0.5 text-slate-300 hover:bg-white/20 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearCompare}
                className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20"
              >
                Vider
              </button>
              <button
                type="button"
                data-testid="open-compare-view-btn"
                onClick={() => navigate('/comparateur')}
                className="rounded-xl bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Comparer côte à côte
              </button>
            </div>
          </div>
        )}

      {snapshot && (
        <CartDrawer
          open={cartOpen}
          onClose={() => setCartOpen(false)}
          snapshot={snapshot}
          items={cart}
          clientAccount={clientAccount}
          clientCustomer={clientCustomer}
          isOnline={isOnline}
          onUpdateQty={handleUpdateCartQty}
          onSwitchVariant={handleSwitchCartVariant}
          onRemove={handleRemoveFromCart}
          onClearCart={() => setCart([])}
          onOrderCompleted={(order) => {
            setRecentOrders((prev) => [order, ...prev]);
            setNotificationsRefreshKey((k) => k + 1);
            if (clientAccount) {
              void apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/auth/me')
                .then((res) => {
                  setClientAccount(res.account);
                  setClientCustomer(res.customer);
                })
                .catch(() => undefined);
            }
            window.dispatchEvent(new CustomEvent('tb-notifications-updated'));
            void refreshSnapshot(true);
          }}
          onClientAuthChanged={(account, customer) => {
            setClientAccount(account);
            setClientCustomer(customer);
            setFavoriteProductIds(account.favoriteProductIds);
            setFavoriteStoreIds(account.favoriteStoreIds);
            setNotificationsRefreshKey((k) => k + 1);
            window.dispatchEvent(new CustomEvent('tb-notifications-updated'));
          }}
        />
      )}
    </div>
  );
}
