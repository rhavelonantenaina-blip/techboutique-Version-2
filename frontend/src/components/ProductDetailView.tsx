import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store as StoreIcon,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  categorySupportsSizes,
  formatAriary,
  searchCatalog,
} from '../../../shared/rules.ts';
import type {
  CatalogSnapshot,
  Product,
  ProductReview,
  ProductVariant,
  PublicClientAccount,
  Store,
} from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';
import { ProductReviewsSection, StarRatingRow } from './ProductReviewsSection.tsx';

interface CompareProductsViewProps {
  snapshot: CatalogSnapshot;
  compareProductIds: string[];
  onAddCompareProduct: (productId: string) => void;
  onRemoveCompareProduct: (productId: string) => void;
  onClearCompare: () => void;
  onBackToCatalog: () => void;
  onOpenProduct: (productId: string) => void;
  onAddToCart: (
    product: Product,
    variant: ProductVariant,
    store: Store,
    qty: number,
    openDrawer?: boolean,
  ) => void;
}

const MAX_COMPARE = 3;

export const CompareProductsView: React.FC<CompareProductsViewProps> = ({
  snapshot,
  compareProductIds,
  onAddCompareProduct,
  onRemoveCompareProduct,
  onClearCompare,
  onBackToCatalog,
  onOpenProduct,
  onAddToCart,
}) => {
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [pickerProductId, setPickerProductId] = useState('');

  const allCatalogItems = useMemo(
    () =>
      searchCatalog(snapshot, {
        page: 1,
        pageSize: 200,
        hideOutOfStock: false,
      }).items,
    [snapshot],
  );

  const comparedItems = useMemo(
    () =>
      compareProductIds
        .map((id) => allCatalogItems.find((item) => item.product.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .slice(0, MAX_COMPARE),
    [allCatalogItems, compareProductIds],
  );

  const availableToAdd = useMemo(
    () => allCatalogItems.filter((item) => !compareProductIds.includes(item.product.id)),
    [allCatalogItems, compareProductIds],
  );

  const lowestPrice = useMemo(() => {
    if (comparedItems.length < 2) return null;
    return Math.min(...comparedItems.map((i) => i.minPrice));
  }, [comparedItems]);

  const highestRating = useMemo(() => {
    if (comparedItems.length < 2) return null;
    return Math.max(...comparedItems.map((i) => i.rating));
  }, [comparedItems]);

  // Build unified comparison rows (commercial + dynamic technical specifications)
  const comparisonSections = useMemo(() => {
    if (comparedItems.length === 0) return [];

    interface CompareRow {
      key: string;
      label: string;
      values: string[];
      hasDiff: boolean;
    }

    const computeHasDiff = (vals: string[]) => {
      if (vals.length < 2) return false;
      const normalized = vals.map((v) => v.trim().toLowerCase());
      return new Set(normalized).size > 1;
    };

    const generalRows: CompareRow[] = [
      {
        key: 'price',
        label: 'Prix unitaire',
        values: comparedItems.map((i) => formatAriary(i.minPrice)),
        hasDiff: computeHasDiff(comparedItems.map((i) => String(i.minPrice))),
      },
      {
        key: 'store',
        label: 'Boutique vendeuse',
        values: comparedItems.map((i) => `${i.store.name} (${i.store.city})`),
        hasDiff: computeHasDiff(comparedItems.map((i) => i.store.id)),
      },
      {
        key: 'category',
        label: 'Catégorie',
        values: comparedItems.map((i) => i.category.name),
        hasDiff: computeHasDiff(comparedItems.map((i) => i.category.id)),
      },
      {
        key: 'brand',
        label: 'Marque & Référence',
        values: comparedItems.map((i) => `${i.product.brand} · ${i.product.reference}`),
        hasDiff: computeHasDiff(comparedItems.map((i) => i.product.brand)),
      },
      {
        key: 'stock',
        label: 'Disponibilité',
        values: comparedItems.map((i) =>
          i.product.type === 'physical'
            ? i.totalAvailableStock > 0
              ? `${i.totalAvailableStock} en stock`
              : 'Rupture de stock'
            : 'Numérique immédiat',
        ),
        hasDiff: computeHasDiff(
          comparedItems.map((i) =>
            i.product.type === 'physical' ? String(i.totalAvailableStock) : 'digital',
          ),
        ),
      },
      {
        key: 'rating',
        label: 'Note clients',
        values: comparedItems.map((i) => `${i.rating.toFixed(1)} / 5 (${i.reviewCount} avis)`),
        hasDiff: computeHasDiff(comparedItems.map((i) => i.rating.toFixed(1))),
      },
      {
        key: 'warranty',
        label: 'Garantie',
        values: comparedItems.map((i) => i.product.warranty || 'Garantie boutique 12 mois'),
        hasDiff: computeHasDiff(
          comparedItems.map((i) => i.product.warranty || 'Garantie boutique 12 mois'),
        ),
      },
      {
        key: 'returns',
        label: 'Retours',
        values: comparedItems.map((i) => i.product.returnPolicy || 'Retours acceptés sous 14 jours'),
        hasDiff: computeHasDiff(
          comparedItems.map((i) => i.product.returnPolicy || 'Retours acceptés sous 14 jours'),
        ),
      },
      {
        key: 'delivery',
        label: 'Livraison estimée',
        values: comparedItems.map(
          (i) => i.product.deliveryEstimate || 'Livraison 24–48h ou Click & Collect',
        ),
        hasDiff: computeHasDiff(
          comparedItems.map((i) => i.product.deliveryEstimate || 'Livraison 24–48h ou Click & Collect'),
        ),
      },
    ];

    // Collect all dynamic technical specs labels across compared products
    const specLabels: string[] = [];
    for (const item of comparedItems) {
      for (const sp of item.product.specs ?? []) {
        if (!specLabels.includes(sp.label)) {
          specLabels.push(sp.label);
        }
      }
    }

    const techRows: CompareRow[] = specLabels.map((label) => {
      const vals = comparedItems.map((item) => {
        const found = (item.product.specs ?? []).find((s) => s.label === label);
        return found ? found.value : '—';
      });
      return {
        key: `spec-${label}`,
        label,
        values: vals,
        hasDiff: computeHasDiff(vals),
      };
    });

    // Collect variant specs (RAM, Stockage, Couleurs, Tailles)
    const allRams = comparedItems.map((i) => {
      const vals = Array.from(new Set(i.variants.map((v) => v.ram).filter(Boolean)));
      return vals.length ? vals.join(', ') : '—';
    });
    if (allRams.some((v) => v !== '—')) {
      techRows.push({
        key: 'variant-ram',
        label: 'Mémoire RAM (variantes)',
        values: allRams,
        hasDiff: computeHasDiff(allRams),
      });
    }

    const allStorages = comparedItems.map((i) => {
      const vals = Array.from(new Set(i.variants.map((v) => v.storage).filter(Boolean)));
      return vals.length ? vals.join(', ') : '—';
    });
    if (allStorages.some((v) => v !== '—')) {
      techRows.push({
        key: 'variant-storage',
        label: 'Capacité de stockage',
        values: allStorages,
        hasDiff: computeHasDiff(allStorages),
      });
    }

    const allColors = comparedItems.map((i) => {
      const vals = Array.from(new Set(i.variants.map((v) => v.color).filter(Boolean)));
      return vals.length ? vals.join(', ') : '—';
    });
    if (allColors.some((v) => v !== '—')) {
      techRows.push({
        key: 'variant-colors',
        label: 'Coloris disponibles',
        values: allColors,
        hasDiff: computeHasDiff(allColors),
      });
    }

    const allSizes = comparedItems.map((i) => {
      const vals = Array.from(new Set(i.variants.map((v) => v.size).filter(Boolean)));
      return vals.length ? vals.join(', ') : '—';
    });
    if (allSizes.some((v) => v !== '—')) {
      techRows.push({
        key: 'variant-sizes',
        label: 'Tailles / Pointures',
        values: allSizes,
        hasDiff: computeHasDiff(allSizes),
      });
    }

    // Collect remaining product.attributes keys
    const attrKeys: string[] = [];
    for (const item of comparedItems) {
      for (const k of Object.keys(item.product.attributes ?? {})) {
        const lower = k.toLowerCase();
        if (lower === 'marque' || lower === 'categorie') continue;
        if (!attrKeys.includes(k)) attrKeys.push(k);
      }
    }
    for (const key of attrKeys) {
      const vals = comparedItems.map((item) => item.product.attributes?.[key] || '—');
      const label = key.charAt(0).toUpperCase() + key.slice(1);
      techRows.push({
        key: `attr-${key}`,
        label,
        values: vals,
        hasDiff: computeHasDiff(vals),
      });
    }

    const filterRows = (rows: CompareRow[]) =>
      onlyDifferences && comparedItems.length >= 2 ? rows.filter((r) => r.hasDiff) : rows;

    return [
      { title: 'Informations commerciales & livraison', rows: filterRows(generalRows) },
      { title: 'Spécifications techniques & variantes', rows: filterRows(techRows) },
    ].filter((sec) => sec.rows.length > 0);
  }, [comparedItems, onlyDifferences]);

  function handleQuickPickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!pickerProductId) return;
    onAddCompareProduct(pickerProductId);
    setPickerProductId('');
  }

  return (
    <div
      data-testid="compare-products-view"
      className="w-full px-4 py-8 sm:px-6 lg:px-12 space-y-6"
    >
      {/* Top Bar */}
      <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-5 dark:border-slate-800 md:flex-row md:items-center md:justify-between">
        <div>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour au catalogue
          </button>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-[#0A2540] dark:text-slate-100">
              <Columns2 className="h-6 w-6 text-[#2563EB] dark:text-[#60A5FA]" />
              Comparateur de produits
            </h1>
            <span className="rounded-xl bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300">
              {comparedItems.length} / {MAX_COMPARE} sélectionnés
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Comparez côte à côte jusqu’à 3 articles du catalogue : prix, stock, garanties et spécifications techniques.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {comparedItems.length >= 2 && (
            <button
              type="button"
              onClick={() => setOnlyDifferences((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                onlyDifferences
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#0A2540] hover:bg-[#EFF6FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {onlyDifferences ? 'Afficher toutes les lignes' : 'Uniquement les différences'}
            </button>
          )}
          {comparedItems.length > 0 && (
            <button
              type="button"
              onClick={onClearCompare}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#DC2626] hover:bg-red-50 dark:border-slate-700 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Vider la comparaison
            </button>
          )}
        </div>
      </div>

      {/* Add product selector when fewer than 3 products selected */}
      {comparedItems.length < MAX_COMPARE && availableToAdd.length > 0 && (
        <form
          onSubmit={handleQuickPickAdd}
          className="tb-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex-1">
            <label
              htmlFor="compare-product-picker"
              className="mb-1 block text-xs font-semibold text-[#0A2540] dark:text-slate-200"
            >
              Ajouter un article à comparer ({MAX_COMPARE - comparedItems.length} emplacement
              {MAX_COMPARE - comparedItems.length > 1 ? 's' : ''} libre
              {MAX_COMPARE - comparedItems.length > 1 ? 's' : ''})
            </label>
            <select
              id="compare-product-picker"
              value={pickerProductId}
              onChange={(e) => setPickerProductId(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0A2540] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Sélectionner un produit du catalogue...</option>
              {availableToAdd.map((item) => (
                <option key={item.product.id} value={item.product.id}>
                  {item.product.name} — {item.product.brand} ({formatAriary(item.minPrice)})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={!pickerProductId}
            className="tb-active-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 sm:mt-5"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter au comparateur
          </button>
        </form>
      )}

      {/* Empty state */}
      {comparedItems.length === 0 ? (
        <div className="tb-card px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <Columns2 className="mx-auto h-11 w-11 text-[#2563EB]/70 dark:text-[#60A5FA]/70" />
          <h2 className="mt-4 font-display text-lg font-bold text-[#0A2540] dark:text-slate-100">
            Aucun article sélectionné pour le moment
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Parcourez le catalogue et cliquez sur l’icône Comparer sur jusqu’à 3 produits, ou utilisez la liste ci-dessus pour démarrer une comparaison.
          </p>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="tb-active-btn mt-5 rounded-xl px-5 py-2.5 text-xs font-semibold"
          >
            Explorer le catalogue
          </button>
        </div>
      ) : (
        /* Side-by-Side Product Comparison Table */
        <div className="tb-card overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#FAFBFD] align-top dark:border-slate-800 dark:bg-slate-950/60">
                  <th className="w-48 p-5 font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Articles comparés
                  </th>
                  {comparedItems.map((item) => {
                    const firstVariant = item.variants[0];
                    const isDigital =
                      item.product.type === 'digital' || item.product.type === 'service';
                    const outOfStock = !isDigital && item.totalAvailableStock <= 0;
                    const requiresVariantChoice = categorySupportsSizes(
                      item.category.id,
                      snapshot.categories,
                    );
                    const isLowestPrice = lowestPrice !== null && item.minPrice === lowestPrice;
                    const isBestRated = highestRating !== null && item.rating === highestRating;

                    return (
                      <th
                        key={item.product.id}
                        className="min-w-[230px] border-l border-[#E2E8F0] p-5 align-top font-normal dark:border-slate-800"
                      >
                        <div className="relative flex flex-col">
                          <button
                            type="button"
                            onClick={() => onRemoveCompareProduct(item.product.id)}
                            aria-label={`Retirer ${item.product.name} de la comparaison`}
                            className="absolute -top-1 -right-1 z-10 rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-slate-400 shadow-sm hover:border-red-200 hover:bg-red-50 hover:text-[#DC2626] dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-red-950/60"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenProduct(item.product.id)}
                            className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#F1F5F9] dark:bg-slate-800"
                          >
                            {(item.product.images[0] || item.store.image) ? (
                              <img
                                src={item.product.images[0] || item.store.image}
                                alt={item.product.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-400">
                                <PackageCheck className="h-8 w-8" />
                              </div>
                            )}
                          </button>

                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {isLowestPrice && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#16A34A] dark:bg-emerald-950/60 dark:text-emerald-300">
                                <Check className="h-2.5 w-2.5" />
                                Meilleur prix
                              </span>
                            )}
                            {isBestRated && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                                <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                                Mieux noté
                              </span>
                            )}
                          </div>

                          <p className="mt-2 truncate text-[11px] font-semibold text-[#6D28D9] dark:text-violet-400">
                            {item.store.name} · {item.category.name}
                          </p>
                          <button
                            type="button"
                            onClick={() => onOpenProduct(item.product.id)}
                            className="mt-1 line-clamp-2 text-left font-display text-sm font-bold text-[#0A2540] hover:text-[#2563EB] dark:text-slate-100 dark:hover:text-[#60A5FA]"
                          >
                            {item.product.name}
                          </button>

                          <div className="mt-2 flex items-baseline gap-2">
                            <span className="font-display text-base font-bold tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                              {formatAriary(item.minPrice)}
                            </span>
                            {item.discountPercent > 0 && (
                              <span className="text-[11px] text-slate-400 line-through tabular-nums">
                                {formatAriary(item.originalMinPrice)}
                              </span>
                            )}
                          </div>

                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              disabled={outOfStock || !firstVariant}
                              onClick={() =>
                                requiresVariantChoice
                                  ? onOpenProduct(item.product.id)
                                  : firstVariant &&
                                    onAddToCart(item.product, firstVariant, item.store, 1, false)
                              }
                              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-2 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40"
                            >
                              <ShoppingBag className="h-3.5 w-3.5" />
                              {requiresVariantChoice ? 'Choisir' : 'Ajouter'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenProduct(item.product.id)}
                              className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-[11px] font-semibold text-[#0A2540] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              Fiche
                            </button>
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {comparisonSections.map((section) => (
                  <React.Fragment key={section.title}>
                    <tr className="border-y border-[#E2E8F0] bg-[#EFF6FF]/70 dark:border-slate-800 dark:bg-slate-800/70">
                      <td
                        colSpan={comparedItems.length + 1}
                        className="px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]"
                      >
                        {section.title}
                      </td>
                    </tr>
                    {section.rows.map((row) => (
                      <tr
                        key={row.key}
                        className={`border-b border-[#E2E8F0] last:border-b-0 dark:border-slate-800 ${
                          row.hasDiff && comparedItems.length >= 2
                            ? 'bg-amber-50/25 dark:bg-amber-950/10'
                            : ''
                        }`}
                      >
                        <td className="p-4 font-semibold text-slate-600 dark:text-slate-300">
                          <div className="flex items-center gap-1.5">
                            <span>{row.label}</span>
                            {row.hasDiff && comparedItems.length >= 2 && (
                              <span
                                title="Valeur différente entre les articles"
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB] dark:bg-[#60A5FA]"
                              />
                            )}
                          </div>
                        </td>
                        {row.values.map((val, idx) => (
                          <td
                            key={`${row.key}-${comparedItems[idx].product.id}`}
                            className="border-l border-[#E2E8F0] p-4 text-[#0A2540] dark:border-slate-800 dark:text-slate-200"
                          >
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

interface ProductDetailViewProps {
  snapshot: CatalogSnapshot;
  productId: string;
  favoriteProductIds: string[];
  compareProductIds: string[];
  clientAccount: PublicClientAccount | null;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onOpenCompare: () => void;
  onBack: () => void;
  onOpenStore: (slug: string) => void;
  onOpenProduct: (id: string) => void;
  onOpenAccount: () => void;
  onOpenB2B: (pid: string) => void;
  onAddToCart: (
    product: Product,
    variant: ProductVariant,
    store: Store,
    qty: number,
    openDrawer?: boolean,
  ) => void;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  snapshot,
  productId,
  favoriteProductIds,
  compareProductIds,
  clientAccount,
  onToggleFavorite,
  onToggleCompare,
  onOpenCompare,
  onBack,
  onOpenStore,
  onOpenProduct,
  onOpenAccount,
  onOpenB2B,
  onAddToCart,
}) => {
  const product = snapshot.products.find((p) => p.id === productId);
  const variant = snapshot.variants.find((v) => v.productId === productId);
  const stockRecord = variant
    ? snapshot.stock.find((s) => s.variantId === variant.id)
    : undefined;
  const isFavorite = favoriteProductIds.includes(productId);
  const isCompared = compareProductIds.includes(productId);

  const validImages = (product?.images ?? []).filter((img): img is string => Boolean(img && img.trim()));
  const mainImage = validImages[0];
  const thumbImages = validImages.slice(1, 5);
  const [selectedImage, setSelectedImage] = useState(mainImage);

  useEffect(() => {
    setSelectedImage(mainImage);
  }, [mainImage]);

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [hasPurchased, setHasPurchased] = useState(false);
  const [alreadyReviewed, setAlreadyReviewed] = useState(false);

  useEffect(() => {
    let active = true;
    setReviewsLoading(true);
    apiRequest<{
      reviews: ProductReview[];
      hasPurchased: boolean;
      alreadyReviewed: boolean;
    }>(`/public/products/${productId}/community`)
      .then((res) => {
        if (!active) return;
        setReviews(Array.isArray(res.reviews) ? res.reviews : []);
        setHasPurchased(Boolean(res.hasPurchased));
        setAlreadyReviewed(Boolean(res.alreadyReviewed));
      })
      .catch(() => {
        if (!active) return;
        setReviews([]);
      })
      .finally(() => {
        if (active) setReviewsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId, clientAccount?.id]);

  if (!product) {
    return (
      <div className="tb-dash-canvas min-h-[calc(100vh-65px)] px-4 py-8 sm:px-6 lg:px-8">
        <div className="tb-dash-shell mx-auto max-w-[1360px] p-4 sm:p-7 space-y-6">
          <div className="tb-dash-card text-center py-20">
            <ArrowLeft className="h-6 w-6 mx-auto text-slate-400 mb-4" />
            <h3 className="font-display text-lg font-bold text-[#0A2540]">Produit introuvable</h3>
            <p className="text-slate-600">Ce produit n'existe plus ou a été retiré du catalogue.</p>
            <button
              type="button"
              onClick={onBack}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <ArrowLeft className="h-4 w-4" />
              Retour au catalogue
            </button>
          </div>
        </div>
      </div>
    );
  }

  const store = snapshot.stores.find((s) => s.id === product.storeId);

  const liveReviewCount = reviewsLoading ? (product.reviewCount ?? 0) : reviews.length;
  const liveRating =
    reviews.length > 0
      ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
      : reviewsLoading
        ? Number((product.rating ?? 0).toFixed(1))
        : 0;

  const isDigital = product.type === 'digital' || product.type === 'service';
  const isPromo = Boolean(variant?.promoPrice && variant.promoPrice < (variant?.price ?? product.price));
  const lowStock = !isDigital && (stockRecord?.available ?? 0) > 0 && (stockRecord?.available ?? 0) <= 5;
  const outOfStock = !isDigital && (stockRecord?.available ?? 0) === 0;

  const effectivePrice = variant?.price ?? product.price;
  const displayPrice = isPromo ? variant?.promoPrice ?? effectivePrice : effectivePrice;

  const trustBadges = [
    { label: 'Paiement sécurisé', icon: ShieldCheck },
    { label: 'Livraison rapide', icon: Truck },
    { label: 'Boutique vérifiée', icon: BadgeCheck },
    { label: 'Retour sous 14j', icon: Check },
  ];

  return (
    <div className="tb-dash-canvas min-h-[calc(100vh-65px)] px-4 py-8 sm:px-6 lg:px-8">
      <div className="tb-dash-shell mx-auto max-w-[1360px] p-4 sm:p-7 space-y-6">
        {/* Header avec badge promo */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-6">
          <div>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0A2540] hover:bg-[#F8FAFC] shadow-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              Retour
            </button>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#0A2540] leading-tight">{product.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              {store && (
                <p className="flex items-center gap-1.5 text-xs text-slate-500 uppercase tracking-wider">
                  <StoreIcon className="h-3 w-3 shrink-0" />
                  {store.name}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  document.getElementById('avis-clients')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-xs font-semibold text-[#0A2540] transition-colors hover:bg-[#FEF3C7]/60"
              >
                <StarRatingRow value={liveRating} sizeClass="h-3.5 w-3.5" />
                <span className="tabular-nums">{liveRating > 0 ? liveRating.toFixed(1) : '—'}</span>
                <span className="font-normal text-slate-500 tabular-nums">
                  ({liveReviewCount} avis)
                </span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isPromo && (
              <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-black text-white shadow-sm">
                -{Math.round(((effectivePrice - displayPrice) / effectivePrice) * 100)}%
              </span>
            )}
            <button
              type="button"
              onClick={() => onToggleFavorite(productId)}
              className={`rounded-xl p-2.5 transition-all duration-200 ${
                isFavorite
                  ? 'bg-[#FEF3C7] text-[#D97706] shadow-md shadow-[#F59E0B]/30'
                  : 'bg-white border border-[#E2E8F0] text-slate-500 hover:bg-[#F8FAFC]'
              }`}
            >
              <Star className="h-5 w-5" fill={isFavorite ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              onClick={() => onToggleCompare(productId)}
              className={`rounded-xl p-2.5 transition-all duration-200 ${
                isCompared
                  ? 'bg-[#DBEAFE] text-[#2563EB] shadow-md shadow-[#3B82F6]/30'
                  : 'bg-white border border-[#E2E8F0] text-slate-500 hover:bg-[#F8FAFC]'
              }`}
            >
              <Columns2 className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Galerie produit */}
          <div className="lg:col-span-7 space-y-6">
            <div className="relative aspect-[4/5] rounded-3xl border border-[#E2E8F0] bg-[#F8FAFC] overflow-hidden shadow-sm group">
              {mainImage ? (
                <img
                  src={selectedImage || mainImage}
                  alt={product.name}
                  className="w-full h-full object-cover transition-opacity duration-300"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                  <PackageCheck className="h-14 w-14 mb-2" />
                  <span className="text-xs">Aucune image disponible</span>
                </div>
              )}

              {isPromo && (
                <div className="absolute top-4 left-4 z-10 flex items-center gap-1.5 bg-red-500 px-2 py-1 rounded-xl text-[10px] font-black text-white shadow-md">
                  <Sparkles className="h-3 w-3" />
                  PROMO
                </div>
              )}
              {outOfStock && (
                <div className="absolute bottom-4 left-4 z-10 flex items-center gap-1.5 bg-red-900 px-2 py-1 rounded-xl text-[10px] font-semibold text-white shadow-lg">
                  Rupture
                </div>
              )}
              {product.isNew && (
                <div className="absolute top-4 right-4 z-10 flex items-center gap-1.5 bg-blue-500 px-2 py-1 rounded-xl text-[10px] font-black text-white shadow-md">
                  <Star className="h-3 w-3" />
                  Nouveau
                </div>
              )}
            </div>

            {/* Miniatures */}
            {thumbImages.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide sm:pb-0">
                {[mainImage, ...thumbImages].map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage(img)}
                    className={`flex-shrink-0 w-16 h-20 rounded-xl overflow-hidden border-2 transition-all duration-200 ${
                      selectedImage === img
                        ? 'border-[#0A2540] shadow-md shadow-[#0A2540]/20'
                        : 'border-transparent hover:border-[#2563EB]/50'
                    }`}
                  >
                    <img src={img} alt={`Miniature ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Informations produit */}
          <div className="lg:col-span-5 space-y-6">
            {/* Carte prix & stock */}
            <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10 pointer-events-none">
                <ShoppingBag className="h-12 w-12 text-slate-100" />
              </div>
              <h2 className="font-semibold text-lg text-[#0A2540] mb-1">Prix</h2>
              <div className="flex items-baseline gap-2 mb-3">
                <p className="text-4xl font-extrabold text-[#0A2540] tabular-nums">
                  {formatAriary(displayPrice)}
                </p>
                {isPromo && (
                  <span className="text-sm font-semibold text-[#DC2626] tabular-nums">
                    {formatAriary(effectivePrice)}
                  </span>
                )}
                {isPromo && (
                  <span className="text-xs text-slate-400 line-through">
                    {formatAriary(effectivePrice)}
                  </span>
                )}
              </div>
              <p className={`text-sm font-medium mb-4 ${
                outOfStock
                  ? 'text-[#DC2626]'
                  : lowStock
                    ? 'text-[#F97316]'
                    : 'text-[#16A34A]'
              }`}>
                {isDigital ? 'Téléchargement immédiat' : outOfStock ? 'Rupture de stock' : lowStock ? `Stock limité (${stockRecord?.available})` : `En stock (${stockRecord?.available})`}
              </p>

              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => { if (variant && store) onAddToCart(product, variant, store, 1); }}
                  disabled={!variant || !store || outOfStock}
                  className={`w-full rounded-xl px-5 py-4 text-sm font-semibold transition-all duration-200 shadow-sm ${
                    !variant || !store || outOfStock
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'tb-btn-wave bg-gradient-to-br from-[#0A2540] to-[#2563EB] text-white hover:from-[#2563EB] hover:to-[#1D4ED8] shadow-lg hover:shadow-xl transform hover:-translate-y-1'
                  }`}
                >
                  <div className="flex items-center justify-center gap-2">
                    {variant && (stockRecord?.available ?? 0) > 0 ? (
                      <>
                        <ShoppingBag className="h-4 w-4" />
                        Ajouter au panier
                      </>
                    ) : (
                      <span>Rupture de stock</span>
                    )}
                  </div>
                </button>
              </div>
            </div>

            {/* Badges de confiance */}
            <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
              <h2 className="font-semibold text-lg text-[#0A2540] mb-4">Pourquoi acheter chez nous ?</h2>
              <div className="grid grid-cols-2 gap-3">
                {trustBadges.map((badge, idx) => (
                  <div key={badge.label} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0]">
                    <badge.icon className="h-4 w-4 text-[#0A2540]" />
                    <span className="text-sm font-medium text-[#0A2540]">{badge.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Détails */}
            <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
              <h2 className="font-semibold text-lg text-[#0A2540] mb-4">Détails</h2>
              <p className="text-sm text-slate-600 whitespace-pre-wrap leading-relaxed">
                {product.description ?? 'Aucune description disponible.'}
              </p>
            </div>

            {/* Actions */}
            <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
              <h2 className="font-semibold text-lg text-[#0A2540] mb-4">Actions rapides</h2>
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-[#F8FAFC] transition-colors"
                >
                  Mon compte
                </button>
                <button
                  type="button"
                  onClick={() => onOpenB2B(productId)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-[#F8FAFC] transition-colors"
                >
                  Devis B2B
                </button>
                <button
                  type="button"
                  onClick={onOpenCompare}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-[#F8FAFC] transition-colors"
                >
                  Comparateur
                </button>
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById('avis-clients')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-[#F8FAFC] transition-colors"
                >
                  <span>Notes &amp; avis clients</span>
                  <span className="tabular-nums text-xs text-slate-500">({liveReviewCount})</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Avis clients vérifiés avec notation par étoiles et photos */}
        <ProductReviewsSection
          product={product}
          reviews={reviews}
          loading={reviewsLoading}
          clientAccount={clientAccount}
          hasPurchased={hasPurchased}
          alreadyReviewed={alreadyReviewed}
          onReviewSubmitted={(review) => {
            setReviews((prev) => [review, ...prev]);
            setAlreadyReviewed(true);
          }}
          onReviewUpdated={(updated) => {
            setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          }}
          onReviewDeleted={(deletedId) => {
            setReviews((prev) => {
              const next = prev.filter((r) => r.id !== deletedId);
              setAlreadyReviewed(next.some((r) => r.isOwner));
              return next;
            });
          }}
          onHelpfulUpdated={(reviewId, helpfulCount, hasVotedHelpful) => {
            setReviews((prev) =>
              prev.map((r) =>
                r.id === reviewId ? { ...r, helpfulCount, hasVotedHelpful } : r,
              ),
            );
          }}
          onOpenAccount={onOpenAccount}
        />
      </div>
    </div>
  );
};
