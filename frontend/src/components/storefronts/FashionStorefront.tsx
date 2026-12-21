import React, { useMemo, useState } from 'react';
import { Clock, Heart, MapPin, MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import { categorySupportsSizes, formatAriary, getEffectiveVariantPrice } from '../../../../shared/rules.ts';
import type { StorefrontProps } from './types.ts';

type FashionTab = 'all' | 'vetements' | 'pantalons' | 'casquettes' | 'sacs' | 'promos';

const FASHION_TABS: { id: FashionTab; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'vetements', label: 'Vêtements' },
  { id: 'pantalons', label: 'Pantalons' },
  { id: 'casquettes', label: 'Casquettes' },
  { id: 'sacs', label: 'Sacs & Accessoires' },
  { id: 'promos', label: 'Promotions' },
];

export const FashionStorefront: React.FC<StorefrontProps> = ({
  store,
  snapshot,
  storeProducts,
  storePromos,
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
  const [activeTab, setActiveTab] = useState<FashionTab>('all');

  const categoryMap = useMemo(
    () => new Map(snapshot.categories.map((c) => [c.id, c])),
    [snapshot.categories],
  );

  const filteredProducts = useMemo(() => {
    return storeProducts.filter((prod) => {
      const catSlug = categoryMap.get(prod.categoryId)?.slug ?? '';
      const lowerName = prod.name.toLowerCase();

      if (activeTab === 'all') return true;
      if (activeTab === 'promos') return (prod.discountPercent ?? 0) > 0;
      if (activeTab === 'pantalons') {
        return catSlug === 'pantalons-chino' || /pantalon|chino/.test(lowerName);
      }
      if (activeTab === 'casquettes') {
        return /casquette/.test(lowerName) || catSlug === 'petite-maroquinerie';
      }
      if (activeTab === 'sacs') {
        return (
          catSlug === 'sacs-cabas-tote' ||
          catSlug === 'sacs-a-dos-urbains' ||
          catSlug === 'petite-maroquinerie' ||
          /sac|portefeuille|casquette/.test(lowerName)
        );
      }
      // vetements
      return (
        catSlug === 'vestes-blazers-femme' ||
        catSlug === 'robes-ensembles' ||
        catSlug === 'chemisiers-tops' ||
        catSlug === 'chemises-polos' ||
        catSlug === 'blousons-surchemises'
      );
    });
  }, [storeProducts, activeTab, categoryMap]);

  return (
    <div className="bg-white">
      <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8 space-y-12">
        {/* Minimal Editorial Header Strip */}
        <div className="store-themed-border flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <button
            type="button"
            onClick={onBackToDirectory}
            className="store-themed-text text-xs font-semibold tracking-wide hover:underline"
          >
            ← Annuaire des boutiques
          </button>

          <p className="font-display text-sm font-bold tracking-[0.18em] uppercase text-[#1E1B4B]">
            {store.name}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleContact}
              className="store-themed-border inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold text-[#1E1B4B] hover:bg-[#F5F3FF]"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Contacter
            </button>
            <button
              type="button"
              onClick={onToggleFavoriteStore}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                isFav
                  ? 'store-themed-btn'
                  : 'store-themed-border border text-[#1E1B4B] hover:bg-[#F5F3FF]'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-white' : ''}`} />
              {isFav ? 'Suivie' : 'Suivre'}
            </button>
          </div>
        </div>

        {/* Soft Violet Editorial Lookbook Hero */}
        <section
          className="overflow-hidden rounded-2xl border text-white"
          style={{
            borderColor: 'var(--store-border)',
            background: 'linear-gradient(135deg, var(--store-hero-from, #3B0764) 0%, var(--store-accent, #6D28D9) 55%, var(--store-hero-to, #8B5CF6) 100%)',
          }}
        >
          <div className="grid grid-cols-1 items-center lg:grid-cols-12">
            <div className="p-8 sm:p-11 lg:col-span-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#EDE9FE]">
                Collection Mode · {store.city} · ★ {(store.rating ?? 4.8).toFixed(1)}
              </p>
              <h1 className="mt-3 font-display text-3xl font-bold leading-tight text-white sm:text-4xl">
                Vêtements, Pantalons Chino &amp; Casquettes Urbaines
              </h1>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-[#EDE9FE]">
                {store.description}
              </p>

              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#DDD6FE]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" />
                  {store.address || store.city}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  {store.openingHours || 'Lun - Sam · 08h30 - 18h30'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" />
                  {store.phone}
                </span>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#fashion-collection"
                  className="rounded-lg bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-[#4C1D95] transition-all hover:bg-[#F5F3FF]"
                >
                  Découvrir la collection
                </a>
                <button
                  type="button"
                  onClick={onOpenAdvancedSearch}
                  className="rounded-lg border border-white/35 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Recherche par taille ({storeProducts.length})
                </button>
              </div>
            </div>

            <div className="h-72 bg-[#2E1065] lg:col-span-6 lg:h-[380px]">
              {store.image && (
                <img
                  src={store.image}
                  alt={store.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              )}
            </div>
          </div>
        </section>

        {contactOpen && contactFormSlot}

        {/* Centered "Nouvelles Arrivées & Collection" + Clean Underline Category Tabs */}
        <section id="fashion-collection">
          <div className="text-center">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#1E1B4B] sm:text-3xl">
              Nouvelles Arrivées
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {store.verified && (
                <span className="store-themed-text inline-flex items-center gap-1 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Atelier vérifié ·
                </span>
              )}{' '}
              Retours sous 14 jours · Sélection taille obligatoire avant ajout panier
            </p>

            {/* Minimalist Editorial Text Filter Tabs */}
            <div className="store-themed-border mt-6 flex flex-wrap items-center justify-center gap-6 border-b">
              {FASHION_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    style={
                      isActive
                        ? { borderBottomColor: 'var(--store-accent)', color: 'var(--store-accent)' }
                        : undefined
                    }
                    className={`border-b-2 pb-3 text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                      isActive ? 'font-bold' : 'border-transparent text-slate-400 hover:text-[#4C1D95]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4-Column Studio Garment Cards */}
          <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {filteredProducts.map((prod) => {
              const variant = snapshot.variants.find((v) => v.productId === prod.id);
              if (!variant) return null;
              const price = getEffectiveVariantPrice(variant);
              const hasPromo = price < variant.price;
              const cat = categoryMap.get(prod.categoryId);
              const needsSize = categorySupportsSizes(prod.categoryId, snapshot.categories);

              return (
                <article key={prod.id} className="group flex flex-col">
                  <button
                    type="button"
                    onClick={() => onOpenProduct(prod.id)}
                    className="store-themed-soft relative aspect-square w-full overflow-hidden rounded-xl border"
                  >
                    {(prod.images[0] || store.image) && (
                      <img
                        src={prod.images[0] || store.image}
                        alt={prod.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    )}
                    {hasPromo && prod.discountPercent && (
                      <span className="store-themed-bar absolute top-3 left-3 px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase text-white">
                        -{prod.discountPercent}%
                      </span>
                    )}
                  </button>

                  <div className="mt-3 flex flex-1 flex-col">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                      {cat?.name || prod.brand}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenProduct(prod.id)}
                      className="mt-1 text-left font-display text-sm font-semibold text-[#1E1B4B] hover:text-[#6D28D9]"
                    >
                      {prod.name}
                    </button>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-bold tabular-nums text-[#1E1B4B]">
                          {formatAriary(price)}
                        </span>
                        {hasPromo && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            {formatAriary(variant.price)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          needsSize ? onOpenProduct(prod.id) : onAddToCart(prod, variant, store, 1)
                        }
                        className="store-themed-text text-xs font-semibold underline-offset-4 hover:underline"
                      >
                        {needsSize ? 'Choisir taille' : 'Ajouter'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Asymmetric Editorial Bento Mosaic */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="store-themed-soft flex flex-col justify-between rounded-2xl border p-8 lg:col-span-5">
            <div>
              <p className="store-themed-text text-[11px] font-semibold uppercase tracking-[0.18em]">
                Sélection Atelier
              </p>
              <h3 className="mt-2 font-display text-2xl font-bold leading-snug text-[#1E1B4B]">
                Vêtements &amp; Blazers Coupes Épurées
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Lin naturel, popeline de coton et finitions soignées confectionnées pour le quotidien urbain.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab('vetements');
                document.getElementById('fashion-collection')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="store-themed-btn mt-8 w-fit rounded-lg px-4 py-2 text-xs font-bold"
            >
              Voir les vêtements
            </button>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:col-span-7">
            <div className="store-themed-border flex flex-col justify-between rounded-2xl border bg-[#FAF8FF] p-7 sm:flex-row sm:items-center">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                  Bas &amp; Tailoring
                </p>
                <h3 className="mt-1.5 font-display text-xl font-bold text-[#1E1B4B]">
                  Pantalons Chino &amp; Coupe Droite
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Tailles S à XL avec guide de coupe et échange gratuit en boutique.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('pantalons');
                  document.getElementById('fashion-collection')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="store-themed-border mt-4 shrink-0 rounded-lg border bg-white px-4 py-2 text-xs font-bold text-[#4C1D95] shadow-xs hover:bg-[#F5F3FF] sm:mt-0"
              >
                Filtrer pantalons
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="store-themed-border flex flex-col justify-between rounded-2xl border bg-white p-6">
                <div>
                  <p className="store-themed-text text-[11px] font-semibold uppercase tracking-[0.16em]">
                    Accessoires Tête &amp; Cuir
                  </p>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-[#1E1B4B]">
                    Casquettes &amp; Sacs Urbains
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('casquettes');
                    document.getElementById('fashion-collection')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="store-themed-btn mt-5 w-fit rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  Voir casquettes &amp; accessoires
                </button>
              </div>

              <div
                className="flex flex-col justify-between rounded-2xl p-6 text-white"
                style={{
                  background: 'linear-gradient(135deg, var(--store-accent, #6D28D9), var(--store-hero-to, #8B5CF6))',
                }}
              >
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#EDE9FE]">
                    Sélection Remisée
                  </p>
                  <p className="mt-1 font-display text-3xl font-bold tabular-nums">
                    {storePromos.length} offres
                  </p>
                  <p className="mt-1 text-xs text-[#EDE9FE]">Jusqu’à -15% sur la collection en cours.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('promos');
                    document.getElementById('fashion-collection')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="mt-5 w-fit rounded-lg bg-white px-4 py-2 text-xs font-bold text-[#4C1D95] hover:bg-[#F5F3FF]"
                >
                  Voir les promotions
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
