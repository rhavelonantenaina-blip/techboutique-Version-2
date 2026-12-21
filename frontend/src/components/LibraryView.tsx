import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Library, Download, RefreshCw, FileText, Video, Music, GraduationCap, Package, X, Play } from 'lucide-react';
import type { DigitalAsset, DigitalEntitlement, Product } from '../../../shared/types.ts';
import { apiRequest, downloadClientFile, fetchClientBlobUrl } from '../lib/api';

interface LibraryItem {
  entitlement: DigitalEntitlement;
  product?: Product;
  assets: Array<Omit<DigitalAsset, 'contentBase64'>>;
}
const TYPE_ICON = { PDF: FileText, VIDEO: Video, AUDIO: Music, FORMATION: GraduationCap, ZIP: Package } as const;

export function LibraryView() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [filter, setFilter] = useState<string>('ALL');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reader, setReader] = useState<{ item: LibraryItem; asset: Omit<DigitalAsset, 'contentBase64'>; url: string } | null>(null);
  const [offline, setOffline] = useState(false);
  const CACHE_KEY = 'tb_library_cache_v1';
  const PROGRESS_QUEUE = 'tb_library_progress_queue_v1';

  const flushProgress = async () => {
    const raw = localStorage.getItem(PROGRESS_QUEUE);
    if (!raw) return;
    const queue = JSON.parse(raw) as Array<{ id: string; contentId: string; position: number; completion: number }>;
    const remaining: typeof queue = [];
    for (const q of queue) {
      try {
        await apiRequest(`/client/library/${q.id}/progress`, { method: 'PUT', body: JSON.stringify({ contentId: q.contentId, positionSeconds: q.position, completionPercent: q.completion }) });
      } catch {
        remaining.push(q);
      }
    }
    localStorage.setItem(PROGRESS_QUEUE, JSON.stringify(remaining));
  };

  const openReader = async (item: LibraryItem, asset: Omit<DigitalAsset, 'contentBase64'>) => {
    try {
      const url = await fetchClientBlobUrl(`/client/library/assets/${asset.id}/download`);
      setReader({ item, asset, url });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ouverture impossible.');
    }
  };

  const saveProgress = async (contentId: string, position: number, completion: number) => {
    if (!reader) return;
    if (!navigator.onLine) {
      const raw = localStorage.getItem(PROGRESS_QUEUE);
      const queue = raw ? JSON.parse(raw) : [];
      queue.push({ id: reader.item.entitlement.id, contentId, position: Math.round(position), completion: Math.round(completion) });
      localStorage.setItem(PROGRESS_QUEUE, JSON.stringify(queue));
      return;
    }
    try {
      await apiRequest(`/client/library/${reader.item.entitlement.id}/progress`, {
        method: 'PUT',
        body: JSON.stringify({ contentId, positionSeconds: Math.round(position), completionPercent: Math.round(completion) }),
      });
    } catch {
      /* progression non bloquante */
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: LibraryItem[] }>('/client/library');
      setItems(res.items);
      localStorage.setItem(CACHE_KEY, JSON.stringify(res.items));
      setOffline(false);
      setError(null);
      void flushProgress();
    } catch (err) {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        setItems(JSON.parse(cached));
        setOffline(true);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur de chargement.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const onOnline = () => void load();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [load]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return items;
    return items.filter((it) => it.assets.some((a) => a.type === filter));
  }, [items, filter]);

  async function download(assetId: string, name: string) {
    try {
      await downloadClientFile(`/client/library/assets/${assetId}/download`, name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Téléchargement impossible.');
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Library className="h-5 w-5 text-[#2563EB]" />
          <h1 className="font-display text-xl font-bold text-[#0A2540] dark:text-white">Ma bibliothèque numérique</h1>
        </div>
        <button type="button" onClick={() => void load()} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 dark:border-slate-700" aria-label="Actualiser"><RefreshCw className="h-4 w-4" /></button>
      </div>

      <div className="mb-4 flex gap-1.5 overflow-x-auto">
        {['ALL', 'PDF', 'VIDEO', 'AUDIO', 'FORMATION'].map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold ${filter === f ? 'bg-[#0A2540] text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
            {f === 'ALL' ? 'Tous' : f}
          </button>
        ))}
      </div>

      {offline && (
        <div className="mb-3 flex items-center justify-between rounded-xl bg-amber-50 px-4 py-2 text-xs font-medium text-amber-700">
          <span>Hors ligne — contenu en cache, progression mise en file.</span>
          <button type="button" onClick={() => void load()} className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold">Synchroniser</button>
        </div>
      )}
      {error && <div className="mb-3 rounded-xl bg-red-50 px-4 py-2 text-xs font-medium text-red-700">{error}</div>}
      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-900">
          Aucun contenu acheté pour le moment.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((it) => {
            const asset = it.assets[0];
            const Icon = asset ? TYPE_ICON[asset.type] ?? FileText : Package;
            return (
              <div key={it.entitlement.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <Icon className="h-5 w-5 text-[#2563EB]" />
                  <p className="text-sm font-semibold text-[#0A2540] dark:text-slate-100">{it.product?.name ?? asset?.title ?? 'Contenu'}</p>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{asset ? `${asset.type} · ${(asset.size / 1024 / 1024).toFixed(1)} Mo` : 'Contenu numérique'}</p>
                <div className="mt-3 flex gap-2">
                  {asset && (
                    <>
                      <button type="button" onClick={() => void openReader(it, asset)} className="inline-flex items-center gap-1 rounded-lg bg-[#0A2540] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#2563EB]">
                        <Play className="h-3.5 w-3.5" />Lire
                      </button>
                      <button type="button" onClick={() => void download(asset.id, asset.fileName)} className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]">
                        <Download className="h-3.5 w-3.5" />Télécharger
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[10px] text-slate-400">Accès débloqué uniquement après paiement confirmé. Chaque contenu reste lié à sa boutique.</p>

      {reader && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => { setReader(null); }}>
          <div className="w-full max-w-3xl rounded-2xl bg-white p-4 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">{reader.asset.title}</h3>
              <button type="button" onClick={() => setReader(null)} className="text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
            </div>
            {reader.asset.type === 'PDF' && reader.url && (
              <iframe title={reader.asset.title} src={reader.url} className="h-[70vh] w-full rounded-lg border border-slate-200" />
            )}
            {reader.asset.type === 'VIDEO' && reader.url && (
              <video controls className="w-full rounded-lg" src={reader.url} onEnded={() => void saveProgress(reader.asset.id, 0, 100)} />
            )}
            {reader.asset.type === 'AUDIO' && reader.url && (
              <audio controls className="w-full" src={reader.url} onEnded={() => void saveProgress(reader.asset.id, 0, 100)} />
            )}
            {(reader.asset.type === 'FORMATION' || reader.asset.type === 'ZIP') && (
              <div className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-800">
                <p>Contenu : {reader.asset.fileName}</p>
                <button type="button" onClick={() => void saveProgress(reader.asset.id, 0, 100)} className="mt-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white">Marquer terminé</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}