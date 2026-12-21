import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Heart,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { formatAriary, getEffectiveVariantPrice } from '../../../../shared/rules.ts';
import type { Product } from '../../../../shared/types.ts';
import type { StorefrontProps } from './types.ts';

export const DigiMediaStorefront: React.FC<StorefrontProps> = ({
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
  onAddToCart,
  contactFormSlot,
}) => {
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [promoOnly, setPromoOnly] = useState<boolean>(false);
  const [row1Offset, setRow1Offset] = useState<number>(0);

  const heroProducts = useMemo(() => {
    const picks = storeProducts.filter((p) => p.isBestSeller || p.isNew || (p.discountPercent ?? 0) > 0);
    return (picks.length >= 4 ? picks : storeProducts).slice(0, 4);
  }, [storeProducts]);

  const featuredGuides = useMemo(() => {
    const list = storeProducts.slice(0, 8);
    if (list.length <= 3) return list;
    const start = row1Offset % list.length;
    const out: Product[] = [];
    for (let i = 0; i < Math.min(3, list.length); i++) {
      out.push(list[(start + i) % list.length]);
    }
    return out;
  }, [storeProducts, row1Offset]);

  const displayedProducts = useMemo(() => {
    return storeProducts.filter((prod) => {
      if (selectedCatId && prod.categoryId !== selectedCatId) return false;
      if (promoOnly && !(prod.discountPercent && prod.discountPercent > 0)) return false;
      return true;
    });
  }, [storeProducts, selectedCatId, promoOnly]);

  const blueBandProduct = heroProducts[2] || storeProducts[2] || storeProducts[0];
  const darkBandProduct = heroProducts[3] || storeProducts[3] || storeProducts[1] || storeProducts[0];

  function renderSwissStudioCard(prod: Product) {
    const variant = snapshot.variants.find((v) => v.productId === prod.id);
    if (!variant) return null;
    const price = getEffectiveVariantPrice(variant);
    const hasPromo = price < variant.price;
    const category = snapshot.categories.find((c) => c.id === prod.categoryId);

    return (
      <article
        key={prod.id}
        className="group flex flex-col justify-between rounded-sm border border-slate-200/80 bg-[#F3F4F6] p-4 transition-colors hover:border-[#146EF5] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-[#3B82F6]"
      >
        <div className="flex items-start justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
          <span className="truncate text-slate-500 dark:text-slate-400">
            {category?.name || prod.brand}
          </span>
          <div className="shrink-0 text-right tabular-nums">
            <span className="font-bold text-[#0B0B0D] dark:text-white">{formatAriary(price)}</span>
            {hasPromo && (
              <span className="ml-1.5 text-slate-400 line-through">{formatAriary(variant.price)}</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenProduct(prod.id)}
          className="my-5 aspect-[4/3] w-full overflow-hidden rounded-xs bg-white/80 dark:bg-slate-800"
        >
          {(prod.images[0] || store.image) && (
            <img
              src={prod.images[0] || store.image}
              alt={prod.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          )}
        </button>

        <div className="flex items-end justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => onOpenProduct(prod.id)}
            className="line-clamp-2 text-left font-display text-xs font-bold leading-snug text-[#0B0B0D] hover:text-[#146EF5] dark:text-slate-100 dark:hover:text-[#60A5FA]"
          >
            {prod.name}
          </button>
          <button
            type="button"
            onClick={() => onAddToCart(prod, variant, store, 1)}
            className="shrink-0 rounded-xs bg-[#0B0B0D] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#146EF5] dark:bg-[#146EF5] dark:hover:bg-[#2563EB]"
          >
            Ajouter
          </button>
        </div>
      </article>
    );
  }

  function renderFloatingDarkSpotCard(prod?: Product) {
    if (!prod) return null;
    const variant = snapshot.variants.find((v) => v.productId === prod.id);
    if (!variant) return null;
    const price = getEffectiveVariantPrice(variant);
    const category = snapshot.categories.find((c) => c.id === prod.categoryId);

    return (
      <button
        type="button"
        onClick={() => onOpenProduct(prod.id)}
        className="flex h-36 w-48 flex-col justify-between border border-white/15 bg-[#101114]/95 p-3.5 text-left text-white shadow-2xl backdrop-blur-md transition-transform hover:-translate-y-0.5 hover:border-[#146EF5]"
      >
        <div className="flex items-start justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
          <span className="truncate text-slate-400">{category?.name || 'DIGITAL'}</span>
          <span className="shrink-0 tabular-nums text-white">{formatAriary(price)}</span>
        </div>
        <div>
          <p className="line-clamp-2 font-display text-xs font-bold leading-snug text-white">
            {prod.name}
          </p>
          <p className="mt-1 text-[10px] text-[#60A5FA]">Voir l’édition →</p>
        </div>
      </button>
    );
  }

  return (
    <div className="bg-white text-[#0B0B0D] dark:bg-slate-950 dark:text-slate-100">
      {/* 1. Webflow-Style Crisp Editorial Sub-Bar */}
      <div className="border-b border-slate-200 bg-white text-[11px] dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4 font-bold uppercase tracking-wider">
            <button
              type="button"
              onClick={onBackToDirectory}
              className="text-slate-500 transition-colors hover:text-[#0B0B0D] dark:text-slate-400 dark:hover:text-white"
            >
              ← Annuaire
            </button>
            <a
              href="#digimedia-catalog"
              className="text-[#0B0B0D] hover:text-[#146EF5] dark:text-white"
            >
              Catalogue ({storeProducts.length})
            </a>
          </div>

          <div className="flex items-center gap-2 font-display text-xs font-extrabold uppercase tracking-[0.16em]">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-xs bg-[#146EF5] text-[11px] font-black text-white">
              D
            </span>
            <span>DIGIMEDIA STORE</span>
          </div>

          <div className="flex items-center gap-3 font-bold uppercase tracking-wider">
            <button
              type="button"
              onClick={onToggleContact}
              className="hidden sm:inline-flex items-center gap-1 text-slate-600 hover:text-[#146EF5] dark:text-slate-300"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Contact
            </button>
            <button
              type="button"
              onClick={onOpenAdvancedSearch}
              className="hidden md:inline text-slate-600 hover:text-[#146EF5] dark:text-slate-300"
            >
              Filtres
            </button>
            <button
              type="button"
              onClick={onToggleFavoriteStore}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[10px] transition-colors ${
                isFav
                  ? 'bg-[#146EF5] text-white'
                  : 'border border-slate-300 text-[#0B0B0D] hover:border-[#0B0B0D] dark:border-slate-700 dark:text-slate-200'
              }`}
            >
              <Heart className={`h-3 w-3 ${isFav ? 'fill-white' : ''}`} />
              {isFav ? 'Suivie' : 'Suivre'}
            </button>
          </div>
        </div>
      </div>

      {/* 2. 50/50 Electric Cobalt Blue & Obsidian Black Split Hero */}
      <section className="relative overflow-hidden bg-[#0B0B0D] text-white">
        <div className="grid min-h-[420px] grid-cols-1 lg:min-h-[480px] lg:grid-cols-2">
          {/* Left Cobalt Blue Panel */}
          <div className="relative flex flex-col justify-between overflow-hidden bg-[#146EF5] p-6 sm:p-10">
            {store.image && (
              <img
                src={store.image}
                alt={store.name}
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-luminosity"
              />
            )}
            <div className="relative z-10 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.15em] text-blue-100">
              <span>{store.specialty}</span>
              <span>★ {(store.rating ?? 4.9).toFixed(1)} · Accès instantané</span>
            </div>
            <div className="relative z-10 mt-12 self-end">
              {renderFloatingDarkSpotCard(heroProducts[0])}
            </div>
          </div>

          {/* Right Deep Obsidian Panel */}
          <div className="relative flex flex-col justify-between overflow-hidden bg-[#0B0B0D] p-6 sm:p-10">
            <div className="relative z-10">
              {renderFloatingDarkSpotCard(heroProducts[1])}
            </div>
            <div className="relative z-10 mt-8 max-w-md self-end text-right">
              <p className="text-xs leading-relaxed text-slate-300">{store.description}</p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <a
                  href="#digimedia-catalog"
                  className="bg-white px-5 py-2 text-[11px] font-bold uppercase tracking-wider text-[#0B0B0D] transition-colors hover:bg-[#146EF5] hover:text-white"
                >
                  Explorer les éditions
                </a>
                <button
                  type="button"
                  onClick={onToggleContact}
                  className="border border-white/25 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-white/10"
                >
                  Support 7j/7
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Centered Oversized Graphic Display Title spanning the split */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden items-center justify-center lg:flex"
        >
          <span className="font-display text-[96px] font-extrabold uppercase tracking-[0.06em] text-white/95 drop-shadow-[0_8px_24px_rgba(0,0,0,0.35)] xl:text-[124px]">
            DIGIMEDIA
          </span>
        </div>
      </section>

      {contactOpen && (
        <div className="mx-auto max-w-[1400px] px-4 pt-8 sm:px-6 lg:px-8">{contactFormSlot}</div>
      )}

      {/* 3. Editorial Studio Row #1 — Ebooks & Manuels Techniques (with View All + Prev/Next arrows) */}
      <section className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#0B0B0D] dark:text-white sm:text-2xl">
            Éditions Techniques
          </h2>
          <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider">
            <a
              href="#digimedia-catalog"
              className="text-[#0B0B0D] hover:text-[#146EF5] dark:text-slate-200"
            >
              Tout voir
            </a>
            <button
              type="button"
              aria-label="Produits précédents"
              onClick={() => setRow1Offset((prev) => (prev - 1 + storeProducts.length) % Math.max(1, storeProducts.length))}
              className="p-1 text-slate-500 transition-colors hover:text-[#0B0B0D] dark:hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Produits suivants"
              onClick={() => setRow1Offset((prev) => (prev + 1) % Math.max(1, storeProducts.length))}
              className="p-1 text-slate-500 transition-colors hover:text-[#0B0B0D] dark:hover:text-white"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {featuredGuides.map((prod) => renderSwissStudioCard(prod))}
        </div>
      </section>

      {/* 4. Full-Bleed Electric Blue Showcase Band ("BUILD IN STYLE" → "CRÉER EN STYLE") */}
      <section className="bg-[#146EF5] py-14 text-white sm:py-20">
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-8 lg:col-span-6">
            <h2 className="font-display text-5xl font-extrabold uppercase leading-[0.94] tracking-tight text-white sm:text-6xl lg:text-[72px]">
              CRÉER
              <br />
              EN STYLE
            </h2>
            {renderFloatingDarkSpotCard(blueBandProduct)}
          </div>

          <div className="lg:col-span-6">
            <div className="relative overflow-hidden border border-white/20 bg-[#0B0B0D] p-5 shadow-2xl">
              <div className="aspect-[16/10] w-full overflow-hidden">
                {(blueBandProduct?.images[0] || store.image) && (
                  <img
                    src={blueBandProduct?.images[0] || store.image}
                    alt={blueBandProduct?.name || store.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-90"
                  />
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#60A5FA]">
                    ÉDITION PDF &amp; EPUB
                  </p>
                  <p className="font-display text-base font-bold text-white">
                    {blueBandProduct?.name || 'Guides Architecture & Commerce'}
                  </p>
                </div>
                {blueBandProduct && (
                  <button
                    type="button"
                    onClick={() => onOpenProduct(blueBandProduct.id)}
                    className="bg-white px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-[#0B0B0D] hover:bg-blue-50"
                  >
                    Découvrir →
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Complete Filterable Digital Catalog ("Modèles, Playbooks & Ressources") */}
      <section id="digimedia-catalog" className="mx-auto max-w-[1400px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#0B0B0D] dark:text-white sm:text-2xl">
              Ressources &amp; Catalogue complet ({displayedProducts.length})
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ebooks, manuels techniques, modèles Excel/XLSX et guides conformes Madagascar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedCatId('');
                setPromoOnly(false);
              }}
              className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                !selectedCatId && !promoOnly
                  ? 'bg-[#0B0B0D] text-white dark:bg-[#146EF5]'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0B0B0D] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Tous
            </button>
            {storeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCatId(selectedCatId === cat.id ? '' : cat.id)}
                className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  selectedCatId === cat.id
                    ? 'bg-[#146EF5] text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0B0B0D] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {cat.name}
              </button>
            ))}
            {storePromos.length > 0 && (
              <button
                type="button"
                onClick={() => setPromoOnly((v) => !v)}
                className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  promoOnly
                    ? 'bg-[#146EF5] text-white'
                    : 'border border-slate-200 bg-white text-[#146EF5] hover:border-[#146EF5] dark:border-slate-700 dark:bg-slate-900 dark:text-[#60A5FA]'
                }`}
              >
                Promos ({storePromos.length})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {displayedProducts.map((prod) => renderSwissStudioCard(prod))}
        </div>
      </section>

      {/* 6. Full-Bleed Deep Obsidian Contrast Band ("ON THE GO" → "ACCÈS 24/7") */}
      <section className="bg-[#0B0B0D] py-16 text-white sm:py-20">
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-6 lg:col-span-7">
            <div className="relative overflow-hidden border border-white/10 bg-[#141519]">
              {(darkBandProduct?.images[0] || store.image) && (
                <img
                  src={darkBandProduct?.images[0] || store.image}
                  alt={darkBandProduct?.name || store.name}
                  referrerPolicy="no-referrer"
                  className="aspect-[16/9] w-full object-cover opacity-80"
                />
              )}
              <div className="p-4 sm:absolute sm:bottom-4 sm:left-4 sm:p-0">
                {renderFloatingDarkSpotCard(darkBandProduct)}
              </div>
            </div>
          </div>

          <div className="space-y-6 text-right lg:col-span-5">
            <h2 className="font-display text-5xl font-extrabold uppercase leading-[0.94] tracking-tight text-white sm:text-6xl lg:text-[72px]">
              ACCÈS
              <br />
              INSTANT
              <br />
              24 / 7
            </h2>
            <p className="ml-auto max-w-sm text-xs leading-relaxed text-slate-400">
              Téléchargement immédiat dès confirmation, formats PDF &amp; EPUB sans DRM restrictif et
              facture entreprise conforme.
            </p>
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={onToggleContact}
                className="bg-white px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#0B0B0D] transition-colors hover:bg-[#146EF5] hover:text-white"
              >
                {contactOpen ? 'Fermer le support' : 'Contacter DigiMedia'}
              </button>
              <button
                type="button"
                onClick={onOpenAdvancedSearch}
                className="border border-white/25 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-white/10"
              >
                Recherche avancée
              </button>
            </div>
          </div>
        </div>

        {/* Slim Editorial Footer Meta inside Dark Anchor */}
        <div className="mx-auto mt-12 flex max-w-[1400px] flex-wrap items-center justify-between gap-4 border-t border-white/10 px-4 pt-6 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1 text-white">
              <Download className="h-3.5 w-3.5 text-[#146EF5]" />
              Téléchargement instantané
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-[#146EF5]" />
              {store.address}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3.5 w-3.5 text-[#146EF5]" />
              {store.phone}
            </span>
            <span className="inline-flex items-center gap-1 text-[#60A5FA]">
              <Sparkles className="h-3.5 w-3.5" />
              Mises à jour incluses
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
