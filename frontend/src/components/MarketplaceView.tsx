import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  Headphones,
  Heart,
  History,
  LayoutGrid,
  List,
  MapPin,
  Package,
  PackageCheck,
  Percent,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Store as StoreIcon,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  categorySupportsSizes,
  formatAriary,
  getEffectiveCategoryAttributes,
  searchCatalog,
} from '../../../shared/rules.ts';
import { useRevealOnScroll } from '../lib/useReveal.ts';
import type {
  CatalogSnapshot,
  Category,
  EnrichedProduct,
  Product,
  ProductType,
  ProductVariant,
  SeasonalTag,
  Store,
} from '../../../shared/types.ts';
import { STORE_IMAGES } from '../../../shared/catalog.seed.ts';
import { apiRequest } from '../lib/api.ts';
import { buildSearchUrl } from '../lib/router.ts';
import { getStoreTheme } from '../lib/storeTheme.ts';
import { PriceRangeSlider } from './PriceRangeSlider.tsx';

interface MarketplaceViewProps {
  snapshot: CatalogSnapshot;
  activeView: 'marketplace' | 'catalog' | 'search' | 'favorites';
  promoOnlyInitial?: boolean;
  routeSlug?: string;
  routeStoreSlug?: string;
  routeCategorySlug?: string;
  routeCity?: string;
  routeSeasonalTag?: SeasonalTag;
  routeSort?: string;
  routePage?: number;
  favoriteProductIds: string[];
  compareProductIds?: string[];
  onToggleFavoriteProduct: (productId: string) => void;
  onToggleCompareProduct?: (productId: string) => void;
  onOpenCompare?: () => void;
  onNavigate: (url: string) => void;
  onAddToCart: (product: Product, variant: ProductVariant, store: Store, qty: number) => void;
}

const HISTORY_KEY = 'tb_search_history_v1';

const SEASONAL_LABELS: { id: SeasonalTag; label: string; desc: string }[] = [
  { id: 'rentree', label: 'Rentrée & Campus', desc: 'PC, formations et équipement d’étude' },
  { id: 'fetes', label: 'Idées Fêtes', desc: 'Cadeaux tech, mode et baskets urbaines' },
  { id: 'soldes', label: 'Soldes Tech & Mode', desc: 'Promotions vérifiées multi-boutiques' },
  { id: 'local', label: 'Sélection Locale', desc: 'Ateliers et vendeurs de proximité' },
];

interface HeroSlide {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaUrl: string;
  secondaryLabel: string;
  secondaryUrl: string;
  image: string;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'tech-pro',
    kicker: 'NOUVELLE SAISON · MULTI-BOUTIQUES',
    title: 'Équipement IT, mode urbaine et formations d’élite.',
    subtitle: 'Six enseignes vérifiées à Madagascar. Stock réel, retrait Click & Collect en 2h et livraison rapide.',
    ctaLabel: 'Explorer le catalogue',
    ctaUrl: '/catalogue',
    secondaryLabel: 'Carte des boutiques',
    secondaryUrl: '/boutiques',
    image: STORE_IMAGES.hero,
  },
  {
    id: 'mode-fianar',
    kicker: 'PRÊT-À-PORTER · MODASTYLE FIANARANTSOA',
    title: 'Silhouettes contemporaines, chinos & pièces urbaines.',
    subtitle: 'Sélection textile et maroquinerie locale avec gestion précise des tailles et retours simplifiés.',
    ctaLabel: 'Voir la collection Mode',
    ctaUrl: '/recherche?categorie=vetements-mode',
    secondaryLabel: 'Acheter à Fianarantsoa',
    secondaryUrl: '/acheter-a/fianarantsoa',
    image: STORE_IMAGES.modastyle,
  },
  {
    id: 'hardware-network',
    kicker: 'PRO & ENTREPRISE · TECHNOVA & INFOCONNECT',
    title: 'Stations de travail, Wi-Fi 6E et devis B2B sur mesure.',
    subtitle: 'Matériel garanti constructeur, tarifs dégressifs par lot et conversion directe de devis RFQ.',
    ctaLabel: 'Découvrir le matériel Pro',
    ctaUrl: '/recherche?categorie=informatique-ordinateurs',
    secondaryLabel: 'Portail B2B & Devis',
    secondaryUrl: '/b2b',
    image: STORE_IMAGES.technova,
  },
];

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  snapshot,
  activeView,
  promoOnlyInitial,
  routeSlug,
  routeStoreSlug,
  routeCategorySlug,
  routeCity,
  routeSeasonalTag,
  routeSort,
  routePage,
  favoriteProductIds,
  compareProductIds,
  onToggleFavoriteProduct,
  onToggleCompareProduct,
  onOpenCompare,
  onNavigate,
  onAddToCart,
}) => {
  useRevealOnScroll([activeView, snapshot.products.length, snapshot.categories.length]);
  const [queryInput, setQueryInput] = useState<string>(() =>
    activeView === 'search' && routeSlug ? routeSlug.replace(/-/g, ' ') : '',
  );
  const [debouncedQuery, setDebouncedQuery] = useState<string>(queryInput);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [heroSlide, setHeroSlide] = useState<number>(0);
  const [catalogSpotlightIdx, setCatalogSpotlightIdx] = useState<number>(0);
  const [homeCollectionTab, setHomeCollectionTab] = useState<
    'new' | 'best' | 'promo' | 'recommended' | 'local' | 'seasonal'
  >('new');
  const [selectedHeroStore, setSelectedHeroStore] = useState<string>(routeStoreSlug || '');
  const [homeCity, setHomeCity] = useState<string>('Antananarivo');
  const [homeSeasonal, setHomeSeasonal] = useState<SeasonalTag>('rentree');
  const [categorySlug, setCategorySlug] = useState<string>(routeCategorySlug || '');
  const [storeSlug, setStoreSlug] = useState<string>(routeStoreSlug || '');
  const [city, setCity] = useState<string>(routeCity || '');
  const [fastDeliveryOnly, setFastDeliveryOnly] = useState<boolean>(false);
  const [seasonalTag, setSeasonalTag] = useState<SeasonalTag | ''>(routeSeasonalTag || '');
  const [brand, setBrand] = useState<string>('');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [promoOnly, setPromoOnly] = useState<boolean>(Boolean(promoOnlyInitial));
  const [newOnly, setNewOnly] = useState<boolean>(false);
  const [minRating, setMinRating] = useState<string>('');
  const [color, setColor] = useState<string>('');
  const [size, setSize] = useState<string>('');
  const [storage, setStorage] = useState<string>('');
  const [ram, setRam] = useState<string>('');
  const [productType, setProductType] = useState<string>('');
  const [attributeFilter, setAttributeFilter] = useState<{ key: string; value: string } | null>(null);
  const [sort, setSort] = useState<'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'best_selling' | 'top_rated'>(
    (routeSort as 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'best_selling' | 'top_rated') || 'relevance',
  );
  const [page, setPage] = useState<number>(routePage || 1);
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>('grid');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);

  // Compare list (up to 3 items, synced with App when provided)
  const [localCompareIds, setLocalCompareIds] = useState<string[]>([]);
  const compareIds = compareProductIds ?? localCompareIds;

  useEffect(() => {
    setPromoOnly(Boolean(promoOnlyInitial));
    if (activeView === 'search') {
      if (routeSlug) {
        const readable = routeSlug.replace(/-/g, ' ');
        setQueryInput(readable);
        setDebouncedQuery(readable);
      }
      if (routeStoreSlug !== undefined) setStoreSlug(routeStoreSlug);
      if (routeCategorySlug !== undefined) setCategorySlug(routeCategorySlug);
      if (routeCity !== undefined) setCity(routeCity);
      if (routeSeasonalTag !== undefined) setSeasonalTag(routeSeasonalTag);
      if (routeSort) {
        setSort(routeSort as 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'best_selling' | 'top_rated');
      }
    }
  }, [activeView, promoOnlyInitial, routeSlug, routeStoreSlug, routeCategorySlug, routeCity, routeSeasonalTag, routeSort]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput);
      setPage(1);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  function saveSearchTerm(term: string) {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const rootCategories = useMemo(
    () => snapshot.categories.filter((c) => c.level === 0).sort((a, b) => a.order - b.order),
    [snapshot.categories],
  );

  const selectedCategoryObj = useMemo(
    () => snapshot.categories.find((c) => c.slug === categorySlug),
    [snapshot.categories, categorySlug],
  );

  const effectiveAttributes = useMemo(() => {
    if (!selectedCategoryObj) return [];
    const { own, inherited } = getEffectiveCategoryAttributes(selectedCategoryObj.id, snapshot.categories);
    return [...inherited, ...own].filter((a) => a.filterable);
  }, [selectedCategoryObj, snapshot.categories]);

  // Suggestions while typing
  const suggestions = useMemo(() => {
    if (queryInput.trim().length < 2) return [];
    return searchCatalog(snapshot, {
      query: queryInput,
      storeSlug: selectedHeroStore || undefined,
      pageSize: 6,
      hideOutOfStock: snapshot.settings.hideOutOfStock,
    }).items;
  }, [snapshot, queryInput, selectedHeroStore]);

  // Category suggestions while typing (Alibaba-style)
  const categorySuggestions = useMemo(() => {
    const q = queryInput.trim().toLowerCase();
    if (q.length < 2) return [];
    return snapshot.categories
      .filter((c) => c.status === 'active' && c.name.toLowerCase().includes(q))
      .sort((a, b) => a.order - b.order)
      .slice(0, 4);
  }, [snapshot.categories, queryInput]);

  // Curated homepage shelves
  const promoItems = useMemo(
    () => searchCatalog(snapshot, { promoOnly: true, sort: 'best_selling', pageSize: 4 }).items,
    [snapshot],
  );
  const newItems = useMemo(
    () => searchCatalog(snapshot, { newOnly: true, sort: 'newest', pageSize: 4 }).items,
    [snapshot],
  );
  const bestSellerItems = useMemo(
    () => searchCatalog(snapshot, { sort: 'best_selling', pageSize: 4 }).items,
    [snapshot],
  );
  const recommendedItems = useMemo(
    () => searchCatalog(snapshot, { sort: 'top_rated', pageSize: 4 }).items,
    [snapshot],
  );
  const localDiscoveryItems = useMemo(
    () => searchCatalog(snapshot, { city: homeCity, sort: 'best_selling', pageSize: 4 }).items,
    [snapshot, homeCity],
  );
  const seasonalItems = useMemo(
    () => searchCatalog(snapshot, { seasonalTag: homeSeasonal, sort: 'best_selling', pageSize: 4 }).items,
    [snapshot, homeSeasonal],
  );
  const sponsoredItems = useMemo(
    () =>
      searchCatalog(snapshot, { pageSize: 150 })
        .items.filter((i) => i.product.isSponsored)
        .slice(0, 4),
    [snapshot],
  );

  const catalogPriceBounds = useMemo(() => {
    const contextItems = searchCatalog(snapshot, {
      query: debouncedQuery,
      categorySlug: categorySlug || undefined,
      storeSlug: storeSlug || undefined,
      city: city || undefined,
      fastDeliveryOnly,
      seasonalTag: seasonalTag || undefined,
      brand: brand || undefined,
      inStockOnly,
      promoOnly,
      newOnly,
      minRating: minRating ? Number(minRating) : undefined,
      color: color || undefined,
      size: size || undefined,
      storage: storage || undefined,
      ram: ram || undefined,
      productType: (productType as ProductType) || undefined,
      attributeKey: attributeFilter?.key,
      attributeValue: attributeFilter?.value,
      page: 1,
      pageSize: 250,
      hideOutOfStock: snapshot.settings.hideOutOfStock,
    }).items;
    const pool =
      contextItems.length > 0
        ? contextItems
        : searchCatalog(snapshot, {
            page: 1,
            pageSize: 250,
            hideOutOfStock: snapshot.settings.hideOutOfStock,
          }).items;
    if (pool.length === 0) return { min: 0, max: 500000, step: 5000, histogram: [] as number[] };
    const prices = pool.map((i) => i.minPrice);
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const rawSpan = Math.max(10000, rawMax - rawMin);
    const step =
      rawSpan > 10_000_000
        ? 50000
        : rawSpan > 3_000_000
          ? 25000
          : rawSpan > 1_000_000
            ? 10000
            : rawSpan <= 100_000
              ? 1000
              : 5000;
    const min = Math.max(0, Math.floor(rawMin / step) * step);
    const max = Math.max(min + step, Math.ceil(rawMax / step) * step);
    const bins = 16;
    const histogram = new Array<number>(bins).fill(0);
    const span = Math.max(step, max - min);
    for (const price of prices) {
      const idx = Math.min(bins - 1, Math.max(0, Math.floor(((price - min) / span) * bins)));
      histogram[idx] += 1;
    }
    return { min, max, step, histogram };
  }, [
    snapshot,
    debouncedQuery,
    categorySlug,
    storeSlug,
    city,
    fastDeliveryOnly,
    seasonalTag,
    brand,
    inStockOnly,
    promoOnly,
    newOnly,
    minRating,
    color,
    size,
    storage,
    ram,
    productType,
    attributeFilter,
  ]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (storeSlug) count += 1;
    if (brand) count += 1;
    if (city) count += 1;
    if (seasonalTag) count += 1;
    if (minPrice || maxPrice) count += 1;
    if (fastDeliveryOnly) count += 1;
    if (inStockOnly) count += 1;
    if (promoOnly) count += 1;
    if (newOnly) count += 1;
    if (minRating) count += 1;
    if (productType) count += 1;
    if (color) count += 1;
    if (size) count += 1;
    if (storage) count += 1;
    if (ram) count += 1;
    if (attributeFilter) count += 1;
    return count;
  }, [
    storeSlug,
    brand,
    city,
    seasonalTag,
    minPrice,
    maxPrice,
    fastDeliveryOnly,
    inStockOnly,
    promoOnly,
    newOnly,
    minRating,
    productType,
    color,
    size,
    storage,
    ram,
    attributeFilter,
  ]);

  // Catalog / Search / Favorites full query
  const searchResult = useMemo(
    () =>
      searchCatalog(snapshot, {
        query: debouncedQuery,
        categorySlug: categorySlug || undefined,
        storeSlug: storeSlug || undefined,
        city: city || undefined,
        fastDeliveryOnly,
        seasonalTag: seasonalTag || undefined,
        brand: brand || undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        inStockOnly,
        promoOnly,
        newOnly,
        minRating: minRating ? Number(minRating) : undefined,
        color: color || undefined,
        size: size || undefined,
        storage: storage || undefined,
        ram: ram || undefined,
        productType: (productType as ProductType) || undefined,
        attributeKey: attributeFilter?.key,
        attributeValue: attributeFilter?.value,
        sort,
        page,
        pageSize: 12,
        hideOutOfStock: snapshot.settings.hideOutOfStock,
      }),
    [
      snapshot,
      debouncedQuery,
      categorySlug,
      storeSlug,
      city,
      fastDeliveryOnly,
      seasonalTag,
      brand,
      minPrice,
      maxPrice,
      inStockOnly,
      promoOnly,
      newOnly,
      minRating,
      color,
      size,
      storage,
      ram,
      productType,
      attributeFilter,
      sort,
      page,
    ],
  );

  useEffect(() => {
    const q = debouncedQuery.trim();
    if (activeView === 'marketplace' || q.length < 2) return;
    void apiRequest('/public/analytics/search', {
      method: 'POST',
      body: JSON.stringify({ query: q, resultsCount: searchResult.total }),
    }).catch(() => undefined);
  }, [activeView, debouncedQuery, searchResult.total]);

  const displayedItems = useMemo(() => {
    if (activeView === 'favorites') {
      const all = searchCatalog(snapshot, { pageSize: 150 }).items;
      return all.filter((i) => favoriteProductIds.includes(i.product.id));
    }
    return searchResult.items;
  }, [activeView, snapshot, favoriteProductIds, searchResult.items]);

  function toggleCompare(productId: string) {
    if (onToggleCompareProduct) {
      onToggleCompareProduct(productId);
      return;
    }
    setLocalCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 3) return prev;
      return [...prev, productId];
    });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    saveSearchTerm(queryInput);
    setSearchFocused(false);
    const url = buildSearchUrl({
      query: queryInput,
      categorySlug: categorySlug || undefined,
      storeSlug: (activeView === 'marketplace' ? selectedHeroStore : storeSlug) || undefined,
      city: city || undefined,
      seasonalTag: seasonalTag || undefined,
      sort,
      promoOnly,
      page: 1,
    });
    onNavigate(url);
  }

  function resetAllFilters() {
    setQueryInput('');
    setDebouncedQuery('');
    setCategorySlug('');
    setStoreSlug('');
    setCity('');
    setFastDeliveryOnly(false);
    setSeasonalTag('');
    setBrand('');
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
    setPromoOnly(false);
    setNewOnly(false);
    setMinRating('');
    setColor('');
    setSize('');
    setStorage('');
    setRam('');
    setProductType('');
    setAttributeFilter(null);
    setSort('relevance');
    setPage(1);
    onNavigate('/catalogue');
  }

  // =========================================================================
  // 1. ACCUEIL MARKETPLACE — ÉDITORIAL MINIMALISTE & STUDIO RETAIL
  // =========================================================================
  if (activeView === 'marketplace') {
    const activeSlide = HERO_SLIDES[heroSlide % HERO_SLIDES.length];
    const activeCollectionItems =
      homeCollectionTab === 'new'
        ? newItems
        : homeCollectionTab === 'best'
          ? bestSellerItems
          : homeCollectionTab === 'promo'
            ? promoItems
            : homeCollectionTab === 'recommended'
              ? recommendedItems
              : homeCollectionTab === 'local'
                ? localDiscoveryItems
                : seasonalItems;

    const activeCollectionAction =
      homeCollectionTab === 'new'
        ? { label: 'Toutes les nouveautés', url: '/recherche?tri=newest' }
        : homeCollectionTab === 'best'
          ? { label: 'Voir les meilleures ventes', url: '/recherche?tri=best_selling' }
          : homeCollectionTab === 'promo'
            ? { label: 'Toutes les promotions', url: '/promotions' }
            : homeCollectionTab === 'recommended'
              ? { label: 'Voir les mieux notés', url: '/recherche?tri=top_rated' }
              : homeCollectionTab === 'local'
                ? {
                    label: `Tout voir à ${homeCity}`,
                    url: homeCity === 'Antananarivo' ? '/acheter-a/antananarivo' : homeCity === 'Fianarantsoa' ? '/acheter-a/fianarantsoa' : buildSearchUrl({ city: homeCity }),
                  }
                : { label: 'Voir la collection saisonnière', url: buildSearchUrl({ seasonalTag: homeSeasonal }) };

    return (
      <div className="bg-white text-[#0A2540] dark:bg-slate-950 dark:text-slate-100">
        {/* SECTION 1 — EDITORIAL HERO SHOWCASE + INTEGRATED SEARCH + TRUST BAR */}
        <div className="w-full px-4 pt-6 pb-8 sm:px-6 lg:px-12">
          <section className="tb-reveal relative overflow-hidden rounded-2xl bg-[#0A2540]">
            <div className="relative min-h-[380px] sm:min-h-[440px] lg:min-h-[480px]">
              {activeSlide.image && (
                <img
                  src={activeSlide.image}
                  alt={activeSlide.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover transition-opacity duration-500"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-[#061A2C]/92 via-[#061A2C]/65 to-[#061A2C]/20" />

              {/* Carousel Prev / Next Controls */}
              <button
                type="button"
                aria-label="Diapositive précédente"
                onClick={() => setHeroSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
                className="absolute top-1/2 left-3 z-20 hidden -translate-y-1/2 items-center justify-center rounded-full bg-white/90 p-2.5 text-[#0A2540] shadow-md transition-transform hover:scale-105 hover:bg-white sm:flex"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Diapositive suivante"
                onClick={() => setHeroSlide((prev) => (prev + 1) % HERO_SLIDES.length)}
                className="absolute top-1/2 right-3 z-20 hidden -translate-y-1/2 items-center justify-center rounded-full bg-white/90 p-2.5 text-[#0A2540] shadow-md transition-transform hover:scale-105 hover:bg-white sm:flex"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="relative z-10 flex min-h-[380px] flex-col justify-center px-6 py-12 sm:min-h-[440px] sm:px-14 lg:min-h-[480px] lg:max-w-2xl lg:px-16">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FACC15]">
                  {activeSlide.kicker}
                </p>
                <h1 className="mt-3 text-balance font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[46px] lg:leading-[1.08]">
                  {activeSlide.title}
                </h1>
                <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-200 sm:text-[15px]">
                  {activeSlide.subtitle}
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate(activeSlide.ctaUrl)}
                    className="rounded-lg bg-white px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0A2540] shadow-sm transition-colors hover:bg-slate-100"
                  >
                    {activeSlide.ctaLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(activeSlide.secondaryUrl)}
                    className="rounded-lg border border-white/35 bg-white/10 px-5 py-3 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                  >
                    {activeSlide.secondaryLabel}
                  </button>
                </div>

                {/* Slide Indicators */}
                <div className="mt-8 flex items-center gap-2">
                  {HERO_SLIDES.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-label={`Afficher ${s.title}`}
                      onClick={() => setHeroSlide(idx)}
                      className={`h-1 rounded-full transition-all ${
                        idx === heroSlide ? 'w-8 bg-white' : 'w-4 bg-white/40 hover:bg-white/65'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Integrated Search & Store Filter Strip */}
          <form onSubmit={handleSearchSubmit} className="relative z-20 mx-auto -mt-6 max-w-4xl px-2 sm:px-6">
            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-[0_12px_32px_rgba(10,37,64,0.08)] dark:border-slate-700 dark:bg-slate-900 sm:flex-row sm:items-center">
              <select
                value={selectedHeroStore}
                onChange={(e) => setSelectedHeroStore(e.target.value)}
                aria-label="Sélectionner une boutique"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-[#0A2540] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-52"
              >
                <option value="">Toutes boutiques ({snapshot.stores.length})</option>
                {snapshot.stores.map((s) => (
                  <option key={s.id} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={queryInput}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Rechercher un produit, marque, référence SKU ou code-barres..."
                  className="w-full rounded-lg bg-transparent py-2.5 pr-3 pl-9 text-sm text-[#0A2540] placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="shrink-0 whitespace-nowrap rounded-lg bg-[#0A2540] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#2563EB] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
              >
                Rechercher
              </button>
            </div>

            {searchFocused && (suggestions.length > 0 || (queryInput.trim() === '' && searchHistory.length > 0)) && (
              <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-[#0A2540] shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                {queryInput.trim().length >= 2 && (suggestions.length > 0 || categorySuggestions.length > 0) ? (
                  <div className="space-y-1">
                    <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Suggestions instantanées
                    </p>
                    {suggestions.map((sug) => (
                      <button
                        key={sug.product.id}
                        type="button"
                        onMouseDown={() => {
                          saveSearchTerm(sug.product.name);
                          onNavigate(`/produit/${sug.product.id}`);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <span>
                          <strong className="font-semibold">{sug.product.name}</strong>{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            · {sug.product.brand} · {sug.store.name}
                          </span>
                        </span>
                        <span className="font-bold tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                          {formatAriary(sug.minPrice)}
                        </span>
                      </button>
                    ))}
                    {categorySuggestions.length > 0 && (
                      <div className="border-t border-slate-100 pt-1 dark:border-slate-800">
                        <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Catégories
                        </p>
                        <div className="flex flex-wrap gap-1.5 px-2 pb-1">
                          {categorySuggestions.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onMouseDown={() => onNavigate(buildSearchUrl({ categorySlug: c.slug }))}
                              className="rounded-lg bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] dark:bg-blue-950/50 dark:text-blue-300"
                            >
                              {c.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseDown={() => {
                        saveSearchTerm(queryInput);
                        onNavigate(buildSearchUrl({ query: queryInput }));
                      }}
                      className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg bg-[#0A2540] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-[#2563EB] dark:bg-[#2563EB]"
                    >
                      Voir tous les résultats pour « {queryInput.trim()} »
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <History className="h-3 w-3" />
                      Recherches récentes
                    </p>
                    <div className="flex flex-wrap gap-2 px-2 py-1">
                      {searchHistory.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onMouseDown={() => onNavigate(buildSearchUrl({ query: term }))}
                          className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0A2540] hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Hairline 4-Point Trust Ribbon */}
          <div className="mt-8 grid grid-cols-2 gap-4 border-y border-slate-200 py-4 dark:border-slate-800 lg:grid-cols-4">
            {[
              { icon: ShieldCheck, title: 'Qualité vérifiée', desc: `${snapshot.stores.length} enseignes officielles` },
              { icon: Check, title: 'Paiement sécurisé', desc: 'MVola, Orange Money & Carte' },
              { icon: Truck, title: 'Click & Collect 2h', desc: 'Livraison 24-48h régionale' },
              { icon: Headphones, title: 'Support client 6j/7', desc: 'SAV direct par boutique' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-center gap-3 px-2">
                  <Icon className="h-5 w-5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                  <div className="min-w-0">
                    <p className="font-display text-xs font-bold text-[#0A2540] dark:text-slate-100">{item.title}</p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION 2 — TABBED STUDIO COLLECTION SHOWCASE (MIXTAS-STYLE) + CATEGORIES */}
        <section className="w-full px-4 py-10 sm:px-6 lg:px-12">
          <div className="text-center">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#0A2540] dark:text-white sm:text-3xl">
              Nouveautés &amp; Sélections
            </h2>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
              Explorez nos arrivages, meilleures ventes et disponibilités par ville.
            </p>

            {/* Flat Uppercase Underline Tabs */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-6 border-b border-slate-200 pb-3 dark:border-slate-800">
              {(
                [
                  { id: 'new', label: 'Nouveautés' },
                  { id: 'best', label: 'Meilleures ventes' },
                  { id: 'promo', label: 'Promotions' },
                  { id: 'recommended', label: 'Mieux notés' },
                  { id: 'local', label: 'Près de chez vous' },
                  { id: 'seasonal', label: 'Saisons' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHomeCollectionTab(tab.id)}
                  className={`border-b-2 pb-2 text-xs font-bold uppercase tracking-wider transition-colors ${
                    homeCollectionTab === tab.id
                      ? 'border-[#0A2540] text-[#0A2540] dark:border-[#60A5FA] dark:text-white'
                      : 'border-transparent text-slate-400 hover:text-[#0A2540] dark:text-slate-500 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Sub-filter row only when Près de chez vous or Saisons is selected */}
            {homeCollectionTab === 'local' && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {['Antananarivo', 'Fianarantsoa', 'En ligne'].map((ville) => (
                  <button
                    key={ville}
                    type="button"
                    onClick={() => setHomeCity(ville)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      homeCity === ville
                        ? 'bg-[#0A2540] text-white dark:bg-[#2563EB]'
                        : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {ville}
                  </button>
                ))}
              </div>
            )}

            {homeCollectionTab === 'seasonal' && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {SEASONAL_LABELS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHomeSeasonal(tab.id)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      homeSeasonal === tab.id
                        ? 'bg-[#6D28D9] text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {activeCollectionItems.map((item) => (
              <ProductCard
                key={item.product.id}
                item={item}
                categories={snapshot.categories}
                isFavorite={favoriteProductIds.includes(item.product.id)}
                isCompared={compareIds.includes(item.product.id)}
                onToggleFavorite={() => onToggleFavoriteProduct(item.product.id)}
                onToggleCompare={() => toggleCompare(item.product.id)}
                onOpenProduct={() => onNavigate(`/produit/${item.product.id}`)}
                onQuickAdd={() => onAddToCart(item.product, item.variants[0], item.store, 1)}
              />
            ))}
          </div>

          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={() => onNavigate(activeCollectionAction.url)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0A2540] transition-colors hover:border-[#0A2540] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-500"
            >
              {activeCollectionAction.label}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 6 Root Categories Clean Studio Strip */}
          <div className="mt-14 border-t border-slate-200 pt-10 dark:border-slate-800">
            <div className="mb-5 flex items-end justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0A2540] dark:text-white">
                  Parcourir par univers
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {snapshot.categories.length} catégories spécialisées et {snapshot.products.length} références actives.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/catalogue')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline"
              >
                Tout le catalogue
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {rootCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate(buildSearchUrl({ categorySlug: cat.slug }))}
                  className="tb-product-card group overflow-hidden text-left"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-[#F4F6FA] dark:bg-slate-800">
                    {cat.bannerUrl ? (
                      <img
                        src={cat.bannerUrl}
                        alt={cat.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-400">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    {cat.name === 'Informatique' && (
                      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 bg-[#0A2540] px-2 py-1 rounded-xl text-[10px] font-black text-white shadow-md">
                        <PackageCheck className="h-3 w-3" />
                        Pro
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="font-display text-xs font-bold text-[#0A2540] dark:text-slate-100">{cat.name}</p>
                    <div className="mt-1 h-1 w-8 rounded-full bg-[#0A2540]/10" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 3 — DEEP MIDNIGHT NAVY "OFFRES DU JOUR" BAND (SHOPIO-INSPIRED) */}
        <section className="bg-[#061A2C] py-14 text-white dark:bg-[#071124]">
          <div className="w-full px-4 sm:px-6 lg:px-12">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#FACC15]">
                  <Tag className="h-3.5 w-3.5" />
                  Offres du Jour
                </span>
                <h2 className="font-display text-3xl font-bold leading-tight text-white">
                  Sélection Flash &amp; Code BIENVENUE10
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">
                  Profitez de <strong className="text-white">-10% supplémentaires</strong> dès 50 000 Ar cumulables avec
                  le retrait gratuit en boutique.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/promotions')}
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#061A2C] transition-colors hover:bg-slate-100"
                  >
                    Toutes les promos
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-9 lg:grid-cols-3">
                {(promoItems.length > 0 ? promoItems : bestSellerItems).slice(0, 3).map((item) => (
                  <ProductCard
                    key={item.product.id}
                    item={item}
                    categories={snapshot.categories}
                    showSponsoredLabel={item.product.isSponsored}
                    isFavorite={favoriteProductIds.includes(item.product.id)}
                    isCompared={compareIds.includes(item.product.id)}
                    onToggleFavorite={() => onToggleFavoriteProduct(item.product.id)}
                    onToggleCompare={() => toggleCompare(item.product.id)}
                    onOpenProduct={() => onNavigate(`/produit/${item.product.id}`)}
                    onQuickAdd={() => onAddToCart(item.product, item.variants[0], item.store, 1)}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4 — ASYMMETRIC EDITORIAL COLLECTIONS + VERIFIED STORES & B2B */}
        <section className="w-full px-4 py-14 sm:px-6 lg:px-12 space-y-14">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Tall Left Editorial Card */}
            <div className="relative flex min-h-[380px] flex-col justify-end overflow-hidden rounded-2xl bg-[#0A2540] p-7 text-white lg:col-span-5">
              <img
                src={STORE_IMAGES.technova}
                alt="Matériel Informatique & Réseaux"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#061A2C]/92 via-[#061A2C]/45 to-transparent" />
              <div className="relative z-10 max-w-sm">
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#93C5FD]">
                  HARDWARE &amp; RÉSEAUX
                </p>
                <h2 className="mt-2 font-display text-2xl font-bold leading-snug">
                  Stations Pro, Wi-Fi 6E &amp; Architecture IT
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/boutique/technova-informatique')}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-[#0A2540] transition-colors hover:bg-slate-100"
                >
                  Explorer TechNova
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Right Asymmetric Stack */}
            <div className="grid grid-cols-1 gap-5 lg:col-span-7">
              {/* Top Wide Card */}
              <div className="relative flex min-h-[190px] flex-col justify-center overflow-hidden rounded-2xl bg-[#1E1B4B] p-7 text-white">
                <img
                  src={STORE_IMAGES.modastyle}
                  alt="Mode ModaStyle Fianarantsoa"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#061A2C]/90 via-[#061A2C]/60 to-transparent" />
                <div className="relative z-10 max-w-md">
                  <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#FACC15]">
                    PRÊT-À-PORTER · FIANARANTSOA
                  </p>
                  <h3 className="mt-1.5 font-display text-xl font-bold sm:text-2xl">
                    ModaStyle — Chinos, Blazers &amp; Casquettes
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('/boutique/modastyle-fianarantsoa')}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-[#0A2540] transition-colors hover:bg-slate-100"
                  >
                    Découvrir la Mode
                  </button>
                </div>
              </div>

              {/* Bottom Two-Column Split */}
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="relative flex min-h-[185px] flex-col justify-end overflow-hidden rounded-2xl bg-[#1E293B] p-6 text-white">
                  <img
                    src={STORE_IMAGES.urbanshoes}
                    alt="Urban Shoes Analakely"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#061A2C]/92 via-[#061A2C]/50 to-transparent" />
                  <div className="relative z-10">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#FDBA74]">
                      CHAUSSURES ANALAKELY
                    </p>
                    <h3 className="mt-1 font-display text-lg font-bold">Baskets &amp; Souliers</h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('/boutique/urban-shoes-analakely')}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-[#0A2540] transition-colors hover:bg-slate-100"
                    >
                      Voir les pointures
                    </button>
                  </div>
                </div>

                <div className="flex min-h-[185px] flex-col justify-between rounded-2xl bg-[#0A2540] p-6 text-white dark:border dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-[#FACC15]">
                      <Building2 className="h-3.5 w-3.5" />
                      B2B &amp; GUIDES LOCAUX
                    </p>
                    <h3 className="mt-1.5 font-display text-lg font-bold leading-snug">
                      Devis RFQ Entreprise &amp; Conseils d’achat
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">
                      Tarifs dégressifs par lot et comparatifs adaptés à Madagascar.
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('/b2b')}
                      className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      Portail B2B
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/guides')}
                      className="rounded-lg border border-white/25 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
                    >
                      Guides
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Verified Stores Directory Strip + Map CTA */}
          <div className="border-t border-slate-200 pt-10 dark:border-slate-800">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0A2540] dark:text-white">
                  Nos 6 enseignes vérifiées
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Horaires, géolocalisation interactive sur carte et délais de retrait confirmés.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/boutiques')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-[#0A2540] transition-colors hover:border-[#0A2540] dark:border-slate-700 dark:text-slate-100 dark:hover:border-slate-500"
              >
                <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
                Annuaire &amp; Carte interactive
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {snapshot.stores.map((store) => {
                const theme = getStoreTheme(store);
                return (
                  <button
                    key={store.id}
                    type="button"
                    onClick={() => onNavigate(`/boutique/${store.slug}`)}
                    className="tb-studio-card group relative flex items-center gap-4 overflow-hidden p-4 text-left"
                  >
                    <div className={`absolute top-0 right-0 left-0 h-0.5 ${theme.barClass}`} />
                    <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-[#F4F6FA] dark:bg-slate-800">
                      {store.image ? (
                        <img
                          src={store.image}
                          alt={store.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <StoreIcon className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-[10px] font-bold uppercase tracking-wider ${theme.tagTextClass}`}>
                        {theme.universeLabel}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <h3 className="truncate font-display text-sm font-bold text-[#0A2540] dark:text-slate-100">
                          {store.name}
                        </h3>
                        {store.verified && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{store.specialty}</p>
                      <p className="mt-1 flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 truncate">
                          <StoreIcon className="h-3 w-3" />
                          {store.city}
                        </span>
                        {store.avgDispatchHours !== undefined && (
                          <span className="inline-flex items-center gap-0.5 text-[#2563EB] dark:text-[#60A5FA]">
                            <Clock className="h-3 w-3" />
                            {store.avgDispatchHours === 0 ? 'Immédiat' : `${store.avgDispatchHours}h`}
                          </span>
                        )}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // 2. CATALOGUE / RECHERCHE / PROMOTIONS / FAVORIS — DESIGN SHOPIN STUDIO
  // =========================================================================
  const spotlightPool = displayedItems.length > 0 ? displayedItems.slice(0, 4) : newItems.slice(0, 4);
  const activeSpotlight = spotlightPool.length > 0 ? spotlightPool[catalogSpotlightIdx % spotlightPool.length] : null;

  return (
    <div className="bg-[#FAFAFC] text-[#18181B] dark:bg-slate-950 dark:text-slate-100">
      {/* Electric Violet Curved Top Header (SHOPIN-Inspired) */}
      <div className="rounded-b-[32px] bg-gradient-to-br from-[#6D28D9] via-[#7C3AED] to-[#6366F1] pt-7 pb-20 text-white shadow-[0_14px_38px_rgba(109,40,217,0.22)] dark:from-[#2E1065] dark:via-[#4C1D95] dark:to-[#1E1B4B]">
        <div className="w-full px-4 sm:px-6 lg:px-12">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-violet-200">
                {activeView === 'favorites'
                  ? 'Sélection personnelle'
                  : promoOnly
                    ? 'Offres & Événements'
                    : 'TechBoutique · SHOPIN Catalogue'}
              </p>
              <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {activeView === 'favorites'
                  ? 'Mes articles favoris'
                  : promoOnly
                    ? 'Promotions & ventes flash'
                    : 'Catalogue multi-boutiques'}
              </h1>
              <p className="mt-1 text-xs text-violet-100">
                {activeView === 'favorites'
                  ? `${displayedItems.length} article(s) enregistré(s) dans vos favoris.`
                  : `${searchResult.total} produit(s) disponibles · Tri, plage de prix et filtres instantanés.`}
              </p>
            </div>

            {activeView !== 'favorites' && (
              <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="search"
                    value={queryInput}
                    onChange={(e) => setQueryInput(e.target.value)}
                    placeholder="Rechercher nom, SKU, marque..."
                    className="w-full rounded-2xl bg-white py-2.5 pr-3 pl-10 text-xs font-medium text-[#18181B] shadow-sm placeholder:text-slate-400 focus:outline-none sm:w-64"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-2xl bg-[#18181B] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-black"
                >
                  URL partageable
                </button>
                <button
                  type="button"
                  onClick={() => (onOpenCompare ? onOpenCompare() : onNavigate('/comparateur'))}
                  className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold transition-colors ${
                    compareIds.length > 0
                      ? 'bg-white text-[#6D28D9] shadow-sm'
                      : 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  Comparer ({compareIds.length}/3)
                </button>
                <div className="flex rounded-2xl bg-white/15 p-1 backdrop-blur-sm">
                  <button
                    type="button"
                    onClick={() => setLayoutMode('grid')}
                    aria-label="Vue grille"
                    className={`rounded-xl p-1.5 transition-colors ${
                      layoutMode === 'grid' ? 'bg-white text-[#6D28D9]' : 'text-violet-100 hover:text-white'
                    }`}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode('list')}
                    aria-label="Vue liste"
                    className={`rounded-xl p-1.5 transition-colors ${
                      layoutMode === 'list' ? 'bg-white text-[#6D28D9]' : 'text-violet-100 hover:text-white'
                    }`}
                  >
                    <List className="h-4 w-4" />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Floating White Spotlight Product Card + 4 Pastel Quick-Action Tiles */}
      <div className="w-full px-4 pb-10 sm:px-6 lg:px-12">
        {activeView !== 'favorites' && activeSpotlight && (
          <div className="relative z-10 -mt-12 mb-8">
            <div className="rounded-[24px] border border-slate-100 bg-white p-5 shadow-[0_18px_40px_rgba(109,40,217,0.12)] dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
                <div className="overflow-hidden rounded-2xl bg-[#F4F5F7] dark:bg-slate-800 md:col-span-5">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/produit/${activeSpotlight.product.id}`)}
                    className="block aspect-[16/9] w-full overflow-hidden"
                  >
                    {(activeSpotlight.product.images[0] || activeSpotlight.store.image) ? (
                      <img
                        src={activeSpotlight.product.images[0] || activeSpotlight.store.image}
                        alt={activeSpotlight.product.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-400">
                        <Package className="h-8 w-8" />
                      </div>
                    )}
                  </button>
                </div>

                <div className="flex flex-col justify-center md:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C3AED] dark:text-[#A78BFA]">
                      À la une · {activeSpotlight.category.name}
                    </span>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {activeSpotlight.store.name}
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-xl font-extrabold text-[#18181B] dark:text-white sm:text-2xl">
                    {activeSpotlight.product.name}
                  </h2>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                    {activeSpotlight.product.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-display text-xl font-extrabold tabular-nums text-[#18181B] dark:text-white">
                        {formatAriary(activeSpotlight.minPrice)}
                      </span>
                      {activeSpotlight.discountPercent > 0 && (
                        <span className="text-xs text-slate-400 line-through tabular-nums">
                          {formatAriary(activeSpotlight.originalMinPrice)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/produit/${activeSpotlight.product.id}`)}
                        className="rounded-xl bg-[#18181B] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#7C3AED] dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                      >
                        Voir l’article
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onAddToCart(
                            activeSpotlight.product,
                            activeSpotlight.variants[0],
                            activeSpotlight.store,
                            1,
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-[#18181B] transition-colors hover:border-[#7C3AED] hover:text-[#7C3AED] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        Ajouter
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {spotlightPool.length > 1 && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  {spotlightPool.map((sp, idx) => (
                    <button
                      key={sp.product.id}
                      type="button"
                      aria-label={`Afficher ${sp.product.name}`}
                      onClick={() => setCatalogSpotlightIdx(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === catalogSpotlightIdx % spotlightPool.length
                          ? 'w-6 bg-[#7C3AED]'
                          : 'w-1.5 bg-slate-300 hover:bg-slate-400 dark:bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* 4-Tile Pastel Quick-Action Strip (Category / Compare / Sales Event / Offers) */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <button
                type="button"
                onClick={() => {
                  setCategorySlug('');
                  setAttributeFilter(null);
                  setPage(1);
                }}
                className="flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-[#7C3AED] dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F3E8FF] text-[#7C3AED] dark:bg-violet-950/80 dark:text-violet-300">
                  <LayoutGrid className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-xs font-bold text-[#18181B] dark:text-white">Catégories</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {rootCategories.length} univers
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => (onOpenCompare ? onOpenCompare() : onNavigate('/comparateur'))}
                className="flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-[#2563EB] dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-950/80 dark:text-blue-300">
                  <Columns2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-xs font-bold text-[#18181B] dark:text-white">Comparer</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {compareIds.length}/3 sélectionnés
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewOnly((v) => !v);
                  setPage(1);
                }}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all hover:-translate-y-0.5 ${
                  newOnly
                    ? 'border-[#DB2777] bg-[#FDF2F8] dark:border-pink-600 dark:bg-pink-950/40'
                    : 'border-slate-200/70 bg-white hover:border-[#DB2777] dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FCE7F3] text-[#DB2777] dark:bg-pink-950/80 dark:text-pink-300">
                  <Tag className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-xs font-bold text-[#18181B] dark:text-white">Nouveautés</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {newOnly ? 'Filtre actif' : 'Derniers arrivages'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPromoOnly((v) => !v);
                  setPage(1);
                }}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all hover:-translate-y-0.5 ${
                  promoOnly
                    ? 'border-[#EA580C] bg-[#FFF7ED] dark:border-orange-500 dark:bg-orange-950/40'
                    : 'border-slate-200/70 bg-white hover:border-[#EA580C] dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFEDD5] text-[#EA580C] dark:bg-orange-950/80 dark:text-orange-300">
                  <Percent className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-xs font-bold text-[#18181B] dark:text-white">Offres &amp; Promos</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {promoOnly ? 'Filtre actif' : 'Prix réduits'}
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

      {/* Category tabs */}
      {activeView !== 'favorites' && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCategorySlug('');
              setAttributeFilter(null);
              setPage(1);
            }}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              !categorySlug
                ? 'bg-[#2563EB] text-white'
                : 'border border-slate-200 bg-white text-[#0A2540] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            Toutes catégories
          </button>
          {rootCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setCategorySlug(categorySlug === cat.slug ? '' : cat.slug);
                setAttributeFilter(null);
                setPage(1);
              }}
              className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                categorySlug === cat.slug
                  ? 'bg-[#2563EB] text-white'
                  : 'border border-slate-200 bg-white text-[#0A2540] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* Sidebar + Catalog Layout */}
      <div className={activeView !== 'favorites' ? 'flex flex-col gap-6 lg:flex-row lg:items-start' : ''}>
        {activeView !== 'favorites' && (
          <aside
            aria-label="Filtres de recherche"
            className={`${
              showAdvancedFilters ? 'block' : 'hidden'
            } w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-20 lg:block lg:w-[276px]`}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                <h2 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">
                  Filtres{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </h2>
              </div>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-medium text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  Tout effacer
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {/* Dynamic Price Range Slider */}
              <div className="py-4">
                <PriceRangeSlider
                  boundsMin={catalogPriceBounds.min}
                  boundsMax={catalogPriceBounds.max}
                  step={catalogPriceBounds.step}
                  minValue={minPrice}
                  maxValue={maxPrice}
                  countMatching={searchResult.total}
                  histogram={catalogPriceBounds.histogram}
                  onChange={(nextMin, nextMax) => {
                    setMinPrice(nextMin);
                    setMaxPrice(nextMax);
                    setPage(1);
                  }}
                />
              </div>

              {/* Availability & Quick Flags */}
              <div className="space-y-2.5 py-4 text-xs">
                <p className="font-semibold text-[#0A2540] dark:text-slate-100">Disponibilité &amp; offres</p>
                <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => {
                      setInStockOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span>En stock uniquement</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={fastDeliveryOnly}
                    onChange={(e) => {
                      setFastDeliveryOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span>Expédition rapide (&lt; 6h)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={promoOnly}
                    onChange={(e) => {
                      setPromoOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span>Promotions en cours</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={newOnly}
                    onChange={(e) => {
                      setNewOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span>Nouveautés</span>
                </label>
              </div>

              {/* Core Facets */}
              <div className="space-y-3 py-4 text-xs">
                <p className="font-semibold text-[#0A2540] dark:text-slate-100">Origine &amp; catalogue</p>
                <div>
                  <label htmlFor="filter-store" className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Boutique
                  </label>
                  <select
                    id="filter-store"
                    value={storeSlug}
                    onChange={(e) => {
                      setStoreSlug(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Toutes boutiques</option>
                    {snapshot.stores.map((s) => (
                      <option key={s.id} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="filter-brand" className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Marque
                  </label>
                  <select
                    id="filter-brand"
                    value={brand}
                    onChange={(e) => {
                      setBrand(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Toutes marques</option>
                    {searchResult.availableBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="filter-city" className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Ville
                  </label>
                  <select
                    id="filter-city"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Toutes villes</option>
                    <option value="Antananarivo">Antananarivo</option>
                    <option value="Fianarantsoa">Fianarantsoa</option>
                    <option value="En ligne">En ligne</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="filter-season" className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Collection saisonnière
                  </label>
                  <select
                    id="filter-season"
                    value={seasonalTag}
                    onChange={(e) => {
                      setSeasonalTag(e.target.value as SeasonalTag | '');
                      setPage(1);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Toutes saisons</option>
                    <option value="rentree">Rentrée &amp; Campus</option>
                    <option value="fetes">Idées Fêtes</option>
                    <option value="soldes">Soldes</option>
                    <option value="local">Sélection Locale</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="filter-rating" className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Note minimale
                  </label>
                  <select
                    id="filter-rating"
                    value={minRating}
                    onChange={(e) => {
                      setMinRating(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Toutes notes</option>
                    <option value="4.5">Note ≥ 4.5</option>
                    <option value="4.8">Note ≥ 4.8</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="filter-type" className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Type de produit
                  </label>
                  <select
                    id="filter-type"
                    value={productType}
                    onChange={(e) => {
                      setProductType(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Tous types</option>
                    <option value="physical">Physique</option>
                    <option value="digital">Numérique (Ebook/Doc)</option>
                    <option value="service">Formation / Abonnement</option>
                  </select>
                </div>
              </div>

              {/* Variants & Technical Attributes */}
              <div className="space-y-3 pt-4 text-xs">
                <p className="font-semibold text-[#0A2540] dark:text-slate-100">Caractéristiques</p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={color}
                    onChange={(e) => {
                      setColor(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Couleur"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Couleur</option>
                    {searchResult.availableColors.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={size}
                    onChange={(e) => {
                      setSize(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Taille ou pointure"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Taille</option>
                    {searchResult.availableSizes.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    value={storage}
                    onChange={(e) => {
                      setStorage(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Stockage"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Stockage</option>
                    {searchResult.availableStorages.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ram}
                    onChange={(e) => {
                      setRam(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Mémoire RAM"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">RAM</option>
                    {searchResult.availableRams.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                {effectiveAttributes.slice(0, 2).map((attr) => (
                  <select
                    key={attr.key}
                    value={attributeFilter?.key === attr.key ? attributeFilter.value : ''}
                    onChange={(e) => {
                      setAttributeFilter(e.target.value ? { key: attr.key, value: e.target.value } : null);
                      setPage(1);
                    }}
                    aria-label={attr.label}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">{attr.label} : Tous</option>
                    {attr.values.map((val) => (
                      <option key={val} value={val}>
                        {val}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            </div>
          </aside>
        )}

        <div className="min-w-0 flex-1">
          {activeView !== 'favorites' && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters((v) => !v)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0A2540] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 lg:hidden"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#2563EB]" />
                  {showAdvancedFilters ? 'Masquer filtres' : `Filtres & budget${activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}`}
                </button>
                <span className="font-medium tabular-nums text-slate-600 dark:text-slate-300">
                  {searchResult.total} résultat{searchResult.total > 1 ? 's' : ''}
                </span>
                {(minPrice || maxPrice) && (
                  <span className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Budget : {minPrice ? formatAriary(Number(minPrice)) : formatAriary(catalogPriceBounds.min)} –{' '}
                      {maxPrice ? formatAriary(Number(maxPrice)) : formatAriary(catalogPriceBounds.max)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMinPrice('');
                        setMaxPrice('');
                        setPage(1);
                      }}
                      className="font-medium text-[#2563EB] hover:underline dark:text-blue-400"
                    >
                      Effacer
                    </button>
                  </span>
                )}
              </div>

              <select
                value={sort}
                onChange={(e) =>
                  setSort(
                    e.target.value as
                      | 'relevance'
                      | 'newest'
                      | 'price_asc'
                      | 'price_desc'
                      | 'best_selling'
                      | 'top_rated',
                  )
                }
                aria-label="Trier"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0A2540] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="relevance">Tri : Pertinence</option>
                <option value="price_asc">Prix croissant</option>
                <option value="price_desc">Prix décroissant</option>
                <option value="newest">Nouveautés</option>
                <option value="best_selling">Meilleures ventes</option>
                <option value="top_rated">Meilleures notes</option>
              </select>
            </div>
          )}

          {/* Product Grid / List */}
          {displayedItems.length === 0 ? (
            <div className="tb-card px-6 py-16 text-center">
              <Package className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <h2 className="mt-4 font-display text-lg font-bold text-[#0A2540] dark:text-white">
                {activeView === 'favorites' ? 'Aucun article favori pour le moment' : 'Aucun résultat pour cette recherche'}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {activeView === 'favorites'
                  ? 'Cliquez sur le cœur d’une fiche produit pour l’enregistrer ici.'
                  : 'Élargissez la plage de prix ou réinitialisez certains filtres pour explorer tout le catalogue.'}
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="tb-active-btn mt-5 rounded-xl px-5 py-2 text-xs font-semibold"
              >
                Voir tout le catalogue
              </button>
            </div>
          ) : layoutMode === 'list' ? (
            <div className="space-y-4">
              {displayedItems.map((item) => (
                <ProductListRow
                  key={item.product.id}
                  item={item}
                  categories={snapshot.categories}
                  isFavorite={favoriteProductIds.includes(item.product.id)}
                  isCompared={compareIds.includes(item.product.id)}
                  onToggleFavorite={() => onToggleFavoriteProduct(item.product.id)}
                  onToggleCompare={() => toggleCompare(item.product.id)}
                  onOpenProduct={() => onNavigate(`/produit/${item.product.id}`)}
                  onQuickAdd={() => onAddToCart(item.product, item.variants[0], item.store, 1)}
                />
              ))}
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 gap-5 sm:grid-cols-2 ${
                activeView !== 'favorites' ? 'xl:grid-cols-3' : 'lg:grid-cols-3 xl:grid-cols-4'
              }`}
            >
              {displayedItems.map((item) => (
                <ShopinCatalogCard
                  key={item.product.id}
                  item={item}
                  categories={snapshot.categories}
                  isFavorite={favoriteProductIds.includes(item.product.id)}
                  isCompared={compareIds.includes(item.product.id)}
                  onToggleFavorite={() => onToggleFavoriteProduct(item.product.id)}
                  onToggleCompare={() => toggleCompare(item.product.id)}
                  onOpenProduct={() => onNavigate(`/produit/${item.product.id}`)}
                  onQuickAdd={() => onAddToCart(item.product, item.variants[0], item.store, 1)}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {activeView !== 'favorites' && searchResult.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-6 dark:border-slate-800">
              <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                Page {searchResult.page} sur {searchResult.totalPages} ({searchResult.total} résultats)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={searchResult.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0A2540] hover:border-[#2563EB] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Précédent
                </button>
                <button
                  type="button"
                  disabled={searchResult.page >= searchResult.totalPages}
                  onClick={() => setPage((p) => Math.min(searchResult.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0A2540] hover:border-[#2563EB] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  Suivant
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};

const ShopinCatalogCard: React.FC<{
  item: EnrichedProduct;
  categories: Category[];
  isFavorite: boolean;
  isCompared: boolean;
  onToggleFavorite: () => void;
  onToggleCompare: () => void;
  onOpenProduct: () => void;
  onQuickAdd: () => void;
}> = ({
  item,
  categories,
  isFavorite,
  isCompared,
  onToggleFavorite,
  onToggleCompare,
  onOpenProduct,
  onQuickAdd,
}) => {
  const { product, store, category, variants, totalAvailableStock, minPrice, originalMinPrice, discountPercent, rating } = item;
  const isDigital = product.type === 'digital' || product.type === 'service';
  const outOfStock = !isDigital && totalAvailableStock <= 0;
  const requiresVariantChoice = categorySupportsSizes(category.id, categories);

  return (
    <article className="group flex flex-col rounded-[22px] border border-slate-200/75 bg-white p-3.5 shadow-[0_6px_20px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#7C3AED]/40 hover:shadow-[0_14px_30px_rgba(124,58,237,0.12)] dark:border-slate-800 dark:bg-slate-900">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[16px] bg-[#F4F5F7] dark:bg-slate-800/80">
        <button type="button" onClick={onOpenProduct} className="h-full w-full text-left">
          {(product.images[0] || store.image) ? (
            <img
              src={product.images[0] || store.image}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-400">
              <Package className="h-8 w-8" />
            </div>
          )}
        </button>

        {discountPercent > 0 ? (
          <span className="absolute top-2.5 left-2.5 rounded-lg bg-[#7C3AED] px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
            -{discountPercent}%
          </span>
        ) : product.isNew ? (
          <span className="absolute top-2.5 left-2.5 rounded-lg bg-[#18181B] px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
            Nouveau
          </span>
        ) : null}

        <div className="absolute top-2.5 right-2.5 flex gap-1.5">
          <button
            type="button"
            onClick={onToggleCompare}
            aria-label="Comparer ce produit"
            title="Comparer"
            className={`flex h-8 w-8 items-center justify-center rounded-full shadow-xs transition-colors ${
              isCompared
                ? 'bg-[#7C3AED] text-white'
                : 'bg-white/95 text-[#18181B] hover:bg-white dark:bg-slate-900/90 dark:text-slate-100'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label="Ajouter aux favoris"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#18181B] shadow-xs transition-colors hover:bg-white dark:bg-slate-900/90 dark:text-slate-100"
          >
            <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-[#DC2626] text-[#DC2626]' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-1 pt-3 pb-1">
        <button
          type="button"
          onClick={onOpenProduct}
          className="line-clamp-1 text-left font-display text-sm font-bold text-[#18181B] hover:text-[#7C3AED] dark:text-white dark:hover:text-[#A78BFA]"
        >
          {product.name}
        </button>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="inline-block truncate rounded-md bg-[#F4F4F5] px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {variants.length} option{variants.length > 1 ? 's' : ''} · {product.brand}
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-amber-500">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            {rating.toFixed(1)}
          </span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 pt-3.5">
          <div>
            <p className="font-display text-base font-extrabold tabular-nums text-[#18181B] dark:text-white">
              {formatAriary(minPrice)}
            </p>
            {discountPercent > 0 && (
              <p className="text-[11px] text-slate-400 line-through tabular-nums">
                {formatAriary(originalMinPrice)}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={requiresVariantChoice ? onOpenProduct : onQuickAdd}
            aria-label={requiresVariantChoice ? `Choisir taille pour ${product.name}` : `Ajouter ${product.name}`}
            title={requiresVariantChoice ? 'Choisir taille' : 'Ajouter au panier'}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-[#F4F4F5] px-3 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#7C3AED] hover:text-white disabled:opacity-40 dark:bg-slate-800 dark:text-white dark:hover:bg-[#7C3AED]"
          >
            {requiresVariantChoice ? (
              <span>Choisir</span>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Ajouter</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
};

const HomeShelf: React.FC<{
  title: string;
  subtitle: string;
  actionLabel: string;
  onAction: () => void;
  items: EnrichedProduct[];
  categories: Category[];
  showSponsoredLabel?: boolean;
  translucent?: boolean;
  favoriteProductIds: string[];
  compareIds: string[];
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onOpenProduct: (id: string) => void;
  onAddToCart: (product: Product, variant: ProductVariant, store: Store, qty: number) => void;
}> = ({
  title,
  subtitle,
  actionLabel,
  onAction,
  items,
  categories,
  showSponsoredLabel,
  translucent,
  favoriteProductIds,
  compareIds,
  onToggleFavorite,
  onToggleCompare,
  onOpenProduct,
  onAddToCart,
}) => (
  <section className={translucent ? 'tb-glass-corridor p-6' : undefined}>
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-xl font-bold text-[#0A2540]">{title}</h2>
        <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>
      </div>
      <button type="button" onClick={onAction} className="text-xs font-semibold text-[#2563EB] hover:underline">
        {actionLabel} →
      </button>
    </div>
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <ProductCard
          key={item.product.id}
          translucent={translucent}
          item={item}
          categories={categories}
          showSponsoredLabel={showSponsoredLabel}
          isFavorite={favoriteProductIds.includes(item.product.id)}
          isCompared={compareIds.includes(item.product.id)}
          onToggleFavorite={() => onToggleFavorite(item.product.id)}
          onToggleCompare={() => onToggleCompare(item.product.id)}
          onOpenProduct={() => onOpenProduct(item.product.id)}
          onQuickAdd={() => onAddToCart(item.product, item.variants[0], item.store, 1)}
        />
      ))}
    </div>
  </section>
);

const ProductCard: React.FC<{
  item: EnrichedProduct;
  categories: Category[];
  showSponsoredLabel?: boolean;
  translucent?: boolean;
  isFavorite: boolean;
  isCompared: boolean;
  onToggleFavorite: () => void;
  onToggleCompare?: () => void;
  onOpenProduct: () => void;
  onQuickAdd: () => void;
}> = ({
  item,
  categories,
  showSponsoredLabel,
  isFavorite,
  isCompared,
  onToggleFavorite,
  onToggleCompare,
  onOpenProduct,
  onQuickAdd,
}) => {
  const { product, store, category, totalAvailableStock, minPrice, originalMinPrice, discountPercent, rating, reviewCount } = item;
  const isDigital = product.type === 'digital' || product.type === 'service';
  const lowStock = !isDigital && totalAvailableStock > 0 && totalAvailableStock <= 5;
  const outOfStock = !isDigital && totalAvailableStock <= 0;
  const requiresVariantChoice = categorySupportsSizes(category.id, categories);

  const statusTag =
    discountPercent > 0
      ? { label: `-${discountPercent}%`, cls: 'bg-[#0A2540] text-[#FACC15]' }
      : showSponsoredLabel && product.isSponsored
        ? { label: 'Sponsorisé', cls: 'bg-[#0A2540]/85 text-[#FACC15]' }
        : product.isNew
          ? { label: 'Nouveau', cls: 'bg-[#2563EB] text-white' }
          : null;

  return (
    <article className="tb-product-card group flex flex-col overflow-hidden">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F4F6FA] dark:bg-slate-800/80">
        <button type="button" onClick={onOpenProduct} className="h-full w-full text-left">
          {(product.images[0] || store.image) ? (
            <img
              src={product.images[0] || store.image}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-400">
              <Package className="h-8 w-8" />
            </div>
          )}
        </button>

        {statusTag && (
          <span
            className={`absolute top-3 left-3 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${statusTag.cls}`}
          >
            {statusTag.label}
          </span>
        )}

        <div className="absolute top-3 right-3 flex gap-1.5">
          {onToggleCompare && (
            <button
              type="button"
              onClick={onToggleCompare}
              aria-label="Comparer ce produit"
              title="Comparer"
              className={`rounded-full p-1.5 shadow-sm transition-colors ${
                isCompared
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white/95 text-[#0A2540] hover:bg-white dark:bg-slate-900/90 dark:text-slate-100'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label="Ajouter aux favoris"
            className="rounded-full bg-white/95 p-1.5 text-[#0A2540] shadow-sm transition-colors hover:bg-white dark:bg-slate-900/90 dark:text-slate-100"
          >
            <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-[#DC2626] text-[#DC2626]' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="truncate font-semibold uppercase tracking-wider">
            {product.brand} · {category.name}
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#0A2540] dark:text-slate-200">
            <Star className="h-3 w-3 fill-[#FACC15] text-[#FACC15]" />
            {rating.toFixed(1)}
            <span className="font-normal text-slate-400">({reviewCount})</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenProduct}
          className="mt-1.5 line-clamp-2 text-left font-display text-[15px] font-semibold leading-snug text-[#0A2540] hover:text-[#2563EB] dark:text-slate-100 dark:hover:text-[#60A5FA]"
        >
          {product.name}
        </button>

        <p className="mt-1 truncate text-[11px] text-slate-400 dark:text-slate-500">
          {store.name} · {store.city}
        </p>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-medium">
          <span className="inline-flex items-center gap-1 rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-300">
            <BadgeCheck className="h-3 w-3" />
            Boutique vérifiée
          </span>
          {typeof product.salesCount === 'number' && product.salesCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <ShoppingCart className="h-3 w-3" />
              {product.salesCount} vendus
            </span>
          )}
          {product.deliveryEstimate && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Truck className="h-3 w-3" />
              {product.deliveryEstimate}
            </span>
          )}
          {product.returnPolicy && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <RotateCcw className="h-3 w-3" />
              Retour
            </span>
          )}
          {product.warranty && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <ShieldCheck className="h-3 w-3" />
              Garantie
            </span>
          )}
        </div>

        <div className="mt-auto flex items-end justify-between border-t border-slate-100 pt-3.5 dark:border-slate-800">
          <div>
            <div className="flex items-baseline gap-2">
              <p className="text-[15px] font-bold tabular-nums text-[#0A2540] dark:text-white">
                {formatAriary(minPrice)}
              </p>
              {discountPercent > 0 && (
                <span className="text-[11px] text-slate-400 line-through tabular-nums">
                  {formatAriary(originalMinPrice)}
                </span>
              )}
            </div>
            <p
              className={`mt-0.5 text-[11px] font-medium tabular-nums ${
                isDigital
                  ? 'text-[#6D28D9] dark:text-violet-400'
                  : outOfStock
                    ? 'text-[#DC2626] dark:text-red-400'
                    : lowStock
                      ? 'text-[#F97316]'
                      : 'text-[#16A34A] dark:text-emerald-400'
              }`}
            >
              {isDigital
                ? 'Numérique immédiat'
                : outOfStock
                  ? 'Rupture'
                  : lowStock
                    ? `Stock limité (${totalAvailableStock})`
                    : 'En stock'}
            </p>
          </div>
          <button
            type="button"
            disabled={outOfStock}
            onClick={requiresVariantChoice ? onOpenProduct : onQuickAdd}
            className="shrink-0 whitespace-nowrap rounded-lg bg-[#0A2540] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:opacity-40 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
          >
            {requiresVariantChoice ? 'Choisir' : 'Ajouter'}
          </button>
        </div>
      </div>
    </article>
  );
};

const ProductListRow: React.FC<{
  item: EnrichedProduct;
  categories: Category[];
  isFavorite: boolean;
  isCompared: boolean;
  onToggleFavorite: () => void;
  onToggleCompare: () => void;
  onOpenProduct: () => void;
  onQuickAdd: () => void;
}> = ({ item, categories, isFavorite, isCompared, onToggleFavorite, onToggleCompare, onOpenProduct, onQuickAdd }) => {
  const { product, store, category, totalAvailableStock, minPrice, originalMinPrice, discountPercent, rating, reviewCount } = item;
  const isDigital = product.type === 'digital' || product.type === 'service';
  const outOfStock = !isDigital && totalAvailableStock <= 0;
  const requiresVariantChoice = categorySupportsSizes(category.id, categories);

  return (
    <article className="tb-card tb-card-hover flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={onOpenProduct}
        className="h-36 w-full shrink-0 overflow-hidden rounded-xl bg-[#F1F5F9] sm:h-28 sm:w-40"
      >
        {(product.images[0] || store.image) ? (
          <img
            src={product.images[0] || store.image}
            alt={product.name}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-400">
            <Package className="h-7 w-7" />
          </div>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>
            {product.brand} · {category.name} · {store.name} ({store.city})
          </span>
          <span className="inline-flex items-center gap-0.5 font-semibold text-[#0A2540]">
            <Star className="h-3 w-3 fill-[#FACC15] text-[#FACC15]" />
            {rating.toFixed(1)} ({reviewCount})
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-300">
            <BadgeCheck className="h-3 w-3" />
            Vérifiée
          </span>
          {typeof product.salesCount === 'number' && product.salesCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <ShoppingCart className="h-3 w-3" />
              {product.salesCount} vendus
            </span>
          )}
          {product.deliveryEstimate && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Truck className="h-3 w-3" />
              {product.deliveryEstimate}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenProduct}
          className="mt-1 text-left font-display text-base font-bold text-[#0A2540] hover:text-[#2563EB]"
        >
          {product.name}
        </button>
        <p className="mt-1 line-clamp-2 text-xs text-slate-500">{product.description}</p>
        <p className="mt-1 font-mono text-[11px] text-slate-400">
          Réf. {product.reference} · SKU {product.sku}
          {product.volumeTiers && product.volumeTiers.length > 0 ? ' · Tarifs dégressifs B2B disponibles' : ''}
        </p>
      </div>

      <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-lg font-bold tabular-nums text-[#0A2540]">
            {formatAriary(minPrice)}
          </span>
          {discountPercent > 0 && (
            <span className="text-xs text-slate-400 line-through tabular-nums">{formatAriary(originalMinPrice)}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleCompare}
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
              isCompared ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]' : 'border-[#E2E8F0]'
            }`}
          >
            Comparer
          </button>
          <button
            type="button"
            onClick={onToggleFavorite}
            className="rounded-xl border border-[#E2E8F0] p-1.5"
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-[#DC2626] text-[#DC2626]' : 'text-slate-500'}`} />
          </button>
          <button
            type="button"
            disabled={outOfStock}
            onClick={requiresVariantChoice ? onOpenProduct : onQuickAdd}
            className="tb-active-btn rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            {requiresVariantChoice ? 'Choisir taille' : 'Ajouter'}
          </button>
        </div>
      </div>
    </article>
  );
};
