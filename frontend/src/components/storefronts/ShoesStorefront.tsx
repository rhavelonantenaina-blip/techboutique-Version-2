import React, { useMemo, useState } from 'react';
import { Clock, Heart, MapPin, MessageCircle, Phone, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { formatAriary, getEffectiveVariantPrice } from '../../../../shared/rules.ts';
import type { StorefrontProps } from './types.ts';

const COLOR_HEX_MAP: Record<string, string> = {
  'Blanc Cassé': '#F3F4F6',
  'Noir Mat': '#18181B',
  'Gris Ardoise': '#64748B',
  Cognac: '#9A5B25',
};

export const ShoesStorefront: React.FC<StorefrontProps> = ({
  store,
  snapshot,
  storeProducts,
  storePromos,
  storeCategories,
  isFav,
  contactOpen,
  onBackToDirectory,
  onToggleFavoriteStore,
  onToggleContact,
  onOpenProduct,
  onOpenAdvancedSearch,
  contactFormSlot,
}) => {
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [promoOnly, setPromoOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc' | 'newest'>('default');

  const categoryMap = useMemo(
    () => new Map(snapshot.categories.map((c) => [c.id, c])),
    [snapshot.categories],
  );

  const variantsByProduct = useMemo(() => {
    const map = new Map<string, typeof snapshot.variants>();
    for (const v of snapshot.variants) {
      if (v.storeId !== store.id) continue;
      const list = map.get(v.productId) ?? [];
      list.push(v);
      map.set(v.productId, list);
    }
    return map;
  }, [snapshot.variants, store.id]);

  const availableSizes = useMemo(() => {
    const sizes = new Set<string>();
    for (const prod of storeProducts) {
      for (const v of variantsByProduct.get(prod.id) ?? []) {
        if (v.size) sizes.add(v.size);
      }
    }
    return Array.from(sizes).sort();
  }, [storeProducts, variantsByProduct]);

  const availableColors = useMemo(() => {
    const colors = new Set<string>();
    for (const prod of storeProducts) {
      for (const v of variantsByProduct.get(prod.id) ?? []) {
        if (v.color) colors.add(v.color);
      }
    }
    return Array.from(colors);
  }, [storeProducts, variantsByProduct]);

  const filteredShoes = useMemo(() => {
    const list = storeProducts.filter((prod) => {
      if (selectedCatId && prod.categoryId !== selectedCatId) return false;
      if (promoOnly && !(prod.discountPercent && prod.discountPercent > 0)) return false;
      const pVars = variantsByProduct.get(prod.id) ?? [];
      if (selectedSize && !pVars.some((v) => v.size === selectedSize)) return false;
      if (selectedColor && !pVars.some((v) => v.color === selectedColor)) return false;
      return true;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => (a.promoPrice ?? a.price) - (b.promoPrice ?? b.price));
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => (b.promoPrice ?? b.price) - (a.promoPrice ?? a.price));
    }
    if (sortBy === 'newest') {
      return [...list].sort((a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)));
    }
    return list;
  }, [storeProducts, selectedCatId, promoOnly, selectedSize, selectedColor, sortBy, variantsByProduct]);

  const hasActiveFilters = Boolean(selectedCatId || selectedSize || selectedColor || promoOnly);

  function resetFilters() {
    setSelectedCatId('');
    setSelectedSize('');
    setSelectedColor('');
    setPromoOnly(false);
    setSortBy('default');
  }

  return (
    <div className="bg-white">
      <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {/* Top Utility Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <button
            type="button"
            onClick={onBackToDirectory}
            className="store-themed-text font-semibold hover:underline"
          >
            ← Retour à l’annuaire des boutiques
          </button>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <MapPin className="store-themed-text h-3.5 w-3.5" />
              {store.address || store.city}
            </span>
            <span className="inline-flex items-center gap-1">
              <Phone className="store-themed-text h-3.5 w-3.5" />
              {store.phone}
            </span>
          </div>
        </div>

        {/* High-Contrast Black + Sport Orange Header (FootballSport-inspired) */}
        <section className="overflow-hidden rounded-xl border border-[#0F172A] shadow-sm">
          {/* Pitch Black Brand Banner */}
          <div className="flex flex-col justify-between gap-6 bg-[#0F172A] px-6 py-6 text-white lg:flex-row lg:items-center">
            <div className="flex items-center gap-5">
              {store.image && (
                <div className="hidden h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-white/15 sm:block">
                  <img
                    src={store.image}
                    alt={store.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#FB923C]">
                  Chaussures, Sneakers &amp; Ville · ★ {(store.rating ?? 4.7).toFixed(1)} · Rép.{' '}
                  {store.responseRate ?? 96}%
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  {store.name}
                </h1>
                <p className="mt-1 max-w-xl text-xs text-slate-300">{store.description}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleContact}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Contacter
              </button>
              <button
                type="button"
                onClick={onToggleFavoriteStore}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                  isFav ? 'bg-[#EA580C] text-white' : 'bg-white text-[#0F172A] hover:bg-slate-100'
                }`}
              >
                <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-white' : ''}`} />
                {isFav ? 'Boutique suivie' : 'Suivre'}
              </button>
            </div>
          </div>

          {/* Sport Orange Horizontal Category Strip */}
          <div className="store-themed-bar flex flex-wrap items-center justify-between gap-2 px-6 py-2.5 text-white">
            <div className="flex flex-wrap items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedCatId('');
                  setPromoOnly(false);
                }}
                className={`rounded-md px-3 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  !selectedCatId && !promoOnly
                    ? 'bg-[#0F172A] text-white'
                    : 'text-white/95 hover:bg-black/15'
                }`}
              >
                Toutes
              </button>
              {storeCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setPromoOnly(false);
                    setSelectedCatId(selectedCatId === cat.id ? '' : cat.id);
                  }}
                  className={`rounded-md px-3 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    selectedCatId === cat.id
                      ? 'bg-[#0F172A] text-white'
                      : 'text-white/95 hover:bg-black/15'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
              {storePromos.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCatId('');
                    setPromoOnly((v) => !v);
                  }}
                  className={`rounded-md px-3 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    promoOnly ? 'bg-[#0F172A] text-white' : 'text-white/95 hover:bg-black/15'
                  }`}
                >
                  Promos ({storePromos.length})
                </button>
              )}
            </div>
            <span className="text-[11px] font-bold uppercase tracking-wider tabular-nums">
              {filteredShoes.length} modèles
            </span>
          </div>
        </section>

        {contactOpen && contactFormSlot}

        {/* Catalog Heading + Sort Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <p className="text-xs text-slate-400">
              TechBoutique › Chaussures &amp; Baskets › <span className="text-[#0F172A]">{store.name}</span>
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#0F172A]">
              {selectedCatId
                ? categoryMap.get(selectedCatId)?.name
                : promoOnly
                  ? 'Chaussures en promotion'
                  : 'Rayon Chaussures & Baskets'}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Trier les chaussures"
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
            >
              <option value="default">Trier : Par défaut</option>
              <option value="price_asc">Prix croissant</option>
              <option value="price_desc">Prix décroissant</option>
              <option value="newest">Nouveautés en premier</option>
            </select>
            <button
              type="button"
              onClick={onOpenAdvancedSearch}
              className="hidden rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#EA580C] sm:inline-flex"
            >
              Recherche avancée
            </button>
          </div>
        </div>

        {/* Left Faceted Sidebar + 4-Column Footwear Grid */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Faceted Left Filter Panel */}
          <aside className="space-y-6 lg:col-span-3">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-5">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Modèles : <span className="tabular-nums text-[#0F172A]">{filteredShoes.length}</span>
                  </p>
                  <p className="text-xs font-bold text-[#0F172A]">Filtrer par</p>
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:border-[#EA580C] hover:text-[#EA580C]"
                  >
                    <X className="h-3 w-3" />
                    Effacer
                  </button>
                )}
              </div>

              {/* Category Facet */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">Catégorie</h3>
                <div className="mt-2.5 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCatId('')}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                      !selectedCatId
                        ? 'bg-[#0F172A] font-semibold text-white'
                        : 'text-slate-600 hover:bg-white hover:text-[#0F172A]'
                    }`}
                  >
                    <span>Toutes les chaussures</span>
                    <span className="tabular-nums text-[11px] opacity-80">{storeProducts.length}</span>
                  </button>
                  {storeCategories.map((cat) => {
                    const count = storeProducts.filter((p) => p.categoryId === cat.id).length;
                    const active = selectedCatId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCatId(active ? '' : cat.id)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-[#0F172A] font-semibold text-white'
                            : 'text-slate-600 hover:bg-white hover:text-[#0F172A]'
                        }`}
                      >
                        <span className="truncate">{cat.name}</span>
                        <span className="tabular-nums text-[11px] opacity-80">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* EU Shoe Sizes Grid */}
              <div className="border-t border-[#E2E8F0] pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">Pointure EU</h3>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {availableSizes.map((sz) => {
                    const active = selectedSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSelectedSize(active ? '' : sz)}
                        className={`rounded-lg border py-1.5 text-xs font-bold tabular-nums transition-all ${
                          active
                            ? 'border-[#EA580C] bg-[#EA580C] text-white'
                            : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#EA580C]'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Color Swatches Grid */}
              <div className="border-t border-[#E2E8F0] pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">Couleur</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {availableColors.map((col) => {
                    const active = selectedColor === col;
                    const swatch = COLOR_HEX_MAP[col] || '#CBD5E1';
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setSelectedColor(active ? '' : col)}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-all ${
                          active
                            ? 'border-[#EA580C] bg-orange-50 text-[#EA580C]'
                            : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-xs border border-slate-300"
                          style={{ backgroundColor: swatch }}
                        />
                        <span className="truncate">{col}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Promo Toggle & Store Essayage SLA */}
              <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={promoOnly}
                    onChange={(e) => setPromoOnly(e.target.checked)}
                    className="accent-[#EA580C]"
                  />
                  Promotions uniquement
                </label>

                <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-[11px] text-slate-600 space-y-1.5">
                  <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                    <Clock className="h-3.5 w-3.5 text-[#EA580C]" />
                    Essayage Analakely · Click &amp; Collect 2h
                  </p>
                  <p className="flex items-center gap-1.5">
                    <RotateCcw className="h-3.5 w-3.5 text-[#16A34A]" />
                    Échange pointure garanti 14 jours
                  </p>
                  {store.verified && (
                    <p className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                      Vendeur vérifié · {store.openingHours}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </aside>

          {/* Right 4-Column Shoe Grid */}
          <div className="lg:col-span-9">
            {filteredShoes.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-12 text-center">
                <p className="font-display text-base font-bold text-[#0F172A]">
                  Aucune paire ne correspond à ces filtres.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Essayez une autre pointure ou réinitialisez vos critères.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-4 rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C]"
                >
                  Réinitialiser les filtres
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredShoes.map((prod) => {
                  const pVars = variantsByProduct.get(prod.id) ?? [];
                  const primaryVar = pVars[0];
                  if (!primaryVar) return null;
                  const price = getEffectiveVariantPrice(primaryVar);
                  const hasPromo = price < primaryVar.price;
                  const cat = categoryMap.get(prod.categoryId);
                  const uniqueColorsCount = new Set(pVars.map((v) => v.color).filter(Boolean)).size;

                  return (
                    <article
                      key={prod.id}
                      className="group flex flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white transition-all duration-150 hover:-translate-y-0.5 hover:border-[#EA580C]/60 hover:shadow-md"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProduct(prod.id)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-[#F4F4F5]"
                      >
                        {(prod.images[0] || store.image) && (
                          <img
                            src={prod.images[0] || store.image}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        )}
                        {hasPromo ? (
                          <span className="absolute top-2.5 right-2.5 bg-[#EA580C] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            PROMO
                          </span>
                        ) : prod.isNew ? (
                          <span className="absolute top-2.5 right-2.5 bg-[#0F172A] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            NOUVEAU
                          </span>
                        ) : null}
                      </button>

                      <div className="flex flex-1 flex-col p-4">
                        <button
                          type="button"
                          onClick={() => onOpenProduct(prod.id)}
                          className="text-left font-display text-sm font-bold text-[#0F172A] hover:text-[#EA580C]"
                        >
                          {prod.name}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {prod.brand} · {cat?.name || 'Chaussures'}
                        </p>

                        <div className="mt-2.5 flex items-baseline gap-2">
                          <span className="text-sm font-extrabold tabular-nums text-[#0F172A]">
                            {formatAriary(price)}
                          </span>
                          {hasPromo && (
                            <span className="text-xs text-slate-400 line-through tabular-nums">
                              {formatAriary(primaryVar.price)}
                            </span>
                          )}
                        </div>

                        <div className="mt-auto flex items-center justify-between border-t border-[#E2E8F0] pt-3">
                          <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                            {uniqueColorsCount} {uniqueColorsCount > 1 ? 'coloris' : 'coloris'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenProduct(prod.id)}
                            className="rounded-lg bg-[#EA580C] px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#C2410C]"
                          >
                            Choisir pointure
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
