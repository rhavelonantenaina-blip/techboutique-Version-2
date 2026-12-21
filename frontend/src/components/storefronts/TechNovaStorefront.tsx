import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Headphones,
  Heart,
  Laptop,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import { categorySupportsSizes, formatAriary, getEffectiveVariantPrice } from '../../../../shared/rules.ts';
import type { Product, ProductVariant } from '../../../../shared/types.ts';
import type { StorefrontProps } from './types.ts';

const COLOR_SWATCH_MAP: Record<string, string> = {
  'Gris Sidéral': '#4B5563',
  'Argent Anodisé': '#CBD5E1',
  'Noir Graphite': '#111827',
  'Blanc Mat': '#F8FAFC',
  'Bleu Nuit': '#0F172A',
};

function getColorHex(colorName?: string): string {
  if (!colorName) return '#334155';
  if (COLOR_SWATCH_MAP[colorName]) return COLOR_SWATCH_MAP[colorName];
  const lower = colorName.toLowerCase();
  if (lower.includes('argent') || lower.includes('silver')) return '#CBD5E1';
  if (lower.includes('gris')) return '#64748B';
  if (lower.includes('noir')) return '#111827';
  if (lower.includes('blanc')) return '#F8FAFC';
  if (lower.includes('bleu')) return '#2563EB';
  return '#334155';
}

export const TechNovaStorefront: React.FC<StorefrontProps> = ({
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
  const [selectedColorByProduct, setSelectedColorByProduct] = useState<Record<string, string>>({});
  const [flashSecondsLeft, setFlashSecondsLeft] = useState<number>(3 * 86400 + 14 * 3600 + 28 * 60 + 45);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFlashSecondsLeft((prev) => (prev > 0 ? prev - 1 : 3 * 86400));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const flashDays = Math.floor(flashSecondsLeft / 86400);
  const flashHours = Math.floor((flashSecondsLeft % 86400) / 3600);
  const flashMins = Math.floor((flashSecondsLeft % 3600) / 60);
  const flashSecs = flashSecondsLeft % 60;

  const displayedProducts = useMemo(() => {
    return storeProducts.filter((prod) => {
      if (selectedCatId && prod.categoryId !== selectedCatId) return false;
      if (promoOnly && !(prod.discountPercent && prod.discountPercent > 0)) return false;
      return true;
    });
  }, [storeProducts, selectedCatId, promoOnly]);

  const recommendedProducts = useMemo(() => {
    const sorted = [...storeProducts].sort((a, b) => {
      const scoreA = (a.isRecommended ? 3 : 0) + (a.isBestSeller ? 2 : 0) + ((a.discountPercent ?? 0) > 0 ? 1 : 0);
      const scoreB = (b.isRecommended ? 3 : 0) + (b.isBestSeller ? 2 : 0) + ((b.discountPercent ?? 0) > 0 ? 1 : 0);
      return scoreB - scoreA || (b.rating ?? 4.5) - (a.rating ?? 4.5);
    });
    return sorted.slice(0, 8);
  }, [storeProducts]);

  const spotlightProduct = useMemo(() => {
    return (
      storeProducts.find((p) => (p.discountPercent ?? 0) > 0 && p.isBestSeller) ||
      storePromos[0] ||
      storeProducts[0]
    );
  }, [storeProducts, storePromos]);

  const spotlightVariant = useMemo(() => {
    if (!spotlightProduct) return undefined;
    return snapshot.variants.find((v) => v.productId === spotlightProduct.id);
  }, [snapshot.variants, spotlightProduct]);

  const lastChanceProducts = useMemo(() => {
    const list = storePromos.length >= 3 ? storePromos : [...storePromos, ...storeProducts];
    const unique: Product[] = [];
    for (const p of list) {
      if (!unique.some((u) => u.id === p.id)) unique.push(p);
      if (unique.length >= 3) break;
    }
    return unique;
  }, [storePromos, storeProducts]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of storeProducts) {
      counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [storeProducts]);

  const findCategoryByKeywords = (regex: RegExp) =>
    storeCategories.find((c) => regex.test(`${c.slug} ${c.name}`.toLowerCase()));

  const laptopCategory = findCategoryByKeywords(/ultrabook|workstation|portable/);
  const monitorCategory = findCategoryByKeywords(/moniteur|mini-pc|station/);
  const peripheralCategory = findCategoryByKeywords(/clavier|souris|ssd|disque/);

  const promoCards = [
    {
      kicker: 'ORDINATEURS PRO',
      title: 'Ultrabooks & Stations Mobiles',
      badge: 'JUSQU’À -15%',
      categoryId: laptopCategory?.id || storeCategories[0]?.id || '',
      image: storeProducts.find((p) => p.categoryId === laptopCategory?.id)?.images[0] || store.image,
      bgClass: 'from-[#F4F7FC] to-[#E6EEF9] dark:from-slate-900 dark:to-[#13203A]',
    },
    {
      kicker: 'AFFICHAGE & MINI-PC',
      title: 'Moniteurs 4K IPS & Bureautique',
      badge: 'HAUTE PRÉCISION',
      categoryId: monitorCategory?.id || storeCategories[1]?.id || '',
      image: storeProducts.find((p) => p.categoryId === monitorCategory?.id)?.images[0] || store.image,
      bgClass: 'from-[#F3F2FC] to-[#E9E6FA] dark:from-slate-900 dark:to-[#1B1838]',
    },
    {
      kicker: 'PÉRIPHÉRIQUES & SSD',
      title: 'Claviers, Souris & Stockage NVMe',
      badge: 'STOCK RÉEL 24H',
      categoryId: peripheralCategory?.id || storeCategories[2]?.id || '',
      image: storeProducts.find((p) => p.categoryId === peripheralCategory?.id)?.images[0] || store.image,
      bgClass: 'from-[#F1F6FC] to-[#E3EEFA] dark:from-slate-900 dark:to-[#10243C]',
    },
  ];

  function scrollToCatalog(catId?: string) {
    if (catId !== undefined) {
      setSelectedCatId(catId);
    }
    window.setTimeout(() => {
      document.getElementById('technova-catalog')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  }

  function renderElexyProductCard(prod: Product) {
    const prodVariants = snapshot.variants.filter((v) => v.productId === prod.id);
    if (prodVariants.length === 0) return null;

    const chosenColor = selectedColorByProduct[prod.id];
    const activeVariant: ProductVariant =
      (chosenColor ? prodVariants.find((v) => v.color === chosenColor) : undefined) || prodVariants[0];

    const price = getEffectiveVariantPrice(activeVariant);
    const hasPromo = price < activeVariant.price;
    const discountPct =
      prod.discountPercent && prod.discountPercent > 0
        ? prod.discountPercent
        : hasPromo
          ? Math.round(((activeVariant.price - price) / activeVariant.price) * 100)
          : 0;
    const category = snapshot.categories.find((c) => c.id === prod.categoryId);
    const uniqueColors = Array.from(new Set(prodVariants.map((v) => v.color).filter(Boolean))) as string[];
    const needsSize = categorySupportsSizes(prod.categoryId, snapshot.categories);

    return (
      <article
        key={prod.id}
        className="group flex flex-col rounded-xl border border-slate-200/80 bg-[#F5F7FA] p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_rgba(10,37,64,0.08)] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-white dark:bg-slate-800/80">
          <button type="button" onClick={() => onOpenProduct(prod.id)} className="h-full w-full text-left">
            {(prod.images[0] || store.image) ? (
              <img
                src={prod.images[0] || store.image}
                alt={prod.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-300">
                <Laptop className="h-8 w-8" />
              </div>
            )}
          </button>

          {discountPct > 0 ? (
            <span className="absolute top-2.5 left-2.5 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-[#0F172A] shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-[#FACC15]">
              Économisez {discountPct}%
            </span>
          ) : prod.isNew ? (
            <span className="absolute top-2.5 left-2.5 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-[#2563EB] shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-[#60A5FA]">
              Nouveau
            </span>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col pt-3 px-1">
          <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {category?.name || prod.brand}
          </p>

          <button
            type="button"
            onClick={() => onOpenProduct(prod.id)}
            className="mt-1 line-clamp-1 text-left font-display text-sm font-semibold text-[#0F172A] transition-colors hover:text-[#2563EB] dark:text-slate-100 dark:hover:text-[#60A5FA]"
          >
            {prod.name}
          </button>

          <div className="mt-1.5 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-bold tabular-nums text-[#0F172A] dark:text-white">
                {formatAriary(price)}
              </span>
              {hasPromo && (
                <span className="text-[11px] text-slate-400 line-through tabular-nums">
                  {formatAriary(activeVariant.price)}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-500">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {(prod.rating ?? 4.7).toFixed(1)}
            </span>
          </div>

          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
            <div className="flex items-center gap-1.5">
              {uniqueColors.slice(0, 3).map((clr) => {
                const isSelected = (chosenColor || activeVariant.color) === clr;
                return (
                  <button
                    key={clr}
                    type="button"
                    title={clr}
                    aria-label={`Couleur ${clr}`}
                    onClick={() => setSelectedColorByProduct((prev) => ({ ...prev, [prod.id]: clr }))}
                    className={`h-3.5 w-3.5 rounded-full border transition-transform ${
                      isSelected
                        ? 'scale-110 ring-2 ring-[#0F172A] ring-offset-1 dark:ring-white dark:ring-offset-slate-900'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    style={{ backgroundColor: getColorHex(clr) }}
                  />
                );
              })}
              {activeVariant.ram && (
                <span className="ml-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  {activeVariant.ram}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                needsSize ? onOpenProduct(prod.id) : onAddToCart(prod, activeVariant, store, 1)
              }
              className="rounded-full bg-[#0F172A] px-3.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#2563EB] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
            >
              {needsSize ? 'Choisir' : 'Ajouter'}
            </button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="bg-white text-[#0F172A] dark:bg-slate-950 dark:text-slate-100">
      {/* 1. Store Top Utility Ribbon */}
      <div className="border-b border-slate-800 bg-[#0B0F19] text-[11px] text-slate-200">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBackToDirectory}
              className="font-semibold text-slate-300 transition-colors hover:text-white"
            >
              ← Annuaire des boutiques
            </button>
            <span className="text-slate-600">|</span>
            <span className="hidden sm:inline text-slate-300">
              Retrait Click &amp; Collect 2h · Garantie constructeur 24 mois · {store.openingHours || 'Lun - Sam'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-semibold text-[#FACC15]">
              ★ {(store.rating ?? 4.9).toFixed(1)} · Rép. {store.responseRate ?? 98}%
            </span>
            <button
              type="button"
              onClick={onToggleFavoriteStore}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[11px] font-semibold transition-colors ${
                isFav
                  ? 'bg-[#DC2626] text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
              }`}
            >
              <Heart className={`h-3 w-3 ${isFav ? 'fill-white' : ''}`} />
              {isFav ? 'Boutique suivie' : 'Suivre'}
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1360px] px-4 py-7 sm:px-6 lg:px-8 space-y-14">
        {/* 2. Elexy Signature Pastel-Ice Hero Showcase */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-[#F4F7FC] via-[#E9F0FA] to-[#DCE7F8] dark:border-slate-800 dark:from-slate-900 dark:via-[#0F172A] dark:to-[#111E36]">
          <div className="grid grid-cols-1 items-center gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:p-12">
            <div className="relative z-10 lg:col-span-6">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-600 dark:text-[#93C5FD]">
                <Laptop className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                {store.specialty} · {storeProducts.length} références
              </p>

              <h1 className="mt-3 font-display text-3xl font-extrabold leading-[1.12] tracking-tight text-[#0F172A] dark:text-white sm:text-4xl lg:text-[42px]">
                Votre univers IT en haute précision :{' '}
                <span className="mt-1 inline-block rounded bg-[#0F172A] px-3 py-0.5 text-white dark:bg-white dark:text-[#0F172A]">
                  TECHNOVA
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {store.description} Stations mobiles, moniteurs IPS 4K et périphériques certifiés à{' '}
                {store.city}.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => scrollToCatalog()}
                  className="rounded-full bg-[#0F172A] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#2563EB] dark:bg-white dark:text-[#0F172A] dark:hover:bg-slate-200"
                >
                  Acheter maintenant
                </button>
                <button
                  type="button"
                  onClick={onToggleContact}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-400/70 bg-white/80 px-5 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-white dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Contacter la boutique
                </button>
                <button
                  type="button"
                  onClick={onOpenAdvancedSearch}
                  className="inline-flex items-center gap-1 rounded-full px-4 py-2.5 text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                >
                  Filtres avancés
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-300/60 pt-4 text-[11px] font-medium text-slate-600 dark:border-slate-700/80 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
                  {store.address || store.city}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
                  {store.phone || '+261 34 00 000 00'}
                </span>
              </div>
            </div>

            <div className="relative lg:col-span-6">
              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-white/80 bg-white/60 shadow-[0_18px_40px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-800">
                {store.image ? (
                  <img
                    src={store.image}
                    alt={store.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-300">
                    <Laptop className="h-12 w-12" />
                  </div>
                )}
                {/* Circular Quality Seal matching Elexy Hero */}
                <div className="absolute top-4 right-4 flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-white/80 bg-[#0B0F19]/90 p-2 text-center text-white shadow-lg">
                  <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                  <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider leading-tight">
                    Qualité Pro 24M
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {contactOpen && contactFormSlot}

        {/* 3. 3-Card Pastel Promotional Feature Triptych */}
        <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {promoCards.map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={() => scrollToCatalog(card.categoryId)}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/75 bg-gradient-to-b ${card.bgClass} p-6 text-center transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800`}
            >
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                  {card.kicker}
                </p>
                <h2 className="mt-1.5 font-display text-lg font-bold text-[#0F172A] dark:text-white">
                  {card.title}
                </h2>
                <span className="mt-2 inline-flex items-center gap-1 border-b border-[#0F172A] pb-0.5 text-xs font-semibold text-[#0F172A] group-hover:border-[#2563EB] group-hover:text-[#2563EB] dark:border-slate-300 dark:text-slate-200">
                  Découvrir
                </span>
              </div>

              <div className="relative mt-5 aspect-[16/10] w-full overflow-hidden rounded-xl bg-white/80 dark:bg-slate-800">
                {card.image && (
                  <img
                    src={card.image}
                    alt={card.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <span className="absolute right-2.5 bottom-2.5 rounded bg-white/95 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#0F172A] shadow-2xs dark:bg-slate-900/95 dark:text-[#FACC15]">
                  {card.badge}
                </span>
              </div>
            </button>
          ))}
        </section>

        {/* 4. Choose Your Category — Centered Circular Thumbnail Grid */}
        {storeCategories.length > 0 && (
          <section>
            <div className="mx-auto max-w-xl text-center">
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                Choisissez votre catégorie
              </h2>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Sélectionnez une famille matérielle pour filtrer instantanément les références en stock chez{' '}
                {store.name}.
              </p>
            </div>

            <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {storeCategories.slice(0, 6).map((cat) => {
                const active = selectedCatId === cat.id;
                const catCount = categoryCounts.get(cat.id) ?? 0;
                const catProdImg = storeProducts.find((p) => p.categoryId === cat.id)?.images[0] || cat.bannerUrl || store.image;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => scrollToCatalog(active ? '' : cat.id)}
                    className={`group flex flex-col items-center rounded-xl border p-4 text-center transition-all ${
                      active
                        ? 'border-[#0F172A] bg-[#EEF2F9] shadow-sm dark:border-[#60A5FA] dark:bg-slate-800'
                        : 'border-slate-200/80 bg-[#F5F7FA] hover:border-slate-300 hover:bg-[#EEF2F9] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="h-20 w-20 overflow-hidden rounded-full bg-white ring-4 ring-white shadow-sm dark:bg-slate-800 dark:ring-slate-800">
                      {catProdImg ? (
                        <img
                          src={catProdImg}
                          alt={cat.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <Laptop className="h-7 w-7" />
                        </div>
                      )}
                    </div>
                    <h3 className="mt-3 line-clamp-1 font-display text-xs font-bold text-[#0F172A] dark:text-slate-100">
                      {cat.name}
                    </h3>
                    <p className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {catCount} {catCount > 1 ? 'articles' : 'article'}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 5. Highly Recommended — Signature Elexy Grid */}
        <section>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                Hautement recommandés
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Les configurations et périphériques les plus plébiscités chez {store.name}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => scrollToCatalog('')}
              className="rounded-full border border-slate-300 bg-white px-5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              Tout voir
            </button>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {recommendedProducts.map((prod) => renderElexyProductCard(prod))}
          </div>
        </section>

        {/* 6. Spotlight Split Product Feature Banner (Xenolex-style) */}
        {spotlightProduct && spotlightVariant && (
          <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-r from-[#ECF2FC] via-[#F2EFFB] to-[#E6EEF9] p-6 sm:p-10 dark:border-slate-800 dark:from-slate-900 dark:via-[#141B2E] dark:to-slate-900">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="relative lg:col-span-6">
                <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-white p-3 shadow-md dark:bg-slate-800">
                  {(spotlightProduct.images[0] || store.image) ? (
                    <img
                      src={spotlightProduct.images[0] || store.image}
                      alt={spotlightProduct.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center rounded-xl bg-slate-100 text-slate-300">
                      <Laptop className="h-10 w-10" />
                    </div>
                  )}
                  <div className="absolute top-5 left-5 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#0F172A] text-white shadow-md">
                    <span className="text-xs font-extrabold tabular-nums">
                      {spotlightProduct.discountPercent ? `-${spotlightProduct.discountPercent}%` : 'TOP'}
                    </span>
                    <span className="text-[8px] font-semibold uppercase tracking-wider text-slate-300">
                      Offre
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB] dark:text-[#60A5FA]">
                  SÉLECTION PHARE · {spotlightProduct.brand}
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-extrabold text-[#0F172A] dark:text-white sm:text-3xl">
                  {spotlightProduct.name}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {spotlightProduct.description}
                </p>

                <div className="mt-4 grid grid-cols-1 gap-2.5 text-xs text-slate-700 dark:text-slate-300 sm:grid-cols-2">
                  {[
                    spotlightVariant.ram ? `Mémoire : ${spotlightVariant.ram}` : 'Performance Pro vérifiée',
                    spotlightVariant.storage ? `Stockage : ${spotlightVariant.storage}` : 'Composants certifiés',
                    spotlightVariant.color ? `Finition : ${spotlightVariant.color}` : 'Châssis haute durabilité',
                    'Garantie constructeur 24 mois',
                    'Retrait Click & Collect en 2h',
                    'Tarifs dégressifs & Devis B2B',
                  ].map((spec) => (
                    <div key={spec} className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0F172A] dark:text-[#60A5FA]" />
                      <span>{spec}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <span className="font-display text-xl font-extrabold tabular-nums text-[#0F172A] dark:text-white">
                    {formatAriary(getEffectiveVariantPrice(spotlightVariant))}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddToCart(spotlightProduct, spotlightVariant, store, 1)}
                    className="rounded-full bg-[#0F172A] px-6 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#2563EB] dark:bg-white dark:text-[#0F172A]"
                  >
                    Acheter maintenant
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProduct(spotlightProduct.id)}
                    className="text-xs font-semibold text-[#0F172A] underline underline-offset-4 hover:text-[#2563EB] dark:text-slate-200"
                  >
                    Voir la fiche technique
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* 7. Dark Architectural Marquee Strip */}
      <div className="bg-[#0B0F19] py-3.5 text-white">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-center gap-x-8 gap-y-2 px-4 text-xs font-semibold tracking-wide">
          <span>✦ Offres TechNova en cours</span>
          <span className="text-slate-400">✦ Garantie Constructeur 24 Mois</span>
          <span>✦ Paiement MVola, Orange Money &amp; Carte</span>
          <span className="text-slate-400">✦ Devis Entreprise B2B &amp; Click &amp; Collect 2h</span>
        </div>
      </div>

      <div className="mx-auto max-w-[1360px] px-4 py-12 sm:px-6 lg:px-8 space-y-14">
        {/* 8. 3-Column Centered Value Pillars */}
        <section className="grid grid-cols-1 gap-6 border-b border-slate-200 pb-10 text-center dark:border-slate-800 md:grid-cols-3">
          <div className="flex flex-col items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F4F7FC] text-[#0F172A] dark:bg-slate-900 dark:text-[#60A5FA]">
              <Truck className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-sm font-bold text-[#0F172A] dark:text-white">
              Expédition Rapide
            </h3>
            <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Retrait boutique sous 2h ou livraison suivie 24-48h à Antananarivo et en régions.
            </p>
          </div>
          <div className="flex flex-col items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F4F7FC] text-[#0F172A] dark:bg-slate-900 dark:text-[#60A5FA]">
              <CreditCard className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-sm font-bold text-[#0F172A] dark:text-white">
              Paiement Flexible
            </h3>
            <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              MVola, Orange Money, Carte Bancaire ou règlement sécurisé au retrait comptoir.
            </p>
          </div>
          <div className="flex flex-col items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F4F7FC] text-[#0F172A] dark:bg-slate-900 dark:text-[#60A5FA]">
              <Headphones className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-sm font-bold text-[#0F172A] dark:text-white">
              Support Technique 6j/7
            </h3>
            <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Conseillers matériels certifiés, facture conforme et SAV réactif ({store.responseRate ?? 98}%).
            </p>
          </div>
        </section>

        {/* 9. Complete Filterable TechNova Catalog */}
        <section id="technova-catalog">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                Catalogue complet {store.name} ({displayedProducts.length})
              </h2>
              {selectedCatId && (
                <p className="mt-1 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">
                  Catégorie active : {storeCategories.find((c) => c.id === selectedCatId)?.name}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {storePromos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPromoOnly((v) => !v)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                    promoOnly
                      ? 'bg-[#0F172A] text-white dark:bg-[#2563EB]'
                      : 'border border-slate-300 bg-white text-[#0F172A] hover:border-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  Promotions ({storePromos.length})
                </button>
              )}
              {(selectedCatId || promoOnly) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCatId('');
                    setPromoOnly(false);
                  }}
                  className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-600 hover:text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  Réinitialiser
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {displayedProducts.map((prod) => renderElexyProductCard(prod))}
          </div>
        </section>

        {/* 10. "Dernière Chance" — Offres Flash avec compte à rebours épuré */}
        {lastChanceProducts.length > 0 && (
          <section className="border-t border-slate-200 pt-10 dark:border-slate-800">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                  Dernière chance — Offres Flash
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Tarifs promotionnels limités sur nos références informatiques en stock.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                <Sparkles className="h-3.5 w-3.5" />
                Stocks vérifiés en temps réel
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {lastChanceProducts.map((prod) => {
                const variant = snapshot.variants.find((v) => v.productId === prod.id);
                if (!variant) return null;
                const price = getEffectiveVariantPrice(variant);
                const hasPromo = price < variant.price;
                return (
                  <div
                    key={prod.id}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-[#F5F7FA] p-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {prod.brand}
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenProduct(prod.id)}
                          className="mt-0.5 text-left font-display text-base font-bold text-[#0F172A] hover:text-[#2563EB] dark:text-white"
                        >
                          {prod.name}
                        </button>
                      </div>
                      <span className="shrink-0 font-display text-sm font-bold tabular-nums text-[#0F172A] dark:text-[#FACC15]">
                        {formatAriary(price)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenProduct(prod.id)}
                      className="mt-4 aspect-[16/10] w-full overflow-hidden rounded-xl bg-white dark:bg-slate-800"
                    >
                      {(prod.images[0] || store.image) ? (
                        <img
                          src={prod.images[0] || store.image}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <Laptop className="h-8 w-8" />
                        </div>
                      )}
                    </button>

                    {/* Clean Architectural Countdown Tile Row */}
                    <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                      {[
                        { val: flashDays, label: 'Jours' },
                        { val: flashHours, label: 'Hrs' },
                        { val: flashMins, label: 'Min' },
                        { val: flashSecs, label: 'Sec' },
                      ].map((unit) => (
                        <div
                          key={unit.label}
                          className="rounded-lg border border-slate-200 bg-white py-2 dark:border-slate-700 dark:bg-slate-800"
                        >
                          <p className="font-mono text-sm font-bold tabular-nums text-[#0F172A] dark:text-white">
                            {String(unit.val).padStart(2, '0')}
                          </p>
                          <p className="text-[9px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {unit.label}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2">
                      {hasPromo ? (
                        <span className="text-xs text-slate-400 line-through tabular-nums">
                          {formatAriary(variant.price)}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          Disponible aujourd’hui
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onAddToCart(prod, variant, store, 1)}
                        className="rounded-full bg-[#0F172A] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#2563EB] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
                      >
                        Ajouter au panier
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 11. Bottom Store Info & Guarantee Block */}
        <section className="rounded-2xl border border-slate-200 bg-[#F5F7FA] p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
                <ShieldCheck className="h-4 w-4" />
                Point de vente officiel · {store.name}
              </p>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                {store.address || store.city}
              </p>
              <p className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {store.openingHours || 'Lun - Sam · 08h30 - 18h30'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" />
                  {store.phone}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleContact}
              className="rounded-full bg-[#0F172A] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#2563EB] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
            >
              {contactOpen ? 'Masquer le formulaire' : 'Contacter un conseiller TechNova'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
