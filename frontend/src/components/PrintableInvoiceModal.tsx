import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatAriary, getInvoicePrintEligibility } from '../../../shared/rules.ts';
import type { Order, PaymentRecord } from '../../../shared/types.ts';

export interface PrintableInvoiceModalProps {
  order: Order | null;
  payment?: Pick<PaymentRecord, 'method' | 'reference' | 'amount' | 'createdAt'> | null;
  paymentLabel?: string;
  onClose: () => void;
}

const ORDER_STATUS_LABELS: Record<Order['status'], string> = {
  pending: 'En attente',
  confirmed: 'Acceptée',
  preparing: 'En préparation',
  ready: 'Prête / Expédiée',
  completed: 'Terminée',
  cancelled: 'Annulée',
  refunded: 'Remboursée',
};

const PAYMENT_STATUS_LABELS: Record<Order['paymentStatus'], string> = {
  pending: 'En attente',
  partial: 'Acompte accepté (50%)',
  paid: 'Payé & accepté',
  refunded: 'Remboursé',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  mobile_money: 'Mobile Money',
  MVOLA: 'MVola',
  ORANGE_MONEY: 'Orange Money',
  AIRTEL_MONEY: 'Airtel Money',
  card: 'Carte bancaire',
  CARD: 'Carte bancaire',
  cash: 'Espèces',
  bank_transfer: 'Virement bancaire',
};

export const PrintableInvoiceModal: React.FC<PrintableInvoiceModalProps> = ({
  order,
  payment,
  paymentLabel,
  onClose,
}) => {
  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  useEffect(() => {
    if (!order) return;
    document.body.classList.add('tb-printing-invoice');
    return () => {
      document.body.classList.remove('tb-printing-invoice');
    };
  }, [order]);

  if (!order) return null;

  const eligibility = getInvoicePrintEligibility(order);
  const subtotal = order.subtotalAmount ?? order.totalAmount;
  const discount = order.discountAmount ?? 0;
  const shippingFee = order.shippingFee ?? 0;
  const paidAmount =
    payment?.amount ??
    (order.paymentStatus === 'partial' ? Math.round(order.totalAmount * 0.5) : order.totalAmount);
  const remainingDue =
    order.paymentStatus === 'partial' ? Math.max(0, order.totalAmount - paidAmount) : 0;
  const issueDate = new Date(payment?.createdAt ?? order.createdAt).toLocaleString('fr-FR');
  const methodDisplay =
    paymentLabel || (payment?.method ? PAYMENT_METHOD_LABELS[payment.method] || payment.method : undefined);

  function handlePrint() {
    if (!eligibility.allowed) return;
    document.body.classList.add('tb-printing-invoice');
    window.print();
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[#061A2C]/60 p-3 backdrop-blur-[2px] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Facture ${order.orderNumber}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Toolbar (hidden on print) */}
        <div className="tb-no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[#061A2C] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#FACC15]" />
            <span className="font-display text-sm font-bold">
              Facture · {order.orderNumber}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {eligibility.allowed && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Printer className="h-4 w-4" />
                Imprimer / PDF
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l’aperçu facture"
              className="rounded-xl p-2 text-slate-300 hover:bg-[#0A2540] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6">
          {!eligibility.allowed ? (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <h3 className="font-bold">Impression de facture indisponible</h3>
                  <p className="mt-1 text-xs">{eligibility.reason}</p>
                  <p className="mt-2 text-xs text-amber-800">
                    Statut commande : <strong>{ORDER_STATUS_LABELS[order.status]}</strong> · Statut paiement :{' '}
                    <strong>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</strong>
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <article
              id="tb-printable-invoice-sheet"
              className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-[#0A2540] shadow-sm sm:p-8"
            >
              {/* Header */}
              <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0A2540] pb-5">
                <div>
                  <p className="font-display text-xl font-extrabold tracking-tight text-[#0A2540]">
                    TechBoutique Madagascar
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Plateforme e-commerce &amp; caisse multi-boutiques
                  </p>
                  <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {order.paymentStatus === 'partial'
                      ? 'FACTURE — ACOMPTE ACCEPTÉ'
                      : 'FACTURE ACQUITTÉE'}
                  </p>
                </div>
                <div className="text-left text-xs sm:text-right">
                  <p className="font-mono text-sm font-bold text-[#2563EB]">
                    FAC-{order.orderNumber}
                  </p>
                  <p className="mt-1 text-slate-600">Commande : <span className="font-mono font-semibold">{order.orderNumber}</span></p>
                  <p className="text-slate-600">Date : {issueDate}</p>
                  <p className="text-slate-600">Canal : {order.source.toUpperCase()}</p>
                </div>
              </header>

              {/* Parties & Payment info */}
              <section className="mt-5 grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Client</p>
                  <p className="font-bold text-[#0A2540]">{order.customerName}</p>
                  {order.customerPhone && <p className="text-slate-600">{order.customerPhone}</p>}
                  {order.customerEmail && <p className="text-slate-600">{order.customerEmail}</p>}
                  <p className="text-slate-600">
                    {order.deliveryMethod === 'pickup' ? 'Retrait boutique' : 'Livraison'} : {order.deliveryAddress}
                  </p>
                  {order.billingAddress && (
                    <p className="text-slate-600">Facturation : {order.billingAddress}</p>
                  )}
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Statut &amp; règlement</p>
                  <p className="text-slate-700">
                    Commande : <strong className="text-emerald-700">{ORDER_STATUS_LABELS[order.status]}</strong>
                  </p>
                  <p className="text-slate-700">
                    Paiement : <strong className="text-emerald-700">{PAYMENT_STATUS_LABELS[order.paymentStatus]}</strong>
                  </p>
                  {methodDisplay && (
                    <p className="text-slate-700">
                      Moyen : <strong>{methodDisplay}</strong>
                    </p>
                  )}
                  {payment?.reference && (
                    <p className="text-slate-700">
                      Référence : <span className="font-mono font-semibold">{payment.reference}</span>
                    </p>
                  )}
                </div>
              </section>

              {/* Items table */}
              <section className="mt-6">
                <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Détail des articles
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[#0A2540]">
                      <tr>
                        <th className="px-3 py-2 font-bold">Article</th>
                        <th className="px-3 py-2 font-bold text-center">Qté</th>
                        <th className="px-3 py-2 font-bold text-right">P.U.</th>
                        <th className="px-3 py-2 font-bold text-right">Sous-total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {order.items.map((item) => (
                        <tr key={`${item.variantId}-${item.sku}`}>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-[#0A2540]">{item.productName}</p>
                            <p className="text-[11px] text-slate-500">
                              {item.variantName}
                              {item.sku ? ` · ${item.sku}` : ''}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-center tabular-nums">{item.quantity}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{formatAriary(item.unitPrice)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                            {formatAriary(item.subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Store allocations */}
              {order.storeAllocations.length > 0 && (
                <section className="mt-5">
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Boutique(s) vendeuse(s)
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {order.storeAllocations.map((alloc) => (
                      <div
                        key={alloc.storeId}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#0A2540]">{alloc.storeName}</p>
                          <p className="text-[10px] text-slate-500">{alloc.itemsCount} article(s)</p>
                        </div>
                        <span className="font-bold tabular-nums">{formatAriary(alloc.subtotal)}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Totals */}
              <section className="mt-6 flex justify-end">
                <div className="w-full max-w-xs space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Sous-total</span>
                    <span className="tabular-nums">{formatAriary(subtotal)}</span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Remise{order.promoCode ? ` (${order.promoCode})` : ''}</span>
                      <span className="tabular-nums">-{formatAriary(discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Livraison</span>
                    <span className="tabular-nums">{formatAriary(shippingFee)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-extrabold text-[#0A2540]">
                    <span>TOTAL TTC</span>
                    <span className="tabular-nums text-[#2563EB]">{formatAriary(order.totalAmount)}</span>
                  </div>
                  {order.paymentStatus === 'partial' && (
                    <>
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span>Acompte accepté</span>
                        <span className="tabular-nums">{formatAriary(paidAmount)}</span>
                      </div>
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span>Reste dû à la livraison</span>
                        <span className="tabular-nums">{formatAriary(remainingDue)}</span>
                      </div>
                    </>
                  )}
                </div>
              </section>

              <footer className="mt-6 border-t border-slate-200 pt-4 text-center text-[10px] text-slate-500">
                Facture émise après acceptation de la commande et validation du paiement sur TechBoutique Madagascar.
                Merci pour votre achat.
              </footer>
            </article>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
