import React, { useMemo, useState } from 'react';
import { Clock, Heart, LayoutGrid, Map as MapIcon, MapPin, Search, ShieldCheck, Star, Store as StoreIcon } from 'lucide-react';
import type { CatalogSnapshot, Product, ProductVariant, PublicClientAccount, Store } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';
import { getStoreTheme, type StoreThemeKind } from '../lib/storeTheme.ts';
import { useStoreTheme } from '../hooks/useStoreTheme.ts';
import { StoreLocatorView } from './StoreLocatorView.tsx';
import { DigiMediaStorefront } from './storefronts/DigiMediaStorefront.tsx';
import { FashionStorefront } from './storefronts/FashionStorefront.tsx';
import { ShoesStorefront } from './storefronts/ShoesStorefront.tsx';
import { TechNovaStorefront } from './storefronts/TechNovaStorefront.tsx';
import { TechStorefront } from './storefronts/TechStorefront.tsx';

interface StoresDirectoryViewProps {
  snapshot: CatalogSnapshot;
  selectedStoreSlug?: string;
  favoriteStoreIds: string[];
  clientAccount: PublicClientAccount | null;
  onToggleFavoriteStore: (storeId: string) => void;
  onNavigate: (url: string) => void;
  onAddToCart: (product: Product, variant: ProductVariant, store: Store, qty: number) => void;
}

const UNIVERSE_FILTERS: { id: '' | StoreThemeKind; label: string; dotClass: string }[] = [
  { id: '', label: 'Tous les univers', dotClass: 'bg-[#0A2540]' },
  { id: 'tech', label: 'Tech & Numérique', dotClass: 'bg-[#2563EB]' },
  { id: 'fashion', label: 'Mode, Pantalons & Casquettes', dotClass: 'bg-[#6D28D9]' },
  { id: 'shoes', label: 'Chaussures & Baskets', dotClass: 'bg-[#EA580C]' },
];

export const StoresDirectoryView: React.FC<StoresDirectoryViewProps> = ({
  snapshot,
  selectedStoreSlug,
  favoriteStoreIds,
  clientAccount,
  onToggleFavoriteStore,
  onNavigate,
  onAddToCart,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [universeFilter, setUniverseFilter] = useState<'' | StoreThemeKind>('');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [contactOpen, setContactOpen] = useState(false);
  const [contactName, setContactName] = useState(clientAccount?.name || '');
  const [contactInfo, setContactInfo] = useState(clientAccount?.email || clientAccount?.phone || '');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactNotice, setContactNotice] = useState<string | null>(null);

  const cities = useMemo(
    () => Array.from(new Set(snapshot.stores.map((s) => s.city.split('—')[0].trim()))),
    [snapshot.stores],
  );

  const filteredStores = useMemo(() => {
    return snapshot.stores.filter((s) => {
      if (cityFilter && !s.city.toLowerCase().includes(cityFilter.toLowerCase())) return false;
      if (universeFilter && getStoreTheme(s).kind !== universeFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        if (!`${s.name} ${s.city} ${s.specialty} ${s.description}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [snapshot.stores, searchTerm, cityFilter, universeFilter]);

  const activeStore = selectedStoreSlug
    ? snapshot.stores.find((s) => s.slug === selectedStoreSlug)
    : undefined;

  const storeProducts = useMemo(() => {
    if (!activeStore) return [];
    return snapshot.products.filter((p) => p.storeId === activeStore.id);
  }, [snapshot.products, activeStore]);

  const storePromos = useMemo(
    () => storeProducts.filter((p) => (p.discountPercent ?? 0) > 0),
    [storeProducts],
  );

  const storeCategories = useMemo(() => {
    if (!activeStore) return [];
    const catIds = new Set(storeProducts.map((p) => p.categoryId));
    return snapshot.categories.filter((c) => catIds.has(c.id));
  }, [activeStore, storeProducts, snapshot.categories]);

  async function handleContactStore(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStore) return;
    setContactNotice(null);
    try {
      await apiRequest('/public/support', {
        method: 'POST',
        body: JSON.stringify({
          storeId: activeStore.id,
          category: 'seller_contact',
          customerName: contactName,
          customerContact: contactInfo,
          subject: contactSubject || `Demande d'information — ${activeStore.name}`,
          message: contactMessage,
        }),
      });
      setContactNotice('Message transmis à la boutique ! Vous pouvez suivre la réponse dans votre Espace Client.');
      setContactMessage('');
      setContactSubject('');
    } catch (err) {
      setContactNotice(err instanceof Error ? err.message : 'Erreur lors de l’envoi.');
    }
  }

  const activeStoreTheme = useStoreTheme({
    store: activeStore ?? null,
    categories: snapshot.categories,
    products: storeProducts,
  });

  if (activeStore) {
    const isFav = favoriteStoreIds.includes(activeStore.id);

    const contactFormSlot = (
      <form onSubmit={handleContactStore} className="tb-card store-themed-border p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#0A2540]">
          Contacter le service client de {activeStore.name}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Votre nom"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            required
            className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Email ou téléphone"
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
            required
            className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Objet (stock, devis, retrait...)"
            value={contactSubject}
            onChange={(e) => setContactSubject(e.target.value)}
            required
            className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
        </div>
        <textarea
          rows={3}
          placeholder="Votre message à l'équipe de la boutique..."
          value={contactMessage}
          onChange={(e) => setContactMessage(e.target.value)}
          required
          className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
        />
        {contactNotice && <p className="text-xs font-semibold text-[#16A34A]">{contactNotice}</p>}
        <button type="submit" className="store-themed-btn rounded-xl px-5 py-2.5 text-xs font-semibold">
          Envoyer au vendeur
        </button>
      </form>
    );

    const commonProps = {
      store: activeStore,
      snapshot,
      storeProducts,
      storePromos,
      storeCategories,
      isFav,
      contactOpen,
      onBackToDirectory: () => onNavigate('/boutiques'),
      onToggleFavoriteStore: () => onToggleFavoriteStore(activeStore.id),
      onToggleContact: () => setContactOpen((v) => !v),
      onOpenProduct: (id: string) => onNavigate(`/produit/${id}`),
      onOpenAdvancedSearch: () => onNavigate(`/recherche?boutique=${activeStore.slug}`),
      onAddToCart,
      contactFormSlot,
    };

    return (
      <div style={activeStoreTheme.cssVars}>
        {activeStore.id === 'store-technova' || activeStore.slug === 'technova-informatique' ? (
          <TechNovaStorefront {...commonProps} />
        ) : activeStore.id === 'store-digimedia' || activeStore.slug === 'digimedia-store' ? (
          <DigiMediaStorefront {...commonProps} />
        ) : activeStoreTheme.kind === 'fashion' ? (
          <FashionStorefront {...commonProps} />
        ) : activeStoreTheme.kind === 'shoes' ? (
          <ShoesStorefront {...commonProps} />
        ) : (
          <TechStorefront {...commonProps} />
        )}
      </div>
    );
  }

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-12">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A2540]">Annuaire des boutiques TechBoutique</h1>
          <p className="mt-1 text-sm text-slate-600">
            Chaque enseigne dispose de sa propre vitrine dédiée à son univers : Tech &amp; Numérique, Mode &amp; Accessoires, ou Chaussures &amp; Baskets.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              placeholder="Rechercher une boutique..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-56 rounded-xl border border-[#E2E8F0] bg-white py-2 pr-3 pl-8 text-xs"
            />
          </div>
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            aria-label="Filtrer par ville"
            className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0A2540]"
          >
            <option value="">Toutes villes</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Store Universe Filter Tabs + List/Map Switcher */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {UNIVERSE_FILTERS.map((uf) => {
            const active = universeFilter === uf.id;
            return (
              <button
                key={uf.label}
                type="button"
                onClick={() => setUniverseFilter(uf.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all ${
                  active
                    ? 'bg-[#0A2540] text-white shadow-sm'
                    : 'border border-[#E2E8F0] bg-white text-[#0A2540] hover:bg-[#F8FAFC]'
                }`}
              >
                <span className={`h-2 w-2 rounded-xs ${active ? 'bg-white' : uf.dotClass}`} />
                {uf.label}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Mode d'affichage des boutiques"
          className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 text-xs font-semibold"
        >
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
              viewMode === 'list' ? 'bg-[#0A2540] text-white shadow-sm' : 'text-slate-600 hover:text-[#0A2540]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Liste
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            aria-pressed={viewMode === 'map'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
              viewMode === 'map' ? 'bg-[#0A2540] text-white shadow-sm' : 'text-slate-600 hover:text-[#0A2540]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            Carte
          </button>
        </div>
      </div>

      {viewMode === 'map' ? (
        <StoreLocatorView
          snapshot={snapshot}
          filteredStores={filteredStores}
          favoriteStoreIds={favoriteStoreIds}
          onToggleFavoriteStore={onToggleFavoriteStore}
          onOpenStore={(slug) => onNavigate(`/boutique/${slug}`)}
        />
      ) : (
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {filteredStores.map((store) => {
          const isFav = favoriteStoreIds.includes(store.id);
          const count = snapshot.products.filter((p) => p.storeId === store.id).length;
          const theme = getStoreTheme(store);

          return (
            <div key={store.id} className="tb-card tb-card-hover flex flex-col overflow-hidden">
              <div className={`h-1.5 w-full ${theme.barClass}`} />
              <div className="relative h-44 bg-[#0A2540]">
                {store.image ? (
                  <img
                    src={store.image}
                    alt={store.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-white/40">
                    <StoreIcon className="h-12 w-12" />
                  </div>
                )}
                {store.verified && (
                  <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-lg bg-[#061A2C]/90 px-2.5 py-1 text-[11px] font-semibold text-[#FACC15]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" />
                    Vérifiée
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onToggleFavoriteStore(store.id)}
                  aria-label="Suivre cette boutique"
                  className="absolute top-3 right-3 rounded-xl bg-white/90 p-2 text-[#0A2540] shadow"
                >
                  <Heart className={`h-4 w-4 ${isFav ? 'fill-[#DC2626] text-[#DC2626]' : ''}`} />
                </button>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <p className={`text-[11px] font-bold uppercase tracking-wider ${theme.tagTextClass}`}>
                  {theme.universeLabel}
                </p>
                <div className="mt-1 flex items-start justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#0A2540]">{store.name}</h2>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#0A2540]">
                    <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                    {(store.rating ?? 4.8).toFixed(1)}
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-600">{store.specialty}</p>
                <p className="mt-2 line-clamp-2 text-xs text-slate-500">{store.description}</p>
                <div className="mt-4 space-y-1.5 text-xs text-slate-500">
                  <p className="flex items-center gap-1.5">
                    <MapPin className={`h-3.5 w-3.5 ${theme.tagTextClass}`} />
                    <span className="truncate">{store.address || store.city}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#16A34A]" />
                    <span className="truncate">
                      Rép. {store.responseRate ?? 97}% · Expédition ~{store.avgDispatchHours ?? 4}h
                    </span>
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#E2E8F0] pt-4">
                  <span className="text-xs font-semibold tabular-nums text-slate-600">
                    {count} produits actifs
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/boutique/${store.slug}`)}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all ${theme.buttonClass}`}
                  >
                    Ouvrir la boutique
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};

