import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  Bike,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Lock,
  LogIn,
  MapPin,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store as StoreIcon,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import {
  calculateCheckoutTotals,
  calculateLoyaltyPointsForAmount,
  canPrintOrderInvoice,
  formatAriary,
  getDeliveryVehicleShippingFee,
  getEffectiveVariantPrice,
  getInvoicePrintEligibility,
  getVariantAvailableStock,
} from '../../../shared/rules.ts';
import type {
  CatalogSnapshot,
  Customer,
  DeliveryMethod,
  DeliveryVehicle,
  Order,
  PaymentDestination,
  PaymentMethod,
  PaymentRecord,
  PaymentRequest,
  PayMethod,
  Product,
  ProductVariant,
  PublicClientAccount,
  Store,
} from '../../../shared/types.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { apiRequest, setClientAuthToken } from '../lib/api.ts';
import { PrintableInvoiceModal } from './PrintableInvoiceModal.tsx';

export interface CartItem {
  variant: ProductVariant;
  product: Product;
  store: Store;
  quantity: number;
}

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  snapshot: CatalogSnapshot;
  items: CartItem[];
  clientAccount: PublicClientAccount | null;
  clientCustomer: Customer | null;
  isOnline?: boolean;
  onUpdateQty: (variantId: string, delta: number) => void;
  onSwitchVariant: (oldVariantId: string, newVariant: ProductVariant) => void;
  onRemove: (variantId: string) => void;
  onClearCart: () => void;
  onOrderCompleted: (order: Order) => void;
  onClientAuthChanged?: (account: PublicClientAccount, customer: Customer | null) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  onClose,
  snapshot,
  items,
  clientAccount,
  clientCustomer,
  isOnline: isOnlineProp,
  onUpdateQty,
  onSwitchVariant,
  onRemove,
  onClearCart,
  onOrderCompleted,
  onClientAuthChanged,
}) => {
  const detectedOnline = useOnlineStatus();
  const isOnline = isOnlineProp ?? detectedOnline;
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('delivery');
  const [deliveryVehicle, setDeliveryVehicle] = useState<DeliveryVehicle>('moto');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [differentBilling, setDifferentBilling] = useState(false);
  const [billingAddress, setBillingAddress] = useState('');
  const [pickupStoreId, setPickupStoreId] = useState('');
  const [cgvAccepted, setCgvAccepted] = useState(true);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mobile_money');
  const [paymentMode, setPaymentMode] = useState<'full' | 'partial' | 'cod'>('full');
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifySms, setNotifySms] = useState(true);
  const [notifyWhatsapp, setNotifyWhatsapp] = useState(false);
  const [cartSessionKey] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('tb_cart_session_key');
      if (saved) return saved;
      const gen = `cart-${crypto.randomUUID().slice(0, 12)}`;
      localStorage.setItem('tb_cart_session_key', gen);
      return gen;
    } catch {
      return `cart-${crypto.randomUUID().slice(0, 12)}`;
    }
  });
  const [reservationExpiresAt, setReservationExpiresAt] = useState<string | null>(null);
  const [reservationError, setReservationError] = useState<string | null>(null);

  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [confirmedPayment, setConfirmedPayment] = useState<PaymentRecord | null>(null);
  const [submittedProof, setSubmittedProof] = useState<PaymentRequest | null>(null);
  const [paidOrder, setPaidOrder] = useState<Order | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [refreshingOrder, setRefreshingOrder] = useState(false);
  const [refreshStatusMsg, setRefreshStatusMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline client authentication gate (required to place an order)
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Manual Mobile Money verification state
  const [mmOperator, setMmOperator] = useState<Exclude<PayMethod, 'CARD'>>('MVOLA');
  const [mmBeneficiaryPhone, setMmBeneficiaryPhone] = useState('');
  const [mmBeneficiaryName, setMmBeneficiaryName] = useState('');
  const [mmPayerName, setMmPayerName] = useState('');
  const [mmSimSameAsSender, setMmSimSameAsSender] = useState(true);
  const [mmSimRegisteredName, setMmSimRegisteredName] = useState('');
  const [mmPayerPhone, setMmPayerPhone] = useState('');
  const [mmReference, setMmReference] = useState('');
  const [mmSmsProof, setMmSmsProof] = useState('');
  const [storeDestinations, setStoreDestinations] = useState<
    Array<Pick<PaymentDestination, 'id' | 'storeId' | 'method' | 'label' | 'accountIdentifier' | 'accountHolderName' | 'provider'>>
  >([]);

  useEffect(() => {
    if (clientAccount) {
      if (!customerName) setCustomerName(clientAccount.name);
      if (!customerPhone) setCustomerPhone(clientAccount.phone);
      if (!customerEmail) setCustomerEmail(clientAccount.email);
    }
    if (clientCustomer?.addresses?.length && !deliveryAddress) {
      const def = clientCustomer.addresses.find((a) => a.isDefault) ?? clientCustomer.addresses[0];
      if (def) setDeliveryAddress(`${def.street}, ${def.city} ${def.postalCode}`);
    }
  }, [clientAccount, clientCustomer, customerName, customerPhone, customerEmail, deliveryAddress]);

  // Pre-fill Mobile Money sender & beneficiary info when an order is ready for payment
  useEffect(() => {
    if (!createdOrder) return;
    if (!mmPayerName && createdOrder.customerName) setMmPayerName(createdOrder.customerName);
    if (!mmPayerPhone && createdOrder.customerPhone) setMmPayerPhone(createdOrder.customerPhone);
    const storeIds = createdOrder.storeAllocations.map((a) => a.storeId).filter(Boolean);
    if (storeIds.length === 0 || !isOnline) return;
    let cancelled = false;
    void apiRequest<{
      destinations: Array<
        Pick<PaymentDestination, 'id' | 'storeId' | 'method' | 'label' | 'accountIdentifier' | 'accountHolderName' | 'provider'>
      >;
    }>(`/public/payment-destinations?storeIds=${encodeURIComponent(storeIds.join(','))}`)
      .then((res) => {
        if (cancelled) return;
        const mmDests = (res.destinations ?? []).filter((d) => d.method === 'mobile_money');
        setStoreDestinations(mmDests);
        if (mmDests.length > 0 && !mmBeneficiaryPhone) {
          setMmBeneficiaryPhone(mmDests[0].accountIdentifier);
          if (mmDests[0].accountHolderName) setMmBeneficiaryName(mmDests[0].accountHolderName);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [createdOrder?.id, isOnline]);

  const stockMap = useMemo(() => new Map(snapshot.stock.map((s) => [s.variantId, s])), [snapshot.stock]);

  const groupedByStore = useMemo(() => {
    const groups = new Map<string, { store: Store; items: CartItem[]; subtotal: number }>();
    for (const item of items) {
      const unit = getEffectiveVariantPrice(item.variant);
      const existing = groups.get(item.store.id) ?? { store: item.store, items: [], subtotal: 0 };
      existing.items.push(item);
      existing.subtotal += unit * item.quantity;
      groups.set(item.store.id, existing);
    }
    return Array.from(groups.values());
  }, [items]);

  useEffect(() => {
    if (!pickupStoreId && groupedByStore.length > 0) {
      setPickupStoreId(groupedByStore[0].store.id);
    }
  }, [groupedByStore, pickupStoreId]);

  const hasPhysicalItems = useMemo(
    () => items.some((i) => i.product.type === 'physical'),
    [items],
  );

  const unavailableItems = useMemo(() => {
    return items.filter((item) => {
      if (item.product.type !== 'physical') return false;
      const avail = getVariantAvailableStock(item.variant, item.product, stockMap);
      return avail < item.quantity;
    });
  }, [items, stockMap]);

  const subtotalAmount = useMemo(
    () => items.reduce((sum, item) => sum + getEffectiveVariantPrice(item.variant) * item.quantity, 0),
    [items],
  );

  const physicalStoreCount = useMemo(() => {
    const s = new Set<string>();
    items.forEach((i) => {
      if (i.product.type === 'physical') s.add(i.store.id);
    });
    return Math.max(1, s.size);
  }, [items]);

  const motoPreviewFee = useMemo(
    () =>
      getDeliveryVehicleShippingFee({
        subtotalAmount,
        hasPhysicalItems,
        storeCount: physicalStoreCount,
        deliveryMethod: 'delivery',
        deliveryVehicle: 'moto',
      }),
    [subtotalAmount, hasPhysicalItems, physicalStoreCount],
  );

  const voiturePreviewFee = useMemo(
    () =>
      getDeliveryVehicleShippingFee({
        subtotalAmount,
        hasPhysicalItems,
        storeCount: physicalStoreCount,
        deliveryMethod: 'delivery',
        deliveryVehicle: 'voiture',
      }),
    [subtotalAmount, hasPhysicalItems, physicalStoreCount],
  );

  const pricing = useMemo(
    () =>
      calculateCheckoutTotals({
        subtotal: subtotalAmount,
        hasPhysicalItems,
        storeCount: physicalStoreCount,
        deliveryMethod,
        deliveryVehicle: deliveryMethod === 'delivery' ? deliveryVehicle : undefined,
        promoCode: appliedPromoCode,
      }),
    [subtotalAmount, hasPhysicalItems, physicalStoreCount, deliveryMethod, deliveryVehicle, appliedPromoCode],
  );

  useEffect(() => {
    if (!open || createdOrder || paidOrder || !isOnline) return;
    const physicalItems = items.filter((i) => i.product.type === 'physical');
    if (physicalItems.length === 0) {
      setReservationExpiresAt(null);
      setReservationError(null);
      return;
    }
    void apiRequest<{ expiresAt: string }>('/public/cart/reserve', {
      method: 'POST',
      body: JSON.stringify({
        cartSessionKey,
        items: physicalItems.map((i) => ({ variantId: i.variant.id, quantity: i.quantity })),
      }),
    })
      .then((res) => {
        setReservationExpiresAt(res.expiresAt);
        setReservationError(null);
      })
      .catch((err) => {
        setReservationExpiresAt(null);
        setReservationError(err instanceof Error ? err.message : null);
      });
  }, [open, items, cartSessionKey, createdOrder, paidOrder, isOnline]);

  if (!open) return null;

  async function handleApplyPromo() {
    if (!isOnline) {
      setPromoFeedback({ ok: false, msg: 'Connexion internet requise pour appliquer un code promo.' });
      return;
    }
    if (!promoInput.trim()) {
      setAppliedPromoCode('');
      setPromoFeedback(null);
      return;
    }
    try {
      const res = await apiRequest<{ valid: boolean; reason?: string; promo?: { label: string; code: string } }>(
        '/public/promo/validate',
        {
          method: 'POST',
          body: JSON.stringify({
            code: promoInput.trim(),
            subtotal: subtotalAmount,
            hasPhysicalItems,
            storeCount: physicalStoreCount,
            deliveryMethod,
            deliveryVehicle: deliveryMethod === 'delivery' ? deliveryVehicle : undefined,
          }),
        },
      );
      if (res.valid && res.promo) {
        setAppliedPromoCode(res.promo.code);
        setPromoFeedback({ ok: true, msg: `Code ${res.promo.code} appliqué : ${res.promo.label}` });
      } else {
        setAppliedPromoCode('');
        setPromoFeedback({ ok: false, msg: res.reason || 'Code promo invalide.' });
      }
    } catch (err) {
      setPromoFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Erreur code promo.' });
    }
  }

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
      setError(null);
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
      setError(null);
      onClientAuthChanged?.(me.account, me.customer);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de la création du compte.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!clientAccount) {
      setError('Veuillez créer un compte ou vous connecter pour passer commande.');
      return;
    }
    if (!isOnline) {
      setError('Vous êtes actuellement hors-ligne. Impossible de passer commande sans connexion internet.');
      return;
    }
    if (unavailableItems.length > 0) {
      setError('Ajustez ou retirez les articles dont la quantité dépasse le stock disponible.');
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setError('Veuillez renseigner votre nom complet et votre numéro de téléphone.');
      return;
    }
    if (deliveryMethod === 'delivery' && !deliveryAddress.trim()) {
      setError('Veuillez indiquer une adresse de livraison.');
      return;
    }
    if (!cgvAccepted) {
      setError('Veuillez accepter les conditions générales de vente avant de valider.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const idempotencyKey = `mk-${crypto.randomUUID()}`;
      const selectedStore = snapshot.stores.find((s) => s.id === pickupStoreId);
      const res = await apiRequest<{ order: Order }>('/public/orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          cartSessionKey,
          customerName,
          customerPhone,
          customerEmail,
          deliveryMethod,
          deliveryVehicle: deliveryMethod === 'delivery' ? deliveryVehicle : undefined,
          deliveryAddress:
            deliveryMethod === 'delivery'
              ? deliveryAddress
              : `Retrait ${selectedStore?.name || 'Boutique'} (${selectedStore?.address || ''})`,
          billingAddress: differentBilling && billingAddress.trim() ? billingAddress : undefined,
          pickupStoreId: deliveryMethod !== 'delivery' ? pickupStoreId : undefined,
          promoCode: appliedPromoCode || undefined,
          cashOnDelivery: paymentMode === 'cod',
          notificationChannels: {
            email: notifyEmail,
            sms: notifySms,
            whatsapp: notifyWhatsapp,
          },
          items: items.map((i) => ({ variantId: i.variant.id, quantity: i.quantity })),
        }),
      });
      setCreatedOrder(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création de commande.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmPayment() {
    if (!createdOrder) return;
    if (!isOnline) {
      setError('Vous êtes actuellement hors-ligne. Impossible de confirmer le paiement sans connexion internet.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (paymentMode === 'cod') {
        setPaidOrder(createdOrder);
        onOrderCompleted(createdOrder);
        onClearCart();
        return;
      }
      const payAmount =
        paymentMode === 'partial' ? Math.round(createdOrder.totalAmount * 0.5) : createdOrder.totalAmount;

      if (paymentMethod === 'mobile_money') {
        const effectiveSimName = mmSimSameAsSender ? mmPayerName.trim() : mmSimRegisteredName.trim();
        if (!mmBeneficiaryPhone.trim()) {
          setError('Veuillez saisir le numéro Mobile Money du bénéficiaire.');
          setSubmitting(false);
          return;
        }
        if (!mmPayerName.trim()) {
          setError('Veuillez saisir le nom de l’envoyeur.');
          setSubmitting(false);
          return;
        }
        if (!effectiveSimName) {
          setError('Veuillez saisir le nom inscrit sur la puce Mobile Money.');
          setSubmitting(false);
          return;
        }
        if (!mmReference.trim()) {
          setError('Veuillez saisir la référence d’envoi reçue par SMS de l’opérateur.');
          setSubmitting(false);
          return;
        }

        const res = await apiRequest<{
          ok: true;
          pendingVerification: true;
          order: Order;
          paymentRequest: PaymentRequest;
        }>('/public/payments/mobile-money', {
          method: 'POST',
          body: JSON.stringify({
            orderId: createdOrder.id,
            idempotencyKey: `mm-${createdOrder.id}-${paymentMode}-${mmReference.trim()}`,
            operator: mmOperator,
            paymentMode,
            beneficiaryPhone: mmBeneficiaryPhone.trim(),
            beneficiaryName: mmBeneficiaryName.trim() || undefined,
            payerName: mmPayerName.trim(),
            simRegisteredName: effectiveSimName,
            payerPhone: mmPayerPhone.trim() || undefined,
            reference: mmReference.trim(),
            smsProof: mmSmsProof.trim() || undefined,
          }),
        });
        setSubmittedProof(res.paymentRequest);
        setPaidOrder(res.order);
        onOrderCompleted(res.order);
        onClearCart();
        return;
      }

      const res = await apiRequest<{ order: Order; payment: PaymentRecord }>('/public/payments', {
        method: 'POST',
        body: JSON.stringify({
          orderId: createdOrder.id,
          idempotencyKey: `pay-${createdOrder.id}-${paymentMode}`,
          method: paymentMethod,
          amount: payAmount,
          reference: `WEB-${createdOrder.orderNumber}`,
        }),
      });
      setConfirmedPayment(res.payment);
      setPaidOrder(res.order);
      onOrderCompleted(res.order);
      onClearCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la confirmation du paiement.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefreshOrderStatus() {
    if (!paidOrder || !isOnline) return;
    setRefreshingOrder(true);
    setRefreshStatusMsg(null);
    try {
      const res = await apiRequest<{ order: Order; payments?: PaymentRecord[] }>(
        `/public/orders/lookup/${encodeURIComponent(paidOrder.orderNumber)}`,
      );
      const updatedOrder: Order = {
        ...paidOrder,
        status: res.order.status,
        paymentStatus: res.order.paymentStatus,
        storeAllocations: res.order.storeAllocations ?? paidOrder.storeAllocations,
      };
      setPaidOrder(updatedOrder);
      if (res.payments?.length && !confirmedPayment) {
        setConfirmedPayment(res.payments[0]);
      }
      if (canPrintOrderInvoice(updatedOrder)) {
        setSubmittedProof(null);
        setRefreshStatusMsg('Commande et paiement acceptés ! Vous pouvez maintenant imprimer votre facture.');
      } else {
        setRefreshStatusMsg(
          getInvoicePrintEligibility(updatedOrder).reason || 'En attente de validation par la boutique.',
        );
      }
    } catch {
      setRefreshStatusMsg(
        'Vérification automatique indisponible. Connectez-vous à votre espace client pour suivre la validation.',
      );
    } finally {
      setRefreshingOrder(false);
    }
  }

  function resetDrawer() {
    setCreatedOrder(null);
    setConfirmedPayment(null);
    setSubmittedProof(null);
    setPaidOrder(null);
    setInvoiceModalOpen(false);
    setRefreshStatusMsg(null);
    setMmReference('');
    setMmSmsProof('');
    setError(null);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#061A2C]/50 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-gradient-to-r from-[#061A2C] to-[#0A2540] px-6 py-4 text-white shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 backdrop-blur-sm">
              <ShoppingBag className="h-5 w-5 text-[#FACC15]" />
            </div>
            <h2 className="font-display text-lg font-bold text-white">
              {paidOrder ? 'Reçu & Facture' : createdOrder ? 'Paiement sécurisé' : 'Mon Panier'}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetDrawer}
            aria-label="Fermer le panier"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 transition-all duration-200 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 dark:bg-slate-900 dark:text-slate-100">
          {!isOnline && (
            <div
              data-testid="cart-offline-warning"
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/70 dark:text-red-200"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Mode hors-ligne détecté : la validation de commande et le paiement sont bloqués jusqu’au retour de la connexion.
              </span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-[14px] border border-[#EF4444]/40 bg-red-50 px-4 py-3 text-sm font-medium text-[#DC2626] dark:bg-red-950/60 dark:text-red-200">
              {error}
            </div>
          )}

          {paidOrder ? (
            <div className="space-y-5">
              <div
                className={`rounded-[16px] border p-5 ${
                  submittedProof
                    ? 'border-amber-300 bg-amber-50'
                    : 'border-[#22C55E]/40 bg-emerald-50'
                }`}
              >
                <div className="flex items-start gap-3">
                  {submittedProof ? (
                    <Clock className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#16A34A]" />
                  )}
                  <div>
                    <h3 className="font-bold text-[#0A2540]">
                      Commande {paidOrder.orderNumber}{' '}
                      {submittedProof
                        ? 'en attente de confirmation Mobile Money'
                        : paidOrder.paymentStatus === 'paid'
                          ? 'confirmée et payée'
                          : paidOrder.paymentStatus === 'partial'
                            ? 'confirmée (acompte 50% payé)'
                            : 'enregistrée (paiement à la livraison)'}
                    </h3>
                    <p
                      className={`mt-1 text-sm font-medium ${
                        submittedProof ? 'text-amber-800' : 'text-[#16A34A]'
                      }`}
                    >
                      Total commande :{' '}
                      <span className="font-bold tabular-nums">{formatAriary(paidOrder.totalAmount)}</span>
                    </p>
                    {submittedProof && (
                      <div className="mt-2.5 space-y-1 rounded-xl border border-amber-200 bg-white/80 p-3 text-xs text-[#0A2540]">
                        <p>
                          Opérateur :{' '}
                          <strong>
                            {submittedProof.method === 'MVOLA'
                              ? 'MVola'
                              : submittedProof.method === 'ORANGE_MONEY'
                                ? 'Orange Money'
                                : 'Airtel Money'}
                          </strong>{' '}
                          · Montant déclaré :{' '}
                          <strong className="tabular-nums">{formatAriary(submittedProof.amount)}</strong>
                        </p>
                        <p>
                          Bénéficiaire : <span className="font-mono font-semibold">{submittedProof.beneficiaryPhone}</span>
                          {submittedProof.beneficiaryName ? ` (${submittedProof.beneficiaryName})` : ''}
                        </p>
                        <p>
                          Envoyeur : <strong>{submittedProof.payerName}</strong> · Puce SIM :{' '}
                          <strong>{submittedProof.simRegisteredName}</strong>
                        </p>
                        <p>
                          Référence SMS :{' '}
                          <span className="font-mono font-bold text-[#2563EB]">{submittedProof.reference}</span>
                        </p>
                        <p className="pt-1 text-[11px] text-amber-800">
                          Le caissier ou l’administrateur de la boutique va vérifier le SMS opérateur et confirmer
                          votre règlement.
                        </p>
                      </div>
                    )}
                    {confirmedPayment && (
                      <p className="mt-0.5 font-mono text-xs text-slate-600">
                        Réf. transaction : {confirmedPayment.reference} ({formatAriary(confirmedPayment.amount)})
                      </p>
                    )}
                    {clientAccount &&
                      paidOrder.paymentStatus === 'paid' &&
                      calculateLoyaltyPointsForAmount(paidOrder.totalAmount) > 0 && (
                        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#2563EB]">
                          <Award className="h-3.5 w-3.5" />
                          +{calculateLoyaltyPointsForAmount(paidOrder.totalAmount).toLocaleString('fr-FR')} points de
                          fidélité crédités
                        </p>
                      )}
                  </div>
                </div>
              </div>

              <div className="tb-card p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                  <span className="flex items-center gap-1.5 font-bold text-[#0A2540]">
                    <FileText className="h-4 w-4 text-[#2563EB]" />
                    Facture client · {paidOrder.orderNumber}
                  </span>
                  {canPrintOrderInvoice(paidOrder) ? (
                    <button
                      type="button"
                      onClick={() => setInvoiceModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:shadow-md transition-all duration-200"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Imprimer la facture
                    </button>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                      Impression verrouillée
                    </span>
                  )}
                </div>
                {!canPrintOrderInvoice(paidOrder) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900 space-y-2">
                    <p>{getInvoicePrintEligibility(paidOrder).reason}</p>
                    <button
                      type="button"
                      disabled={refreshingOrder || !isOnline}
                      onClick={() => void handleRefreshOrderStatus()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${refreshingOrder ? 'animate-spin' : ''}`} />
                      {refreshingOrder ? 'Vérification...' : 'Vérifier la validation'}
                    </button>
                  </div>
                )}
                {refreshStatusMsg && (
                  <p
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                      canPrintOrderInvoice(paidOrder)
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {refreshStatusMsg}
                  </p>
                )}
                <p className="text-slate-600 dark:text-slate-300">
                  Client : <strong className="text-[#0A2540] dark:text-white">{paidOrder.customerName}</strong> ({paidOrder.customerPhone})
                </p>
                <p className="text-slate-600 dark:text-slate-300">Livraison : {paidOrder.deliveryAddress}</p>
                {paidOrder.deliveryMethod === 'delivery' && (
                  <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span>Véhicule assigné :</span>
                    <strong className="inline-flex items-center gap-1 text-[#14161A] dark:text-white">
                      {paidOrder.deliveryVehicle === 'voiture' ? (
                        <>
                          <Car className="h-3.5 w-3.5 text-[#F97316]" /> Voiture Sécurisée
                        </>
                      ) : (
                        <>
                          <Bike className="h-3.5 w-3.5 text-[#F97316]" /> Moto Express
                        </>
                      )}
                    </strong>
                  </p>
                )}
                {paidOrder.billingAddress && (
                  <p className="text-slate-600 dark:text-slate-300">Facturation : {paidOrder.billingAddress}</p>
                )}
                {paidOrder.estimatedDeliveryDate && (
                  <p className="text-slate-600 dark:text-slate-300">Date estimée : {paidOrder.estimatedDeliveryDate}</p>
                )}
              </div>

              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-[#0A2540]">Répartition par boutique vendeuse</h4>
                {paidOrder.storeAllocations.map((alloc) => (
                  <div key={alloc.storeId} className="tb-card flex items-center justify-between p-3.5 text-sm">
                    <div>
                      <p className="font-semibold text-[#0A2540]">{alloc.storeName}</p>
                      <p className="text-xs text-slate-500">{alloc.itemsCount} article(s)</p>
                    </div>
                    <span className="font-bold tabular-nums text-[#2563EB]">{formatAriary(alloc.subtotal)}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={resetDrawer}
                className="w-full rounded-[14px] bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 hover:shadow-xl hover:shadow-blue-600/35 hover:brightness-110 active:scale-[0.98]"
              >
                Continuer mes achats
              </button>
            </div>
          ) : createdOrder ? (
            <div className="space-y-5">
              <div className="rounded-[16px] border border-[#DBEAFE] bg-[#EFF6FF] p-4">
                <p className="text-xs font-semibold text-[#2563EB]">Commande prête pour règlement</p>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono text-base font-bold text-[#0A2540]">{createdOrder.orderNumber}</span>
                  <span className="font-display text-lg font-bold tabular-nums text-[#0A2540]">
                    {formatAriary(createdOrder.totalAmount)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {createdOrder.storeAllocations.length} boutique(s) · Remise estimée :{' '}
                  {createdOrder.estimatedDeliveryDate}
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Modalité de règlement
                </label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('full')}
                    className={`rounded-xl border px-3 py-2 font-semibold ${
                      paymentMode === 'full' ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]' : 'border-[#E2E8F0]'
                    }`}
                  >
                    Totalité (100%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('partial')}
                    className={`rounded-xl border px-3 py-2 font-semibold ${
                      paymentMode === 'partial' ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]' : 'border-[#E2E8F0]'
                    }`}
                  >
                    Acompte 50%
                  </button>
                  <button
                    type="button"
                    disabled={createdOrder.items.every((i) => i.sku.includes('DIG') || i.sku.includes('MED'))}
                    onClick={() => setPaymentMode('cod')}
                    className={`rounded-xl border px-3 py-2 font-semibold disabled:opacity-40 ${
                      paymentMode === 'cod' ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]' : 'border-[#E2E8F0]'
                    }`}
                  >
                    À la livraison
                  </button>
                </div>
              </div>

              {paymentMode !== 'cod' && (
                <div className="space-y-2.5">
                  <label className="block text-sm font-semibold text-[#0A2540]">Moyen de paiement sécurisé</label>
                  {[
                    { id: 'mobile_money', label: 'Mobile Money (MVola / Orange Money / Airtel)' },
                    { id: 'card', label: 'Carte Bancaire (Visa / Mastercard)' },
                    { id: 'cash', label: 'Espèces au retrait en boutique' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id as PaymentMethod)}
                      className={`flex w-full items-center justify-between rounded-[14px] border px-4 py-3 text-left text-sm transition-all duration-180 ${
                        paymentMethod === opt.id
                          ? 'border-[#2563EB] bg-[#EFF6FF] font-semibold text-[#0A2540]'
                          : 'border-[#E2E8F0] bg-white text-slate-700 hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <CreditCard
                        className={`h-4 w-4 shrink-0 ${paymentMethod === opt.id ? 'text-[#2563EB]' : 'text-slate-400'}`}
                      />
                    </button>
                  ))}
                </div>
              )}

              {paymentMode !== 'cod' && paymentMethod === 'mobile_money' && (
                <div className="space-y-3 rounded-[16px] border border-[#BFDBFE] bg-[#F8FAFC] p-4 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="flex items-start gap-2">
                    <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                    <div>
                      <p className="font-bold text-[#0A2540] dark:text-slate-100">
                        Vérification Mobile Money (confirmation caisse / admin)
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        Effectuez votre transfert puis renseignez les informations du message de confirmation de
                        l’opérateur.
                      </p>
                    </div>
                  </div>

                  {storeDestinations.length > 0 && (
                    <div className="rounded-xl border border-[#DBEAFE] bg-white p-2.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
                      <p className="font-semibold text-[#0A2540] dark:text-slate-100">
                        Numéro(s) bénéficiaire(s) configuré(s) :
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {storeDestinations.map((dest) => (
                          <button
                            key={dest.id}
                            type="button"
                            onClick={() => {
                              setMmBeneficiaryPhone(dest.accountIdentifier);
                              setMmBeneficiaryName(dest.accountHolderName ?? '');
                            }}
                            className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 font-mono text-[10px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
                          >
                            {dest.label} : {dest.accountIdentifier}
                            {dest.accountHolderName ? ` (${dest.accountHolderName})` : ''}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'MVOLA', label: 'MVola' },
                      { id: 'ORANGE_MONEY', label: 'Orange Money' },
                      { id: 'AIRTEL_MONEY', label: 'Airtel Money' },
                    ] as const).map((op) => (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => setMmOperator(op.id)}
                        className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition-colors ${
                          mmOperator === op.id
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {op.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#0A2540] dark:text-slate-200">
                        Numéro du bénéficiaire *
                      </label>
                      <input
                        type="tel"
                        value={mmBeneficiaryPhone}
                        onChange={(e) => setMmBeneficiaryPhone(e.target.value)}
                        placeholder="ex : 034 XX XXX XX"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#0A2540] dark:text-slate-200">
                        Numéro de l’envoyeur
                      </label>
                      <input
                        type="tel"
                        value={mmPayerPhone}
                        onChange={(e) => setMmPayerPhone(e.target.value)}
                        placeholder="ex : 034 12 345 67"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0A2540] dark:text-slate-200">
                      Nom de l’envoyeur *
                    </label>
                    <input
                      type="text"
                      value={mmPayerName}
                      onChange={(e) => setMmPayerName(e.target.value)}
                      placeholder="Nom complet de la personne qui a envoyé"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={mmSimSameAsSender}
                        onChange={(e) => setMmSimSameAsSender(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Nom inscrit sur la puce Mobile Money identique au nom de l’envoyeur
                    </label>
                    {!mmSimSameAsSender && (
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#0A2540] dark:text-slate-200">
                          Nom inscrit sur la puce Mobile Money *
                        </label>
                        <input
                          type="text"
                          value={mmSimRegisteredName}
                          onChange={(e) => setMmSimRegisteredName(e.target.value)}
                          placeholder="Titulaire officiel de la puce SIM"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0A2540] dark:text-slate-200">
                      Référence d’envoi (ID transaction / SMS opérateur) *
                    </label>
                    <input
                      type="text"
                      value={mmReference}
                      onChange={(e) => setMmReference(e.target.value)}
                      placeholder="ex : 123456789 / MV-2026-..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0A2540] dark:text-slate-200">
                      Preuve du message SMS opérateur (optionnel)
                    </label>
                    <textarea
                      rows={2}
                      value={mmSmsProof}
                      onChange={(e) => setMmSmsProof(e.target.value)}
                      placeholder="Collez le SMS de confirmation MVola, Orange Money ou Airtel Money..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={submitting || !isOnline}
                onClick={handleConfirmPayment}
                className="w-full rounded-[14px] bg-gradient-to-r from-[#16A34A] to-[#15803D] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-green-600/25 transition-all duration-200 hover:shadow-xl hover:shadow-green-600/35 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
              >
                {!isOnline
                  ? 'Paiement impossible (hors-ligne)'
                  : submitting
                    ? 'Envoi en cours...'
                    : paymentMode === 'cod'
                      ? 'Valider en paiement à la livraison'
                      : paymentMethod === 'mobile_money'
                        ? `Soumettre la preuve Mobile Money (${formatAriary(
                            paymentMode === 'partial'
                              ? Math.round(createdOrder.totalAmount * 0.5)
                              : createdOrder.totalAmount,
                          )})`
                        : paymentMode === 'partial'
                          ? `Régler l'acompte (${formatAriary(Math.round(createdOrder.totalAmount * 0.5))})`
                          : `Confirmer le paiement (${formatAriary(createdOrder.totalAmount)})`}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] p-5 shadow-sm">
                <ShoppingBag className="h-12 w-12 text-[#2563EB]" />
              </div>
              <p className="mt-5 font-display text-lg font-bold text-[#0A2540]">Votre panier est vide</p>
              <p className="mt-2 max-w-xs text-sm text-slate-500 leading-relaxed">
                Ajoutez des articles depuis nos boutiques spécialisées pour passer une commande unifiée.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 hover:bg-[#1D4ED8] hover:shadow-xl transition-all duration-200"
              >
                Découvrir les produits
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {(unavailableItems.length > 0 || reservationError) && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#F97316]/40 bg-orange-50 p-3.5 text-xs text-[#F97316]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {reservationError ||
                      `Stock insuffisant sur ${unavailableItems.length} article(s). Ajustez la quantité pour continuer.`}
                  </span>
                </div>
              )}

              {reservationExpiresAt && hasPhysicalItems && !reservationError && (
                <div className="flex items-center justify-between rounded-2xl border border-[#16A34A]/30 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#16A34A]">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Clock className="h-3.5 w-3.5" />
                    Stock réservé temporairement (15 min) pour votre session
                  </span>
                  <span className="font-mono text-[11px]">
                    jusqu’à {new Date(reservationExpiresAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              )}

              {groupedByStore.map((group) => (
                <div key={group.store.id} className="space-y-3 border-b border-[#E2E8F0] pb-5 last:border-b-0">
                  <div className="flex items-center justify-between rounded-xl bg-gradient-to-r from-[#EFF6FF] to-[#DBEAFE] px-3.5 py-2.5 text-xs font-semibold shadow-sm">
                    <div>
                      <span className="flex items-center gap-1.5 text-[#0A2540]">
                        <StoreIcon className="h-3.5 w-3.5 text-[#6D28D9]" />
                        {group.store.name}
                      </span>
                      <p className="mt-0.5 text-[11px] font-normal text-slate-500">
                        Expédition moyenne : {group.store.avgDispatchHours ?? 4}h · {group.store.city}
                      </p>
                    </div>
                    <span className="tabular-nums text-[#2563EB]">{formatAriary(group.subtotal)}</span>
                  </div>

                  {group.items.map((item) => {
                    const productVariants = snapshot.variants.filter(
                      (v) => v.productId === item.product.id && v.status === 'active',
                    );
                    const avail = getVariantAvailableStock(item.variant, item.product, stockMap);
                    const unit = getEffectiveVariantPrice(item.variant);
                    return (
                      <div key={item.variant.id} className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#0A2540]">{item.product.name}</p>
                          {productVariants.length > 1 ? (
                            <select
                              value={item.variant.id}
                              onChange={(e) => {
                                const found = productVariants.find((v) => v.id === e.target.value);
                                if (found) onSwitchVariant(item.variant.id, found);
                              }}
                              className="mt-1 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-slate-600"
                            >
                              {productVariants.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name} — {formatAriary(getEffectiveVariantPrice(v))}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <p className="text-xs text-slate-500">
                              {item.variant.name} · <span className="font-mono">{item.variant.sku}</span>
                            </p>
                          )}
                          <div className="mt-1 flex items-center gap-2 text-xs">
                            <span className="font-bold tabular-nums text-[#0A2540]">
                              {formatAriary(unit * item.quantity)}
                            </span>
                            {item.product.type === 'physical' && avail < item.quantity && (
                              <span className="font-semibold text-[#DC2626]">Stock max : {avail}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.variant.id, -1)}
                            aria-label="Diminuer la quantité"
                            className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#0A2540] hover:bg-[#EFF6FF]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-6 text-center text-sm font-semibold tabular-nums text-[#0A2540]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.variant.id, 1)}
                            aria-label="Augmenter la quantité"
                            className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#0A2540] hover:bg-[#EFF6FF]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemove(item.variant.id)}
                            aria-label="Retirer l'article"
                            className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}

              {/* Promo Code */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 shrink-0 text-[#6D28D9]" />
                  <input
                    type="text"
                    placeholder="Code promo (ex: BIENVENUE10, TECH20, LIVRAISON0)"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    className="flex-1 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-mono uppercase"
                  />
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={handleApplyPromo}
                    className="rounded-xl bg-[#6D28D9] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B21B6] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Appliquer
                  </button>
                </div>
                {promoFeedback && (
                  <p className={`mt-2 text-xs font-medium ${promoFeedback.ok ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                    {promoFeedback.msg}
                  </p>
                )}
              </div>

              {!clientAccount ? (
                <div
                  data-testid="cart-auth-gate"
                  className="space-y-4 border-t border-[#E2E8F0] pt-5 dark:border-slate-800"
                >
                  <div className="rounded-[16px] border border-[#BFDBFE] bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] p-5 dark:border-blue-900/60 dark:from-blue-950/40 dark:to-blue-900/20">
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-lg shadow-blue-600/25">
                        <Lock className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-sm font-bold text-[#0A2540] dark:text-white">
                          Compte client requis pour commander
                        </h3>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          Connectez-vous ou créez un compte pour valider votre commande de{' '}
                          <strong className="tabular-nums text-[#0A2540] dark:text-white">
                            {formatAriary(pricing.totalAmount)}
                          </strong>
                          , suivre la livraison et accéder à vos factures. Votre panier est conservé.
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {['Suivi de commande en temps réel', 'Historique & factures', 'Points de fidélité'].map((benefit) => (
                        <span key={benefit} className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-[#1D4ED8] dark:bg-blue-900/40 dark:text-blue-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {benefit}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                    <button
                      type="button"
                      data-testid="cart-auth-tab-login"
                      onClick={() => {
                        setAuthTab('login');
                        setAuthError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                        authTab === 'login'
                          ? 'bg-white text-[#2563EB] shadow-sm dark:bg-slate-900 dark:text-blue-400'
                          : 'text-slate-600 hover:text-[#0A2540] dark:text-slate-300'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Se connecter
                    </button>
                    <button
                      type="button"
                      data-testid="cart-auth-tab-register"
                      onClick={() => {
                        setAuthTab('register');
                        setAuthError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                        authTab === 'register'
                          ? 'bg-white text-[#2563EB] shadow-sm dark:bg-slate-900 dark:text-blue-400'
                          : 'text-slate-600 hover:text-[#0A2540] dark:text-slate-300'
                      }`}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Créer un compte
                    </button>
                  </div>

                  {authError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#EF4444]/40 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626] dark:bg-red-950/60 dark:text-red-200"
                    >
                      {authError}
                    </div>
                  )}

                  {authTab === 'login' ? (
                    <form onSubmit={handleInlineLogin} className="space-y-3" data-testid="cart-login-form">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#0A2540] dark:text-slate-200">
                          Email ou téléphone *
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="username"
                          value={authIdentifier}
                          onChange={(e) => setAuthIdentifier(e.target.value)}
                          placeholder="ex : client@exemple.mg ou 034..."
                          className="w-full rounded-[12px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#0A2540] dark:text-slate-200">
                          Mot de passe *
                        </label>
                        <div className="relative">
                          <input
                            type={showAuthPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={authPassword}
                            onChange={(e) => setAuthPassword(e.target.value)}
                            placeholder="Votre mot de passe"
                            className="w-full rounded-[12px] border border-[#E2E8F0] bg-white py-2.5 pr-10 pl-3 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAuthPassword((v) => !v)}
                            aria-label={showAuthPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            {showAuthPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={authLoading || !isOnline}
                        className="tb-active-btn flex w-full items-center justify-center gap-2 rounded-[14px] px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <LogIn className="h-4 w-4" />
                        {authLoading ? 'Connexion...' : 'Se connecter et continuer'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleInlineRegister} className="space-y-3" data-testid="cart-register-form">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#0A2540] dark:text-slate-200">
                          Nom complet *
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="name"
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          placeholder="Votre nom et prénom"
                          className="w-full rounded-[12px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#0A2540] dark:text-slate-200">
                            Email
                          </label>
                          <input
                            type="email"
                            autoComplete="email"
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            placeholder="nom@exemple.mg"
                            className="w-full rounded-[12px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#0A2540] dark:text-slate-200">
                            Téléphone *
                          </label>
                          <input
                            type="tel"
                            required={!regEmail.trim()}
                            autoComplete="tel"
                            value={regPhone}
                            onChange={(e) => setRegPhone(e.target.value)}
                            placeholder="+261 34 00 000 00"
                            className="w-full rounded-[12px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#0A2540] dark:text-slate-200">
                          Mot de passe *
                        </label>
                        <div className="relative">
                          <input
                            type={showAuthPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={authPassword}
                            onChange={(e) => setAuthPassword(e.target.value)}
                            placeholder="8 caractères minimum (majuscule, chiffre)"
                            className="w-full rounded-[12px] border border-[#E2E8F0] bg-white py-2.5 pr-10 pl-3 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAuthPassword((v) => !v)}
                            aria-label={showAuthPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            {showAuthPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={authLoading || !isOnline}
                        className="tb-active-btn flex w-full items-center justify-center gap-2 rounded-[14px] px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <UserPlus className="h-4 w-4" />
                        {authLoading ? 'Création du compte...' : 'Créer mon compte et continuer'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
              <form onSubmit={handleCreateOrder} className="space-y-3 border-t border-[#E2E8F0] pt-4">
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <UserCheck className="h-4 w-4 shrink-0" />
                    Compte vérifié : {clientAccount.name}
                  </span>
                  <span className="truncate pl-2 text-[11px] opacity-80">
                    {clientAccount.email || clientAccount.phone}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[#0A2540]">Identification & remise</h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Nom complet *"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="rounded-[12px] border border-[#E2E8F0] px-3 py-2 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none"
                    required
                  />
                  <input
                    type="tel"
                    placeholder="Téléphone (+261...) *"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="rounded-[12px] border border-[#E2E8F0] px-3 py-2 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none"
                    required
                  />
                </div>
                <input
                  type="email"
                  placeholder="Email pour facture & bibliothèque numérique"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full rounded-[12px] border border-[#E2E8F0] px-3 py-2 text-sm text-[#0A2540] focus:border-[#2563EB] focus:outline-none"
                />

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'delivery', label: 'Livraison' },
                    { id: 'click_collect', label: 'Click & Collect' },
                    { id: 'pickup', label: 'Retrait boutique' },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setDeliveryMethod(mode.id as DeliveryMethod)}
                      className={`rounded-[12px] border px-2 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-180 ${
                        deliveryMethod === mode.id
                          ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                          : 'border-[#E2E8F0] text-slate-600 hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                {deliveryMethod === 'delivery' ? (
                  <div className="space-y-3">
                    {/* Moto vs Voiture Vehicle Selector (Obsidian / Crisp White / Safety Orange logistics UI) */}
                    <div
                      data-testid="delivery-vehicle-selector"
                      role="radiogroup"
                      aria-label="Choix du véhicule de livraison"
                      className="rounded-[16px] border border-[#E2E8F0] bg-[#FAFBFD] p-3 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#14161A] dark:text-slate-200">
                          Véhicule de livraison
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {hasPhysicalItems ? 'Suivi GPS inclus' : 'Commande numérique'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {[
                          {
                            id: 'moto' as DeliveryVehicle,
                            title: 'Moto Express',
                            subtitle: 'Coursier rapide · 45 min – 2h',
                            spec: 'Colis compacts < 12 kg',
                            freeHint: 'Offert dès 450 000 Ar',
                            fee: motoPreviewFee,
                            Icon: Bike,
                          },
                          {
                            id: 'voiture' as DeliveryVehicle,
                            title: 'Voiture Sécurisée',
                            subtitle: 'Habitacle protégé · 2h – 4h',
                            spec: 'Matériel IT fragile & multi-colis',
                            freeHint: 'Offert dès 750 000 Ar',
                            fee: voiturePreviewFee,
                            Icon: Car,
                          },
                        ].map((option) => {
                          const selected = deliveryVehicle === option.id;
                          const Icon = option.Icon;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              data-testid={`vehicle-option-${option.id}`}
                              onClick={() => setDeliveryVehicle(option.id)}
                              className={`group flex flex-col justify-between rounded-[14px] border p-3 text-left transition-all duration-180 ${
                                selected
                                  ? 'border-[#F97316] bg-[#14161A] text-white shadow-[0_8px_20px_rgba(20,22,26,0.18)] dark:border-[#F97316] dark:bg-[#0F1115]'
                                  : 'border-[#E2E8F0] bg-white text-[#14161A] hover:border-[#FDBA74] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    selected
                                      ? 'bg-[#F97316] text-white'
                                      : 'bg-[#FFF7ED] text-[#EA580C] dark:bg-orange-950/60 dark:text-orange-400'
                                  }`}
                                >
                                  <Icon className="h-4.5 w-4.5" />
                                </span>
                                <span
                                  className={`font-display text-xs font-bold tabular-nums ${
                                    selected
                                      ? 'text-[#FDBA74]'
                                      : option.fee === 0
                                        ? 'text-[#16A34A] dark:text-emerald-400'
                                        : 'text-[#14161A] dark:text-slate-100'
                                  }`}
                                >
                                  {option.fee === 0 ? 'Offert' : formatAriary(option.fee)}
                                </span>
                              </div>

                              <div className="mt-2.5">
                                <p className="flex items-center gap-1.5 text-xs font-bold">
                                  {option.title}
                                  {selected && <ShieldCheck className="h-3.5 w-3.5 text-[#F97316]" />}
                                </p>
                                <p
                                  className={`mt-0.5 text-[11px] ${
                                    selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {option.subtitle}
                                </p>
                                <div
                                  className={`mt-2 flex items-center justify-between border-t pt-1.5 text-[10px] ${
                                    selected
                                      ? 'border-white/15 text-slate-300'
                                      : 'border-[#E2E8F0] text-slate-400 dark:border-slate-800'
                                  }`}
                                >
                                  <span>{option.spec}</span>
                                  <span>{option.freeHint}</span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="relative">
                      <MapPin className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#F97316]" />
                      <input
                        type="text"
                        placeholder="Adresse complète de livraison *"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        className="w-full rounded-[12px] border border-[#E2E8F0] bg-white py-2 pr-3 pl-9 text-sm text-[#0A2540] focus:border-[#F97316] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        required
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <input
                        type="checkbox"
                        checked={differentBilling}
                        onChange={(e) => setDifferentBilling(e.target.checked)}
                        className="rounded border-[#E2E8F0]"
                      />
                      Utiliser une adresse de facturation différente
                    </label>
                    {differentBilling && (
                      <input
                        type="text"
                        placeholder="Adresse de facturation"
                        value={billingAddress}
                        onChange={(e) => setBillingAddress(e.target.value)}
                        className="w-full rounded-[12px] border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0A2540] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    )}
                  </div>
                ) : (
                  <select
                    value={pickupStoreId}
                    onChange={(e) => setPickupStoreId(e.target.value)}
                    aria-label="Boutique de retrait"
                    className="w-full rounded-[12px] border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0A2540] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {snapshot.stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        Retrait : {s.name} ({s.address || s.city})
                      </option>
                    ))}
                  </select>
                )}

                {/* Totals breakdown */}
                <div className="space-y-1.5 rounded-[14px] border border-[#E2E8F0] bg-[#FAFBFD] p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Sous-total articles</span>
                    <span className="tabular-nums font-semibold text-[#0A2540] dark:text-slate-100">
                      {formatAriary(pricing.subtotalAmount)}
                    </span>
                  </div>
                  {pricing.discountAmount > 0 && (
                    <div className="flex justify-between text-[#16A34A] dark:text-emerald-400">
                      <span>Promotion ({pricing.appliedPromoCode})</span>
                      <span className="tabular-nums font-semibold">-{formatAriary(pricing.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>
                      Livraison{' '}
                      {deliveryMethod === 'delivery'
                        ? deliveryVehicle === 'voiture'
                          ? '(Voiture Sécurisée)'
                          : '(Moto Express)'
                        : '(Retrait)'}
                    </span>
                    <span className="tabular-nums font-semibold text-[#0A2540] dark:text-slate-100">
                      {pricing.shippingFee === 0 ? 'Offerts' : formatAriary(pricing.shippingFee)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-2 text-sm dark:border-slate-800">
                    <span className="font-bold text-[#0A2540] dark:text-white">Total général</span>
                    <span className="font-display text-lg font-bold tabular-nums text-[#EA580C] dark:text-orange-400">
                      {formatAriary(pricing.totalAmount)}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-2">
                  <p className="flex items-center gap-1.5 font-semibold text-[#0A2540]">
                    <Bell className="h-3.5 w-3.5 text-[#2563EB]" />
                    Recevoir le suivi d’expédition (consentement explicite)
                  </p>
                  <div className="flex flex-wrap gap-4 text-slate-600">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} />
                      Email
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={notifySms} onChange={(e) => setNotifySms(e.target.checked)} />
                      SMS
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={notifyWhatsapp} onChange={(e) => setNotifyWhatsapp(e.target.checked)} />
                      WhatsApp
                    </label>
                  </div>
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={cgvAccepted}
                    onChange={(e) => setCgvAccepted(e.target.checked)}
                    className="mt-0.5 rounded border-[#E2E8F0]"
                  />
                  <span>J’accepte les conditions générales de vente multi-boutiques TechBoutique (retours 14 j. &amp; facture conforme).</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting || unavailableItems.length > 0 || !isOnline}
                  className="tb-active-btn w-full rounded-[14px] px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {!isOnline
                    ? 'Commande désactivée (hors-ligne)'
                    : submitting
                      ? 'Validation...'
                      : 'Passer au paiement'}
                </button>
              </form>
              )}
            </div>
          )}
        </div>
      </div>

      {invoiceModalOpen && paidOrder && (
        <PrintableInvoiceModal
          order={paidOrder}
          payment={confirmedPayment}
          paymentLabel={
            submittedProof
              ? submittedProof.method
              : confirmedPayment?.method
          }
          onClose={() => setInvoiceModalOpen(false)}
        />
      )}
    </div>
  );
};
