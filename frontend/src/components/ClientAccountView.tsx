import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Bike,
  BookOpen,
  Car,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Heart,
  KeyRound,
  LifeBuoy,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  PackageCheck,
  Play,
  Printer,
  RotateCcw,
  Search,
  Send,
  Shield,
  Smartphone,
  Star,
  Store as StoreIcon,
  Trash2,
  Truck,
  User,
} from 'lucide-react';
import {
  canPrintOrderInvoice,
  formatAriary,
  getInvoicePrintEligibility,
  getLoyaltyTierInfo,
  LOYALTY_RATE_AR_PER_POINT,
} from '../../../shared/rules.ts';
import type {
  AfterSalesCase,
  B2BRfqRequest,
  CatalogSnapshot,
  ClientNotification,
  ClientSessionRecord,
  Customer,
  DigitalLibraryEntry,
  DownloadLog,
  LoyaltyTransaction,
  Order,
  OrderStatus,
  PaymentRecord,
  Product,
  ProductReview,
  ProductVariant,
  PublicClientAccount,
  QuoteRequest,
  ReturnRequest,
  Store,
  SupportTicket,
} from '../../../shared/types.ts';
import { apiRequest, downloadAuthorizedFile, setClientAuthToken } from '../lib/api.ts';
import { DashCapsuleBarChartCard, DashLineChartCard, DashTrendAreaCard } from './DashboardWidgets.tsx';
import {
  DELIVERY_PROGRESSION_STEPS,
  DeliveryProgressionCard,
  resolveDeliveryStage,
} from './DeliveryProgressionCard.tsx';
import { LiveDeliveryMap } from './LiveDeliveryMap.tsx';
import { PrintableInvoiceModal } from './PrintableInvoiceModal.tsx';
import { SpendingEvolutionChart } from './SpendingEvolutionChart.tsx';
import { WishlistSection } from './WishlistSection.tsx';

type AccountTab =
  | 'dashboard'
  | 'library'
  | 'orders'
  | 'payments'
  | 'profile'
  | 'addresses'
  | 'favorites'
  | 'community'
  | 'notifications'
  | 'security';

interface ClientAccountViewProps {
  snapshot: CatalogSnapshot;
  recentOrders: Order[];
  clientAccount: PublicClientAccount | null;
  clientCustomer: Customer | null;
  favoriteProductIds: string[];
  favoriteStoreIds: string[];
  initialTab?: string;
  onClientAuthChanged: (account: PublicClientAccount | null, customer: Customer | null) => void;
  onToggleFavoriteProduct: (productId: string) => void;
  onToggleFavoriteStore: (storeId: string) => void;
  onAddToCart: (
    product: Product,
    variant: ProductVariant,
    store: Store,
    qty: number,
    openDrawer?: boolean,
  ) => void;
  onNavigate: (url: string) => void;
}

function getTrackingStageInfo(status: OrderStatus): {
  stepIndex: number;
  label: string;
  isCanceled: boolean;
} {
  const stage = resolveDeliveryStage(status);
  return {
    stepIndex: stage.stepIndex,
    label: stage.currentLabel,
    isCanceled: stage.isCanceled,
  };
}

export const ClientAccountView: React.FC<ClientAccountViewProps> = ({
  snapshot,
  recentOrders,
  clientAccount,
  clientCustomer,
  favoriteProductIds,
  favoriteStoreIds,
  initialTab,
  onClientAuthChanged,
  onToggleFavoriteProduct,
  onToggleFavoriteStore,
  onAddToCart,
  onNavigate,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Guest Order Lookup
  const [lookupNumber, setLookupNumber] = useState('');
  const [lookedUpOrder, setLookedUpOrder] = useState<Order | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [invoiceModalOrder, setInvoiceModalOrder] = useState<Order | null>(null);

  // Authenticated portal state
  const [activeTab, setActiveTab] = useState<AccountTab>((initialTab as AccountTab) || 'dashboard');
  const [spotlightIdx, setSpotlightIdx] = useState(0);
  const [selectedMapOrderId, setSelectedMapOrderId] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [library, setLibrary] = useState<DigitalLibraryEntry[]>([]);
  const [downloads, setDownloads] = useState<DownloadLog[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [quotes, setQuotes] = useState<QuoteRequest[]>([]);
  const [b2bRfqs, setB2bRfqs] = useState<B2BRfqRequest[]>([]);
  const [afterSalesCases, setAfterSalesCases] = useState<AfterSalesCase[]>([]);
  const [notifications, setNotifications] = useState<ClientNotification[]>([]);
  const [sessions, setSessions] = useState<(ClientSessionRecord & { isCurrent?: boolean })[]>([]);
  const [loyaltySummary, setLoyaltySummary] = useState<{
    loyaltyPoints: number;
    tier: string;
    nextTier: string | null;
    nextThreshold: number | null;
    progressPercent: number;
    rateArPerPoint: number;
    transactions: LoyaltyTransaction[];
  } | null>(null);

  // Active Digital Player
  const [activeMedia, setActiveMedia] = useState<{
    productId: string;
    moduleId: string;
    title: string;
    format: string;
    previewText: string;
    seconds: number;
  } | null>(null);

  // Guest view selector: 'auth' (connexion) vs 'order' (suivi commande invité)
  const [guestView, setGuestView] = useState<'auth' | 'order'>('auth');

  // Return / SAV / Dispute modal inline
  const [returnOrderTarget, setReturnOrderTarget] = useState<Order | null>(null);
  const [afterSalesType, setAfterSalesType] = useState<'return' | 'exchange' | 'repair' | 'dispute'>('return');
  const [returnReason, setReturnReason] = useState('');
  const [caseReplyBody, setCaseReplyBody] = useState<Record<string, string>>({});
  const [ratingOrderTarget, setRatingOrderTarget] = useState<Order | null>(null);
  const [deliveryRatingScore, setDeliveryRatingScore] = useState(5);
  const [deliveryRatingComment, setDeliveryRatingComment] = useState('');
  const [portalMessage, setPortalMessage] = useState<string | null>(null);

  // Profile edit
  const [profName, setProfName] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [verifyHint, setVerifyHint] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyType, setVerifyType] = useState<'email' | 'phone'>('email');

  // Password change
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [passwordChangeStatus, setPasswordChangeStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [passwordChanging, setPasswordChanging] = useState(false);

  // New Address
  const [addrLabel, setAddrLabel] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrCity, setAddrCity] = useState('Antananarivo');
  const [addrPostal, setAddrPostal] = useState('101');
  const [addrBilling, setAddrBilling] = useState(false);

  const loadPortalData = useCallback(async () => {
    if (!clientAccount) return;
    try {
      const [ordRes, libRes, revRes, supRes, quoRes, notRes, sesRes, savRes, b2bRes, loyRes] = await Promise.all([
        apiRequest<{ orders: Order[]; payments: PaymentRecord[]; returns: ReturnRequest[] }>('/client/orders'),
        apiRequest<{ entries: DigitalLibraryEntry[]; downloads: DownloadLog[] }>('/client/library'),
        apiRequest<{ reviews: ProductReview[] }>('/client/reviews'),
        apiRequest<{ tickets: SupportTicket[] }>('/client/support'),
        apiRequest<{ quotes: QuoteRequest[] }>('/client/quotes'),
        apiRequest<{ notifications: ClientNotification[] }>('/client/notifications'),
        apiRequest<{ sessions: (ClientSessionRecord & { isCurrent?: boolean })[] }>('/client/sessions'),
        apiRequest<{ cases: AfterSalesCase[] }>('/client/after-sales').catch(() => ({ cases: [] })),
        apiRequest<{ rfqs: B2BRfqRequest[] }>('/client/b2b/quotes').catch(() => ({ rfqs: [] })),
        apiRequest<{
          loyaltyPoints: number;
          tier: string;
          nextTier: string | null;
          nextThreshold: number | null;
          progressPercent: number;
          rateArPerPoint: number;
          transactions: LoyaltyTransaction[];
        }>('/client/loyalty').catch(() => null),
      ]);
      setOrders(ordRes.orders);
      setPayments(ordRes.payments);
      setReturns(ordRes.returns);
      setLibrary(libRes.entries);
      setDownloads(libRes.downloads);
      setReviews(revRes.reviews);
      setTickets(supRes.tickets);
      setQuotes(quoRes.quotes);
      setNotifications(notRes.notifications);
      setSessions(sesRes.sessions);
      setAfterSalesCases(savRes.cases);
      setB2bRfqs(b2bRes.rfqs);
      if (loyRes) {
        setLoyaltySummary(loyRes);
      }
    } catch {
      // ignore if session expired
    }
  }, [clientAccount]);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab as AccountTab);
  }, [initialTab]);

  useEffect(() => {
    if (clientAccount) {
      setProfName(clientAccount.name);
      setProfEmail(clientAccount.email);
      setProfPhone(clientAccount.phone);
      void loadPortalData();
    }
  }, [clientAccount, loadPortalData]);

  useEffect(() => {
    const onNotifSync = () => {
      void loadPortalData();
    };
    window.addEventListener('tb-notifications-updated', onNotifSync);
    return () => window.removeEventListener('tb-notifications-updated', onNotifSync);
  }, [loadPortalData]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ account: PublicClientAccount; token: string }>('/client/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setClientAuthToken(res.token);
      const me = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/auth/me');
      onClientAuthChanged(me.account, me.customer);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur de connexion.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ account: PublicClientAccount; token: string }>('/client/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          phone: regPhone,
          password,
        }),
      });
      setClientAuthToken(res.token);
      const me = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/auth/me');
      onClientAuthChanged(me.account, me.customer);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de l’inscription.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthMessage(null);
    try {
      if (!resetCode) {
        const res = await apiRequest<{ message: string }>('/client/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ identifier }),
        });
        setAuthMessage(res.message);
      } else {
        const res = await apiRequest<{ message: string }>('/client/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ identifier, code: resetCode, newPassword }),
        });
        setAuthMessage(res.message);
        setAuthMode('login');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur de réinitialisation.');
    }
  }

  async function handleLogout() {
    await apiRequest('/client/auth/logout', { method: 'POST' }).catch(() => undefined);
    setClientAuthToken(null);
    onClientAuthChanged(null, null);
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!lookupNumber.trim()) return;
    setLookupError(null);
    try {
      const res = await apiRequest<{ order: Order }>(
        `/public/orders/lookup/${encodeURIComponent(lookupNumber.trim().toUpperCase())}`,
      );
      setLookedUpOrder(res.order);
    } catch (err) {
      setLookedUpOrder(null);
      setLookupError(err instanceof Error ? err.message : 'Commande introuvable.');
    }
  }

  async function handleUpdateProfile(e: React.FormEvent) {
    e.preventDefault();
    setPortalMessage(null);
    try {
      const res = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: profName, email: profEmail, phone: profPhone }),
      });
      onClientAuthChanged(res.account, res.customer);
      setPortalMessage('Coordonnées mises à jour avec succès.');
    } catch (err) {
      setPortalMessage(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  }

  async function handleTogglePreference(key: keyof PublicClientAccount['preferences']) {
    if (!clientAccount) return;
    const nextPrefs = { ...clientAccount.preferences, [key]: !clientAccount.preferences[key] };
    const res = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/profile', {
      method: 'PUT',
      body: JSON.stringify({ preferences: nextPrefs }),
    });
    onClientAuthChanged(res.account, res.customer);
  }

  async function handleRequestVerify(type: 'email' | 'phone') {
    setVerifyType(type);
    try {
      const res = await apiRequest<{ message: string }>('/client/verify/request', {
        method: 'POST',
        body: JSON.stringify({ type }),
      });
      setVerifyHint(res.message);
    } catch (err) {
      setPortalMessage(err instanceof Error ? err.message : 'Erreur lors de la demande de code.');
    }
  }

  async function handleConfirmVerify(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ account: PublicClientAccount }>('/client/verify/confirm', {
        method: 'POST',
        body: JSON.stringify({ type: verifyType, code: verifyCode }),
      });
      onClientAuthChanged(res.account, clientCustomer);
      setVerifyHint(null);
      setVerifyCode('');
      setPortalMessage(`${verifyType === 'email' ? 'Email' : 'Téléphone'} vérifié avec succès !`);
    } catch (err) {
      setPortalMessage(err instanceof Error ? err.message : 'Code de vérification invalide.');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordChangeStatus(null);
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordChangeStatus({ type: 'err', text: 'Les deux nouveaux mots de passe ne correspondent pas.' });
      return;
    }
    setPasswordChanging(true);
    try {
      const res = await apiRequest<{ message: string }>('/client/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currentPasswordInput,
          newPassword: newPasswordInput,
        }),
      });
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setPasswordChangeStatus({ type: 'ok', text: res.message });
      await loadPortalData();
    } catch (err) {
      setPasswordChangeStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de modifier le mot de passe.',
      });
    } finally {
      setPasswordChanging(false);
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/client/addresses', {
      method: 'POST',
      body: JSON.stringify({
        label: addrLabel,
        street: addrStreet,
        city: addrCity,
        postalCode: addrPostal,
        isBilling: addrBilling,
      }),
    });
    const me = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/auth/me');
    onClientAuthChanged(me.account, me.customer);
    setAddrLabel('');
    setAddrStreet('');
  }

  async function handleDeleteAddress(id: string) {
    await apiRequest(`/client/addresses/${id}`, { method: 'DELETE' });
    const me = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/auth/me');
    onClientAuthChanged(me.account, me.customer);
  }

  async function handleMarkModuleComplete(productId: string, moduleId: string) {
    const res = await apiRequest<{ entries: DigitalLibraryEntry[] }>(`/client/library/${productId}/progress`, {
      method: 'POST',
      body: JSON.stringify({ moduleId, completed: true }),
    });
    setLibrary(res.entries);
  }

  async function handleSaveVideoPosition(productId: string, moduleId: string, seconds: number) {
    const res = await apiRequest<{ entries: DigitalLibraryEntry[] }>(`/client/library/${productId}/progress`, {
      method: 'POST',
      body: JSON.stringify({ moduleId, playbackSeconds: seconds }),
    });
    setLibrary(res.entries);
  }

  async function handleDownloadFile(productId: string, moduleId: string, fileName: string) {
    await downloadAuthorizedFile(`/client/library/${productId}/download/${moduleId}`, fileName);
    await loadPortalData();
  }

  async function handleReturnSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!returnOrderTarget) return;
    try {
      await apiRequest('/client/after-sales', {
        method: 'POST',
        body: JSON.stringify({
          orderId: returnOrderTarget.id,
          type: afterSalesType,
          reason: returnReason,
        }),
      });
      setReturnOrderTarget(null);
      setReturnReason('');
      setPortalMessage('Dossier SAV / Retour / Échange ouvert et transmis à la boutique.');
      await loadPortalData();
    } catch (err) {
      setPortalMessage(err instanceof Error ? err.message : 'Impossible d’ouvrir le dossier SAV.');
    }
  }

  async function handleCaseReply(caseId: string) {
    const body = (caseReplyBody[caseId] || '').trim();
    if (body.length < 3) return;
    await apiRequest(`/client/after-sales/${caseId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
    setCaseReplyBody((prev) => ({ ...prev, [caseId]: '' }));
    await loadPortalData();
  }

  async function handleRateDeliverySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ratingOrderTarget) return;
    try {
      await apiRequest(`/client/orders/${ratingOrderTarget.id}/rate-delivery`, {
        method: 'POST',
        body: JSON.stringify({ rating: deliveryRatingScore, comment: deliveryRatingComment }),
      });
      setRatingOrderTarget(null);
      setDeliveryRatingComment('');
      setPortalMessage('Merci ! Votre évaluation de livraison a bien été enregistrée.');
      await loadPortalData();
    } catch (err) {
      setPortalMessage(err instanceof Error ? err.message : 'Erreur lors de l’évaluation.');
    }
  }

  function handleDownloadInvoice(order: Order) {
    if (!canPrintOrderInvoice(order)) {
      return;
    }
    const lines = [
      'TECHBOUTIQUE MADAGASCAR — FACTURE / RECU DE COMMANDE',
      '===================================================',
      `N° Commande : ${order.orderNumber}`,
      `Date : ${new Date(order.createdAt).toLocaleString('fr-FR')}`,
      `Client : ${order.customerName} (${order.customerPhone})`,
      `Canal : ${order.source.toUpperCase()}`,
      `Mode de livraison : ${order.deliveryMethod}`,
      `Adresse : ${order.deliveryAddress}`,
      `Statut commande : ${order.status} | Paiement : ${order.paymentStatus}`,
      '',
      'DETAIL DES ARTICLES :',
      ...order.items.map(
        (i) =>
          `- ${i.quantity}x ${i.productName} (${i.variantName}) [${i.sku}] : ${formatAriary(i.unitPrice)} -> ${formatAriary(i.subtotal)}`,
      ),
      '',
      'REPARTITION PAR BOUTIQUE :',
      ...order.storeAllocations.map((a) => `- ${a.storeName} (${a.itemsCount} art.) : ${formatAriary(a.subtotal)}`),
      '',
      `Sous-total : ${formatAriary(order.subtotalAmount ?? order.totalAmount)}`,
      ...(order.discountAmount ? [`Remise (${order.promoCode || 'Offre'}) : -${formatAriary(order.discountAmount)}`] : []),
      ...(order.shippingFee !== undefined ? [`Frais de livraison : ${formatAriary(order.shippingFee)}`] : []),
      `TOTAL TTC : ${formatAriary(order.totalAmount)}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Facture-${order.orderNumber}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleRevokeSession(sessionId: string) {
    await apiRequest(`/client/sessions/${sessionId}`, { method: 'DELETE' });
    await loadPortalData();
  }

  if (!clientAccount) {
    const guestOrders = lookedUpOrder
      ? [lookedUpOrder, ...recentOrders.filter((o) => o.id !== lookedUpOrder.id)]
      : recentOrders;

    // Sélecteur distinct entre Connexion et Suivi de commande invité
    const initialGuestView = (initialTab as AccountTab) === 'orders' ? 'order' : 'auth';
    useEffect(() => {
      setGuestView(initialGuestView);
    }, [initialGuestView]);

    return (
      <div className="tb-dash-canvas min-h-[calc(100vh-65px)] px-3 py-8 sm:px-6 lg:px-8">
        <div className="tb-dash-shell mx-auto max-w-6xl p-5 sm:p-8">
          {/* Sélecteur de section : Connexion vs Suivi de commande */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-1">
              <button
                type="button"
                onClick={() => setGuestView('auth')}
                className={`rounded-lg px-5 py-2 text-xs font-semibold transition-all ${
                  guestView === 'auth'
                    ? 'tb-dash-pill-active text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#0A2540] hover:bg-white'
                }`}
              >
                Connexion / Compte
              </button>
              <button
                type="button"
                onClick={() => setGuestView('order')}
                className={`rounded-lg px-5 py-2 text-xs font-semibold transition-all ${
                  guestView === 'order'
                    ? 'tb-dash-pill-active text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#0A2540] hover:bg-white'
                }`}
              >
                Suivre ma commande
              </button>
            </div>
            <p className="text-xs text-slate-500 self-center sm:self-auto">
              Déjà client ? Connectez-vous. Sans compte, suivez votre colis avec votre numéro de commande.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Section Connexion */}
            {guestView === 'auth' && (
              <div className="lg:col-span-8">
                <div className="tb-dash-card p-6 sm:p-8">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#3B6AF7]">
                    <Shield className="h-4 w-4" />
                    Espace Client Sécurisé TechBoutique
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-bold text-[#0A2540]">
                    {authMode === 'login'
                      ? 'Connexion à votre compte'
                      : authMode === 'register'
                        ? 'Créer un compte client'
                        : 'Réinitialiser votre mot de passe'}
                  </h1>

                  <div className="mt-5 inline-flex flex-wrap gap-1.5 rounded-full bg-[#F3F6FB] p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setAuthError(null);
                      }}
                      className={`rounded-full px-4 py-1.5 transition-all ${authMode === 'login' ? 'tb-dash-pill-active' : 'text-slate-600 hover:text-[#0A2540]'}`}
                    >
                      Connexion
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setAuthError(null);
                      }}
                      className={`rounded-full px-4 py-1.5 transition-all ${authMode === 'register' ? 'tb-dash-pill-active' : 'text-slate-600 hover:text-[#0A2540]'}`}
                    >
                      Inscription
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('reset');
                        setAuthError(null);
                      }}
                      className={`rounded-full px-4 py-1.5 transition-all ${authMode === 'reset' ? 'tb-dash-pill-active' : 'text-slate-600 hover:text-[#0A2540]'}`}
                    >
                      Mot de passe oublié
                    </button>
                  </div>

                  {authError && (
                    <div className="mt-4 rounded-2xl border border-[#DC2626]/30 bg-red-50 px-4 py-3 text-xs font-medium text-[#DC2626]">
                      {authError}
                    </div>
                  )}
                  {authMessage && (
                    <div className="mt-4 rounded-2xl border border-[#16A34A]/30 bg-emerald-50 px-4 py-3 text-xs font-medium text-[#16A34A]">
                      {authMessage}
                    </div>
                  )}

                  {authMode === 'login' && (
                    <form onSubmit={handleLogin} className="mt-5 space-y-3">
                      <input
                        type="text"
                        placeholder="Email ou numéro de téléphone (+261...)"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required
                        autoComplete="username"
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="password"
                        placeholder="Mot de passe"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        autoComplete="current-password"
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authLoading}
                        className="tb-dash-pill-active w-full py-2.5 text-sm font-semibold"
                      >
                        {authLoading ? 'Connexion...' : 'Se connecter'}
                      </button>
                    </form>
                  )}

                  {authMode === 'register' && (
                    <form onSubmit={handleRegister} className="mt-5 space-y-3">
                      <input
                        type="text"
                        placeholder="Nom complet *"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        required
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="email"
                        placeholder="Adresse email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="tel"
                        placeholder="Téléphone mobile (+261...)"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="password"
                        placeholder="Mot de passe sécurisé (8 caractères min.) *"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        minLength={8}
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      <button type="submit" disabled={authLoading} className="tb-dash-pill-active w-full py-2.5 text-sm font-semibold">
                        Créer mon compte client
                      </button>
                    </form>
                  )}

                  {authMode === 'reset' && (
                    <form onSubmit={handleResetPassword} className="mt-5 space-y-3">
                      <input
                        type="text"
                        placeholder="Email ou téléphone du compte"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Code reçu (laisser vide pour demander un code)"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                      {resetCode && (
                        <input
                          type="password"
                          placeholder="Nouveau mot de passe (8 car. min.)"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          required
                          minLength={8}
                          className="w-full rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-sm focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                        />
                      )}
                      <button type="submit" className="tb-dash-pill-active w-full py-2.5 text-sm font-semibold">
                        {resetCode ? 'Valider le nouveau mot de passe' : 'Envoyer le code de réinitialisation'}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* Section Suivi de commande invité */}
            {guestView === 'order' && (
              <div className="lg:col-span-8">
                <div className="tb-dash-card p-6 sm:p-7">
                  <h2 className="font-display text-lg font-bold text-[#0A2540]">Suivre une commande sans compte</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Saisissez votre numéro (ex : CMD-1001 pour suivre le livreur sur la carte, ou CMD-1000).
                  </p>
                  <form onSubmit={handleLookup} className="mt-4 flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-[#3B6AF7]" />
                      <input
                        type="text"
                        value={lookupNumber}
                        onChange={(e) => setLookupNumber(e.target.value)}
                        placeholder="N° commande (ex: CMD-1001)"
                        className="w-full rounded-full border border-[#E2E8F0] bg-[#FAFBFD] py-2 pr-4 pl-10 font-mono text-xs uppercase focus:border-[#3B6AF7] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <button type="submit" className="tb-dash-pill-active px-5 py-2 text-xs font-semibold">
                      Suivre
                    </button>
                  </form>
                  {lookupError && <p className="mt-3 text-xs font-medium text-[#DC2626]">{lookupError}</p>}
                </div>

                {guestOrders.map((order) => {
                  const isShipped = order.status === 'ready' || (order.status as string) === 'expédiée';
                  const invoiceAllowed = canPrintOrderInvoice(order);
                  return (
                    <div key={order.id} className="mt-6 space-y-4">
                      <DeliveryProgressionCard orders={[order]} compact />
                      {invoiceAllowed ? (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => setInvoiceModalOrder(order)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Imprimer la facture
                          </button>
                        </div>
                      ) : (
                        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          {getInvoicePrintEligibility(order).reason}
                        </p>
                      )}
                      {isShipped && <LiveDeliveryMap order={order} isAuthenticated={false} />}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-8">
            <WishlistSection
              snapshot={snapshot}
              favoriteProductIds={favoriteProductIds}
              favoriteStoreIds={favoriteStoreIds}
              onToggleFavoriteProduct={onToggleFavoriteProduct}
              onToggleFavoriteStore={onToggleFavoriteStore}
              onAddToCart={onAddToCart}
              onNavigate={onNavigate}
            />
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
  }

  const unreadCount = notifications.filter((n) => !n.read).length;
  const favProducts = snapshot.products.filter((p) => favoriteProductIds.includes(p.id));
  const favStores = snapshot.stores.filter((s) => favoriteStoreIds.includes(s.id));
  const totalSpent = orders.reduce((sum, o) => sum + o.totalAmount, 0);
  const completedOrdersCount = orders.filter((o) => o.status === 'completed').length;
  const activeOrdersCount = orders.filter((o) => o.status !== 'completed' && o.status !== 'refunded').length;
  const avgLibraryProgress =
    library.length > 0
      ? Math.round(library.reduce((sum, l) => sum + l.progressPercent, 0) / library.length)
      : 0;
  const effectiveLoyaltyPoints = Math.max(
    0,
    Math.round(loyaltySummary?.loyaltyPoints ?? clientAccount.loyaltyPoints ?? 0),
  );
  const fallbackTierInfo = getLoyaltyTierInfo(effectiveLoyaltyPoints);
  const loyaltyTier = loyaltySummary?.tier ?? fallbackTierInfo.tier;
  const loyaltyNextTier = loyaltySummary ? loyaltySummary.nextTier : fallbackTierInfo.nextTier;
  const loyaltyNextThreshold = loyaltySummary ? loyaltySummary.nextThreshold : fallbackTierInfo.nextThreshold;
  const loyaltyProgressPct = loyaltySummary ? loyaltySummary.progressPercent : fallbackTierInfo.progressPercent;
  const loyaltyRateArPerPoint = loyaltySummary?.rateArPerPoint ?? LOYALTY_RATE_AR_PER_POINT;
  const loyaltyTransactions = loyaltySummary?.transactions ?? [];
  const userInitials = clientAccount.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const spotlightSlides = [
    {
      tag: 'Info du jour',
      title: orders[0] ? `Commande ${orders[0].orderNumber}` : 'Avantages TechBoutique',
      body: orders[0]
        ? `Statut actuel : ${orders[0].status}. Montant total ${formatAriary(orders[0].totalAmount)} sur ${orders[0].storeAllocations.length} enseigne(s).`
        : 'Cumulez vos commandes multi-boutiques, accédez à vos formations et suivez vos livraisons en temps réel.',
      ctaLabel: 'Voir mes commandes',
      action: () => setActiveTab('orders'),
    },
    {
      tag: 'Bibliothèque',
      title: `${library.length} formation(s) & ebook(s)`,
      body:
        library.length > 0
          ? `Progression moyenne de ${avgLibraryProgress}% sur vos contenus numériques protégés.`
          : 'Explorez nos guides techniques et formations certifiantes en téléchargement immédiat.',
      ctaLabel: 'Ouvrir bibliothèque',
      action: () => setActiveTab('library'),
    },
    {
      tag: 'Privilège -10%',
      title: 'Code BIENVENUE10 actif',
      body: 'Bénéficiez de 10% de remise immédiate dès 50 000 Ar sur les 6 boutiques partenaires.',
      ctaLabel: 'Voir les promos',
      action: () => onNavigate('/promotions'),
    },
  ];
  const currentSpotlight = spotlightSlides[spotlightIdx % spotlightSlides.length];

  const orderTrendPoints =
    orders.length >= 2
      ? orders
          .slice(0, 4)
          .reverse()
          .map((o, i) => ({
            label: o.orderNumber.replace('CMD-', '#'),
            primary: Math.max(0, Math.round(o.totalAmount / 50000)),
            secondary: i + 1,
          }))
      : [
          { label: 'Passées', primary: orders.length, secondary: completedOrdersCount },
          { label: 'Actives', primary: activeOrdersCount, secondary: favProducts.length },
          { label: 'Modules', primary: library.length, secondary: favStores.length },
        ];

  const storeBarItems = snapshot.stores.slice(0, 6).map((st) => {
    const storeSpend = orders.reduce((acc, o) => {
      const alloc = o.storeAllocations.find((a) => a.storeId === st.id);
      return acc + (alloc?.subtotal ?? 0);
    }, 0);
    return {
      label: st.name.split(' ')[0],
      value: storeSpend,
      displayValue: storeSpend > 0 ? formatAriary(storeSpend) : '0 Ar',
      detailText: `${st.name} · ${st.city}`,
      highlight: storeSpend > 0,
    };
  });

  const directoryStores = (favStores.length > 0 ? favStores : snapshot.stores).slice(0, 3);

  const clientNavTabs: { id: AccountTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: PackageCheck },
    { id: 'library', label: `Bibliothèque (${library.length})`, icon: BookOpen },
    { id: 'orders', label: `Commandes (${orders.length})`, icon: PackageCheck },
    { id: 'payments', label: `Paiements (${payments.length})`, icon: CreditCard },
    { id: 'favorites', label: `Wishlist (${favProducts.length})`, icon: Heart },
    { id: 'addresses', label: 'Adresses', icon: MapPin },
    { id: 'community', label: 'SAV & Devis', icon: LifeBuoy },
    { id: 'notifications', label: `Alertes${unreadCount ? ` (${unreadCount})` : ''}`, icon: Bell },
    { id: 'profile', label: 'Profil', icon: User },
    { id: 'security', label: 'Sécurité', icon: KeyRound },
  ];

  return (
    <div className="tb-dash-canvas min-h-[calc(100vh-65px)] px-3 py-6 sm:px-6 lg:px-8">
      <div className="tb-dash-shell mx-auto max-w-[1360px] p-4 sm:p-7 space-y-6">
        {/* Top Capsule Workspace Header (Youcare style) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8EDF5] pb-5">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#3B6AF7] text-white shadow-[0_6px_16px_rgba(59,106,247,0.28)]">
              <User className="h-4 w-4" />
            </span>
            <span className="font-display text-base font-bold tracking-tight text-[#0A2540] whitespace-nowrap">
              Mon Compte
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-2xl bg-[#F3F6FB] p-1 sm:rounded-full">
            {clientNavTabs.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  activeTab === item.id
                    ? 'tb-dash-pill-active'
                    : 'text-slate-600 hover:bg-white hover:text-[#0A2540]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label="Paramètres du profil"
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                activeTab === 'profile'
                  ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7]'
                  : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE] hover:text-[#2563EB]'
              }`}
            >
              <Shield className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label="Notifications"
              className={`relative flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                activeTab === 'notifications'
                  ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7]'
                  : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE] hover:text-[#2563EB]'
              }`}
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#3B6AF7] px-1 text-[9px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DBEAFE] font-display text-xs font-bold text-[#2563EB]">
              {userInitials || 'CL'}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E8EDF5] bg-white px-3.5 py-2 text-xs font-semibold text-[#0A2540] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </div>

        {/* Greeting & Secondary Action Pills Toolbar */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0A2540] sm:text-[32px]">
              Bonjour, <span className="text-[#3B6AF7]">{clientAccount.name}!</span>
            </h1>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="loyalty-points-indicator"
                onClick={() => setActiveTab('profile')}
                className="inline-flex items-center gap-2.5 rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-4 py-2 text-left transition-colors hover:border-[#3B6AF7] dark:border-blue-800 dark:bg-blue-950/60"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#3B6AF7] text-white">
                  <Award className="h-3.5 w-3.5" />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-300">
                    Points cumulés · {loyaltyTier}
                  </span>
                  <span className="text-sm font-extrabold tabular-nums text-[#0A2540] dark:text-white">
                    {effectiveLoyaltyPoints.toLocaleString('fr-FR')} pts
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/catalogue')}
                className="tb-dash-pill-active inline-flex items-center gap-2 whitespace-nowrap px-5 py-2.5 text-xs font-semibold"
              >
                + Explorer le catalogue
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                className={`rounded-full border px-3.5 py-1.5 transition-colors ${
                  activeTab === 'orders'
                    ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7] font-semibold'
                    : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE]'
                }`}
              >
                Commandes ({orders.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('library')}
                className={`rounded-full border px-3.5 py-1.5 transition-colors ${
                  activeTab === 'library'
                    ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7] font-semibold'
                    : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE]'
                }`}
              >
                Bibliothèque ({library.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('favorites')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 transition-colors ${
                  activeTab === 'favorites'
                    ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7] font-semibold'
                    : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE]'
                }`}
              >
                <Heart className="h-3.5 w-3.5 text-[#EF4444]" />
                Wishlist ({favProducts.length})
              </button>
              {orders.find((o) => canPrintOrderInvoice(o)) && (
                <button
                  type="button"
                  onClick={() => {
                    const latest = orders.find((o) => canPrintOrderInvoice(o));
                    if (latest) setInvoiceModalOrder(latest);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E8EDF5] bg-white px-3.5 py-1.5 text-slate-600 transition-colors hover:border-[#DBEAFE] hover:text-[#2563EB]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimer dernière facture
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveTab('community')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 transition-colors ${
                  activeTab === 'community'
                    ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7] font-semibold'
                    : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE]'
                }`}
              >
                <LifeBuoy className="h-3.5 w-3.5" />
                Support &amp; SAV
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 transition-colors ${
                  activeTab === 'profile'
                    ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7] font-semibold'
                    : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE]'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                Profil
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 transition-colors ${
                  activeTab === 'security'
                    ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7] font-semibold'
                    : 'border-[#E8EDF5] bg-white text-slate-600 hover:border-[#DBEAFE]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Sécurité &amp; sessions
              </button>
            </div>
          </div>
        </div>

        {portalMessage && (
          <div className="rounded-2xl border border-[#16A34A]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#16A34A]">
            {portalMessage}
          </div>
        )}

        {/* Main Content Panel */}
        <div className="space-y-6">
          {activeTab === 'dashboard' && (
            <div className="space-y-5">
              {/* Row 1: 4-Card Bento Grid (Line Chart + Royal Blue Spotlight + Trend Chart + Progress Card) */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
                <div className="xl:col-span-3">
                  <DashLineChartCard
                    title="Suivi Commandes"
                    actionLabel="Historique"
                    onAction={() => setActiveTab('orders')}
                    primaryLabel={`${completedOrdersCount} Livrées`}
                    secondaryLabel={`${activeOrdersCount} En cours`}
                    points={orderTrendPoints}
                  />
                </div>

                {/* Royal Blue Spotlight Card (Mirrors "News From The Doctor") */}
                <div className="tb-dash-spotlight flex flex-col justify-between p-5 xl:col-span-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 dark:bg-white text-[#3B6AF7] dark:text-[#3B6AF7] shadow-sm">
                      <PackageCheck className="h-5 w-5" />
                    </span>
                    <button
                      type="button"
                      onClick={currentSpotlight.action}
                      className="rounded-full bg-white dark:bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#2563EB] dark:text-[#2563EB] shadow-sm transition-transform hover:scale-[1.02]"
                    >
                      {currentSpotlight.tag}
                    </button>
                  </div>

                  <div className="mt-4">
                    <h2 className="font-display text-base font-bold text-white">{currentSpotlight.title}</h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#DBEAFE]">{currentSpotlight.body}</p>
                  </div>

                  <div className="mt-4 flex items-center gap-1.5">
                    {spotlightSlides.map((s, idx) => (
                      <button
                        key={s.tag}
                        type="button"
                        aria-label={s.tag}
                        onClick={() => setSpotlightIdx(idx)}
                        className={`h-1.5 flex-1 rounded-full transition-all ${
                          spotlightIdx % spotlightSlides.length === idx ? 'bg-white' : 'bg-white/35 hover:bg-white/60'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="xl:col-span-3">
                  <DashTrendAreaCard
                    title="Total Engagé"
                    headlineValue={formatAriary(totalSpent)}
                    deltaText={`${orders.length} cmd`}
                    values={
                      orders.length >= 2
                        ? orders.slice(0, 5).reverse().map((o) => o.totalAmount)
                        : orders.length === 1
                          ? [0, orders[0].totalAmount]
                          : [0, 0]
                    }
                    labels={
                      orders.length >= 2
                        ? orders.slice(0, 5).reverse().map((o) => o.orderNumber.replace('CMD-', '#'))
                        : orders.length === 1
                          ? ['Départ', orders[0].orderNumber.replace('CMD-', '#')]
                          : ['Départ', 'Total']
                    }
                    onMore={() => setActiveTab('payments')}
                  />
                </div>

                {/* Progress Bars Card (Mirrors "Checkup progress") */}
                <div className="tb-dash-card tb-dash-card-hover flex flex-col justify-between p-5 xl:col-span-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#0A2540]">Progression Formations</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('library')}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E8EDF5] text-xs font-bold text-slate-400 hover:bg-[#F4F7FC] hover:text-[#2563EB]"
                      aria-label="Ouvrir bibliothèque"
                    >
                      •••
                    </button>
                  </div>

                  <div className="mt-4 space-y-4">
                    {(library.length > 0
                      ? library.slice(0, 2).map((entry) => ({
                          id: entry.productId,
                          label: entry.productName,
                          pct: entry.progressPercent,
                        }))
                      : [
                          {
                            id: 'verif-email',
                            label: clientAccount.emailVerified ? 'Email vérifié' : 'Email à vérifier',
                            pct: clientAccount.emailVerified ? 100 : 0,
                          },
                          {
                            id: 'verif-phone',
                            label: clientAccount.phoneVerified ? 'Mobile vérifié' : 'Mobile à vérifier',
                            pct: clientAccount.phoneVerified ? 100 : 0,
                          },
                        ]
                    ).map((item) => (
                      <div key={item.id} className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[#3B6AF7]">
                          <BookOpen className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between text-xs font-semibold text-[#0A2540]">
                            <span className="truncate">{item.label}</span>
                            <span className="ml-2 shrink-0 tabular-nums text-[#3B6AF7]">{item.pct}%</span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EFF6FF]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#60A5FA] transition-all"
                              style={{ width: `${item.pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab(library.length > 0 ? 'library' : 'profile')}
                    className="tb-dash-outline-btn mt-4 w-full py-1.5 text-[11px]"
                  >
                    {library.length > 0 ? 'Continuer mes modules' : 'Compléter mon profil'}
                  </button>
                </div>
              </div>

              {/* Row 2: Identity Card + Vertical Bar Chart + Followed Boutiques */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Client Identity Card (Mirrors "Medical Information") */}
                <div className="tb-dash-card flex flex-col justify-between p-5 lg:col-span-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#0A2540]">Informations Compte</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="tb-dash-outline-btn px-3 py-1 text-[11px]"
                    >
                      Modifier
                    </button>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[#F8FAFC] p-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2563EB] to-[#60A5FA] font-display text-sm font-bold text-white">
                        {userInitials || 'CL'}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-[#0A2540]">{clientAccount.name}</p>
                        <p className="text-[11px] text-slate-500">Client vérifié · TechBoutique</p>
                      </div>
                    </div>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white font-mono text-[9px] font-bold text-[#0A2540]">
                      ID#{clientAccount.id.slice(-4).toUpperCase()}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="text-[11px] text-slate-400">Email</p>
                      <p className="mt-0.5 truncate font-semibold text-[#0A2540]">
                        {clientAccount.email || 'Non renseigné'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Téléphone</p>
                      <p className="mt-0.5 truncate font-semibold tabular-nums text-[#0A2540]">
                        {clientAccount.phone || 'Non renseigné'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Adresses livraisons</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-[#0A2540]">
                        {clientCustomer?.addresses?.length ?? 0} enregistrée(s)
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Points cumulés</p>
                      <p className="mt-0.5 font-bold tabular-nums text-[#3B6AF7]">
                        {effectiveLoyaltyPoints.toLocaleString('fr-FR')} pts · {loyaltyTier}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Vertical Capsule Bar Chart (Mirrors "Patient health report") */}
                <div className="lg:col-span-5">
                  <DashCapsuleBarChartCard
                    title="Répartition par Boutique"
                    actionLabel="Voir paiements"
                    onAction={() => setActiveTab('payments')}
                    legendLeft="Catalogue"
                    legendRight="Vos achats"
                    items={storeBarItems}
                  />
                </div>

                {/* Directory Card (Mirrors "My Doctor") */}
                <div className="tb-dash-card flex flex-col justify-between p-5 lg:col-span-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#0A2540]">
                      {favStores.length > 0 ? 'Boutiques suivies' : 'Boutiques recommandées'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('favorites')}
                      className="tb-dash-outline-btn px-3 py-1 text-[11px]"
                    >
                      Voir tout
                    </button>
                  </div>

                  <div className="mt-4 space-y-3">
                    {directoryStores.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onNavigate(`/boutique/${st.slug}`)}
                        className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-[#F4F7FC]"
                      >
                        {st.image ? (
                          <img
                            src={st.image}
                            alt={st.name}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 shrink-0 rounded-full object-cover border border-[#E8EDF5]"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E8EDF5] bg-[#F4F7FC] text-[#3B6AF7]">
                            <StoreIcon className="h-4 w-4" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[#0A2540]">{st.name}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {st.specialty} · {st.city}
                          </p>
                        </div>
                        <StoreIcon className="h-3.5 w-3.5 shrink-0 text-[#3B6AF7]" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Row 3: Progression de livraison détaillée + Suivi de commande & Carte GPS temps réel */}
              {(() => {
                const trackedOrders: Order[] = [];
                const seenIds = new Set<string>();
                for (const o of [...recentOrders, ...orders]) {
                  if (!seenIds.has(o.id)) {
                    seenIds.add(o.id);
                    trackedOrders.push(o);
                  }
                }
                const visibleTracked = trackedOrders.slice(0, 4);
                const shippedOrders = visibleTracked.filter(
                  (o) => o.status === 'ready' || (o.status as string) === 'expédiée',
                );
                const activeMapOrder =
                  visibleTracked.find((o) => o.id === selectedMapOrderId) ??
                  shippedOrders[0] ??
                  null;

                return (
                  <div className="space-y-5">
                    <SpendingEvolutionChart
                      orders={trackedOrders}
                      payments={payments}
                      onOpenPayments={() => setActiveTab('payments')}
                    />

                    <DeliveryProgressionCard
                      orders={trackedOrders}
                      selectedOrderId={selectedMapOrderId ?? activeMapOrder?.id ?? null}
                      onSelectOrder={(id) => setSelectedMapOrderId(id)}
                      onOpenOrderDetails={() => setActiveTab('orders')}
                      onFocusMap={(id) => setSelectedMapOrderId(id)}
                    />

                    <section aria-labelledby="client-order-tracking-heading" className="tb-dash-card p-5 sm:p-6 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8EDF5] pb-4 dark:border-slate-800">
                        <div>
                          <h3
                            id="client-order-tracking-heading"
                            className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540] dark:text-slate-100"
                          >
                            <Truck className="h-4 w-4 text-[#3B6AF7]" />
                            Suivi de commande
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Vue synthétique de vos commandes récentes et géolocalisation GPS des colis expédiés.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('orders')}
                          className="tb-dash-outline-btn px-3.5 py-1.5 text-[11px]"
                        >
                          Voir toutes les commandes ({trackedOrders.length})
                        </button>
                      </div>

                      {visibleTracked.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#FAFBFD] px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-900/60">
                          <Package className="h-7 w-7 text-slate-300 dark:text-slate-600" />
                          <p className="mt-2 text-xs font-bold text-[#0A2540] dark:text-slate-100">Aucune commande récente à suivre</p>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Vos commandes passées sur la marketplace s’afficheront ici avec leur avancement.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            {visibleTracked.map((order) => {
                              const stage = getTrackingStageInfo(order.status);
                              const isRecentSession = recentOrders.some((ro) => ro.id === order.id);
                              const isShipped = order.status === 'ready' || (order.status as string) === 'expédiée';
                              const isSelectedForMap = activeMapOrder?.id === order.id;

                              return (
                                <div
                                  key={order.id}
                                  onClick={() => setSelectedMapOrderId(order.id)}
                                  className={`cursor-pointer rounded-2xl border p-4 transition-colors ${
                                    isSelectedForMap
                                      ? 'border-[#3B6AF7] bg-white shadow-[0_6px_18px_rgba(59,106,247,0.08)] dark:border-blue-500 dark:bg-slate-900'
                                      : 'border-[#E8EDF5] bg-[#FAFBFD] hover:border-[#BFDBFE] hover:bg-white dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-900'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className="font-mono text-sm font-bold text-[#0A2540] dark:text-slate-100">
                                          {order.orderNumber}
                                        </span>
                                        {isRecentSession && (
                                          <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-bold text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300">
                                            Récente
                                          </span>
                                        )}
                                      </div>
                                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                        {new Date(order.createdAt).toLocaleDateString('fr-FR')} ·{' '}
                                        {order.deliveryMethod === 'delivery'
                                          ? `Livraison : ${order.deliveryAddress}`
                                          : `Retrait : ${order.pickupStoreName || order.deliveryAddress}`}
                                      </p>
                                    </div>
                                    <div className="text-right">
                                      <p className="text-xs font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
                                        {formatAriary(order.totalAmount)}
                                      </p>
                                      <span
                                        className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                          stage.isCanceled
                                            ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-red-950/70 dark:text-red-400'
                                            : stage.stepIndex === 3
                                              ? 'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-950/70 dark:text-emerald-400'
                                              : 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300'
                                        }`}
                                      >
                                        {stage.label}
                                      </span>
                                    </div>
                                  </div>

                                  {/* 4-Step Progression Bar: Commande passée -> Préparation -> Expédiée -> Livrée */}
                                  {!stage.isCanceled && (
                                    <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                      {DELIVERY_PROGRESSION_STEPS.map((step, idx) => {
                                        const isCompleted = idx < stage.stepIndex || stage.stepIndex === 3;
                                        const isCurrent = idx === stage.stepIndex && stage.stepIndex < 3;
                                        const active = idx <= stage.stepIndex;

                                        return (
                                          <div key={step.key} className="space-y-1.5">
                                            <div className="flex items-center gap-1.5">
                                              <span
                                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                                  isCompleted
                                                    ? 'bg-[#16A34A] text-white'
                                                    : isCurrent
                                                      ? 'bg-[#3B6AF7] text-white shadow-[0_4px_10px_rgba(59,106,247,0.28)]'
                                                      : 'bg-[#E2E8F0] text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                                }`}
                                              >
                                                {idx === 0 || idx === 1 ? (
                                                  <Clock className="h-3 w-3" />
                                                ) : idx === 2 ? (
                                                  <Truck className="h-3 w-3" />
                                                ) : (
                                                  <CheckCircle2 className="h-3 w-3" />
                                                )}
                                              </span>
                                              <div
                                                className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
                                                  active
                                                    ? stage.stepIndex === 3
                                                      ? 'bg-[#16A34A]'
                                                      : 'bg-[#3B6AF7]'
                                                    : 'bg-[#E2E8F0] dark:bg-slate-800'
                                                }`}
                                              />
                                            </div>
                                            <p
                                              className={`truncate text-[10px] font-bold ${
                                                active
                                                  ? 'text-[#0A2540] dark:text-slate-100'
                                                  : 'text-slate-400 dark:text-slate-500'
                                              }`}
                                            >
                                              {step.label}
                                            </p>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                                    {order.estimatedDeliveryDate && !stage.isCanceled ? (
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Livraison estimée :{' '}
                                        <strong className="text-[#0A2540] dark:text-slate-100">
                                          {order.estimatedDeliveryDate}
                                        </strong>
                                      </p>
                                    ) : (
                                      <span />
                                    )}

                                    {isShipped && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedMapOrderId(order.id);
                                        }}
                                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                                          isSelectedForMap
                                            ? 'bg-[#3B6AF7] text-white shadow-sm'
                                            : 'border border-[#DBEAFE] bg-[#EFF6FF] text-[#2563EB] hover:bg-[#DBEAFE] dark:border-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                                        }`}
                                      >
                                        <MapPin className="h-3 w-3" />
                                        {isSelectedForMap ? 'Carte GPS affichée' : 'Suivre sur la carte'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {activeMapOrder && (
                            <LiveDeliveryMap order={activeMapOrder} isAuthenticated={true} />
                          )}
                        </>
                      )}
                    </section>

                    <WishlistSection
                      snapshot={snapshot}
                      favoriteProductIds={favoriteProductIds}
                      favoriteStoreIds={favoriteStoreIds}
                      onToggleFavoriteProduct={onToggleFavoriteProduct}
                      onToggleFavoriteStore={onToggleFavoriteStore}
                      onAddToCart={onAddToCart}
                      onNavigate={onNavigate}
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === 'library' && (
            <div className="space-y-6">
              <div className="tb-dash-card p-6">
                <h2 className="font-display text-lg font-bold text-[#0A2540]">
                  Bibliothèque numérique (Ebooks, Audio, Vidéos & Formations)
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Vos contenus sont protégés et accessibles uniquement après validation du paiement.
                </p>

                {activeMedia && (
                  <div className="mt-5 rounded-2xl bg-[#061A2C] p-5 text-white">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase text-[#FACC15]">
                          Lecture {activeMedia.format.toUpperCase()} · {activeMedia.title}
                        </p>
                        <p className="mt-1 text-xs text-[#DBEAFE]">{activeMedia.previewText}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveMedia(null)}
                        className="rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold"
                      >
                        Fermer
                      </button>
                    </div>
                    {(activeMedia.format === 'video' || activeMedia.format === 'formation' || activeMedia.format === 'audio') && (
                      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3 text-xs">
                        <span>Position enregistrée : {Math.floor(activeMedia.seconds / 60)}m {activeMedia.seconds % 60}s</span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextSec = activeMedia.seconds + 120;
                            setActiveMedia({ ...activeMedia, seconds: nextSec });
                            void handleSaveVideoPosition(activeMedia.productId, activeMedia.moduleId, nextSec);
                          }}
                          className="rounded-xl bg-[#2563EB] px-3 py-1.5 font-semibold text-white"
                        >
                          Avancer +2 min &amp; sauvegarder la reprise
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {library.length === 0 ? (
                  <div className="mt-6 rounded-2xl bg-[#F8FAFC] p-8 text-center text-xs text-slate-500">
                    Vous n’avez pas encore acheté d’ebook ou de formation numérique.
                  </div>
                ) : (
                  <div className="mt-6 space-y-5">
                    {library.map((entry) => (
                      <div key={entry.productId} className="rounded-2xl border border-[#E2E8F0] p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-[#6D28D9]">
                              {entry.storeName} · Commande {entry.orderNumber}
                            </p>
                            <h3 className="mt-0.5 font-display text-base font-bold text-[#0A2540]">{entry.productName}</h3>
                          </div>
                          <div className="text-right text-xs">
                            <span className="font-bold text-[#2563EB]">{entry.progressPercent}% complété</span>
                            {entry.lastPlaybackSeconds !== undefined && (
                              <p className="text-[11px] text-slate-500">
                                Reprise vidéo : {Math.floor(entry.lastPlaybackSeconds / 60)}m {entry.lastPlaybackSeconds % 60}s
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className="h-full bg-[#2563EB] transition-all"
                            style={{ width: `${entry.progressPercent}%` }}
                          />
                        </div>

                        <div className="mt-4 space-y-2">
                          {entry.modules.map((mod) => {
                            const done = entry.completedModuleIds.includes(mod.id);
                            return (
                              <div
                                key={mod.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                              >
                                <div>
                                  <p className="font-semibold text-[#0A2540]">{mod.title}</p>
                                  <p className="text-[11px] text-slate-500">
                                    {mod.format.toUpperCase()} · {mod.durationLabel} · {mod.sizeLabel}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveMedia({
                                        productId: entry.productId,
                                        moduleId: mod.id,
                                        title: mod.title,
                                        format: mod.format,
                                        previewText: mod.previewText,
                                        seconds:
                                          entry.lastVideoModuleId === mod.id ? entry.lastPlaybackSeconds ?? 0 : 0,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#EFF6FF] px-2.5 py-1.5 font-semibold text-[#2563EB]"
                                  >
                                    <Play className="h-3 w-3" />
                                    Ouvrir
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadFile(entry.productId, mod.id, mod.downloadFileName)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-semibold text-[#0A2540] hover:bg-[#EFF6FF]"
                                  >
                                    <Download className="h-3 w-3" />
                                    Télécharger
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleMarkModuleComplete(entry.productId, mod.id)}
                                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                                      done ? 'bg-emerald-50 text-[#16A34A]' : 'border border-[#E2E8F0] bg-white text-slate-600'
                                    }`}
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    {done ? 'Terminé' : 'Valider'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {downloads.length > 0 && (
                <div className="tb-dash-card p-6">
                  <h3 className="font-display text-sm font-bold text-[#0A2540]">Historique des téléchargements</h3>
                  <ul className="mt-3 space-y-2 text-xs text-slate-600">
                    {downloads.slice(0, 8).map((dl) => (
                      <li key={dl.id} className="flex justify-between border-b border-[#E2E8F0] pb-2">
                        <span className="font-mono">{dl.fileName}</span>
                        <span>{new Date(dl.downloadedAt).toLocaleString('fr-FR')}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-4">
              {returnOrderTarget && (
                <form onSubmit={handleReturnSubmit} className="tb-card border-[#F97316]/40 bg-orange-50/40 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#0A2540]">
                    Ouvrir un dossier SAV / Retour / Litige sur {returnOrderTarget.orderNumber}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <select
                      value={afterSalesType}
                      onChange={(e) =>
                        setAfterSalesType(e.target.value as 'return' | 'exchange' | 'repair' | 'dispute')
                      }
                      aria-label="Type de demande SAV"
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0A2540]"
                    >
                      <option value="return">Retour produit (14 jours)</option>
                      <option value="exchange">Échange taille / pointure / modèle</option>
                      <option value="repair">Réparation SAV &amp; garantie atelier</option>
                      <option value="dispute">Litige livraison / article non conforme</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Précisez le motif (taille/pointure, défaut constaté, retard ou demande d’échange)..."
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    required
                    minLength={5}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="tb-active-btn rounded-xl px-4 py-2 text-xs font-semibold">
                      Confirmer la demande SAV
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnOrderTarget(null)}
                      className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold"
                    >
                      Annuler
                    </button>
                  </div>
                </form>
              )}

              {ratingOrderTarget && (
                <form onSubmit={handleRateDeliverySubmit} className="tb-card border-[#2563EB]/30 bg-[#EFF6FF] p-5 space-y-3 text-xs">
                  <h3 className="font-bold text-[#0A2540]">
                    Évaluer la livraison et la préparation ({ratingOrderTarget.orderNumber})
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="font-semibold text-[#0A2540]">Note :</label>
                    <select
                      value={deliveryRatingScore}
                      onChange={(e) => setDeliveryRatingScore(Number(e.target.value))}
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 font-semibold"
                    >
                      <option value={5}>5/5 — Excellente</option>
                      <option value={4}>4/5 — Rapide &amp; conforme</option>
                      <option value={3}>3/5 — Correcte</option>
                      <option value={2}>2/5 — Délai long</option>
                      <option value={1}>1/5 — Problème signalé</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={deliveryRatingComment}
                    onChange={(e) => setDeliveryRatingComment(e.target.value)}
                    placeholder="Votre retour sur le livreur ou le retrait boutique..."
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="tb-active-btn rounded-xl px-4 py-2 font-semibold">
                      Envoyer l’évaluation
                    </button>
                    <button
                      type="button"
                      onClick={() => setRatingOrderTarget(null)}
                      className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 font-semibold"
                    >
                      Fermer
                    </button>
                  </div>
                </form>
              )}

              {orders.map((order) => {
                const orderStage = resolveDeliveryStage(order.status);
                const steps = ['Reçue', 'Préparée', 'En transit', 'Livrée'];
                const isDelivery = order.deliveryMethod === 'delivery';
                const isVoiture = order.deliveryVehicle === 'voiture';
                const OrderVehicleIcon = !isDelivery ? StoreIcon : isVoiture ? Car : Bike;
                const orderVehicleLabel = !isDelivery
                  ? 'Retrait boutique'
                  : isVoiture
                    ? 'Voiture Sécurisée'
                    : 'Moto Express';

                return (
                  <div
                    key={order.id}
                    className="rounded-3xl border border-[#E2E8F0] bg-white p-6 text-xs shadow-[0_10px_28px_rgba(15,23,42,0.05)] dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3.5 dark:border-slate-800">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#14161A] text-[#F97316] dark:bg-slate-800">
                          <OrderVehicleIcon className="h-4.5 w-4.5" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-base font-bold text-[#14161A] dark:text-white">
                              {order.orderNumber}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                              {orderVehicleLabel}
                            </span>
                            {order.source === 'b2b' && (
                              <span className="rounded-lg bg-[#14161A] px-2 py-0.5 text-[10px] font-bold text-[#FACC15]">
                                B2B
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                            {new Date(order.createdAt).toLocaleString('fr-FR')}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span
                          className={`font-bold ${
                            orderStage.isCanceled
                              ? 'text-[#DC2626] dark:text-red-400'
                              : orderStage.isDelivered
                                ? 'text-[#16A34A] dark:text-emerald-400'
                                : 'text-[#EA580C] dark:text-orange-400'
                          }`}
                        >
                          {orderStage.currentLabel}
                        </span>
                        <span className="font-display text-base font-bold tabular-nums text-[#14161A] dark:text-white">
                          {formatAriary(order.totalAmount)}
                        </span>
                      </div>
                    </div>

                    {/* Dotted Logistics Progression Timeline */}
                    {orderStage.isCanceled ? (
                      <div className="mt-3 rounded-xl border border-[#DC2626]/30 bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#DC2626] dark:bg-red-950/50 dark:text-red-300">
                        Commande annulée / remboursée
                      </div>
                    ) : (
                      <div className="mt-4 rounded-2xl border border-[#E8EDF5] bg-[#FAFBFD] p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                        <div className="flex items-center justify-between gap-2">
                          {steps.map((label, idx) => {
                            const done = idx < orderStage.stepIndex || orderStage.isDelivered;
                            const active = idx === orderStage.stepIndex && !orderStage.isDelivered;
                            return (
                              <React.Fragment key={label}>
                                <div className="flex flex-col items-center gap-1 text-center">
                                  <span
                                    className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-[10px] font-bold ${
                                      orderStage.isDelivered
                                        ? 'border-[#16A34A] bg-[#16A34A] text-white'
                                        : active
                                          ? 'border-[#F97316] bg-[#F97316] text-white shadow-[0_0_0_3px_rgba(249,115,22,0.18)]'
                                          : done
                                            ? 'border-[#14161A] bg-[#14161A] text-white dark:border-orange-400 dark:bg-orange-500'
                                            : 'border-slate-300 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900'
                                    }`}
                                  >
                                    {done ? <Check className="h-3 w-3" /> : idx + 1}
                                  </span>
                                  <span
                                    className={`text-[10px] font-semibold ${
                                      active
                                        ? 'text-[#EA580C] dark:text-orange-400'
                                        : done
                                          ? 'text-[#14161A] dark:text-slate-100'
                                          : 'text-slate-400 dark:text-slate-500'
                                    }`}
                                  >
                                    {label}
                                  </span>
                                </div>
                                {idx < steps.length - 1 && (
                                  <div
                                    className={`mb-4 h-0.5 flex-1 border-b-2 border-dotted ${
                                      idx < orderStage.stepIndex || orderStage.isDelivered
                                        ? orderStage.isDelivered
                                          ? 'border-[#16A34A]'
                                          : 'border-[#F97316]'
                                        : 'border-slate-300 dark:border-slate-700'
                                    }`}
                                  />
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {(order.status === 'ready' || (order.status as string) === 'expédiée') && (
                      <div className="mt-4">
                        <LiveDeliveryMap order={order} isAuthenticated={true} />
                      </div>
                    )}

                    <ul className="mt-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {order.items.map((item) => (
                        <li key={item.id} className="flex justify-between">
                          <span>
                            {item.quantity} × {item.productName} ({item.variantName})
                          </span>
                          <span className="font-semibold tabular-nums text-[#14161A] dark:text-white">
                            {formatAriary(item.subtotal)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {order.deliveryRating && (
                      <div className="mt-3 rounded-xl bg-[#FFF7ED] px-3 py-2 text-[11px] text-[#14161A] dark:bg-orange-950/40 dark:text-orange-100">
                        <strong>Votre note livraison :</strong> ★ {order.deliveryRating.rating}/5
                        {order.deliveryRating.comment ? ` — « ${order.deliveryRating.comment} »` : ''}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">
                        {orderVehicleLabel} · Estimée {order.estimatedDeliveryDate || 'Sous 48h'} · {order.deliveryAddress}
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        {canPrintOrderInvoice(order) ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setInvoiceModalOrder(order)}
                              className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              Imprimer facture
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadInvoice(order)}
                              className="inline-flex items-center gap-1 font-semibold text-[#14161A] hover:text-[#EA580C] hover:underline dark:text-slate-200 dark:hover:text-orange-400"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Télécharger facture
                            </button>
                          </>
                        ) : (
                          <span
                            title={getInvoicePrintEligibility(order).reason}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200"
                          >
                            <Clock className="h-3 w-3" />
                            Facture en attente de validation
                          </span>
                        )}
                        {!order.deliveryRating && (
                          <button
                            type="button"
                            onClick={() => setRatingOrderTarget(order)}
                            className="inline-flex items-center gap-1 font-semibold text-[#16A34A] hover:underline dark:text-emerald-400"
                          >
                            <Truck className="h-3.5 w-3.5" />
                            Évaluer livraison
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReturnOrderTarget(order)}
                          className="inline-flex items-center gap-1 font-semibold text-[#EA580C] hover:underline dark:text-orange-400"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Retour / Échange / SAV
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* After-Sales Cases & Messaging */}
              {afterSalesCases.length > 0 && (
                <div className="tb-dash-card p-6 text-xs space-y-4">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540]">
                    <MessageSquare className="h-4 w-4 text-[#6D28D9]" />
                    Dossiers SAV, Retours, Échanges &amp; Litiges ({afterSalesCases.length})
                  </h3>
                  <div className="space-y-4">
                    {afterSalesCases.map((savCase) => (
                      <div key={savCase.id} className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-[#0A2540]">{savCase.orderNumber}</span>{' '}
                            <span className="font-semibold text-[#6D28D9]">({savCase.type.toUpperCase()})</span>
                            <p className="text-slate-600">{savCase.itemSummary} — {savCase.reason}</p>
                          </div>
                          <span className="rounded-xl bg-[#EFF6FF] px-3 py-1 font-bold text-[#2563EB]">
                            {savCase.status}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {savCase.messages.map((m) => (
                            <div
                              key={m.id}
                              className={`rounded-xl px-3 py-2 ${
                                m.senderRole === 'client' ? 'bg-white border border-[#E2E8F0]' : 'bg-[#EFF6FF] border border-[#DBEAFE]'
                              }`}
                            >
                              <span className="font-bold text-[#0A2540]">{m.senderName} :</span> {m.body}
                            </div>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={caseReplyBody[savCase.id] || ''}
                            onChange={(e) =>
                              setCaseReplyBody((prev) => ({ ...prev, [savCase.id]: e.target.value }))
                            }
                            placeholder="Répondre au vendeur ou au support SAV..."
                            className="flex-1 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5"
                          />
                          <button
                            type="button"
                            onClick={() => handleCaseReply(savCase.id)}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-3 py-1.5 font-semibold text-white"
                          >
                            <Send className="h-3 w-3" />
                            Envoyer
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {returns.length > 0 && (
                <div className="tb-card p-5 text-xs">
                  <h3 className="font-bold text-[#0A2540]">Historique retours simples ({returns.length})</h3>
                  <ul className="mt-2 space-y-1.5">
                    {returns.map((ret) => (
                      <li key={ret.id} className="flex justify-between">
                        <span>
                          {ret.orderNumber} — {ret.reason}
                        </span>
                        <span className="font-semibold text-[#F97316]">{ret.status}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="tb-dash-card p-6">
              <h2 className="font-display text-lg font-bold text-[#0A2540]">Historique des paiements</h2>
              <div className="mt-4 space-y-2.5 text-xs">
                {payments.map((pay) => (
                  <div key={pay.id} className="flex items-center justify-between rounded-xl border border-[#E2E8F0] p-3.5">
                    <div>
                      <p className="font-mono font-bold text-[#0A2540]">{pay.reference}</p>
                      <p className="text-slate-500">
                        {pay.method} · {new Date(pay.createdAt).toLocaleString('fr-FR')}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums text-[#16A34A]">{formatAriary(pay.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'favorites' && (
            <WishlistSection
              snapshot={snapshot}
              favoriteProductIds={favoriteProductIds}
              favoriteStoreIds={favoriteStoreIds}
              onToggleFavoriteProduct={onToggleFavoriteProduct}
              onToggleFavoriteStore={onToggleFavoriteStore}
              onAddToCart={onAddToCart}
              onNavigate={onNavigate}
            />
          )}

          {activeTab === 'addresses' && (
            <div className="space-y-6">
              <div className="tb-dash-card p-6">
                <h2 className="font-display text-lg font-bold text-[#0A2540]">Carnet d’adresses</h2>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(clientCustomer?.addresses ?? []).map((addr) => (
                    <div key={addr.id} className="flex items-start justify-between rounded-xl border border-[#E2E8F0] p-4 text-xs">
                      <div>
                        <p className="font-bold text-[#0A2540]">
                          {addr.label} {addr.isDefault ? '· Défaut' : ''} {addr.isBilling ? '· Facturation' : ''}
                        </p>
                        <p className="mt-1 text-slate-600">{addr.street}</p>
                        <p className="text-slate-500">
                          {addr.city} {addr.postalCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteAddress(addr.id)}
                        className="text-slate-400 hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddAddress} className="mt-6 space-y-3 border-t border-[#E2E8F0] pt-5 text-xs">
                  <h3 className="font-bold text-[#0A2540]">Ajouter une adresse</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder="Libellé (Domicile, Bureau...)"
                      value={addrLabel}
                      onChange={(e) => setAddrLabel(e.target.value)}
                      required
                      className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                    />
                    <input
                      type="text"
                      placeholder="Rue / Lot / Quartier"
                      value={addrStreet}
                      onChange={(e) => setAddrStreet(e.target.value)}
                      required
                      className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                    />
                    <input
                      type="text"
                      placeholder="Ville"
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      required
                      className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                    />
                    <input
                      type="text"
                      placeholder="Code postal"
                      value={addrPostal}
                      onChange={(e) => setAddrPostal(e.target.value)}
                      className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-slate-600">
                    <input
                      type="checkbox"
                      checked={addrBilling}
                      onChange={(e) => setAddrBilling(e.target.checked)}
                    />
                    Adresse de facturation
                  </label>
                  <button type="submit" className="tb-active-btn rounded-xl px-4 py-2 font-semibold">
                    Enregistrer l’adresse
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'community' && (
            <div className="space-y-6 text-xs">
              <div className="tb-dash-card p-6">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540]">
                  <Star className="h-4 w-4 text-[#FACC15]" />
                  Mes avis publiés ({reviews.length})
                </h2>
                <div className="mt-3 space-y-2.5">
                  {reviews.map((r) => (
                    <div key={r.id} className="rounded-xl border border-[#E2E8F0] p-3">
                      <p className="font-bold text-[#0A2540]">
                        {r.title} ({r.rating}/5)
                      </p>
                      <p className="mt-1 text-slate-600">{r.comment}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="tb-dash-card p-6">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540]">
                  <LifeBuoy className="h-4 w-4 text-[#2563EB]" />
                  Mes tickets SAV & messages vendeurs ({tickets.length})
                </h2>
                <div className="mt-3 space-y-2.5">
                  {tickets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-[#E2E8F0] p-3">
                      <div className="flex justify-between font-bold text-[#0A2540]">
                        <span>{t.subject}</span>
                        <span className="text-[#2563EB]">{t.status}</span>
                      </div>
                      <p className="mt-1 text-slate-600">{t.message}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="tb-dash-card p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540]">
                    <FileSpreadsheet className="h-4 w-4 text-[#6D28D9]" />
                    Mes demandes de devis B2B &amp; classiques ({b2bRfqs.length + quotes.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('/b2b')}
                    className="text-xs font-semibold text-[#2563EB] hover:underline"
                  >
                    Ouvrir l’espace B2B →
                  </button>
                </div>
                <div className="mt-3 space-y-2.5">
                  {b2bRfqs.map((rfq) => (
                    <div key={rfq.id} className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF]/60 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#0A2540]">
                        <span>
                          {rfq.rfqNumber} · {rfq.productName || rfq.categoryName} ({rfq.quantity} unités)
                        </span>
                        <span className="text-[#2563EB]">
                          {rfq.offers.length} offre(s) · {rfq.status}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600">{rfq.specifications}</p>
                    </div>
                  ))}
                  {quotes.map((q) => (
                    <div key={q.id} className="rounded-xl border border-[#E2E8F0] p-3">
                      <div className="flex justify-between font-bold text-[#0A2540]">
                        <span>{q.itemsSummary}</span>
                        <span className="text-[#6D28D9]">{q.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="tb-dash-card p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#0A2540]">Notifications</h2>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/client/notifications/read-all', { method: 'POST' });
                    await loadPortalData();
                    window.dispatchEvent(new CustomEvent('tb-notifications-updated'));
                  }}
                  className="text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  Tout marquer comme lu
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-4 ${
                      n.read ? 'border-[#E2E8F0] bg-white' : 'border-[#2563EB]/30 bg-[#EFF6FF]'
                    }`}
                  >
                    <p className="font-bold text-[#0A2540]">{n.title}</p>
                    <p className="mt-1 text-slate-600">{n.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              {/* Loyalty Program & Accumulated Points */}
              <div
                data-testid="client-loyalty-profile-section"
                className="tb-dash-card p-6 space-y-5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#3B6AF7] dark:bg-blue-950/70 dark:text-blue-300">
                      <Award className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-white">
                          Programme de fidélité
                        </h2>
                        <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#2563EB] dark:bg-blue-950 dark:text-blue-300">
                          Statut {loyaltyTier}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                        Gagnez 1 point pour chaque tranche de {formatAriary(loyaltyRateArPerPoint)} sur vos achats validés.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#DBEAFE] bg-[#EFF6FF]/70 px-5 py-3 text-right dark:border-blue-800 dark:bg-blue-950/40">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-300">
                      Points cumulés
                    </p>
                    <p className="mt-0.5 font-display text-2xl font-extrabold tabular-nums text-[#2563EB] dark:text-blue-300">
                      {effectiveLoyaltyPoints.toLocaleString('fr-FR')} pts
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F8FAFC] p-4 dark:bg-slate-800/60">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#0A2540] dark:text-slate-200">
                    <span>
                      {loyaltyNextTier && loyaltyNextThreshold !== null
                        ? `Progression vers le statut ${loyaltyNextTier} (${loyaltyNextThreshold.toLocaleString('fr-FR')} pts)`
                        : 'Niveau fidélité maximum atteint (Platine)'}
                    </span>
                    <span className="tabular-nums text-[#3B6AF7] dark:text-blue-300">{loyaltyProgressPct}%</span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-slate-700">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#60A5FA] transition-all"
                      style={{ width: `${loyaltyProgressPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">
                    Historique des points ({loyaltyTransactions.length})
                  </h3>
                  {loyaltyTransactions.length === 0 ? (
                    <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-4 text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
                      Aucun point enregistré pour le moment. Vos points seront crédités automatiquement dès votre prochain achat validé.
                    </div>
                  ) : (
                    <div className="mt-3 divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] dark:divide-slate-700 dark:border-slate-700">
                      {loyaltyTransactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                        >
                          <div>
                            <p className="font-semibold text-[#0A2540] dark:text-slate-100">{tx.description}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {new Date(tx.createdAt).toLocaleString('fr-FR')} · Montant :{' '}
                              <span className="tabular-nums">{formatAriary(tx.amountAr)}</span>
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-3 py-1 font-bold tabular-nums ${
                              tx.points >= 0
                                ? 'bg-emerald-50 text-[#16A34A] dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-red-50 text-[#DC2626] dark:bg-red-950/60 dark:text-red-300'
                            }`}
                          >
                            {tx.points >= 0 ? `+${tx.points.toLocaleString('fr-FR')}` : tx.points.toLocaleString('fr-FR')} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <form onSubmit={handleUpdateProfile} className="tb-dash-card p-6 space-y-3 text-xs">
                <h2 className="font-display text-lg font-bold text-[#0A2540]">Informations personnelles</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    placeholder="Nom complet"
                    className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                  />
                  <input
                    type="email"
                    value={profEmail}
                    onChange={(e) => setProfEmail(e.target.value)}
                    placeholder="Email"
                    className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                  />
                  <input
                    type="tel"
                    value={profPhone}
                    onChange={(e) => setProfPhone(e.target.value)}
                    placeholder="Téléphone"
                    className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                  />
                </div>
                <div className="flex flex-wrap gap-3 pt-1">
                  <span className={`font-semibold ${clientAccount.emailVerified ? 'text-[#16A34A]' : 'text-[#F97316]'}`}>
                    Email : {clientAccount.emailVerified ? 'Vérifié' : 'Non vérifié'}
                  </span>
                  {!clientAccount.emailVerified && (
                    <button type="button" onClick={() => handleRequestVerify('email')} className="text-[#2563EB] underline">
                      Vérifier email
                    </button>
                  )}
                  <span className={`font-semibold ${clientAccount.phoneVerified ? 'text-[#16A34A]' : 'text-[#F97316]'}`}>
                    Téléphone : {clientAccount.phoneVerified ? 'Vérifié' : 'Non vérifié'}
                  </span>
                  {!clientAccount.phoneVerified && (
                    <button type="button" onClick={() => handleRequestVerify('phone')} className="text-[#2563EB] underline">
                      Vérifier téléphone
                    </button>
                  )}
                </div>
                <button type="submit" className="tb-active-btn rounded-xl px-4 py-2 font-semibold">
                  Enregistrer mes coordonnées
                </button>
              </form>

              {verifyHint && (
                <form onSubmit={handleConfirmVerify} className="tb-card border-[#2563EB]/30 bg-[#EFF6FF] p-5 text-xs space-y-3">
                  <p className="font-semibold text-[#0A2540]">{verifyHint}</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Saisir le code"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      required
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 font-mono"
                    />
                    <button type="submit" className="tb-active-btn rounded-xl px-4 py-2 font-semibold">
                      Confirmer
                    </button>
                  </div>
                </form>
              )}

              <div className="tb-dash-card p-6 text-xs space-y-3">
                <h3 className="font-display text-base font-bold text-[#0A2540]">Préférences & notifications</h3>
                {[
                  { key: 'emailPromos', label: 'Recevoir les promotions et codes privilèges par email' },
                  { key: 'smsOrders', label: 'Alertes SMS suivi de livraison et retrait boutique' },
                  { key: 'digitalReleases', label: 'Notifications nouveaux ebooks et formations' },
                  { key: 'newsletter', label: 'Infolettre TechBoutique multi-boutiques' },
                ].map((pref) => (
                  <label key={pref.key} className="flex items-center gap-2.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={clientAccount.preferences[pref.key as keyof PublicClientAccount['preferences']]}
                      onChange={() =>
                        handleTogglePreference(pref.key as keyof PublicClientAccount['preferences'])
                      }
                    />
                    <span>{pref.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-6">
              <form onSubmit={handleChangePassword} className="tb-dash-card p-6 space-y-4 text-xs">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0A2540]">Changer mon mot de passe</h2>
                  <p className="mt-1 text-slate-500">
                    Utilisez au moins 8 caractères combinant lettres et chiffres. Les autres sessions seront révoquées automatiquement.
                  </p>
                </div>

                {passwordChangeStatus && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 font-semibold ${
                      passwordChangeStatus.type === 'ok'
                        ? 'border-[#16A34A]/30 bg-emerald-50 text-[#16A34A]'
                        : 'border-[#DC2626]/30 bg-red-50 text-[#DC2626]'
                    }`}
                  >
                    {passwordChangeStatus.text}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="Mot de passe actuel"
                    value={currentPasswordInput}
                    onChange={(e) => setCurrentPasswordInput(e.target.value)}
                    className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-[#0A2540]"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Nouveau mot de passe (8 car. min.)"
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-[#0A2540]"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Confirmer le nouveau mot de passe"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-[#0A2540]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={passwordChanging}
                  className="tb-active-btn rounded-xl px-4 py-2 font-semibold"
                >
                  {passwordChanging ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
                </button>
              </form>

              <div className="tb-dash-card p-6">
                <h2 className="font-display text-lg font-bold text-[#0A2540]">Sessions actives &amp; appareils</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Vous pouvez révoquer à distance toute session ouverte sur un autre navigateur ou appareil.
                </p>
                <div className="mt-4 space-y-3 text-xs">
                  {sessions.map((sess) => (
                    <div key={sess.id} className="flex items-center justify-between rounded-xl border border-[#E2E8F0] p-4">
                      <div className="flex items-start gap-3">
                        <Smartphone className="mt-0.5 h-4 w-4 text-[#2563EB]" />
                        <div>
                          <p className="font-bold text-[#0A2540]">
                            {sess.deviceLabel} {sess.isCurrent ? '(Session actuelle)' : ''}
                          </p>
                          <p className="text-slate-500">
                            IP : {sess.ipAddress} · Dernière activité :{' '}
                            {new Date(sess.lastSeenAt).toLocaleString('fr-FR')}
                          </p>
                          {sess.revokedAt && <p className="font-semibold text-[#DC2626]">Session révoquée</p>}
                        </div>
                      </div>
                      {!sess.revokedAt && (
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(sess.id)}
                          className="rounded-xl border border-[#DC2626]/30 px-3 py-1.5 font-semibold text-[#DC2626] hover:bg-red-50"
                        >
                          Révoquer
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {invoiceModalOrder && (
        <PrintableInvoiceModal
          order={invoiceModalOrder}
          payment={payments.find((p) => p.orderId === invoiceModalOrder.id) ?? null}
          onClose={() => setInvoiceModalOrder(null)}
        />
      )}
    </div>
  );
};
