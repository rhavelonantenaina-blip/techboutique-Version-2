import React, { useCallback, useEffect, useState } from 'react';
import { FileText, RefreshCw, CreditCard, Receipt, Gift, Send, X, Building2 } from 'lucide-react';
import type { PublicStaffUser, SaaSInvoice, SaaSPayment, CreditNote, Promotion, OutboxEvent } from '../../../shared/types.ts';
import { convertCurrency } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';
import { ErrorState, EmptyState } from './ui/States.tsx';

interface FacturationViewProps {
  staffUser: PublicStaffUser;
}

type Tab = 'factures' | 'paiements' | 'avoirs' | 'promotions' | 'outbox' | 'consolide';

const STATUS_STYLES: Record<string, string> = {
  EMISE: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-200',
  PARTIELLEMENT_PAYEE: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  PAYEE: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
  EN_RETARD: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-200',
  ANNULEE_PAR_AVOIR: 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400',
};

export function FacturationView({ staffUser }: FacturationViewProps) {
  const isSuper = staffUser.role === 'SUPERADMIN';
  const fmt = (n: number) => `${convertCurrency(n, 'MGA', currency).toLocaleString('fr-FR')} ${currency}`;
  const [tab, setTab] = useState<Tab>('factures');
  const [invoices, setInvoices] = useState<SaaSInvoice[]>([]);
  const [payments, setPayments] = useState<SaaSPayment[]>([]);
  const [credits, setCredits] = useState<CreditNote[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [outbox, setOutbox] = useState<OutboxEvent[]>([]);
  const [currency, setCurrency] = useState('MGA');
  const [expId, setExpId] = useState('');
  const [consolidated, setConsolidated] = useState<{ boutiques: string[]; invoices: SaaSInvoice[]; total: number } | null>(null);
  const [selected, setSelected] = useState<SaaSInvoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [inv, pay, cr, pr, ob] = await Promise.all([
        apiRequest<{ invoices: SaaSInvoice[] }>('/subscriptions/invoices'),
        apiRequest<{ payments: SaaSPayment[] }>('/subscriptions/payments'),
        apiRequest<{ credits: CreditNote[] }>('/subscriptions/credit-notes'),
        isSuper ? apiRequest<{ promotions: Promotion[] }>('/subscriptions/promotions') : Promise.resolve({ promotions: [] as Promotion[] }),
        isSuper ? apiRequest<{ events: OutboxEvent[] }>('/subscriptions/outbox') : Promise.resolve({ events: [] as OutboxEvent[] }),
      ]);
      setInvoices(inv.invoices);
      setPayments(pay.payments);
      setCredits(cr.credits);
      setPromotions(pr.promotions);
      setOutbox(ob.events);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  }, [isSuper]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pay(invoice: SaaSInvoice) {
    try {
      const res = await apiRequest<{ invoice: SaaSInvoice }>(`/subscriptions/invoices/${invoice.id}/pay`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `pay-${invoice.id}-${Date.now()}` },
        body: JSON.stringify({ amount: invoice.total }),
      });
      setSelected(res.invoice);
      setNotice('Paiement confirmé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paiement impossible.');
    }
  }

  function printInvoice(i: SaaSInvoice) {
    const win = window.open('', '_blank', 'width=800,height=600');
    if (!win) return;
    const linesHtml = i.lines.map((l) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb">${l.label}</td><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;text-align:right">${fmt(l.amount)}</td></tr>`).join('');
    win.document.write(`
      <html><head><meta charset="utf-8"><title>Facture ${i.number}</title>
      <style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:13px;color:#0f172a;padding:24px} h1{font-size:18px;margin:0 0 4px} .meta{margin-bottom:16px} table{width:100%;border-collapse:collapse} th{text-align:left;padding:6px 8px;color:#64748b;font-size:11px} .total{font-weight:bold;margin-top:16px;text-align:right} .muted{color:#64748b;font-size:11px}</style>
      </head><body>
      <h1>Facture ${i.number}</h1>
      <div class="meta"><div><strong>Boutique :</strong> ${i.storeName}</div>${i.customerName ? `<div><strong>Client :</strong> ${i.customerName}</div>` : ''}<div><strong>Période :</strong> ${i.period}</div><div><strong>Émise le :</strong> ${new Date(i.issuedAt).toLocaleDateString('fr-FR')}</div><div><strong>Statut :</strong> ${i.status}</div></div>
      <table><thead><tr><th>Libellé</th><th style="text-align:right">Montant</th></tr></thead><tbody>${linesHtml}</tbody></table>
      <div class="total">Total : ${fmt(i.total)}</div>
      <p class="muted" style="margin-top:24px">TechBoutique — Facture générée automatiquement.</p>
      <script>window.print();setTimeout(()=>window.close(),500);</script>
      </body></html>
    `);
    win.document.close();
  }

  async function credit(invoice: SaaSInvoice) {
    const reason = window.prompt('Motif de l’avoir ?');
    if (!reason) return;
    try {
      await apiRequest(`/subscriptions/invoices/${invoice.id}/credit`, { method: 'POST', body: JSON.stringify({ amount: invoice.total, reason }) });
      setNotice('Avoir émis.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Avoir impossible.');
    }
  }

  async function addPromo() {
    const code = window.prompt('Code promotion ?');
    if (!code) return;
    const percent = Number(window.prompt('Pourcentage de réduction ?', '10') ?? 0);
    try {
      await apiRequest('/subscriptions/promotions', { method: 'POST', body: JSON.stringify({ code, percent }) });
      setNotice('Promotion enregistrée.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promotion impossible.');
    }
  }

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'factures', label: 'Factures', icon: FileText },
    { id: 'paiements', label: 'Paiements', icon: CreditCard },
    { id: 'avoirs', label: 'Avoirs', icon: Receipt },
    ...(isSuper ? ([{ id: 'promotions', label: 'Promotions', icon: Gift }, { id: 'outbox', label: 'Outbox', icon: Send }, { id: 'consolide', label: 'Consolidé', icon: Building2 }] as { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[]) : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Receipt className="h-5 w-5 text-[#2563EB]" />
          <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-white">Facturation SaaS</h2>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800">M03</span>
        </div>
        <div className="flex items-center gap-2">
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
            <option value="MGA">MGA (Ar)</option>
            <option value="EUR">EUR</option>
            <option value="USD">USD</option>
          </select>
          <button type="button" onClick={() => void load()} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" aria-label="Actualiser"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold ${tab === t.id ? 'bg-[#0A2540] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'}`}>
              <Icon className="h-3.5 w-3.5" />{t.label}
            </button>
          );
        })}
      </div>

      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {notice && <div className="rounded-xl bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-700">{notice}</div>}

      {tab === 'factures' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800"><tr><th className="px-3 py-2 font-semibold text-slate-500">Facture</th><th className="px-3 py-2 font-semibold text-slate-500">Période</th><th className="px-3 py-2 font-semibold text-slate-500">Total</th><th className="px-3 py-2 font-semibold text-slate-500">Statut</th><th /></tr></thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2 font-semibold text-[#0A2540] dark:text-slate-100">{i.number}</td>
                    <td className="px-3 py-2 text-slate-500">{i.period}</td>
                    <td className="px-3 py-2 text-[#2563EB]">{fmt(i.total)}</td>
                    <td className="px-3 py-2"><span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[i.status]}`}>{i.status}</span></td>
                    <td className="px-3 py-2 text-right"><button type="button" onClick={() => setSelected(i)} className="text-[11px] font-semibold text-[#2563EB] hover:underline">Détail</button>{' '}<button type="button" onClick={() => printInvoice(i)} className="text-[11px] font-semibold text-slate-600 hover:underline dark:text-slate-300">Imprimer</button></td>
                  </tr>
                ))}
                {invoices.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">Aucune facture.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            {!selected ? <p className="text-xs text-slate-400">Sélectionnez une facture.</p> : (
              <div className="space-y-2">
                <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">{selected.number}</h3>
                <p className="text-[10px] text-slate-400">{selected.storeName} · {selected.period}</p>
                {selected.lines.map((l, idx) => <div key={idx} className="flex justify-between text-[11px]"><span className="text-slate-500">{l.label}</span><span>{fmt(l.amount)}</span></div>)}
                <div className="flex justify-between border-t border-slate-100 pt-1 text-[11px] font-semibold dark:border-slate-800"><span>Total</span><span className="text-[#2563EB]">{fmt(selected.total)}</span></div>
                <div className="flex gap-2 pt-2">
                  <button type="button" onClick={() => printInvoice(selected)} className="flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">Imprimer</button>
                  <button type="button" onClick={() => void pay(selected)} disabled={selected.status === 'PAYEE'} className="flex-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40">Payer</button>
                  {isSuper && <button type="button" onClick={() => void credit(selected)} className="flex-1 rounded-lg bg-amber-500 px-2 py-1.5 text-[11px] font-semibold text-white">Avoir</button>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'paiements' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800"><tr><th className="px-3 py-2 font-semibold text-slate-500">Référence</th><th className="px-3 py-2 font-semibold text-slate-500">Montant</th><th className="px-3 py-2 font-semibold text-slate-500">Méthode</th><th className="px-3 py-2 font-semibold text-slate-500">Statut</th></tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-2 font-mono text-[10px]">{p.reference}</td><td className="px-3 py-2 text-[#2563EB]">{fmt(p.amount)}</td><td className="px-3 py-2 text-slate-500">{p.method}</td><td className="px-3 py-2"><span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">{p.status}</span></td></tr>
              ))}
              {payments.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">Aucun paiement.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'avoirs' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800"><tr><th className="px-3 py-2 font-semibold text-slate-500">Facture</th><th className="px-3 py-2 font-semibold text-slate-500">Montant</th><th className="px-3 py-2 font-semibold text-slate-500">Motif</th></tr></thead>
            <tbody>
              {credits.map((c) => (
                <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-2 font-mono text-[10px]">{c.invoiceId}</td><td className="px-3 py-2 text-amber-600">{fmt(c.amount)}</td><td className="px-3 py-2 text-slate-500">{c.reason}</td></tr>
              ))}
              {credits.length === 0 && <tr><td colSpan={3} className="px-3 py-6 text-center text-slate-400">Aucun avoir.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'promotions' && isSuper && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">Promotions</h3>
            <button type="button" onClick={() => void addPromo()} className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white">Nouvelle</button>
          </div>
          {promotions.length === 0 ? <p className="text-xs text-slate-400">Aucune promotion.</p> : promotions.map((p) => (
            <div key={p.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-xs last:border-0 dark:border-slate-800"><span className="font-mono">{p.code}</span><span className="text-[#2563EB]">-{p.percent}%</span><span className={p.active ? 'text-emerald-600' : 'text-slate-400'}>{p.active ? 'Active' : 'Inactive'}</span></div>
          ))}
        </div>
      )}

      {tab === 'outbox' && isSuper && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 font-display text-sm font-bold text-[#0A2540] dark:text-white">Outbox (événements)</h3>
          {outbox.length === 0 ? <p className="text-xs text-slate-400">Aucun événement.</p> : outbox.map((e) => (
            <div key={e.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-[11px] last:border-0 dark:border-slate-800"><span className="font-mono text-slate-500">{e.topic}</span><span className={e.status === 'SENT' ? 'text-emerald-600' : 'text-amber-600'}>{e.status}</span></div>
          ))}
        </div>
      )}

      {tab === 'consolide' && isSuper && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 font-display text-sm font-bold text-[#0A2540] dark:text-white">Facturation consolidée exploitant</h3>
          <div className="flex gap-2">
            <input value={expId} onChange={(e) => setExpId(e.target.value)} placeholder="Identifiant exploitant" className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await apiRequest<{ boutiques: string[]; invoices: SaaSInvoice[]; total: number }>(`/subscriptions/consolidated/${expId}`);
                  setConsolidated(res);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Consolidation impossible.');
                }
              }}
              className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white"
            >Consolider</button>
          </div>
          {consolidated && (
            <div className="mt-3">
              <p className="text-xs text-slate-500">{consolidated.boutiques.length} boutique(s) · Total {fmt(consolidated.total)}</p>
              {consolidated.invoices.map((i) => (
                <div key={i.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-[11px] last:border-0 dark:border-slate-800">
                  <span>{i.number} · {i.storeName}</span><span className="text-[#2563EB]">{fmt(i.total)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}