import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Heart,
  Info,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  ShieldCheck,
  Star,
  Store as StoreIcon,
  X,
} from 'lucide-react';
import type {
  CatalogSnapshot,
  Category,
  Product,
  ProductVariant,
  PublicClientAccount,
  Store,
} from '../../../shared/types.ts';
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

const UNIVERSE_FILTERS: { id: '' | StoreThemeKind; label: string }[] = [
  { id: '', label: 'Tous les univers' },
  { id: 'tech', label: 'Tech & Numérique' },
  { id: 'fashion', label: 'Mode & Accessoires' },
  { id: 'shoes', label: 'Chaussures & Baskets' },
];

interface StoreAboutSectionProps {
  store: Store;
  productsCount: number;
  categories: Category[];
  universeLabel: string;
  onContact?: () => void;
  contactOpen?: boolean;
  contactFormSlot?: React.ReactNode;
}

const StoreAboutSection: React.FC<StoreAboutSectionProps> = ({
  store,
  productsCount,
  categories,
  universeLabel,
  onContact,
  contactOpen,
  contactFormSlot,
}) => {
  const description = store.description?.trim();
  const phone = store.phone?.trim();
  const address = store.address?.trim() || store.city;
  const openingHours = store.openingHours?.trim();

  return (
    <section
      id="a-propos"
      aria-labelledby="store-about-heading"
      className="mx-auto w-full max-w-[1360px] px-4 py-12 sm:px-6 lg:px-10"
    >
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Presentation / À propos */}
          <div className="p-6 sm:p-8 lg:col-span-7 lg:border-r lg:border-slate-200 dark:lg:border-slate-800">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{universeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{store.city}</span>
              {store.verified && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    Boutique vérifiée
                  </span>
                </>
              )}
            </div>

            <h2
              id="store-about-heading"
              className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 text-balance dark:text-white"
            >
              À propos de {store.name}
            </h2>

            {store.specialty && (
              <p className="mt-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                {store.specialty}
              </p>
            )}

            <p className="mt-4 max-w-[68ch] whitespace-pre-line text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
              {description || 'Cette boutique n’a pas encore rédigé sa présentation détaillée.'}
            </p>

            {categories.length > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Rayons disponibles
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {categories.map((c) => c.name).join(' · ')}
                </p>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-5 text-sm dark:border-slate-800">
              <div className="tabular-nums">
                <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  {(store.rating ?? 4.8).toFixed(1)}
                </span>
                <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">note moyenne</span>
              </div>
              <div className="tabular-nums">
                <span className="font-bold text-slate-900 dark:text-white">
                  {productsCount}
                </span>
                <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">
                  produit{productsCount > 1 ? 's' : ''} actif{productsCount > 1 ? 's' : ''}
                </span>
              </div>
              <div className="tabular-nums">
                <span className="font-bold text-slate-900 dark:text-white">
                  {store.responseRate ?? 97}%
                </span>
                <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">taux de réponse</span>
              </div>
              <div className="tabular-nums">
                <span className="font-bold text-slate-900 dark:text-white">
                  ~{store.avgDispatchHours ?? 4}h
                </span>
                <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">expédition</span>
              </div>
            </div>
          </div>

          {/* Right: Practical details */}
          <div className="flex flex-col justify-between bg-slate-50/70 p-6 sm:p-8 lg:col-span-5 dark:bg-slate-800/40">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Coordonnées &amp; horaires
              </h3>
              <dl className="mt-5 divide-y divide-slate-200/80 text-sm dark:divide-slate-700/80">
                <div className="flex items-start gap-3 py-3.5 first:pt-0">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Adresse</dt>
                    <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{address}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-3 py-3.5">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Téléphone</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-slate-900 dark:text-slate-100">
                      {phone || 'Non renseigné'}
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-3 py-3.5 last:pb-0">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Horaires d’ouverture
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {openingHours || 'Non renseignés'}
                    </dd>
                  </div>
                </div>
              </dl>
            </div>

            {onContact && (
              <div className="mt-6 border-t border-slate-200/80 pt-5 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={onContact}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  <MessageSquare className="h-4 w-4" />
                  {contactOpen ? 'Masquer le formulaire' : 'Contacter cette boutique'}
                </button>
              </div>
            )}
          </div>
        </div>

        {contactOpen && contactFormSlot && (
          <div className="border-t border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            {contactFormSlot}
          </div>
        )}
      </div>
    </section>
  );
};

interface StoreCardImageProps {
  store: Store;
}

const StoreCardImage: React.FC<StoreCardImageProps> = ({ store }) => {
  const [failed, setFailed] = useState(false);

  if (!store.image || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <StoreIcon className="h-10 w-10" />
        <span className="mt-2 max-w-[80%] truncate text-xs font-medium">{store.name}</span>
      </div>
    );
  }

  return (
    <img
      src={store.image}
      alt={`Vitrine de ${store.name}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
};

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
  const [aboutModalStore, setAboutModalStore] = useState<Store | null>(null);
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

  const modalCategories = useMemo(() => {
    if (!aboutModalStore) return [];
    const catIds = new Set(
      snapshot.products.filter((p) => p.storeId === aboutModalStore.id).map((p) => p.categoryId),
    );
    return snapshot.categories.filter((c) => catIds.has(c.id));
  }, [aboutModalStore, snapshot.products, snapshot.categories]);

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
      <form onSubmit={handleContactStore} className="space-y-4">
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Écrire au service client de {activeStore.name}
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Votre nom"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            required
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <input
            type="text"
            placeholder="Email ou téléphone"
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
            required
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <input
            type="text"
            placeholder="Objet (stock, devis, retrait...)"
            value={contactSubject}
            onChange={(e) => setContactSubject(e.target.value)}
            required
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>
        <textarea
          rows={3}
          placeholder="Votre message à l'équipe de la boutique..."
          value={contactMessage}
          onChange={(e) => setContactMessage(e.target.value)}
          required
          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        {contactNotice && (
          <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{contactNotice}</p>
        )}
        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
        >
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
      onToggleContact: () => {
        setContactOpen((v) => !v);
        setTimeout(() => document.getElementById('a-propos')?.scrollIntoView({ behavior: 'smooth' }), 50);
      },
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

        <StoreAboutSection
          store={activeStore}
          productsCount={storeProducts.length}
          categories={storeCategories}
          universeLabel={getStoreTheme(activeStore).universeLabel}
          onContact={() => setContactOpen((v) => !v)}
          contactOpen={contactOpen}
          contactFormSlot={contactFormSlot}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1360px] px-4 py-10 sm:px-6 lg:px-10">
      {/* Header */}
      <div className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-8 lg:flex-row lg:items-end dark:border-slate-800">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">{snapshot.stores.length}</span> enseignes partenaires
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-slate-900 text-balance dark:text-white">
            Nos boutiques officielles
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            Découvrez chaque enseigne, sa présentation complète, ses coordonnées, ses horaires et son catalogue dédié.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              placeholder="Rechercher une boutique..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-60 rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500"
            />
          </div>
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            aria-label="Filtrer par ville"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">Toutes les villes</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filters & View Mode */}
      <div className="mt-6 mb-8 flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filtrer par univers"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80"
        >
          {UNIVERSE_FILTERS.map((uf) => {
            const active = universeFilter === uf.id;
            return (
              <button
                key={uf.label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setUniverseFilter(uf.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {uf.label}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Mode d'affichage des boutiques"
          className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800/80"
        >
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 whitespace-nowrap transition-colors ${
              viewMode === 'list'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Grille
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            aria-pressed={viewMode === 'map'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 whitespace-nowrap transition-colors ${
              viewMode === 'map'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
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
      ) : filteredStores.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
          <StoreIcon className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
            Aucune boutique trouvée
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Modifiez votre recherche ou réinitialisez les filtres pour afficher toutes les enseignes.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setCityFilter('');
              setUniverseFilter('');
            }}
            className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-slate-800 dark:bg-blue-600"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
          {filteredStores.map((store) => {
            const isFav = favoriteStoreIds.includes(store.id);
            const count = snapshot.products.filter((p) => p.storeId === store.id).length;
            const theme = getStoreTheme(store);

            return (
              <article
                key={store.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                {/* Media */}
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <StoreCardImage store={store} />
                  <button
                    type="button"
                    onClick={() => onToggleFavoriteStore(store.id)}
                    aria-label={isFav ? `Ne plus suivre ${store.name}` : `Suivre ${store.name}`}
                    className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-xl bg-white/95 text-slate-800 shadow-sm transition-colors hover:bg-white"
                  >
                    <Heart className={`h-4 w-4 ${isFav ? 'fill-red-600 text-red-600' : ''}`} />
                  </button>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-6">
                  {/* Quiet unboxed metadata line */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className={`font-medium ${theme.tagTextClass}`}>{theme.universeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{store.city}</span>
                    {store.verified && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          Vérifiée
                        </span>
                      </>
                    )}
                  </div>

                  {/* Title & rating */}
                  <div className="mt-2 flex items-start justify-between gap-3">
                    <h2 className="font-display text-xl font-bold leading-snug text-slate-900 dark:text-white">
                      {store.name}
                    </h2>
                    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {(store.rating ?? 4.8).toFixed(1)}
                    </span>
                  </div>

                  {store.specialty && (
                    <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {store.specialty}
                    </p>
                  )}

                  {/* Clear À propos section */}
                  <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">À propos</p>
                    <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {store.description?.trim() || 'Présentation en cours de rédaction par la boutique.'}
                    </p>
                  </div>

                  {/* Practical info */}
                  <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-3.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <dd className="min-w-0 truncate">{store.address || store.city}</dd>
                    </div>
                    {store.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <dd className="tabular-nums">{store.phone}</dd>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <dd className="truncate">
                        {store.openingHours?.trim()
                          ? store.openingHours
                          : `Expédition ~${store.avgDispatchHours ?? 4}h`}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">Rép. {store.responseRate ?? 97}%</span>
                      </dd>
                    </div>
                  </dl>

                  {/* Footer actions */}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-5">
                    <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                      {count} produit{count > 1 ? 's' : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAboutModalStore(store)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Info className="h-3.5 w-3.5" />
                        À propos
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/boutique/${store.slug}`)}
                        className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${theme.buttonClass}`}
                      >
                        Visiter
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full À propos modal */}
      {aboutModalStore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="about-modal-title"
          onClick={() => setAboutModalStore(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {getStoreTheme(aboutModalStore).universeLabel} · {aboutModalStore.city}
                  {aboutModalStore.verified ? ' · Boutique vérifiée' : ''}
                </p>
                <h2
                  id="about-modal-title"
                  className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white"
                >
                  {aboutModalStore.name}
                </h2>
                {aboutModalStore.specialty && (
                  <p className="mt-0.5 text-sm font-medium text-slate-600 dark:text-slate-300">
                    {aboutModalStore.specialty}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAboutModalStore(null)}
                aria-label="Fermer la fenêtre"
                className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6 px-6 py-6">
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  À propos de la boutique
                </h3>
                <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">
                  {aboutModalStore.description?.trim() ||
                    'Cette boutique n’a pas encore rédigé sa présentation détaillée.'}
                </p>
              </div>

              {modalCategories.length > 0 && (
                <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Rayons proposés
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
                    {modalCategories.map((c) => c.name).join(' · ')}
                  </p>
                </div>
              )}

              <dl className="divide-y divide-slate-100 border-t border-slate-100 text-sm dark:divide-slate-800 dark:border-slate-800">
                <div className="flex items-start justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400">Adresse</dt>
                  <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                    {aboutModalStore.address || aboutModalStore.city}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400">Téléphone</dt>
                  <dd className="text-right font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {aboutModalStore.phone || 'Non renseigné'}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400">Horaires</dt>
                  <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                    {aboutModalStore.openingHours || 'Non renseignés'}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400">Note &amp; service</dt>
                  <dd className="text-right font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {(aboutModalStore.rating ?? 4.8).toFixed(1)}/5 · Rép.{' '}
                    {aboutModalStore.responseRate ?? 97}% · Expédition ~
                    {aboutModalStore.avgDispatchHours ?? 4}h
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-800/50">
              <button
                type="button"
                onClick={() => setAboutModalStore(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={() => {
                  const slug = aboutModalStore.slug;
                  setAboutModalStore(null);
                  onNavigate(`/boutique/${slug}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                Ouvrir la boutique
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
