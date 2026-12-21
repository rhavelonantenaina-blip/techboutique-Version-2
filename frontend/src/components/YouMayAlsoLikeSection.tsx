import React, { useMemo, useState } from 'react';
import { Package, ShoppingBag, Sparkles, Tag } from 'lucide-react';
import {
  formatAriary,
  searchCatalog,
} from '../../../shared/rules.ts';

type EnrichedCatalogItem = ReturnType<typeof searchCatalog>['items'][number];
import type {
  CatalogSnapshot,
  Category,
  Product,
  ProductVariant,
  SeasonalTag,
  Store,
} from '../../../shared/types.ts';

interface YouMayAlsoLikeSectionProps {
  snapshot: CatalogSnapshot;
  currentProduct: Product;
  currentCategory: Category;
  onOpenProduct: (productId: string) => void;
  onAddToCart: (
    product: Product,
    variant: ProductVariant,
    store: Store,
    qty: number,
    openDrawer?: boolean,
  ) => void;
}

const SEASONAL_TAG_LABELS: Record<SeasonalTag, string> = {
  rentree: 'Rentrée',
  fetes: 'Fêtes',
  soldes: 'Soldes',
  local: 'Sélection Locale',
};

function getProductTags(product: Product): string[] {
  const tags: string[] = [];
  if (product.seasonalTag) {
    tags.push(`seasonal:${product.seasonalTag}`);
  }
  if (product.isBestSeller) tags.push('flag:bestseller');
  if (product.isRecommended) tags.push('flag:recommended');
  if (product.isNew) tags.push('flag:new');
  if (product.brand) tags.push(`brand:${product.brand.toLowerCase()}`);
  tags.push(`type:${product.type}`);
  return tags;
}

type MatchMode = 'all' | 'category' | 'tag';

interface ScoredSuggestion {
  item: EnrichedCatalogItem;
  sameCategory: boolean;
  sameParentCategory: boolean;
  sharedTags: string[];
  score: number;
  reasonLabel: string;
}

export const YouMayAlsoLikeSection: React.FC<YouMayAlsoLikeSectionProps> = ({
  snapshot,
  currentProduct,
  currentCategory,
  onOpenProduct,
  onAddToCart,
}) => {
  const [matchMode, setMatchMode] = useState<MatchMode>('all');

  const categoryParentMap = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const c of snapshot.categories) {
      map.set(c.id, c.parentId);
    }
    return map;
  }, [snapshot.categories]);

  const currentTags = useMemo(() => getProductTags(currentProduct), [currentProduct]);
  const currentParentId = currentCategory.parentId;

  const suggestions = useMemo<ScoredSuggestion[]>(() => {
    const allItems = searchCatalog(snapshot, {
      page: 1,
      pageSize: 200,
      hideOutOfStock: snapshot.settings.hideOutOfStock,
    }).items;

    const scored: ScoredSuggestion[] = [];

    for (const item of allItems) {
      if (item.product.id === currentProduct.id) continue;

      const sameCategory = item.product.categoryId === currentProduct.categoryId;
      const itemParentId = categoryParentMap.get(item.product.categoryId) ?? null;
      const sameParentCategory =
        !sameCategory &&
        Boolean(currentParentId) &&
        (itemParentId === currentParentId || item.product.categoryId === currentParentId);

      const candidateTags = getProductTags(item.product);
      const sharedTags = candidateTags.filter((tag) => currentTags.includes(tag));
      const sameSeasonalTag =
        Boolean(currentProduct.seasonalTag) &&
        item.product.seasonalTag === currentProduct.seasonalTag;
      const hasComplementaryLink = Boolean(
        currentProduct.complementaryProductIds?.includes(item.product.id),
      );

      let score = 0;
      if (sameCategory) score += 5;
      else if (sameParentCategory) score += 3;

      if (sameSeasonalTag) score += 4;
      score += sharedTags.length * 1.5;
      if (hasComplementaryLink) score += 2;

      if (score <= 0) continue;

      const categoryMatch = sameCategory || sameParentCategory;
      const tagMatch = sameSeasonalTag || sharedTags.length > 0;

      if (matchMode === 'category' && !categoryMatch) continue;
      if (matchMode === 'tag' && !tagMatch) continue;

      let reasonLabel = 'Suggestion complémentaire';
      if (sameCategory && sameSeasonalTag && currentProduct.seasonalTag) {
        reasonLabel = `${currentCategory.name} · ${SEASONAL_TAG_LABELS[currentProduct.seasonalTag]}`;
      } else if (sameCategory) {
        reasonLabel = `Même catégorie : ${currentCategory.name}`;
      } else if (sameParentCategory) {
        reasonLabel = `Catégorie liée : ${item.category.name}`;
      } else if (sameSeasonalTag && currentProduct.seasonalTag) {
        reasonLabel = `Tag : ${SEASONAL_TAG_LABELS[currentProduct.seasonalTag]}`;
      } else if (item.product.brand === currentProduct.brand) {
        reasonLabel = `Marque ${item.product.brand}`;
      }

      scored.push({
        item,
        sameCategory,
        sameParentCategory,
        sharedTags,
        score,
        reasonLabel,
      });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 4);
  }, [
    snapshot,
    currentProduct,
    currentCategory,
    currentParentId,
    categoryParentMap,
    currentTags,
    matchMode,
  ]);

  if (suggestions.length === 0 && matchMode === 'all') {
    return null;
  }

  return (
    <section
      aria-labelledby="you-may-also-like-heading"
      data-testid="you-may-also-like"
      className="mt-12"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6D28D9] dark:text-violet-400">
            <Sparkles className="h-3.5 w-3.5" />
            Sélection par catégorie &amp; tags
          </span>
          <h2
            id="you-may-also-like-heading"
            className="mt-1 font-display text-xl font-bold text-[#0A2540] dark:text-slate-100"
          >
            Vous aimerez aussi
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Catégorie & tags' },
              { id: 'category', label: 'Par catégorie' },
              { id: 'tag', label: 'Par tag' },
            ] as const
          ).map((tab) => {
            const active = matchMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMatchMode(tab.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.22)]'
                    : 'border border-[#E2E8F0] bg-white text-slate-600 hover:border-[#BFDBFE] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {suggestions.length === 0 ? (
        <div className="tb-card mt-5 p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Aucun produit complémentaire pour ce filtre précis.
          </p>
          <button
            type="button"
            onClick={() => setMatchMode('all')}
            className="mt-2 rounded-xl bg-[#EFF6FF] px-3.5 py-1.5 text-xs font-semibold text-[#2563EB] dark:bg-slate-800 dark:text-[#60A5FA]"
          >
            Afficher toutes les suggestions
          </button>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {suggestions.map(({ item, reasonLabel }) => {
            const firstVariant = item.variants[0];
            return (
              <div
                key={item.product.id}
                className="tb-card tb-card-hover flex flex-col overflow-hidden dark:border-slate-800 dark:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => onOpenProduct(item.product.id)}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-[#F1F5F9] dark:bg-slate-800"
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
                  {item.product.seasonalTag && (
                    <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#6D28D9] shadow-sm dark:bg-slate-900/90 dark:text-violet-300">
                      <Tag className="h-2.5 w-2.5" />
                      {SEASONAL_TAG_LABELS[item.product.seasonalTag]}
                    </span>
                  )}
                </button>
                <div className="flex flex-1 flex-col p-4">
                  <span className="inline-block w-fit rounded-md bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300">
                    {reasonLabel}
                  </span>
                  <p className="mt-2 truncate text-xs text-slate-500 dark:text-slate-400">
                    {item.product.brand} · {item.store.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenProduct(item.product.id)}
                    className="mt-1 line-clamp-2 text-left font-display text-sm font-bold text-[#0A2540] hover:text-[#2563EB] dark:text-slate-100 dark:hover:text-[#60A5FA]"
                  >
                    {item.product.name}
                  </button>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    <p className="text-sm font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
                      {formatAriary(item.minPrice)}
                    </p>
                    {firstVariant && item.totalAvailableStock > 0 && (
                      <button
                        type="button"
                        onClick={() => onAddToCart(item.product, firstVariant, item.store, 1, false)}
                        aria-label={`Ajouter ${item.product.name} au panier`}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-1.5 text-[11px] font-semibold text-[#2563EB] transition-colors hover:bg-[#2563EB] hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-[#60A5FA] dark:hover:bg-[#2563EB] dark:hover:text-white"
                      >
                        <ShoppingBag className="h-3 w-3" />
                        Ajouter
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
