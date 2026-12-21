import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Printer,
  RefreshCw,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { canPrintOrderInvoice, formatAriary } from '../../../shared/rules.ts';
import type { Order, PaymentRequest, Store } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';
import { PrintableInvoiceModal } from './PrintableInvoiceModal.tsx';

interface MobileMoneyReviewsPanelProps {
  stores?: Store[];
  orders?: Order[];
  compact?: boolean;
  onPaymentChanged?: () => Promise<void> | void;
  onNotify?: (msg: { type: 'ok' | 'err'; text: string }) => void;
}

const OPERATOR_LABELS: Record<PaymentRequest['method'], string> = {
  MVOLA: 'MVola',
  ORANGE_MONEY: 'Orange Money',
  AIRTEL_MONEY: 'Airtel Money',
  CARD: 'Carte',
};

const OPERATOR_BADGE_CLASSES: Record<PaymentRequest['method'], string> = {
  MVOLA: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]',
  ORANGE_MONEY: 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]',
  AIRTEL_MONEY: 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]',
  CARD: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
};

function namesMatch(a?: string, b?: string): boolean {
  if (!a || !b) return true;
  return a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ');
}

export const MobileMoneyReviewsPanel: React.FC<MobileMoneyReviewsPanelProps> = ({
  stores = [],
  orders = [],
  compact = false,
  onPaymentChanged,
  onNotify,
}) => {
  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [confirmedOrdersById, setConfirmedOrdersById] = useState<Record<string, Order>>({});
  const [invoiceTarget, setInvoiceTarget] = useState<{ order: Order; payment: PaymentRequest } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [showProcessed, setShowProcessed] = useState(false);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ payments: PaymentRequest[] }>('/payments');
      setPayments(res.payments ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les vérifications Mobile Money.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const pending = payments.filter((p) => p.status !== 'CONFIRMED' && p.status !== 'REJECTED');
  const processed = payments.filter((p) => p.status === 'CONFIRMED' || p.status === 'REJECTED');
  const visible = showProcessed ? payments : pending;

  async function handleConfirm(payment: PaymentRequest) {
    setBusyId(payment.id);
    setError(null);
    try {
      const res = await apiRequest<{ payment: PaymentRequest; order?: Order }>(
        `/payments/${encodeURIComponent(payment.id)}/confirm`,
        { method: 'POST' },
      );
      if (res.order) {
        setConfirmedOrdersById((prev) => ({ ...prev, [res.order!.id]: res.order! }));
      }
      await loadPayments();
      await onPaymentChanged?.();
      onNotify?.({
        type: 'ok',
        text: `Paiement ${OPERATOR_LABELS[payment.method]} (${payment.reference}) confirmé${payment.orderNumber ? ` pour ${payment.orderNumber}` : ''}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Confirmation impossible.';
      setError(msg);
      onNotify?.({ type: 'err', text: msg });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectSubmit(payment: PaymentRequest) {
    const clean = rejectReason.trim();
    if (!clean) {
      setError('Indiquez un motif pour refuser la preuve de paiement.');
      return;
    }
    setBusyId(payment.id);
    setError(null);
    try {
      await apiRequest(`/payments/${encodeURIComponent(payment.id)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: clean }),
      });
      setRejectingId(null);
      setRejectReason('');
      await loadPayments();
      await onPaymentChanged?.();
      onNotify?.({
        type: 'ok',
        text: `Déclaration ${payment.reference} refusée.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Refus impossible.';
      setError(msg);
      onNotify?.({ type: 'err', text: msg });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      data-testid="mobile-money-reviews-panel"
      className={
        compact
          ? 'tb-dash-card p-4 space-y-3'
          : 'tb-dash-card overflow-hidden'
      }
    >
      <div
        className={
          compact
            ? 'flex flex-wrap items-center justify-between gap-2'
            : 'flex flex-wrap items-center justify-between gap-3 border-b border-[#E9D7FF] bg-[#FAF5FF] px-4 py-3'
        }
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0A2540] text-[#FACC15]">
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-[#0A2540] dark:text-slate-100">
              Vérifications Mobile Money
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Contrôlez le bénéficiaire, le nom de l’envoyeur, la puce SIM et la référence SMS avant validation.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
            {pending.length} en attente
          </span>
          {processed.length > 0 && (
            <button
              type="button"
              onClick={() => setShowProcessed((v) => !v)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {showProcessed ? 'En attente seules' : `Tout voir (${payments.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadPayments()}
            disabled={loading}
            aria-label="Actualiser les paiements Mobile Money"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0A2540] hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            MAJ
          </button>
        </div>
      </div>

      <div className={compact ? 'space-y-2.5' : 'p-4 space-y-3'}>
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {loading && payments.length === 0 ? (
          <div className="h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-4 text-center text-xs text-slate-500 dark:border-slate-700">
            Aucune preuve Mobile Money en attente de confirmation.
          </p>
        ) : (
          visible.map((p) => {
            const storeName = stores.find((s) => s.id === p.storeId)?.name ?? p.storeId;
            const isPending = p.status !== 'CONFIRMED' && p.status !== 'REJECTED';
            const simMismatch = !namesMatch(p.payerName, p.simRegisteredName);

            return (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-bold ${OPERATOR_BADGE_CLASSES[p.method]}`}
                    >
                      {OPERATOR_LABELS[p.method]}
                    </span>
                    {p.orderNumber && (
                      <span className="font-mono font-bold text-[#0A2540] dark:text-slate-100">
                        {p.orderNumber}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">{storeName}</span>
                    {simMismatch && isPending && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                        <AlertTriangle className="h-3 w-3" />
                        Nom différent de la puce
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
                      {formatAriary(p.amount)}
                    </span>
                    {p.status === 'CONFIRMED' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Confirmé
                      </span>
                    ) : p.status === 'REJECTED' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        <XCircle className="h-3 w-3" /> Refusé
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        <Clock className="h-3 w-3" /> À confirmer
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px] sm:grid-cols-2 lg:grid-cols-4 dark:bg-slate-800/70">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Bénéficiaire</p>
                    <p className="font-mono font-semibold text-[#0A2540] dark:text-slate-100">
                      {p.beneficiaryPhone || '—'}
                    </p>
                    {p.beneficiaryName && <p className="text-[10px] text-slate-500">{p.beneficiaryName}</p>}
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Nom envoyeur</p>
                    <p className="font-semibold text-[#0A2540] dark:text-slate-100">{p.payerName || '—'}</p>
                    {p.payerPhone && <p className="font-mono text-[10px] text-slate-500">{p.payerPhone}</p>}
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Nom inscrit puce SIM</p>
                    <p className="font-semibold text-[#0A2540] dark:text-slate-100">
                      {p.simRegisteredName || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Référence d’envoi</p>
                    <p className="font-mono font-bold text-[#2563EB] dark:text-blue-400">{p.reference}</p>
                  </div>
                </div>

                {p.smsProof && (
                  <p className="mt-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    SMS : {p.smsProof}
                  </p>
                )}

                {p.rejectReason && p.status === 'REJECTED' && (
                  <p className="mt-2 text-[11px] font-medium text-red-600">Motif du refus : {p.rejectReason}</p>
                )}

                {isPending && (
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    {rejectingId === p.id ? (
                      <div className="flex w-full flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Motif du refus (ex : référence introuvable, montant différent)..."
                          className="min-w-[200px] flex-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs focus:border-red-500 focus:outline-none dark:border-red-800 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => void handleRejectSubmit(p)}
                          className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          Valider le refus
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingId(null);
                            setRejectReason('');
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Annuler
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => {
                            setRejectingId(p.id);
                            setRejectReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Refuser
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => void handleConfirm(p)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {busyId === p.id ? 'Validation...' : 'Confirmer le paiement'}
                        </button>
                      </>
                    )}
                  </div>
                )}

                {p.status === 'CONFIRMED' && p.orderId && (() => {
                  const linkedOrder =
                    confirmedOrdersById[p.orderId] ?? orders.find((o) => o.id === p.orderId) ?? null;
                  if (!linkedOrder || !canPrintOrderInvoice(linkedOrder)) return null;
                  return (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setInvoiceTarget({ order: linkedOrder, payment: p })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-[#DBEAFE]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Imprimer la facture
                      </button>
                    </div>
                  );
                })()}
              </div>
            );
          })
        )}
      </div>

      {invoiceTarget && (
        <PrintableInvoiceModal
          order={invoiceTarget.order}
          payment={{
            method: invoiceTarget.payment.method === 'CARD' ? 'card' : 'mobile_money',
            reference: invoiceTarget.payment.reference,
            amount: invoiceTarget.payment.amount,
            createdAt: invoiceTarget.payment.confirmedAt ?? invoiceTarget.payment.updatedAt,
          }}
          paymentLabel={OPERATOR_LABELS[invoiceTarget.payment.method]}
          onClose={() => setInvoiceTarget(null)}
        />
      )}
    </section>
  );
};
