import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Eye,
  EyeOff,
  FileText,
  Lock,
  LogIn,
  MessageSquare,
  PackageCheck,
  Printer,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import { calculateVolumeUnitPrice, formatAriary } from '../../../shared/rules.ts';
import type {
  B2BRfqRequest,
  CatalogSnapshot,
  Customer,
  Order,
  OrderFrequency,
  PublicClientAccount,
} from '../../../shared/types.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { apiRequest, setClientAuthToken } from '../lib/api.ts';

interface B2BPortalViewProps {
  snapshot: CatalogSnapshot;
  clientAccount: PublicClientAccount | null;
  initialProductId?: string;
  onNavigate: (url: string) => void;
  onClientAuthChanged?: (account: PublicClientAccount, customer: Customer | null) => void;
  onOrderConverted: (order: Order) => void;
}

type WorkspaceTab = 'quotes' | 'new' | 'catalog';
type StatusFilter = 'all' | 'active' | 'converted' | 'cancelled';

const STATUS_LABELS: Record<B2BRfqRequest['status'], string> = {
  open: 'Ouverte',
  quoted: 'Devis reçus',
  negotiating: 'En négociation',
  converted: 'Convertie',
  cancelled: 'Annulée',
};

const STATUS_CLASSES: Record<B2BRfqRequest['status'], string> = {
  open: 'text-slate-600 dark:text-slate-300',
  quoted: 'text-[#2563EB] dark:text-blue-400',
  negotiating: 'text-amber-700 dark:text-amber-400',
  converted: 'text-emerald-700 dark:text-emerald-400',
  cancelled: 'text-slate-400 dark:text-slate-500',
};

const FREQUENCY_LABELS: Record<OrderFrequency, string> = {
  ponctuelle: 'Ponctuelle',
  mensuelle: 'Mensuelle',
  trimestrielle: 'Trimestrielle',
};

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500';
const LABEL_CLASS = 'mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300';

export const B2BPortalView: React.FC<B2BPortalViewProps> = ({
  snapshot,
  clientAccount,
  initialProductId,
  onNavigate,
  onClientAuthChanged,
  onOrderConverted,
}) => {
  const isOnline = useOnlineStatus();

  // Inline client authentication state (when guest accesses /b2b)
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Authenticated workspace state
  const [tab, setTab] = useState<WorkspaceTab>(initialProductId ? 'new' : 'quotes');
  const [rfqs, setRfqs] = useState<B2BRfqRequest[]>([]);
  const [selectedRfqId, setSelectedRfqId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [printRfq, setPrintRfq] = useState<B2BRfqRequest | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // RFQ creation form
  const [companyOrName, setCompanyOrName] = useState(clientAccount?.name || '');
  const [contact, setContact] = useState(clientAccount?.email || clientAccount?.phone || '');
  const [nif, setNif] = useState('');
  const [stat, setStat] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [paymentTermsPreference, setPaymentTermsPreference] = useState('30% acompte + 70% à la réception');
  const [productId, setProductId] = useState(initialProductId || '');
  const [categoryName, setCategoryName] = useState('Matériel Informatique & Réseau');
  const [quantity, setQuantity] = useState(10);
  const [specifications, setSpecifications] = useState('');
  const [targetBudget, setTargetBudget] = useState('');
  const [desiredLeadTimeDays, setDesiredLeadTimeDays] = useState(5);
  const [deliveryLocation, setDeliveryLocation] = useState('Antananarivo');
  const [frequency, setFrequency] = useState<OrderFrequency>('ponctuelle');
  const [attachmentName, setAttachmentName] = useState('');
  const [submittingRfq, setSubmittingRfq] = useState(false);

  // Negotiation reply & conversion state
  const [replyBody, setReplyBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [convertingOfferId, setConvertingOfferId] = useState<string | null>(null);

  const volumeProducts = useMemo(
    () => snapshot.products.filter((p) => p.volumeTiers && p.volumeTiers.length > 0),
    [snapshot.products],
  );

  const filteredVolumeProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return volumeProducts;
    return volumeProducts.filter((p) => {
      const store = snapshot.stores.find((s) => s.id === p.storeId);
      return `${p.name} ${store?.name ?? ''} ${store?.city ?? ''}`.toLowerCase().includes(q);
    });
  }, [volumeProducts, catalogSearch, snapshot.stores]);

  useEffect(() => {
    if (clientAccount) {
      setCompanyOrName((prev) => prev || clientAccount.name || '');
      setContact((prev) => prev || clientAccount.email || clientAccount.phone || '');
    }
  }, [clientAccount]);

  const loadRfqs = useCallback(async () => {
    if (!clientAccount) {
      setRfqs([]);
      setSelectedRfqId('');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ rfqs: B2BRfqRequest[] }>('/public/b2b/quotes');
      setRfqs(res.rfqs);
      setSelectedRfqId((prev) => {
        if (prev && res.rfqs.some((r) => r.id === prev)) return prev;
        return res.rfqs[0]?.id ?? '';
      });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Impossible de charger vos devis B2B.' });
    } finally {
      setLoading(false);
    }
  }, [clientAccount]);

  useEffect(() => {
    void loadRfqs();
  }, [loadRfqs]);

  useEffect(() => {
    if (initialProductId) {
      setProductId(initialProductId);
      const found = snapshot.products.find((p) => p.id === initialProductId);
      if (found) {
        const cat = snapshot.categories.find((c) => c.id === found.categoryId);
        if (cat) setCategoryName(cat.name);
        if (found.volumeTiers?.[0]?.minQty) {
          setQuantity(found.volumeTiers[0].minQty);
        }
      }
      setTab('new');
    }
  }, [initialProductId, snapshot.products, snapshot.categories]);

  const filteredRfqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rfqs.filter((r) => {
      if (statusFilter === 'active' && (r.status === 'converted' || r.status === 'cancelled')) return false;
      if (statusFilter === 'converted' && r.status !== 'converted') return false;
      if (statusFilter === 'cancelled' && r.status !== 'cancelled') return false;
      if (!q) return true;
      return `${r.rfqNumber} ${r.companyOrName} ${r.productName ?? ''} ${r.categoryName}`.toLowerCase().includes(q);
    });
  }, [rfqs, searchQuery, statusFilter]);

  const activeRfq = filteredRfqs.find((r) => r.id === selectedRfqId) ?? filteredRfqs[0] ?? null;

  const stats = useMemo(() => {
    const activeCount = rfqs.filter((r) => r.status !== 'converted' && r.status !== 'cancelled').length;
    const convertedCount = rfqs.filter((r) => r.status === 'converted').length;
    const offersCount = rfqs.reduce((sum, r) => sum + r.offers.length, 0);
    return { activeCount, convertedCount, offersCount };
  }, [rfqs]);

  const selectedCatalogProduct = useMemo(
    () => (productId ? snapshot.products.find((p) => p.id === productId) ?? null : null),
    [productId, snapshot.products],
  );

  const estimatedPricing = useMemo(() => {
    if (!selectedCatalogProduct) return null;
    const qty = Math.max(1, Number(quantity) || 1);
    const tier = calculateVolumeUnitPrice(
      selectedCatalogProduct.price,
      qty,
      selectedCatalogProduct.volumeTiers,
    );
    const discountPct =
      selectedCatalogProduct.price > 0
        ? Math.max(0, Math.round((1 - tier.unitPrice / selectedCatalogProduct.price) * 100))
        : 0;
    return {
      unitPrice: tier.unitPrice,
      total: tier.unitPrice * qty,
      discountPct,
      appliedTier: tier.appliedTier,
    };
  }, [selectedCatalogProduct, quantity]);

  const bestOfferMetrics = useMemo(() => {
    if (!activeRfq || activeRfq.offers.length === 0) return { lowestTotalId: '', fastestLeadId: '' };
    let lowestTotal = Number.POSITIVE_INFINITY;
    let lowestTotalId = '';
    let fastestLead = Number.POSITIVE_INFINITY;
    let fastestLeadId = '';
    for (const offer of activeRfq.offers) {
      const total = offer.unitPrice * activeRfq.quantity + offer.shippingFee;
      if (total < lowestTotal) {
        lowestTotal = total;
        lowestTotalId = offer.id;
      }
      if (offer.leadTimeDays < fastestLead) {
        fastestLead = offer.leadTimeDays;
        fastestLeadId = offer.id;
      }
    }
    return { lowestTotalId, fastestLeadId };
  }, [activeRfq]);

  async function handleInlineLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      setAuthError('Connexion internet requise pour vous connecter.');
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ account: PublicClientAccount; token: string }>('/client/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: authIdentifier.trim(), password: authPassword }),
      });
      setClientAuthToken(res.token);
      const me = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/auth/me');
      setAuthPassword('');
      onClientAuthChanged?.(me.account, me.customer);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Identifiants invalides.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleInlineRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      setAuthError('Connexion internet requise pour créer un compte.');
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ account: PublicClientAccount; token: string }>('/client/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName.trim(),
          email: regEmail.trim() || undefined,
          phone: regPhone.trim() || undefined,
          password: authPassword,
        }),
      });
      setClientAuthToken(res.token);
      const me = await apiRequest<{ account: PublicClientAccount; customer: Customer | null }>('/client/auth/me');
      setAuthPassword('');
      onClientAuthChanged?.(me.account, me.customer);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de la création du compte.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSubmitRfq(e: React.FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      setFeedback({ ok: false, msg: 'Vous êtes hors-ligne. Impossible de soumettre une demande sans connexion.' });
      return;
    }
    setSubmittingRfq(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ rfq: B2BRfqRequest }>('/public/b2b/quotes', {
        method: 'POST',
        body: JSON.stringify({
          companyOrName,
          contact,
          nif: nif || undefined,
          stat: stat || undefined,
          billingAddress: billingAddress || undefined,
          paymentTermsPreference: paymentTermsPreference || undefined,
          productId: productId || undefined,
          categoryName,
          quantity: Number(quantity),
          specifications,
          targetBudget: targetBudget ? Number(targetBudget) : undefined,
          desiredLeadTimeDays: Number(desiredLeadTimeDays),
          deliveryLocation,
          frequency,
          attachmentName: attachmentName || undefined,
        }),
      });
      setRfqs((prev) => [res.rfq, ...prev]);
      setSelectedRfqId(res.rfq.id);
      setStatusFilter('all');
      setSearchQuery('');
      setSpecifications('');
      setAttachmentName('');
      setTab('quotes');
      setFeedback({
        ok: true,
        msg: `Demande ${res.rfq.rfqNumber} enregistrée avec ${res.rfq.offers.length} proposition(s) chiffrée(s).`,
      });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Erreur lors de la soumission.' });
    } finally {
      setSubmittingRfq(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      setFeedback({ ok: false, msg: 'Connexion requise pour envoyer un message.' });
      return;
    }
    if (!activeRfq || !replyBody.trim()) return;
    setSendingMsg(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ rfq: B2BRfqRequest }>(`/public/b2b/quotes/${activeRfq.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          senderName: companyOrName || clientAccount?.name || activeRfq.companyOrName,
          body: replyBody,
        }),
      });
      setRfqs((prev) => prev.map((r) => (r.id === res.rfq.id ? res.rfq : r)));
      setReplyBody('');
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Erreur lors de l’envoi.' });
    } finally {
      setSendingMsg(false);
    }
  }

  async function handleCancelRfq(rfqId: string) {
    if (!isOnline) return;
    setCancelling(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ rfq: B2BRfqRequest }>(`/public/b2b/quotes/${rfqId}/cancel`, {
        method: 'POST',
      });
      setRfqs((prev) => prev.map((r) => (r.id === res.rfq.id ? res.rfq : r)));
      setConfirmCancelId(null);
      setFeedback({ ok: true, msg: `La demande ${res.rfq.rfqNumber} a été annulée.` });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Annulation impossible.' });
    } finally {
      setCancelling(false);
    }
  }

  async function handleConvertQuote(rfq: B2BRfqRequest, offerId: string) {
    if (!isOnline) {
      setFeedback({ ok: false, msg: 'Vous êtes hors-ligne. Conversion impossible.' });
      return;
    }
    setConvertingOfferId(offerId);
    setFeedback(null);
    try {
      const res = await apiRequest<{ order: Order; rfq: B2BRfqRequest }>(
        `/public/b2b/quotes/${rfq.id}/accept/${offerId}`,
        {
          method: 'POST',
          body: JSON.stringify({
            idempotencyKey: `b2b-${rfq.id}-${offerId}`,
            customerName: rfq.companyOrName,
            customerPhone: rfq.contact,
            customerEmail: clientAccount?.email,
          }),
        },
      );
      setRfqs((prev) => prev.map((r) => (r.id === res.rfq.id ? res.rfq : r)));
      onOrderConverted(res.order);
      setFeedback({
        ok: true,
        msg: `Devis converti en commande ${res.order.orderNumber} (${formatAriary(res.order.totalAmount)}).`,
      });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Erreur de conversion.' });
    } finally {
      setConvertingOfferId(null);
    }
  }

  // =========================================================================
  // AUTH GATE (Guest users must sign in or create an account before B2B)
  // =========================================================================
  if (!clientAccount) {
    return (
      <div className="min-h-[calc(100vh-65px)] bg-[#F8FAFC] px-4 py-12 dark:bg-slate-950 sm:px-6 lg:px-8">
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-between space-y-8 lg:col-span-7">
            <div>
              <p className="text-xs font-medium text-[#2563EB] dark:text-blue-400">
                Espace Entreprises &amp; Achats
              </p>
              <h1 className="mt-3 text-balance font-display text-3xl font-bold tracking-tight text-[#0A2540] dark:text-white sm:text-4xl">
                Connectez-vous pour accéder au portail B2B
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Pour protéger vos demandes de prix, vos informations fiscales (NIF / STAT) et vos négociations avec nos boutiques partenaires, l’espace B2B est réservé aux comptes clients connectés.
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-x-8 gap-y-6 border-t border-slate-200 pt-8 sm:grid-cols-2 dark:border-slate-800">
              <div>
                <dt className="text-sm font-semibold text-[#0A2540] dark:text-white">
                  Appels d’offres RFQ confidentiels
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Vos demandes et échanges restent strictement privés dans votre compte entreprise.
                </dd>
              </div>
              <div>
                <dt className="text-sm font-semibold text-[#0A2540] dark:text-white">
                  Comparateur multi-boutiques
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Comparez prix unitaires, frais de port, délais et garanties sur un tableau unique.
                </dd>
              </div>
              <div>
                <dt className="text-sm font-semibold text-[#0A2540] dark:text-white">
                  Facturation conforme TVA 20%
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Renseignez vos références NIF, STAT et adresse de facturation dès l’émission du devis.
                </dd>
              </div>
              <div>
                <dt className="text-sm font-semibold text-[#0A2540] dark:text-white">
                  {volumeProducts.length} références en tarif dégressif
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Remises automatiques par palier de quantité et conversion en commande en un clic.
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7 lg:col-span-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0A2540] dark:text-white">
              <Lock className="h-4 w-4 text-[#2563EB]" />
              Accès réservé aux comptes clients
            </div>

            <div className="mt-5 flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setAuthError(null);
                }}
                className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  authTab === 'login'
                    ? 'bg-white text-[#0A2540] shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Se connecter
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthError(null);
                }}
                className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  authTab === 'register'
                    ? 'bg-white text-[#0A2540] shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Créer un compte
              </button>
            </div>

            {authError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
              >
                {authError}
              </div>
            )}

            {authTab === 'login' ? (
              <form onSubmit={handleInlineLogin} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="b2b-login-id" className={LABEL_CLASS}>E-mail ou téléphone</label>
                  <input
                    id="b2b-login-id"
                    type="text"
                    required
                    autoComplete="username"
                    value={authIdentifier}
                    onChange={(e) => setAuthIdentifier(e.target.value)}
                    placeholder="achats@entreprise.mg ou +261..."
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="b2b-login-pass" className={LABEL_CLASS}>Mot de passe</label>
                  <div className="relative">
                    <input
                      id="b2b-login-pass"
                      type={showAuthPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      className={`${INPUT_CLASS} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAuthPassword((v) => !v)}
                      aria-label={showAuthPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showAuthPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authLoading || !isOnline}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <LogIn className="h-4 w-4" />
                  {authLoading ? 'Connexion...' : 'Ouvrir l’espace B2B'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleInlineRegister} className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="b2b-reg-name" className={LABEL_CLASS}>Nom ou raison sociale *</label>
                  <input
                    id="b2b-reg-name"
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Ex. Madagascar Conseil SARL"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="b2b-reg-email" className={LABEL_CLASS}>E-mail professionnel</label>
                  <input
                    id="b2b-reg-email"
                    type="email"
                    autoComplete="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="achats@entreprise.mg"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="b2b-reg-phone" className={LABEL_CLASS}>Téléphone</label>
                  <input
                    id="b2b-reg-phone"
                    type="tel"
                    autoComplete="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="+261 34 00 000 00"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="b2b-reg-pass" className={LABEL_CLASS}>Mot de passe *</label>
                  <div className="relative">
                    <input
                      id="b2b-reg-pass"
                      type={showAuthPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="6 caractères minimum"
                      className={`${INPUT_CLASS} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAuthPassword((v) => !v)}
                      aria-label={showAuthPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showAuthPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authLoading || !isOnline}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  {authLoading ? 'Création...' : 'Créer mon compte et continuer'}
                </button>
              </form>
            )}

            <p className="mt-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
              Vos devis et commandes sont automatiquement associés à ce compte.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED B2B WORKSPACE
  // =========================================================================
  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#F8FAFC] px-4 py-8 dark:bg-slate-950 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Portail Achats B2B</span>
              <span aria-hidden="true">·</span>
              <span>{clientAccount.name}</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0A2540] dark:text-white sm:text-3xl">
              Appels d’offres &amp; Devis
            </h1>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('/compte')}
              className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Mon compte
            </button>
            <button
              type="button"
              onClick={() => setTab('new')}
              className="whitespace-nowrap rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              Nouvelle demande RFQ
            </button>
          </div>
        </header>

        {/* Real data KPI strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Devis actifs</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#0A2540] dark:text-white">
              {stats.activeCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Offres reçues</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#0A2540] dark:text-white">
              {stats.offersCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Commandes converties</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#0A2540] dark:text-white">
              {stats.convertedCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Références volume (MOQ)</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#0A2540] dark:text-white">
              {volumeProducts.length}
            </p>
          </div>
        </div>

        {/* Workspace tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
            {([
              ['quotes', `Mes devis (${rfqs.length})`],
              ['new', 'Nouvelle demande'],
              ['catalog', `Catalogue volume (${volumeProducts.length})`],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                  tab === id
                    ? 'bg-white text-[#0A2540] shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {!isOnline && (
          <div className="flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>Mode hors-ligne : la soumission, la négociation et la conversion de devis sont suspendues.</span>
          </div>
        )}

        {feedback && (
          <div
            role={feedback.ok ? 'status' : 'alert'}
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
              feedback.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
            }`}
          >
            <span>{feedback.msg}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Fermer le message"
              className="shrink-0 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* TAB 1: QUOTES MASTER / DETAIL */}
        {tab === 'quotes' && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Master List */}
            <aside className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
              <div className="space-y-3 border-b border-slate-200 p-4 dark:border-slate-800">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un numéro, produit..."
                    className={`${INPUT_CLASS} pl-9`}
                  />
                </div>
                <div className="flex gap-1 overflow-x-auto">
                  {([
                    ['all', 'Tous'],
                    ['active', 'En cours'],
                    ['converted', 'Convertis'],
                    ['cancelled', 'Annulés'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setStatusFilter(id)}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        statusFilter === id
                          ? 'bg-[#0A2540] text-white dark:bg-white dark:text-[#0A2540]'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <div className="space-y-3 p-4">
                    <div className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                    <div className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                  </div>
                ) : filteredRfqs.length === 0 ? (
                  <div className="px-5 py-10 text-center">
                    <Building2 className="mx-auto mb-2.5 h-6 w-6 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Aucune demande de devis
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Publiez votre premier appel d’offres pour recevoir des propositions comparatives.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('new')}
                      className="mt-4 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      Créer un devis
                    </button>
                  </div>
                ) : (
                  filteredRfqs.map((rfq) => {
                    const selected = activeRfq?.id === rfq.id;
                    return (
                      <button
                        key={rfq.id}
                        type="button"
                        onClick={() => {
                          setSelectedRfqId(rfq.id);
                          setConfirmCancelId(null);
                        }}
                        className={`block w-full px-4 py-3.5 text-left transition-colors ${
                          selected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                            {rfq.rfqNumber}
                          </span>
                          <span className={`text-[11px] font-semibold ${STATUS_CLASSES[rfq.status]}`}>
                            {STATUS_LABELS[rfq.status]}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-[#0A2540] dark:text-white">
                          {rfq.productName || rfq.categoryName}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="tabular-nums">{rfq.quantity} u.</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{rfq.offers.length} offre(s)</span>
                          <span aria-hidden="true">·</span>
                          <span>{new Date(rfq.createdAt).toLocaleDateString('fr-FR')}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Detail Panel */}
            <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
              {!activeRfq ? (
                <div className="flex min-h-[320px] flex-col items-center justify-center px-6 py-12 text-center">
                  <FileText className="mb-3 h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-semibold text-[#0A2540] dark:text-slate-200">
                    Sélectionnez une demande de devis
                  </p>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Consultez les détails fiscaux, comparez les propositions des boutiques et négociez vos conditions.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {/* RFQ Header */}
                  <div className="p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                            {activeRfq.rfqNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${STATUS_CLASSES[activeRfq.status]}`}>
                            {activeRfq.status === 'converted' && activeRfq.convertedOrderNumber
                              ? `Convertie (${activeRfq.convertedOrderNumber})`
                              : STATUS_LABELS[activeRfq.status]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{FREQUENCY_LABELS[activeRfq.frequency]}</span>
                        </div>
                        <h2 className="mt-1.5 font-display text-xl font-bold text-[#0A2540] dark:text-white">
                          {activeRfq.productName || activeRfq.categoryName}
                        </h2>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                          {activeRfq.specifications}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPrintRfq(activeRfq)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Imprimer
                        </button>
                        {activeRfq.status !== 'converted' && activeRfq.status !== 'cancelled' && (
                          confirmCancelId === activeRfq.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={cancelling}
                                onClick={() => void handleCancelRfq(activeRfq.id)}
                                className="whitespace-nowrap rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {cancelling ? 'Annulation...' : 'Confirmer'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                Conserver
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(activeRfq.id)}
                              className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-900 dark:hover:text-red-400"
                            >
                              Annuler
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-4 dark:border-slate-800">
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">Quantité</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-[#0A2540] dark:text-white">
                          {activeRfq.quantity} unités
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">Livraison</dt>
                        <dd className="mt-0.5 font-semibold text-[#0A2540] dark:text-white">
                          {activeRfq.deliveryLocation} ({activeRfq.desiredLeadTimeDays} j.)
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">Budget cible</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-[#0A2540] dark:text-white">
                          {activeRfq.targetBudget ? formatAriary(activeRfq.targetBudget) : 'Non précisé'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">Contact</dt>
                        <dd className="mt-0.5 truncate font-semibold text-[#0A2540] dark:text-white">
                          {activeRfq.contact}
                        </dd>
                      </div>
                      {(activeRfq.nif || activeRfq.stat) && (
                        <div>
                          <dt className="text-slate-500 dark:text-slate-400">NIF / STAT</dt>
                          <dd className="mt-0.5 font-mono text-[11px] font-medium text-[#0A2540] dark:text-white">
                            {[activeRfq.nif, activeRfq.stat].filter(Boolean).join(' / ')}
                          </dd>
                        </div>
                      )}
                      {activeRfq.billingAddress && (
                        <div className="sm:col-span-2">
                          <dt className="text-slate-500 dark:text-slate-400">Adresse de facturation</dt>
                          <dd className="mt-0.5 font-medium text-[#0A2540] dark:text-white">
                            {activeRfq.billingAddress}
                          </dd>
                        </div>
                      )}
                      {activeRfq.paymentTermsPreference && (
                        <div>
                          <dt className="text-slate-500 dark:text-slate-400">Règlement souhaité</dt>
                          <dd className="mt-0.5 font-medium text-[#0A2540] dark:text-white">
                            {activeRfq.paymentTermsPreference}
                          </dd>
                        </div>
                      )}
                      {activeRfq.attachmentName && (
                        <div className="sm:col-span-2">
                          <dt className="text-slate-500 dark:text-slate-400">Pièce jointe</dt>
                          <dd className="mt-0.5 font-medium text-[#0A2540] dark:text-white">
                            {activeRfq.attachmentName}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  {/* Offer Comparison Grid */}
                  <div className="p-6">
                    <h3 className="text-sm font-semibold text-[#0A2540] dark:text-white">
                      Comparaison des offres ({activeRfq.offers.length})
                    </h3>
                    <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-300">Boutique &amp; conditions</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300">Prix unit.</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300">Total estimé</th>
                            <th className="px-3 py-2.5 font-semibold text-slate-600 dark:text-slate-300">Délai</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {activeRfq.offers.map((offer) => {
                            const lineTotal = offer.unitPrice * activeRfq.quantity + offer.shippingFee;
                            const isAccepted = offer.status === 'accepted';
                            const isBestPrice = offer.id === bestOfferMetrics.lowestTotalId && activeRfq.offers.length > 1;
                            const isFastest = offer.id === bestOfferMetrics.fastestLeadId && activeRfq.offers.length > 1;
                            return (
                              <tr
                                key={offer.id}
                                className={isAccepted ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : ''}
                              >
                                <td className="px-4 py-3.5 align-top">
                                  <p className="font-semibold text-[#0A2540] dark:text-white">
                                    {offer.storeName}
                                    {isBestPrice && (
                                      <span className="ml-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                        Meilleur prix
                                      </span>
                                    )}
                                    {!isBestPrice && isFastest && (
                                      <span className="ml-2 text-[11px] font-medium text-[#2563EB] dark:text-blue-400">
                                        Plus rapide
                                      </span>
                                    )}
                                  </p>
                                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                    {offer.warranty} · {offer.paymentTerms}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                    MOQ {offer.moq} u. · Port : {offer.shippingFee === 0 ? 'Offert' : formatAriary(offer.shippingFee)} · Validité {offer.validUntil}
                                  </p>
                                </td>
                                <td className="whitespace-nowrap px-3 py-3.5 text-right align-top font-semibold tabular-nums text-[#0A2540] dark:text-white">
                                  {formatAriary(offer.unitPrice)}
                                </td>
                                <td className="whitespace-nowrap px-3 py-3.5 text-right align-top font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
                                  {formatAriary(lineTotal)}
                                </td>
                                <td className="whitespace-nowrap px-3 py-3.5 align-top tabular-nums text-slate-700 dark:text-slate-300">
                                  {offer.leadTimeDays} j.
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                                  {activeRfq.status === 'converted' ? (
                                    isAccepted ? (
                                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                        Retenue
                                      </span>
                                    ) : (
                                      <span className="text-xs text-slate-400">—</span>
                                    )
                                  ) : activeRfq.status === 'cancelled' ? (
                                    <span className="text-xs text-slate-400">Annulée</span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={convertingOfferId === offer.id || !isOnline}
                                      onClick={() => void handleConvertQuote(activeRfq, offer.id)}
                                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0A2540] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
                                    >
                                      <PackageCheck className="h-3.5 w-3.5" />
                                      {convertingOfferId === offer.id ? 'Conversion...' : 'Commander'}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Negotiation Thread */}
                  <div className="p-6">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0A2540] dark:text-white">
                      <MessageSquare className="h-4 w-4 text-slate-400" />
                      Échanges de négociation ({activeRfq.messages.length})
                    </h3>
                    <div className="mt-3 max-h-60 space-y-2.5 overflow-y-auto">
                      {activeRfq.messages.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-lg border px-4 py-3 text-xs ${
                            m.senderRole === 'buyer'
                              ? 'ml-8 border-blue-200 bg-blue-50/50 text-slate-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-slate-100'
                              : 'mr-8 border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#0A2540] dark:text-white">{m.senderName}</span>
                            <span className="tabular-nums text-slate-400 dark:text-slate-500">
                              {new Date(m.createdAt).toLocaleDateString('fr-FR')}
                            </span>
                          </div>
                          <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">{m.body}</p>
                        </div>
                      ))}
                    </div>

                    {activeRfq.status !== 'cancelled' && (
                      <form onSubmit={handleSendMessage} className="mt-4 flex gap-2">
                        <input
                          type="text"
                          value={replyBody}
                          onChange={(e) => setReplyBody(e.target.value)}
                          placeholder="Préciser un délai, demander une remise supplémentaire ou la garantie..."
                          className={INPUT_CLASS}
                        />
                        <button
                          type="submit"
                          disabled={sendingMsg || !isOnline || !replyBody.trim()}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Envoyer
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: NEW RFQ FORM */}
        {tab === 'new' && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSubmitRfq}
              className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8"
            >
              <div>
                <h2 className="font-display text-base font-bold text-[#0A2540] dark:text-white">
                  1. Identité &amp; informations fiscales
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rfq-company" className={LABEL_CLASS}>Raison sociale / Entreprise *</label>
                    <input
                      id="rfq-company"
                      type="text"
                      required
                      value={companyOrName}
                      onChange={(e) => setCompanyOrName(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="rfq-contact" className={LABEL_CLASS}>Contact achats (e-mail / tél.) *</label>
                    <input
                      id="rfq-contact"
                      type="text"
                      required
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="rfq-nif" className={LABEL_CLASS}>NIF (optionnel)</label>
                    <input
                      id="rfq-nif"
                      type="text"
                      value={nif}
                      onChange={(e) => setNif(e.target.value)}
                      placeholder="Ex. 4001234567"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="rfq-stat" className={LABEL_CLASS}>STAT (optionnel)</label>
                    <input
                      id="rfq-stat"
                      type="text"
                      value={stat}
                      onChange={(e) => setStat(e.target.value)}
                      placeholder="Ex. 46511 11 2020 0 01234"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="rfq-billing" className={LABEL_CLASS}>Adresse de facturation (optionnel)</label>
                    <input
                      id="rfq-billing"
                      type="text"
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      placeholder="Siège social ou service comptabilité"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                <h2 className="font-display text-base font-bold text-[#0A2540] dark:text-white">
                  2. Besoin, quantités &amp; livraison
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="rfq-product" className={LABEL_CLASS}>Référence catalogue (optionnel)</label>
                    <select
                      id="rfq-product"
                      value={productId}
                      onChange={(e) => setProductId(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="">Demande multi-références / cahier des charges</option>
                      {snapshot.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatAriary(p.price)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rfq-qty" className={LABEL_CLASS}>Quantité totale *</label>
                    <input
                      id="rfq-qty"
                      type="number"
                      min={1}
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor="rfq-budget" className={LABEL_CLASS}>Budget indicatif (Ar)</label>
                    <input
                      id="rfq-budget"
                      type="number"
                      min={0}
                      value={targetBudget}
                      onChange={(e) => setTargetBudget(e.target.value)}
                      placeholder="Ex. 15000000"
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor="rfq-lead" className={LABEL_CLASS}>Délai souhaité (jours)</label>
                    <input
                      id="rfq-lead"
                      type="number"
                      min={1}
                      value={desiredLeadTimeDays}
                      onChange={(e) => setDesiredLeadTimeDays(Math.max(1, Number(e.target.value)))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor="rfq-location" className={LABEL_CLASS}>Ville / lieu de livraison</label>
                    <select
                      id="rfq-location"
                      value={deliveryLocation}
                      onChange={(e) => setDeliveryLocation(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="Antananarivo">Antananarivo</option>
                      <option value="Fianarantsoa">Fianarantsoa</option>
                      <option value="Toamasina">Toamasina</option>
                      <option value="Mahajanga">Mahajanga</option>
                      <option value="Autre région Madagascar">Autre région Madagascar</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rfq-freq" className={LABEL_CLASS}>Fréquence d’approvisionnement</label>
                    <select
                      id="rfq-freq"
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value as OrderFrequency)}
                      className={INPUT_CLASS}
                    >
                      <option value="ponctuelle">Ponctuelle</option>
                      <option value="mensuelle">Mensuelle</option>
                      <option value="trimestrielle">Trimestrielle</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rfq-terms" className={LABEL_CLASS}>Conditions de règlement souhaitées</label>
                    <select
                      id="rfq-terms"
                      value={paymentTermsPreference}
                      onChange={(e) => setPaymentTermsPreference(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="30% acompte + 70% à la réception">30% acompte + 70% à la réception</option>
                      <option value="50% commande + 50% livraison">50% commande + 50% livraison</option>
                      <option value="Paiement comptant à la livraison">Paiement comptant à la livraison</option>
                      <option value="Virement sous 15 jours (Net 15)">Virement sous 15 jours (Net 15)</option>
                      <option value="Virement sous 30 jours (Net 30)">Virement sous 30 jours (Net 30)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="rfq-specs" className={LABEL_CLASS}>Spécifications techniques &amp; exigences *</label>
                    <textarea
                      id="rfq-specs"
                      rows={4}
                      required
                      value={specifications}
                      onChange={(e) => setSpecifications(e.target.value)}
                      placeholder="Configurations attendues, accessoires, garantie, installation, contraintes de livraison..."
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="rfq-attach" className={LABEL_CLASS}>Référence de pièce jointe (optionnel)</label>
                    <input
                      id="rfq-attach"
                      type="text"
                      value={attachmentName}
                      onChange={(e) => setAttachmentName(e.target.value)}
                      placeholder="Ex. cahier-des-charges-2026.pdf"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTab('quotes')}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingRfq || !isOnline}
                  className="rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {submittingRfq ? 'Transmission...' : 'Transmettre la demande RFQ'}
                </button>
              </div>
            </form>

            {/* Live Estimator Sidebar */}
            <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
              <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">
                Estimation indicative
              </h3>
              {selectedCatalogProduct && estimatedPricing ? (
                <div className="space-y-4 text-xs">
                  <div>
                    <p className="font-semibold text-[#0A2540] dark:text-white">{selectedCatalogProduct.name}</p>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                      Tarif public : {formatAriary(selectedCatalogProduct.price)}
                    </p>
                  </div>
                  <dl className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Quantité</dt>
                      <dd className="font-semibold tabular-nums text-[#0A2540] dark:text-white">{quantity} u.</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Prix unitaire estimé</dt>
                      <dd className="font-semibold tabular-nums text-[#0A2540] dark:text-white">
                        {formatAriary(estimatedPricing.unitPrice)}
                      </dd>
                    </div>
                    {estimatedPricing.discountPct > 0 && (
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                        <dt>Remise volume</dt>
                        <dd className="font-semibold tabular-nums">-{estimatedPricing.discountPct}%</dd>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-100 pt-2.5 text-sm dark:border-slate-800">
                      <dt className="font-semibold text-[#0A2540] dark:text-white">Total estimé</dt>
                      <dd className="font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
                        {formatAriary(estimatedPricing.total)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Sélectionnez une référence catalogue pour obtenir un pré-chiffrage immédiat basé sur nos paliers volume (MOQ).
                </p>
              )}
              <div className="flex items-start gap-2.5 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                <p className="leading-relaxed">
                  Les offres définitives incluent la garantie professionnelle et la facture conforme TVA 20%.
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* TAB 3: VOLUME CATALOG */}
        {tab === 'catalog' && (
          <div className="space-y-5">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filtrer par article, boutique ou ville..."
                className={`${INPUT_CLASS} pl-9`}
              />
            </div>

            {filteredVolumeProducts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Aucun article ne correspond à votre recherche.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredVolumeProducts.map((prod) => {
                  const store = snapshot.stores.find((s) => s.id === prod.storeId);
                  const bestQty = prod.volumeTiers?.[prod.volumeTiers.length - 1]?.minQty ?? 25;
                  const bestTier = calculateVolumeUnitPrice(prod.price, bestQty, prod.volumeTiers);
                  return (
                    <div
                      key={prod.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {[store?.name, store?.city].filter(Boolean).join(' · ')}
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate(`/produit/${prod.id}`)}
                          className="mt-1 text-left font-display text-sm font-bold text-[#0A2540] hover:text-[#2563EB] dark:text-white dark:hover:text-blue-400"
                        >
                          {prod.name}
                        </button>
                        <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-xs dark:divide-slate-800 dark:border-slate-800">
                          <div className="flex justify-between py-2 text-slate-500 dark:text-slate-400">
                            <dt>Prix unitaire standard</dt>
                            <dd className="tabular-nums">{formatAriary(prod.price)}</dd>
                          </div>
                          {(prod.volumeTiers ?? []).map((tier) => (
                            <div key={tier.minQty} className="flex justify-between py-2 font-semibold text-[#0A2540] dark:text-white">
                              <dt>Lot dès {tier.minQty} u.</dt>
                              <dd className="tabular-nums text-emerald-700 dark:text-emerald-400">
                                {formatAriary(tier.unitPrice)} / u.
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setProductId(prod.id);
                          const cat = snapshot.categories.find((c) => c.id === prod.categoryId);
                          if (cat) setCategoryName(cat.name);
                          setQuantity(prod.volumeTiers?.[0]?.minQty ?? 10);
                          setTab('new');
                        }}
                        className="mt-4 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#0A2540] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:text-white dark:hover:border-blue-400 dark:hover:text-blue-400"
                      >
                        Demander un devis (dès {formatAriary(bestTier.unitPrice)}/u.)
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Printable RFQ Summary Modal */}
      {printRfq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-white print:p-0"
          onClick={() => setPrintRfq(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-7 text-slate-900 shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:border-0 print:shadow-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="font-mono text-xs font-semibold text-[#2563EB]">{printRfq.rfqNumber}</p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#0A2540]">
                  Récapitulatif de demande de devis B2B
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Émis le {new Date(printRfq.createdAt).toLocaleDateString('fr-FR')} · Statut : {STATUS_LABELS[printRfq.status]}
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimer / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintRfq(null)}
                  aria-label="Fermer"
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-semibold text-slate-500">Acheteur</p>
                <p className="mt-1 font-semibold text-[#0A2540]">{printRfq.companyOrName}</p>
                <p>{printRfq.contact}</p>
                {printRfq.billingAddress && <p>{printRfq.billingAddress}</p>}
                {(printRfq.nif || printRfq.stat) && (
                  <p className="mt-1 font-mono text-[11px]">
                    {[printRfq.nif ? `NIF: ${printRfq.nif}` : '', printRfq.stat ? `STAT: ${printRfq.stat}` : ''].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <div>
                <p className="font-semibold text-slate-500">Besoin</p>
                <p className="mt-1 font-semibold text-[#0A2540]">{printRfq.productName || printRfq.categoryName}</p>
                <p className="tabular-nums">Quantité : {printRfq.quantity} unités</p>
                <p>Livraison : {printRfq.deliveryLocation} ({printRfq.desiredLeadTimeDays} j.)</p>
                <p>Fréquence : {FREQUENCY_LABELS[printRfq.frequency]}</p>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4 text-xs">
              <p className="font-semibold text-slate-500">Spécifications</p>
              <p className="mt-1 leading-relaxed text-slate-700">{printRfq.specifications}</p>
            </div>

            <table className="mt-5 w-full border-t border-slate-200 text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-semibold">Fournisseur</th>
                  <th className="py-2 text-right font-semibold">Prix unit.</th>
                  <th className="py-2 text-right font-semibold">Port</th>
                  <th className="py-2 text-right font-semibold">Total</th>
                  <th className="py-2 text-right font-semibold">Délai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {printRfq.offers.map((offer) => (
                  <tr key={offer.id}>
                    <td className="py-2.5 font-medium text-[#0A2540]">{offer.storeName}</td>
                    <td className="py-2.5 text-right tabular-nums">{formatAriary(offer.unitPrice)}</td>
                    <td className="py-2.5 text-right tabular-nums">
                      {offer.shippingFee === 0 ? 'Offert' : formatAriary(offer.shippingFee)}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">
                      {formatAriary(offer.unitPrice * printRfq.quantity + offer.shippingFee)}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">{offer.leadTimeDays} j.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
