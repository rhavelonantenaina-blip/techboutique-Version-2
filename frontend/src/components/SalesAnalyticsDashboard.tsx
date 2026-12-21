import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Coins,
  RefreshCw,
  ShoppingCart,
  Store as StoreIcon,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatAriary } from '../../../shared/rules.ts';
import { apiRequest } from '../lib/api.ts';

export interface SalesAnalyticsPoint {
  dateKey?: string;
  monthKey?: string;
  label: string;
  fullLabel: string;
  revenue: number;
  grossTotal: number;
  ordersCount: number;
  paidCount: number;
}

export interface SalesAnalyticsResponse {
  rangeDays: number;
  rangeMonths: number;
  storeId: string | null;
  summary: {
    totalRevenue: number;
    paidOrdersCount: number;
    totalOrdersCount: number;
    pendingOrdersCount: number;
    cancelledOrdersCount: number;
    avgBasket: number;
    conversionPaidRate: number;
    revenueGrowthPct: number | null;
  };
  daily: SalesAnalyticsPoint[];
  monthly: SalesAnalyticsPoint[];
  byStore: Array<{
    storeId: string;
    storeName: string;
    revenue: number;
    ordersCount: number;
  }>;
  byChannel: Array<{
    channel: 'marketplace' | 'pos' | 'b2b';
    label: string;
    revenue: number;
    ordersCount: number;
  }>;
  availableStores: Array<{ id: string; name: string }>;
}

const CHANNEL_COLORS: Record<string, string> = {
  marketplace: '#2563EB',
  pos: '#6D28D9',
  b2b: '#0284C7',
};

const STORE_BAR_COLORS = ['#2563EB', '#3B82F6', '#4F46E5', '#6D28D9', '#0284C7', '#0EA5E9'];

function formatAxisAriary(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace('.0', '')}M`;
  }
  if (value >= 1000) {
    return `${Math.round(value / 1000)}k`;
  }
  return String(value);
}

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: SalesAnalyticsPoint;
}

function SalesTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  return (
    <div className="rounded-xl border border-[#E4E9F4] bg-white/95 px-3.5 py-2.5 text-xs shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-[#0F1A2E]/95">
      <p className="font-semibold text-[#0B162C] dark:text-white">{datum.fullLabel}</p>
      <div className="mt-1.5 space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">CA payé</span>
          <span className="font-bold text-[#2563EB] dark:text-blue-400">{formatAriary(datum.revenue)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Volume brut</span>
          <span className="font-semibold text-[#6D28D9] dark:text-violet-400">{formatAriary(datum.grossTotal)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Commandes</span>
          <span className="font-semibold text-[#0B162C] dark:text-slate-200">
            {datum.paidCount} payée(s) · {datum.ordersCount} total
          </span>
        </div>
      </div>
    </div>
  );
}

function EmptyChartNotice({ message }: { message: string }) {
  return (
    <div className="flex h-[240px] flex-col items-center justify-center text-center px-4">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-[42%_58%_52%_48%/48%_42%_58%_52%] bg-[#EEF1FC] dark:bg-indigo-950/60"
        />
        <BarChart3 className="relative h-7 w-7 text-[#6366F1] dark:text-indigo-400" strokeWidth={1.7} />
      </div>
      <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-400">{message}</p>
      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
        Les courbes se mettront à jour dès l&apos;enregistrement de commandes.
      </p>
    </div>
  );
}

interface SalesAnalyticsDashboardProps {
  compact?: boolean;
  onOpenFullView?: () => void;
}

export function SalesAnalyticsDashboard({
  compact = false,
  onOpenFullView,
}: SalesAnalyticsDashboardProps) {
  const [granularity, setGranularity] = useState<'daily' | 'monthly'>('daily');
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30 | 90>(30);
  const [rangeMonths, setRangeMonths] = useState<6 | 12>(12);
  const [storeId, setStoreId] = useState<string>('');
  const [data, setData] = useState<SalesAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        days: String(rangeDays),
        months: String(rangeMonths),
      });
      if (storeId) params.set('storeId', storeId);
      const res = await apiRequest<SalesAnalyticsResponse>(`/reports/sales-analytics?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les analytiques.');
    } finally {
      setLoading(false);
    }
  }, [rangeDays, rangeMonths, storeId]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const dailyHasData = useMemo(
    () => Boolean(data?.daily.some((p) => p.ordersCount > 0 || p.revenue > 0)),
    [data],
  );
  const monthlyHasData = useMemo(
    () => Boolean(data?.monthly.some((p) => p.ordersCount > 0 || p.revenue > 0)),
    [data],
  );
  const channelData = useMemo(
    () => (data?.byChannel ?? []).filter((c) => c.ordersCount > 0 || c.revenue > 0),
    [data],
  );
  const storeData = useMemo(
    () => (data?.byStore ?? []).map((s) => ({
      ...s,
      shortName: s.storeName.length > 18 ? `${s.storeName.slice(0, 17)}…` : s.storeName,
    })),
    [data],
  );

  // Compact mode embedded inside BackOfficeDashboard
  if (compact) {
    const activePoints = granularity === 'daily' ? (data?.daily ?? []) : (data?.monthly ?? []);
    const hasPoints = granularity === 'daily' ? dailyHasData : monthlyHasData;

    return (
      <section className="rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <TrendingUp className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
            <div className="min-w-0">
              <h3 className="truncate font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                Évolution des ventes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {granularity === 'daily' ? `${rangeDays} derniers jours` : `${rangeMonths} derniers mois`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg bg-[#F1F5FB] p-0.5 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setGranularity('daily')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  granularity === 'daily'
                    ? 'bg-white text-[#0B162C] shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Journalière
              </button>
              <button
                type="button"
                onClick={() => setGranularity('monthly')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  granularity === 'monthly'
                    ? 'bg-white text-[#0B162C] shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Mensuelle
              </button>
            </div>
            {onOpenFullView && (
              <button
                type="button"
                onClick={onOpenFullView}
                className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400 px-1"
              >
                Analytique complète
              </button>
            )}
          </div>
        </div>

        <div className="mt-4">
          {loading ? (
            <div className="h-[240px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
          ) : error ? (
            <div className="flex h-[240px] flex-col items-center justify-center text-center text-xs text-red-600 dark:text-red-400 gap-2">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadAnalytics()}
                className="rounded-lg border border-red-200 px-3 py-1.5 font-semibold hover:bg-red-50 dark:border-red-900"
              >
                Réessayer
              </button>
            </div>
          ) : !hasPoints ? (
            <EmptyChartNotice
              message={
                granularity === 'daily'
                  ? 'Aucune vente journalière à afficher'
                  : 'Aucune vente mensuelle à afficher'
              }
            />
          ) : granularity === 'daily' ? (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activePoints} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tbDailyRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={22}
                  />
                  <YAxis
                    tickFormatter={formatAxisAriary}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <Tooltip content={<SalesTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#2563EB"
                    strokeWidth={2.2}
                    fill="url(#tbDailyRevGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={activePoints} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tickFormatter={formatAxisAriary}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={30}
                  />
                  <Tooltip content={<SalesTooltip />} />
                  <Bar
                    yAxisId="left"
                    dataKey="revenue"
                    fill="#2563EB"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="ordersCount"
                    stroke="#6D28D9"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#6D28D9' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>
    );
  }

  // Full Analytics Module View
  const summary = data?.summary;
  const growth = summary?.revenueGrowthPct ?? null;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <section className="rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-400">
              <BarChart3 className="h-6 w-6" strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
                Analytique des ventes
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Suivi journalier et mensuel du chiffre d&apos;affaires, des commandes et des canaux.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(data?.availableStores.length ?? 0) > 1 && (
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                aria-label="Filtrer par boutique"
                className="rounded-xl border border-[#E4E9F4] bg-[#F8FAFD] px-3 py-2 text-xs font-medium text-[#0B162C] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">Toutes les boutiques</option>
                {data?.availableStores.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => void loadAnalytics()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E4E9F4] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E4E9F4] bg-white p-4 sm:p-5 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF6FF] text-[#0284C7] dark:bg-sky-950/60 dark:text-sky-400">
              <Coins className="h-5 w-5" strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">Chiffre d&apos;affaires</p>
              <p className="mt-0.5 truncate font-display text-lg sm:text-xl font-bold tabular-nums text-[#0B162C] dark:text-white">
                {loading && !summary ? '…' : formatAriary(summary?.totalRevenue ?? 0)}
              </p>
            </div>
          </div>
          {growth !== null && (
            <p className={`mt-2.5 inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${
              growth >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
            }`}>
              {growth >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
              <span>{growth >= 0 ? '+' : ''}{growth} % vs période préc.</span>
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[#E4E9F4] bg-white p-4 sm:p-5 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
              <ShoppingCart className="h-5 w-5" strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">Commandes payées</p>
              <p className="mt-0.5 truncate font-display text-lg sm:text-xl font-bold tabular-nums text-[#0B162C] dark:text-white">
                {loading && !summary ? '…' : (summary?.paidOrdersCount ?? 0)}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary?.totalOrdersCount ?? 0} total · {summary?.pendingOrdersCount ?? 0} en cours
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4E9F4] bg-white p-4 sm:p-5 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F3EEFF] text-[#6D28D9] dark:bg-violet-950/60 dark:text-violet-400">
              <TrendingUp className="h-5 w-5" strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">Panier moyen</p>
              <p className="mt-0.5 truncate font-display text-lg sm:text-xl font-bold tabular-nums text-[#0B162C] dark:text-white">
                {loading && !summary ? '…' : formatAriary(summary?.avgBasket ?? 0)}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary?.cancelledOrdersCount ?? 0} annulée(s) / remb.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4E9F4] bg-white p-4 sm:p-5 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-400">
              <CheckCircle2 className="h-5 w-5" strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">Taux de paiement</p>
              <p className="mt-0.5 truncate font-display text-lg sm:text-xl font-bold tabular-nums text-[#0B162C] dark:text-white">
                {loading && !summary ? '…' : `${summary?.conversionPaidRate ?? 0} %`}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
            Sur commandes non annulées
          </p>
        </div>
      </div>

      {/* Daily Sales Chart */}
      <section className="rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <Calendar className="h-[18px] w-[18px] shrink-0 text-[#2563EB] dark:text-blue-400" strokeWidth={1.9} />
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                Évolution journalière des ventes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chiffre d&apos;affaires payé et volume brut sur les {rangeDays} derniers jours
              </p>
            </div>
          </div>

          <div className="inline-flex items-center rounded-lg bg-[#F1F5FB] p-0.5 dark:bg-slate-800">
            {([7, 14, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRangeDays(d)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  rangeDays === d
                    ? 'bg-white text-[#0B162C] shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {d} j
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          {loading ? (
            <div className="h-[290px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
          ) : !dailyHasData ? (
            <EmptyChartNotice message={`Aucune vente enregistrée sur les ${rangeDays} derniers jours`} />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#2563EB]" aria-hidden="true" />
                  CA payé
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-[#6D28D9]" aria-hidden="true" />
                  Volume brut (non annulé)
                </span>
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data?.daily ?? []} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="tbFullDailyRevGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.26} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={20}
                    />
                    <YAxis
                      tickFormatter={formatAxisAriary}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={50}
                    />
                    <Tooltip content={<SalesTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="grossTotal"
                      stroke="#6D28D9"
                      strokeWidth={1.8}
                      strokeDasharray="4 4"
                      fill="transparent"
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#2563EB"
                      strokeWidth={2.4}
                      fill="url(#tbFullDailyRevGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Monthly Sales Chart */}
      <section className="rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <BarChart3 className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
                Évolution mensuelle des ventes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Revenus payés et nombre de commandes sur les {rangeMonths} derniers mois
              </p>
            </div>
          </div>

          <div className="inline-flex items-center rounded-lg bg-[#F1F5FB] p-0.5 dark:bg-slate-800">
            {([6, 12] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setRangeMonths(m)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  rangeMonths === m
                    ? 'bg-white text-[#0B162C] shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {m} mois
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          {loading ? (
            <div className="h-[290px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
          ) : !monthlyHasData ? (
            <EmptyChartNotice message={`Aucune vente enregistrée sur les ${rangeMonths} derniers mois`} />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#2563EB]" aria-hidden="true" />
                  CA payé (Ar)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-[#6D28D9]" aria-hidden="true" />
                  Commandes
                </span>
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data?.monthly ?? []} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      tickFormatter={formatAxisAriary}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={50}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                    />
                    <Tooltip content={<SalesTooltip />} />
                    <Bar
                      yAxisId="left"
                      dataKey="revenue"
                      fill="#2563EB"
                      radius={[8, 8, 0, 0]}
                      maxBarSize={42}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="ordersCount"
                      stroke="#6D28D9"
                      strokeWidth={2.2}
                      dot={{ r: 3.5, fill: '#6D28D9' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Bottom Breakdown Row */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2 items-stretch">
        <section className="flex flex-col rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
          <div className="flex items-center gap-2.5">
            <StoreIcon className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
            <h3 className="font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
              Ventes par boutique
            </h3>
          </div>
          <div className="mt-4 flex-1">
            {loading ? (
              <div className="h-[240px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
            ) : storeData.length === 0 ? (
              <EmptyChartNotice message="Aucune vente par boutique à afficher" />
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={storeData}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={formatAxisAriary}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortName"
                      width={120}
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val) => [formatAriary(Number(val ?? 0)), 'CA payé']}
                      contentStyle={{
                        borderRadius: '12px',
                        borderColor: '#E4E9F4',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="revenue" radius={[0, 8, 8, 0]} maxBarSize={26}>
                      {storeData.map((entry, idx) => (
                        <Cell key={entry.storeId} fill={STORE_BAR_COLORS[idx % STORE_BAR_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        <section className="flex flex-col rounded-2xl border border-[#E4E9F4] bg-white p-5 sm:p-6 shadow-[0_4px_18px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#0F1A2E]">
          <div className="flex items-center gap-2.5">
            <Coins className="h-[18px] w-[18px] shrink-0 text-[#4F46E5] dark:text-indigo-400" strokeWidth={1.9} />
            <h3 className="font-display text-[15px] font-bold text-[#0B162C] dark:text-white">
              Répartition par canal
            </h3>
          </div>
          <div className="mt-4 flex-1">
            {loading ? (
              <div className="h-[240px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
            ) : channelData.length === 0 ? (
              <EmptyChartNotice message="Aucune donnée par canal à afficher" />
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-4 h-full">
                <div className="h-[200px] w-full sm:w-1/2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={channelData}
                        dataKey="ordersCount"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={78}
                        paddingAngle={3}
                      >
                        {channelData.map((entry) => (
                          <Cell
                            key={entry.channel}
                            fill={CHANNEL_COLORS[entry.channel] ?? '#2563EB'}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => [`${val} commande(s)`, 'Volume']}
                        contentStyle={{
                          borderRadius: '12px',
                          borderColor: '#E4E9F4',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="w-full sm:w-1/2 space-y-3">
                  {channelData.map((ch) => (
                    <div key={ch.channel} className="flex items-center justify-between gap-3 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm"
                          style={{ backgroundColor: CHANNEL_COLORS[ch.channel] ?? '#2563EB' }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-[#0B162C] dark:text-white">{ch.label}</span>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <p className="font-semibold text-[#0B162C] dark:text-white text-xs">
                          {formatAriary(ch.revenue)}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ch.ordersCount} cmd
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
