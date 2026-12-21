import React, { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Heart,
  Package,
  ShoppingBag,
  Sparkles,
  Store as StoreIcon,
  Trash2,
} from 'lucide-react';
import { formatAriary } from '../../../shared/rules.ts';
import type {
  CatalogSnapshot,
  Product,
  ProductVariant,
  Store,
} from '../../../shared/types.ts';

interface WishlistSectionProps {
  snapshot: CatalogSnapshot;
  favoriteProductIds: string[];
  favoriteStoreIds: string[];
  onToggleFavoriteProduct: (productId: string) => void;
  onToggleFavoriteStore: (storeId: string) => void;
  onAddToCart: (
    product: Product,
    variant: ProductVariant,
    store: Store,
    qty: number,
    openDrawer?: boolean,
  ) => void;
  onNavigate: (url: string) => void;
}

type WishlistFilter = 'all' | 'in_stock' | 'promo';

export const WishlistSection: React.FC<WishlistSectionProps> = ({
  snapshot,
  favoriteProductIds,
  favoriteStoreIds,
  onToggleFavoriteProduct,
  onToggleFavoriteStore,
  onAddToCart,
  onNavigate,
}) => {
  const [filter, setFilter] = useState<WishlistFilter>('all');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  const enrichedFavorites = useMemo(() => {
    return snapshot.products
      .filter((p) => favoriteProductIds.includes(p.id))
      .map((product) => {
        const store = snapshot.stores.find((s) => s.id === product.storeId) ?? snapshot.stores[0];
        const category = snapshot.categories.find((c) => c.id === product.categoryId);
        const variants = snapshot.variants.filter(
          (v) => v.productId === product.id && v.status === 'active',
        );
        const chosenVariantId = selectedVariants[product.id];
        const activeVariant =
          variants.find((v) => v.id === chosenVariantId) ?? variants[0] ?? null;

        const isDigital = product.type === 'digital' || product.type === 'service';
        const variantStock = activeVariant
          ? snapshot.stock.find((s) => s.variantId === activeVariant.id)?.available ?? 0
          : 0;
        const availableStock = isDigital ? 999 : variantStock;
        const totalStock = isDigital
          ? 999
          : variants.reduce(
              (sum, v) => sum + (snapshot.stock.find((s) => s.variantId === v.id)?.available ?? 0),
              0,
            );

        const basePrice = activeVariant?.price ?? product.price;
        const effectivePrice = activeVariant?.promoPrice ?? activeVariant?.price ?? product.promoPrice ?? product.price;
        const hasPromo = effectivePrice < basePrice || (product.discountPercent ?? 0) > 0;
        const discountPct =
          product.discountPercent && product.discountPercent > 0
            ? product.discountPercent
            : effectivePrice < basePrice
              ? Math.round(((basePrice - effectivePrice) / basePrice) * 100)
              : 0;

        return {
          product,
          store,
          category,
          variants,
          activeVariant,
          isDigital,
          availableStock,
          totalStock,
          basePrice,
          effectivePrice,
          hasPromo,
          discountPct,
        };
      });
  }, [snapshot, favoriteProductIds, selectedVariants]);

  const filteredFavorites = useMemo(() => {
    if (filter === 'in_stock') {
      return enrichedFavorites.filter((item) => item.availableStock > 0 && item.activeVariant);
    }
    if (filter === 'promo') {
      return enrichedFavorites.filter((item) => item.hasPromo);
    }
    return enrichedFavorites;
  }, [enrichedFavorites, filter]);

  const favStores = useMemo(
    () => snapshot.stores.filter((s) => favoriteStoreIds.includes(s.id)),
    [snapshot.stores, favoriteStoreIds],
  );

  const totalWishlistAmount = useMemo(
    () => enrichedFavorites.reduce((sum, item) => sum + item.effectivePrice, 0),
    [enrichedFavorites],
  );

  const addableItems = useMemo(
    () => enrichedFavorites.filter((item) => item.activeVariant && item.availableStock > 0),
    [enrichedFavorites],
  );

  function handleAddSingle(entry: (typeof enrichedFavorites)[number]) {
    if (!entry.activeVariant || !entry.store || entry.availableStock <= 0) return;
    onAddToCart(entry.product, entry.activeVariant, entry.store, 1, true);
    setRecentlyAddedId(entry.product.id);
    window.setTimeout(() => {
      setRecentlyAddedId((curr) => (curr === entry.product.id ? null : curr));
    }, 1600);
  }

  function handleAddAllAvailable() {
    if (addableItems.length === 0) return;
    addableItems.forEach((entry, idx) => {
      if (entry.activeVariant && entry.store) {
        onAddToCart(
          entry.product,
          entry.activeVariant,
          entry.store,
          1,
          idx === addableItems.length - 1,
        );
      }
    });
  }

  return (
    <div className="space-y-6" data-testid="wishlist-section">
      {/* Main Wishlist Card */}
      <div className="tb-dash-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8EDF5] pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#EF4444] dark:bg-rose-950/60 dark:text-rose-400">
              <Heart className="h-5 w-5 fill-current" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-slate-100">
                  Ma Wishlist ({enrichedFavorites.length})
                </h2>
                {enrichedFavorites.length > 0 && (
                  <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300">
                    Valeur : {formatAriary(totalWishlistAmount)}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Retrouvez vos articles enregistrés, choisissez votre variante et ajoutez-les au panier en un clic.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {addableItems.length > 1 && (
              <button
                type="button"
                onClick={handleAddAllAvailable}
                className="tb-dash-pill-active inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
              >
                <ShoppingBag className="h-3.5 w-3.5 text-[#FACC15]" />
                Tout ajouter au panier ({addableItems.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('/catalogue')}
              className="tb-dash-outline-btn px-3.5 py-2 text-xs"
            >
              + Ajouter des produits
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        {enrichedFavorites.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-full px-3.5 py-1.5 transition-colors ${
                filter === 'all'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#F1F5F9] text-slate-600 hover:bg-[#E2E8F0] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              Tous ({enrichedFavorites.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('in_stock')}
              className={`rounded-full px-3.5 py-1.5 transition-colors ${
                filter === 'in_stock'
                  ? 'bg-[#16A34A] text-white'
                  : 'bg-[#F1F5F9] text-slate-600 hover:bg-[#E2E8F0] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              Disponibles ({addableItems.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('promo')}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 transition-colors ${
                filter === 'promo'
                  ? 'bg-[#6D28D9] text-white'
                  : 'bg-[#F1F5F9] text-slate-600 hover:bg-[#E2E8F0] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              En promotion ({enrichedFavorites.filter((i) => i.hasPromo).length})
            </button>
          </div>
        )}

        {/* Product Grid or Empty State */}
        {enrichedFavorites.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#FAFBFD] px-5 py-10 text-center dark:border-slate-700 dark:bg-slate-900/60">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF2F2] text-[#EF4444] dark:bg-rose-950/60 dark:text-rose-400">
              <Heart className="h-6 w-6" />
            </span>
            <p className="mt-3 font-display text-sm font-bold text-[#0A2540] dark:text-slate-100">
              Votre Wishlist est vide pour le moment
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Cliquez sur le cœur des fiches produits dans le catalogue pour sauvegarder vos coups de cœur et les retrouver ici.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/catalogue')}
              className="tb-dash-pill-active mt-4 px-5 py-2 text-xs font-semibold"
            >
              Explorer le catalogue
            </button>
          </div>
        ) : filteredFavorites.length === 0 ? (
          <div className="rounded-2xl border border-[#E8EDF5] bg-[#FAFBFD] p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            Aucun produit favori ne correspond au filtre sélectionné.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredFavorites.map((entry) => {
              const { product, store, category, variants, activeVariant } = entry;
              const isInStock = entry.availableStock > 0 && Boolean(activeVariant);
              const justAdded = recentlyAddedId === product.id;

              return (
                <article
                  key={product.id}
                  data-testid={`wishlist-item-${product.id}`}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E8EDF5] bg-[#FAFBFD] p-4 transition-all hover:border-[#BFDBFE] hover:bg-white dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-blue-500/40 dark:hover:bg-slate-900"
                >
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/produit/${product.id}`)}
                      className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-800"
                    >
                      {product.images[0] ? (
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-slate-300">
                          <Package className="h-6 w-6" />
                        </span>
                      )}
                      {entry.hasPromo && entry.discountPct > 0 && (
                        <span className="absolute top-1 left-1 rounded-full bg-[#6D28D9] px-1.5 py-0.5 text-[9px] font-bold text-white">
                          -{entry.discountPct}%
                        </span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/boutique/${store.slug}`)}
                          className="text-[#3B6AF7] hover:underline dark:text-blue-400"
                        >
                          {store.name}
                        </button>
                        {category && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-slate-500 dark:text-slate-400">{category.name}</span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onNavigate(`/produit/${product.id}`)}
                        className="mt-1 block text-left font-display text-sm font-bold text-[#0A2540] hover:text-[#2563EB] dark:text-slate-100 dark:hover:text-blue-400"
                      >
                        {product.name}
                      </button>

                      <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                        <span className="font-display text-sm font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
                          {formatAriary(entry.effectivePrice)}
                        </span>
                        {entry.effectivePrice < entry.basePrice && (
                          <span className="text-[11px] tabular-nums text-slate-400 line-through">
                            {formatAriary(entry.basePrice)}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            entry.isDigital
                              ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300'
                              : isInStock
                                ? 'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-950/70 dark:text-emerald-400'
                                : 'bg-[#FEE2E2] text-[#DC2626] dark:bg-red-950/70 dark:text-red-400'
                          }`}
                        >
                          {entry.isDigital
                            ? 'Numérique · Accès immédiat'
                            : isInStock
                              ? `En stock (${entry.availableStock})`
                              : 'Rupture de stock'}
                        </span>
                      </div>

                      {variants.length > 1 && activeVariant && (
                        <div className="mt-2.5">
                          <label className="sr-only" htmlFor={`wish-var-${product.id}`}>
                            Variante pour {product.name}
                          </label>
                          <select
                            id={`wish-var-${product.id}`}
                            value={activeVariant.id}
                            onChange={(e) =>
                              setSelectedVariants((prev) => ({
                                ...prev,
                                [product.id]: e.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0A2540] focus:border-[#3B6AF7] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          >
                            {variants.map((v) => {
                              const stk = entry.isDigital
                                ? 999
                                : snapshot.stock.find((s) => s.variantId === v.id)?.available ?? 0;
                              return (
                                <option key={v.id} value={v.id}>
                                  {v.name} — {formatAriary(v.promoPrice ?? v.price)}
                                  {!entry.isDigital ? ` (${stk > 0 ? `${stk} dispo` : 'épuisé'})` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Footer: Direct Add to Cart + View + Remove */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8EDF5] pt-3 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!isInStock}
                        onClick={() => handleAddSingle(entry)}
                        data-testid={`wishlist-add-cart-${product.id}`}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                          justAdded
                            ? 'bg-[#16A34A] text-white'
                            : isInStock
                              ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.22)] hover:bg-[#1D4ED8]'
                              : 'cursor-not-allowed bg-[#E2E8F0] text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                        }`}
                      >
                        {justAdded ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Ajouté au panier
                          </>
                        ) : (
                          <>
                            <ShoppingBag className="h-3.5 w-3.5 text-[#FACC15]" />
                            Ajouter au panier
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onNavigate(`/produit/${product.id}`)}
                        aria-label={`Voir la fiche de ${product.name}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:border-[#3B6AF7] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-400 dark:hover:text-blue-400"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Fiche</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleFavoriteProduct(product.id)}
                      data-testid={`wishlist-remove-${product.id}`}
                      aria-label={`Supprimer ${product.name} de la Wishlist`}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#FECACA] bg-white px-3 py-2 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEF2F2] dark:border-red-900/60 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Supprimer
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Followed Boutiques */}
      <div className="tb-dash-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540] dark:text-slate-100">
            <StoreIcon className="h-4 w-4 text-[#3B6AF7] dark:text-blue-400" />
            Mes boutiques suivies ({favStores.length})
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('/boutiques')}
            className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
          >
            Découvrir les boutiques →
          </button>
        </div>

        {favStores.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Vous ne suivez aucune boutique pour le moment.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {favStores.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-3 text-xs dark:border-slate-800 dark:bg-slate-900/60"
              >
                <button
                  type="button"
                  onClick={() => onNavigate(`/boutique/${s.slug}`)}
                  className="flex min-w-0 items-center gap-3 text-left"
                >
                  {s.image ? (
                    <img
                      src={s.image}
                      alt={s.name}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 shrink-0 rounded-full border border-[#E2E8F0] object-cover dark:border-slate-700"
                    />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F1F5F9] text-slate-400 dark:border-slate-700 dark:bg-slate-800">
                      <StoreIcon className="h-4 w-4" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#0A2540] hover:text-[#2563EB] dark:text-slate-100 dark:hover:text-blue-400">
                      {s.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {s.specialty} · {s.city}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavoriteStore(s.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] dark:text-red-400 dark:hover:bg-red-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Supprimer
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
