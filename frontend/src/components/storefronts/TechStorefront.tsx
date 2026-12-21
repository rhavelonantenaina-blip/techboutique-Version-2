import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Cpu,
  Heart,
  Laptop,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  ShieldCheck,
  Store as StoreIcon,
  Wifi,
} from 'lucide-react';
import { categorySupportsSizes, formatAriary, getEffectiveVariantPrice } from '../../../../shared/rules.ts';
import type { StorefrontProps } from './types.ts';

export const TechStorefront: React.FC<StorefrontProps> = ({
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
  const [imageError, setImageError] = useState<boolean>(false);

  useEffect(() => {
    setImageError(false);
  }, [store.image]);

  const isDigitalStore =
    storeProducts.length > 0 && storeProducts.every((p) => p.type !== 'physical');
  const isNetworkStore = store.id === 'store-infoconnect';

  const displayedProducts = useMemo(() => {
    return storeProducts.filter((prod) => {
      if (selectedCatId && prod.categoryId !== selectedCatId) return false;
      if (promoOnly && !(prod.discountPercent && prod.discountPercent > 0)) return false;
      return true;
    });
  }, [storeProducts, selectedCatId, promoOnly]);

  const featuredProducts = useMemo(() => {
    const picked = storeProducts.filter((p) => p.isBestSeller || p.isNew || (p.discountPercent ?? 0) > 0);
    return (picked.length >= 4 ? picked : storeProducts).slice(0, 4);
  }, [storeProducts]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of storeProducts) {
      counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [storeProducts]);

  const StoreBadgeIcon = isNetworkStore ? Wifi : isDigitalStore ? Cpu : Laptop;

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      {/* Top Breadcrumb & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToDirectory}
          className="text-xs font-semibold text-[#2563EB] hover:underline"
        >
          ← Retour à l’annuaire des boutiques
        </button>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold text-[#0A2540]">
            ★ {(store.rating ?? 4.8).toFixed(1)} · Rép. {store.responseRate ?? 98}%
          </span>
          <span>·</span>
          <span>{store.verified ? 'Boutique tech vérifiée' : 'Boutique officielle'}</span>
          <button
            type="button"
            onClick={onToggleFavoriteStore}
            className={`ml-2 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
              isFav
                ? 'bg-[#DC2626] text-white'
                : 'border border-[#E2E8F0] bg-white text-[#0A2540] hover:bg-[#EFF6FF]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-white' : ''}`} />
            {isFav ? 'Boutique suivie' : 'Suivre'}
          </button>
        </div>
      </div>

      {/* Bleu Nuit / Tech Electronics Hero (Crescendo-inspired) */}
      <section
        className="overflow-hidden rounded-2xl border text-white shadow-[0_12px_32px_rgba(10,37,64,0.22)]"
        style={{
          borderColor: 'var(--store-border)',
          background:
            'linear-gradient(135deg, var(--store-hero-from, #061A2C) 0%, var(--store-accent-dark, #0A2540) 45%, var(--store-accent, #2563EB) 100%)',
        }}
      >
        <div className="grid grid-cols-1 items-center lg:grid-cols-12">
          <div className="p-8 lg:col-span-7 lg:p-11">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#93C5FD]">
              <StoreBadgeIcon className="h-4 w-4 text-[#FACC15]" />
              {store.specialty} · {storeProducts.length} références
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {store.name}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#DBEAFE]">{store.description}</p>

            <div className="mt-5 grid grid-cols-1 gap-2.5 text-xs text-[#E0E7FF] sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                <span>{store.address || store.city}</span>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                <span>
                  {store.avgDispatchHours === 0
                    ? 'Accès numérique immédiat'
                    : `Expédition ~${store.avgDispatchHours ?? 3}h · ${store.openingHours || 'Lun - Sam'}`}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                <span>{store.phone || '+261 34 00 000 00'}</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
                <span>{isDigitalStore ? 'Support technique & mises à jour incluses' : 'Garantie constructeur 24 mois'}</span>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="#tech-catalog"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-bold text-[#1E3A8A] shadow transition-all hover:bg-[#EFF6FF]"
              >
                Voir le catalogue ({storeProducts.length})
              </a>
              <button
                type="button"
                onClick={onToggleContact}
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:bg-white/20"
              >
                <MessageCircle className="h-4 w-4" />
                Contacter la boutique
              </button>
              <button
                type="button"
                onClick={onOpenAdvancedSearch}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-4 py-2.5 text-xs font-semibold text-[#DBEAFE] hover:bg-white/10"
              >
                Filtres avancés
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="h-64 bg-[#0F172A] lg:col-span-5 lg:h-full lg:min-h-[340px]">
            {store.image && !imageError ? (
              <img
                src={store.image}
                alt={store.name}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0F172A] to-[#1E3A8A]/60 px-6 text-center text-slate-300">
                <StoreIcon className="h-12 w-12 text-[#93C5FD]" />
                <span className="font-display text-sm font-semibold text-white/90">{store.name}</span>
                <span className="text-[11px] text-[#BFDBFE]">{store.specialty}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {contactOpen && contactFormSlot}

      {/* Featured Products Showcase (Cool-slate #EEF2F7 cards) */}
      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0A2540]">Produits phares</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Sélection technique recommandée et meilleures ventes de {store.name}
            </p>
          </div>
          <a
            href="#tech-catalog"
            className="store-themed-btn rounded-xl px-4 py-2 text-xs font-semibold"
          >
            Tous les produits
          </a>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {featuredProducts.map((prod) => {
            const variant = snapshot.variants.find((v) => v.productId === prod.id);
            if (!variant) return null;
            const price = getEffectiveVariantPrice(variant);
            const hasPromo = price < variant.price;
            const category = snapshot.categories.find((c) => c.id === prod.categoryId);
            return (
              <article
                key={prod.id}
                className="group flex flex-col rounded-2xl border border-[#DCE4F0] bg-[#EEF2F7] p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() => onOpenProduct(prod.id)}
                  className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-white"
                >
                  {(prod.images[0] || store.image) ? (
                    <img
                      src={prod.images[0] || store.image}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <Cpu className="h-8 w-8" />
                    </div>
                  )}
                </button>
                <div className="mt-4 flex flex-1 flex-col">
                  <p className="text-[11px] font-medium text-slate-500">
                    {category?.name || prod.brand}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenProduct(prod.id)}
                    className="mt-1 text-left font-display text-sm font-bold text-[#0A2540] hover:text-[#2563EB]"
                  >
                    {prod.name}
                  </button>
                  <div className="mt-auto flex items-center justify-between pt-3">
                    <div>
                      <span className="store-themed-text font-bold tabular-nums">
                        {formatAriary(price)}
                      </span>
                      {hasPromo && (
                        <span className="ml-2 text-[11px] text-slate-400 line-through tabular-nums">
                          {formatAriary(variant.price)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddToCart(prod, variant, store, 1)}
                      className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#0A2540] shadow-xs hover:bg-[#2563EB] hover:text-white"
                    >
                      Ajouter
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Shop By Category Grid */}
      {storeCategories.length > 0 && (
        <section>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#0A2540]">Acheter par catégorie</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Cliquez sur une catégorie pour filtrer directement le rayon {store.name}
              </p>
            </div>
            {selectedCatId && (
              <button
                type="button"
                onClick={() => setSelectedCatId('')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                Afficher toutes les catégories
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {storeCategories.slice(0, 6).map((cat) => {
              const active = selectedCatId === cat.id;
              const catCount = categoryCounts.get(cat.id) ?? 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCatId(active ? '' : cat.id)}
                  className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition-all ${
                    active
                      ? 'border-[#2563EB] bg-[#DBEAFE]/60 shadow-sm'
                      : 'border-[#DCE4F0] bg-[#EEF2F7] hover:border-[#2563EB]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#0A2540]">{cat.name}</h3>
                      <span className="text-xs font-semibold tabular-nums text-slate-500">
                        {catCount} art.
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">{cat.description}</p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB]">
                    {active ? 'Filtre actif' : `Explorer ${cat.name} ›`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Full Store Catalog with Interactive Category & Promo Filter */}
      <section id="tech-catalog">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0A2540]">
              Catalogue complet {store.name} ({displayedProducts.length})
            </h2>
            {selectedCatId && (
              <p className="mt-0.5 text-xs text-[#2563EB]">
                Filtre : {storeCategories.find((c) => c.id === selectedCatId)?.name}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {storePromos.length > 0 && (
              <button
                type="button"
                onClick={() => setPromoOnly((v) => !v)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                  promoOnly
                    ? 'bg-[#2563EB] text-white'
                    : 'border border-[#E2E8F0] bg-white text-[#0A2540] hover:bg-[#EFF6FF]'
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
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:text-[#0A2540]"
              >
                Réinitialiser
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {displayedProducts.map((prod) => {
            const variant = snapshot.variants.find((v) => v.productId === prod.id);
            if (!variant) return null;
            const price = getEffectiveVariantPrice(variant);
            const hasPromo = price < variant.price;
            const needsSize = categorySupportsSizes(prod.categoryId, snapshot.categories);
            return (
              <article
                key={prod.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() => onOpenProduct(prod.id)}
                  className="aspect-[4/3] w-full overflow-hidden bg-[#EEF2F7]"
                >
                  {(prod.images[0] || store.image) ? (
                    <img
                      src={prod.images[0] || store.image}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <Cpu className="h-8 w-8" />
                    </div>
                  )}
                </button>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{prod.brand}</span>
                    <span className="font-mono">{prod.sku}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenProduct(prod.id)}
                    className="mt-1 text-left font-display text-sm font-bold text-[#0A2540] hover:text-[#2563EB]"
                  >
                    {prod.name}
                  </button>
                  <div className="mt-auto flex items-center justify-between pt-4">
                    <div>
                      <span className="font-bold tabular-nums text-[#0A2540]">{formatAriary(price)}</span>
                      {hasPromo && (
                        <span className="ml-1.5 text-[11px] text-slate-400 line-through tabular-nums">
                          {formatAriary(variant.price)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        needsSize ? onOpenProduct(prod.id) : onAddToCart(prod, variant, store, 1)
                      }
                      className="rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      {needsSize ? 'Choisir' : 'Ajouter'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Bottom 3-Column Trust Guarantee Strip (Crescendo-inspired) */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-[#EEF2F7] p-8 text-center">
        <h2 className="font-display text-xl font-bold text-[#0A2540]">
          Commandez en toute confiance chez {store.name}
        </h2>
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="flex flex-col items-center">
            <div className="rounded-xl bg-white p-3 text-[#2563EB] shadow-xs">
              <PackageCheck className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-sm font-bold text-[#0A2540]">
              {isDigitalStore ? 'Accès immédiat' : 'Livraison suivie'}
            </h3>
            <p className="mt-1 max-w-xs text-xs text-slate-600">
              {isDigitalStore
                ? 'Téléchargement et accès formation activés dès confirmation de commande.'
                : 'Expédition sous 24-48h à Antananarivo et transport sécurisé en régions.'}
            </p>
          </div>
          <div className="flex flex-col items-center">
            <div className="rounded-xl bg-white p-3 text-[#2563EB] shadow-xs">
              <StoreIcon className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-sm font-bold text-[#0A2540]">
              {isDigitalStore ? 'Support Campus 6j/7' : 'Retrait Click & Collect'}
            </h3>
            <p className="mt-1 max-w-xs text-xs text-slate-600">
              {store.address || store.city} · {store.openingHours || 'Lun - Sam'}
            </p>
          </div>
          <div className="flex flex-col items-center">
            <div className="rounded-xl bg-white p-3 text-[#2563EB] shadow-xs">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-sm font-bold text-[#0A2540]">Garantie &amp; SAV</h3>
            <p className="mt-1 max-w-xs text-xs text-slate-600">
              Facture conforme, retours sous 14 jours et taux de réponse {store.responseRate ?? 98}%.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
