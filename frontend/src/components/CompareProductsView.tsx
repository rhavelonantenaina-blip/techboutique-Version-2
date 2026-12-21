import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Columns2,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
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
  ProductVariant,
  Store,
} from '../../../shared/types.ts';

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
      className="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8 space-y-6"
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
                                <Package className="h-8 w-8" />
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
