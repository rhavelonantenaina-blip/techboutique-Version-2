import type {
  AttributeDefinition,
  Approval,
  ApprovalEligibility,
  ApprovalRequest,
  ApprovalRule,
  B2bPriceResolution,
  B2BRole,
  Category,
  ClientAccount,
  Customer,
  CustomerPriceAgreement,
  DeliveryMethod,
  DeliveryVehicle,
  EnrichedProduct,
  Order,
  Permission,
  Product,
  ProductVariant,
  PromoCampaign,
  PromoCampaignLifecycle,
  PromoCode,
  PublicClientAccount,
  PublicStaffUser,
  SearchQueryParams,
  StaffRole,
  StaffUser,
  StockRecord,
  Store,
  VolumeTier,
} from './types.ts';

export const ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  SUPERADMIN: [
    'stores.manage',
    'subscriptions.manage',
    'users.manage',
    'reports.view',
    'settings.edit',
    'categories.manage',
    'categories.read',
    'categories.create',
    'categories.update',
    'categories.reorder',
    'categories.move',
    'categories.manage_attributes',
    'categories.manage_filters',
    'categories.manage_channels',
    'categories.manage_seo',
    'categories.activate',
    'categories.deactivate',
    'categories.archive',
    'categories.restore',
    'categories.delete',
    'categories.audit.read',
    'categories.import',
    'categories.export',
    'attribute.read',
    'attribute.create',
    'attribute.update',
    'attribute.manage_values',
    'attribute.manage_groups',
    'attribute.manage_units',
    'attribute.manage_category_links',
    'attribute.activate',
    'attribute.deactivate',
    'attribute.archive',
    'attribute.restore',
    'attribute.delete',
    'attribute.import',
    'attribute.export',
    'attribute.audit.read',
    'catalog.brand.read',
    'catalog.brand.create',
    'catalog.brand.update',
    'catalog.brand.status',
    'catalog.brand.manage_media',
    'catalog.brand.manage_categories',
    'catalog.brand.manage_visibility',
    'catalog.brand.audit',
    'catalog.range.read',
    'catalog.range.create',
    'catalog.range.update',
    'catalog.range.status',
    'catalog.range.manage_media',
    'catalog.range.manage_categories',
    'catalog.range.manage_visibility',
    'catalog.range.audit',
    'catalog.settings.read',
    'catalog.settings.update',
    'catalog.settings.products',
    'catalog.settings.categories',
    'catalog.settings.pricing',
    'catalog.settings.stock',
    'catalog.settings.media',
    'catalog.settings.seo',
    'catalog.settings.channels',
    'catalog.settings.import',
    'catalog.settings.workflow',
    'catalog.settings.security',
    'catalog.settings.audit',
    'exploitant.read',
    'exploitant.create',
    'exploitant.update',
    'exploitant.verify',
    'exploitant.archive',
    'exploitant.document.read',
    'exploitant.document.write',
    'exploitant.audit.read',
    'membership.read',
    'membership.create',
    'membership.update',
    'membership.revoke',
    'media.manage',
    'payment.verify',
    'payment.approve',
    'payment.owner.approve',
    'delivery.view',
    'delivery.update',
  ],
  ADMIN: [
    'catalog.view',
    'catalog.edit',
    'categories.manage',
    'categories.read',
    'categories.create',
    'categories.update',
    'categories.reorder',
    'categories.move',
    'categories.manage_attributes',
    'categories.manage_filters',
    'categories.manage_channels',
    'categories.manage_seo',
    'categories.activate',
    'categories.deactivate',
    'categories.archive',
    'categories.restore',
    'categories.delete',
    'categories.audit.read',
    'categories.export',
    'attribute.read',
    'attribute.create',
    'attribute.update',
    'attribute.manage_values',
    'attribute.manage_groups',
    'attribute.manage_units',
    'attribute.manage_category_links',
    'attribute.activate',
    'attribute.deactivate',
    'attribute.archive',
    'attribute.restore',
    'attribute.delete',
    'attribute.import',
    'attribute.export',
    'attribute.audit.read',
    'catalog.brand.read',
    'catalog.brand.create',
    'catalog.brand.update',
    'catalog.brand.status',
    'catalog.brand.manage_media',
    'catalog.brand.manage_categories',
    'catalog.brand.manage_visibility',
    'catalog.range.read',
    'catalog.range.create',
    'catalog.range.update',
    'catalog.range.status',
    'catalog.range.manage_media',
    'catalog.range.manage_categories',
    'catalog.range.manage_visibility',
    'stock.view',
    'stock.edit',
    'pos.sell',
    'orders.view',
    'orders.manage',
    'customers.view',
    'customers.edit',
    'reports.view',
    'settings.edit',
    'catalog.settings.read',
    'catalog.settings.update',
    'catalog.settings.products',
    'catalog.settings.categories',
    'catalog.settings.pricing',
    'catalog.settings.stock',
    'catalog.settings.media',
    'catalog.settings.seo',
    'catalog.settings.channels',
    'catalog.settings.import',
    'catalog.settings.workflow',
    'users.manage',
    'exploitant.read',
    'membership.read',
    'media.manage',
    'payment.verify',
    'payment.approve',
    'payment.owner.approve',
    'delivery.view',
    'delivery.update',
  ],
  MANAGER: [
    'catalog.view',
    'catalog.edit',
    'categories.manage',
    'categories.read',
    'categories.update',
    'categories.reorder',
    'categories.manage_attributes',
    'categories.manage_filters',
    'categories.manage_channels',
    'categories.manage_seo',
    'attribute.read',
    'attribute.create',
    'attribute.update',
    'attribute.manage_values',
    'attribute.manage_groups',
    'attribute.manage_units',
    'attribute.manage_category_links',
    'attribute.activate',
    'attribute.deactivate',
    'stock.view',
    'stock.edit',
    'pos.sell',
    'orders.view',
    'orders.manage',
    'customers.view',
    'customers.edit',
    'reports.view',
  ],
  CASHIER: [
    'catalog.view',
    'stock.view',
    'pos.sell',
    'payment.verify',
    'orders.view',
    'customers.view',
    'customers.edit',
  ],
  LIVREUR: [
    'delivery.view',
    'delivery.update',
    'orders.view',
  ],
  STOCK_KEEPER: [
    'catalog.view',
    'catalog.edit',
    'categories.manage',
    'categories.read',
    'stock.view',
    'stock.edit',
    'product.read',
    'product.update',
    'product.variant.read',
    'product.variant.create',
    'product.variant.update',
    'product.variant.disable',
    'product.inventory.read',
    'product.inventory.adjust',
    'product.inventory.transfer',
    'product.identifier.read',
    'product.identifier.create',
    'product.identifier.update',
    'product.serial.read',
    'product.serial.create',
    'product.serial.update',
    'product.batch.read',
    'product.batch.create',
    'product.batch.update',
    'product.supplier.read',
    'product.warranty.read',
    'product.logistics.read',
    'product.channel.read',
    'product.audit.read',
  ],
  ACCOUNTANT: [
    'catalog.view',
    'stock.view',
    'reports.view',
    'product.read',
    'product.price.read',
    'product.supplier.read',
    'product.audit.read',
  ],
  SUPPORT: [
    'catalog.view',
    'customers.view',
    'orders.view',
    'product.read',
    'product.warranty.read',
    'product.audit.read',
  ],
  SELLER: [
    'catalog.view',
    'catalog.edit',
    'product.read',
    'product.create',
    'product.update',
    'product.duplicate',
    'product.media.read',
    'product.media.create',
    'product.media.update',
    'product.media.delete',
    'product.attribute.read',
    'product.attribute.update',
    'product.price.read',
    'product.price.update',
    'product.variant.read',
    'product.variant.create',
    'product.variant.update',
    'product.variant.disable',
    'product.inventory.read',
    'product.inventory.adjust',
    'product.identifier.read',
    'product.identifier.create',
    'product.identifier.update',
    'product.serial.read',
    'product.serial.create',
    'product.serial.update',
    'product.batch.read',
    'product.batch.create',
    'product.batch.update',
    'product.supplier.read',
    'product.warranty.read',
    'product.warranty.manage',
    'product.logistics.read',
    'product.channel.read',
    'product.marketplace.read',
    'product.marketplace.submit',
    'product.audit.read',
  ],
};

export const PROMO_CODES: PromoCode[] = [
  {
    code: 'BIENVENUE10',
    label: '-10% sur votre commande dès 50 000 Ar',
    discountPercent: 10,
    minAmount: 50000,
    active: true,
  },
  {
    code: 'TECH20',
    label: '-20 000 Ar dès 150 000 Ar d’achats',
    fixedDiscount: 20000,
    minAmount: 150000,
    active: true,
  },
  {
    code: 'LIVRAISON0',
    label: 'Frais de livraison offerts',
    freeShipping: true,
    minAmount: 40000,
    active: true,
  },
];

export function validatePromoCode(
  rawCode: string | undefined,
  subtotal: number,
): { valid: boolean; promo?: PromoCode; reason?: string } {
  const clean = (rawCode ?? '').trim().toUpperCase();
  if (!clean) return { valid: false };
  const found = PROMO_CODES.find((p) => p.code === clean && p.active);
  if (!found) {
    return { valid: false, reason: 'Code promotionnel inconnu ou expiré.' };
  }
  if (found.minAmount && subtotal < found.minAmount) {
    return {
      valid: false,
      reason: `Ce code nécessite un minimum d’achat de ${formatAriary(found.minAmount)}.`,
    };
  }
  return { valid: true, promo: found };
}

export function getDeliveryVehicleShippingFee(params: {
  subtotalAmount: number;
  hasPhysicalItems: boolean;
  storeCount: number;
  deliveryMethod: DeliveryMethod;
  deliveryVehicle?: DeliveryVehicle;
  freeShippingPromo?: boolean;
}): number {
  if (params.deliveryMethod !== 'delivery' || !params.hasPhysicalItems || params.freeShippingPromo) {
    return 0;
  }
  const vehicle: DeliveryVehicle = params.deliveryVehicle === 'voiture' ? 'voiture' : 'moto';
  if (vehicle === 'voiture') {
    if (params.subtotalAmount >= 750000) return 0;
    return 14000 + Math.max(0, params.storeCount - 1) * 3500;
  }
  if (params.subtotalAmount < 450000) {
    return 8000 + Math.max(0, params.storeCount - 1) * 2500;
  }
  return 0;
}

export function calculateCheckoutTotals(params: {
  subtotal: number;
  hasPhysicalItems: boolean;
  storeCount: number;
  deliveryMethod: DeliveryMethod;
  deliveryVehicle?: DeliveryVehicle;
  promoCode?: string;
}): {
  subtotalAmount: number;
  discountAmount: number;
  shippingFee: number;
  totalAmount: number;
  appliedPromoCode?: string;
  appliedPromoLabel?: string;
  promoError?: string;
} {
  const subtotalAmount = Math.max(0, Math.round(params.subtotal));
  let discountAmount = 0;
  let freeShipping = false;
  let appliedPromoCode: string | undefined;
  let appliedPromoLabel: string | undefined;
  let promoError: string | undefined;

  if (params.promoCode?.trim()) {
    const check = validatePromoCode(params.promoCode, subtotalAmount);
    if (check.valid && check.promo) {
      appliedPromoCode = check.promo.code;
      appliedPromoLabel = check.promo.label;
      if (check.promo.discountPercent) {
        discountAmount = Math.round((subtotalAmount * check.promo.discountPercent) / 100);
      } else if (check.promo.fixedDiscount) {
        discountAmount = Math.min(subtotalAmount, check.promo.fixedDiscount);
      }
      if (check.promo.freeShipping) {
        freeShipping = true;
      }
    } else {
      promoError = check.reason;
    }
  }

  const shippingFee = getDeliveryVehicleShippingFee({
    subtotalAmount,
    hasPhysicalItems: params.hasPhysicalItems,
    storeCount: params.storeCount,
    deliveryMethod: params.deliveryMethod,
    deliveryVehicle: params.deliveryVehicle,
    freeShippingPromo: freeShipping,
  });

  const totalAmount = Math.max(0, subtotalAmount - discountAmount + shippingFee);
  return {
    subtotalAmount,
    discountAmount,
    shippingFee,
    totalAmount,
    appliedPromoCode,
    appliedPromoLabel,
    promoError,
  };
}

export function hasPermission(user: Pick<PublicStaffUser, 'role' | 'permissions' | 'active'> | null | undefined, perm: Permission): boolean {
  if (!user || !user.active) return false;
  if (user.permissions.includes(perm)) return true;
  return ROLE_PERMISSIONS[user.role]?.includes(perm) ?? false;
}

export function canAccessStore(user: Pick<PublicStaffUser, 'role' | 'storeIds'> | null | undefined, storeId: string): boolean {
  if (!user) return false;
  if (user.role === 'SUPERADMIN') return true;
  return user.storeIds.includes(storeId);
}

/**
 * Contrôle d'isolation produit (SECURITY-WORKFLOW-PRODUCT §6).
 * Toute requête produit doit être filtrée par tenantId + shopId.
 * Pour un vendeur marketplace, sellerId doit aussi correspondre.
 *
 * Règle :
 *   requestedProduct.tenantId == currentTenantId
 *   AND requestedProduct.shopId == currentShopId
 *   (ET, si vendeur non-admin : requestedProduct.sellerId == currentSellerId)
 */
export function canAccessProduct(params: {
  user: Pick<PublicStaffUser, 'role' | 'storeIds' | 'sellerId'> | null | undefined;
  productTenantId: string;
  productShopId: string;
  productSellerId?: string | null;
  currentTenantId: string;
  currentShopId: string;
  currentSellerId?: string | null;
}): boolean {
  const { user, productTenantId, productShopId, productSellerId, currentTenantId, currentShopId, currentSellerId } = params;

  if (!user) return false;
  if (user.role === 'SUPERADMIN') return true;

  // Isolation tenant + boutique obligatoire
  if (productTenantId !== currentTenantId) return false;
  if (productShopId !== currentShopId) return false;

  // Si le produit appartient à un vendeur spécifique et l'acteur n'est pas admin/modo,
  // le sellerId doit correspondre.
  if (productSellerId && user.role !== 'ADMIN' && user.role !== 'MANAGER') {
    if (!currentSellerId || currentSellerId !== productSellerId) return false;
  }

  return true;
}

export function sanitizeUser(user: StaffUser): PublicStaffUser {
  const { passwordHash: _removed, ...rest } = user;
  return rest;
}

export function sanitizeClientAccount(account: ClientAccount): PublicClientAccount {
  const { passwordHash: _removed, ...rest } = account;
  return {
    ...rest,
    loyaltyPoints: Math.max(0, Math.round(account.loyaltyPoints ?? 0)),
    favoriteProductIds: [...account.favoriteProductIds],
    favoriteStoreIds: [...account.favoriteStoreIds],
    preferences: { ...account.preferences },
  };
}

export function sanitizeCustomer(customer: Customer): Customer {
  return {
    ...customer,
    addresses: customer.addresses.map((a) => ({ ...a })),
    storeIds: [...customer.storeIds],
  };
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(input: string): string {
  return normalizeSearchText(input).replace(/\s+/g, '-').replace(/-+/g, '-');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) {
      prev[j] = curr[j];
    }
  }
  return prev[b.length];
}

export function getCategoryAncestors(categoryId: string, categoryMap: Map<string, Category>): Category[] {
  const chain: Category[] = [];
  const visited = new Set<string>();
  let current = categoryMap.get(categoryId);
  while (current) {
    if (visited.has(current.id)) break;
    visited.add(current.id);
    chain.unshift(current);
    current = current.parentId ? categoryMap.get(current.parentId) : undefined;
  }
  return chain;
}

export function getCategoryDescendantIds(rootCategoryId: string, categories: Category[]): Set<string> {
  const result = new Set<string>([rootCategoryId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const cat of categories) {
      if (cat.parentId && result.has(cat.parentId) && !result.has(cat.id)) {
        result.add(cat.id);
        changed = true;
      }
    }
  }
  return result;
}

export function wouldCreateCategoryCycle(
  categoryId: string,
  newParentId: string | null,
  categories: Category[],
): boolean {
  if (!newParentId) return false;
  if (categoryId === newParentId) return true;
  const descendants = getCategoryDescendantIds(categoryId, categories);
  return descendants.has(newParentId);
}

export function getEffectiveCategoryAttributes(
  categoryId: string,
  categories: Category[],
): { own: AttributeDefinition[]; inherited: AttributeDefinition[] } {
  const map = new Map(categories.map((c) => [c.id, c]));
  const current = map.get(categoryId);
  if (!current) return { own: [], inherited: [] };

  const chain = getCategoryAncestors(categoryId, map);
  const inheritedMap = new Map<string, AttributeDefinition>();
  for (let i = 0; i < chain.length - 1; i++) {
    for (const attr of chain[i].attributes) {
      inheritedMap.set(attr.key, attr);
    }
  }
  return {
    own: current.attributes,
    inherited: Array.from(inheritedMap.values()),
  };
}

export function categorySupportsSizes(categoryId: string, categories: Category[]): boolean {
  const map = new Map(categories.map((c) => [c.id, c]));
  const chain = getCategoryAncestors(categoryId, map);
  for (let i = chain.length - 1; i >= 0; i--) {
    const cat = chain[i];
    if (cat.supportsSize !== undefined) {
      return cat.supportsSize;
    }
    if (cat.slug.includes('vetements') || cat.slug.includes('chaussures')) {
      return true;
    }
  }
  return false;
}

export function validateCategoryDeletion(
  categoryId: string,
  categories: Category[],
  products: Product[],
): { allowed: boolean; reason?: string } {
  const hasChildren = categories.some((c) => c.parentId === categoryId && c.status !== 'archived');
  if (hasChildren) {
    return {
      allowed: false,
      reason: 'Cette catégorie possède des sous-catégories actives ou inactives. Déplacez-les ou archivez-les d’abord.',
    };
  }
  const linkedProducts = products.filter((p) => p.categoryId === categoryId && p.status !== 'archived').length;
  if (linkedProducts > 0) {
    return {
      allowed: false,
      reason: `${linkedProducts} produit(s) sont encore rattachés à cette catégorie.`,
    };
  }
  return { allowed: true };
}

export function isCategoryTreeActive(categoryId: string, categoryMap: Map<string, Category>): boolean {
  const chain = getCategoryAncestors(categoryId, categoryMap);
  return chain.length > 0 && chain.every((c) => c.status === 'active');
}

export function getVariantAvailableStock(
  variant: ProductVariant,
  product: Product,
  stockByVariant: Map<string, StockRecord>,
): number {
  if (product.type === 'digital' || product.type === 'service') {
    return 9999; // Digital / service offers are always deliverable without physical stock
  }
  return Math.max(0, stockByVariant.get(variant.id)?.available ?? 0);
}

export function getEffectiveVariantPrice(variant: ProductVariant): number {
  return variant.promoPrice && variant.promoPrice < variant.price ? variant.promoPrice : variant.price;
}

export function isProductPubliclyVisible(
  product: Product,
  store: Store | undefined,
  categoryMap: Map<string, Category>,
  variants: ProductVariant[],
  stockByVariant: Map<string, StockRecord>,
  hideOutOfStock: boolean,
): boolean {
  if (!store || store.status !== 'active') return false;
  if (product.status !== 'active' || !product.published || !product.marketplaceVisible) return false;
  if (!product.channels.includes('marketplace')) return false;
  if (!isCategoryTreeActive(product.categoryId, categoryMap)) return false;

  const activeVariants = variants.filter((v) => v.status === 'active');
  if (activeVariants.length === 0) return false;

  if (product.type === 'digital' || product.type === 'service') {
    return true;
  }

  if (hideOutOfStock) {
    const totalStock = activeVariants.reduce(
      (sum, v) => sum + getVariantAvailableStock(v, product, stockByVariant),
      0,
    );
    return totalStock > 0;
  }

  return true;
}

export function scoreProductMatch(
  tokens: string[],
  fullQueryNormalized: string,
  product: Product,
  variants: ProductVariant[],
  categoryName: string,
  storeName: string,
): number {
  if (tokens.length === 0) return 1;

  const nameNorm = normalizeSearchText(product.name);
  const brandNorm = normalizeSearchText(product.brand);
  const refNorm = normalizeSearchText(product.reference);
  const skuNorm = normalizeSearchText(product.sku);
  const barcodeNorm = normalizeSearchText(product.barcode);
  const catNorm = normalizeSearchText(categoryName);
  const storeNorm = normalizeSearchText(storeName);
  const variantFields = variants.map((v) =>
    normalizeSearchText(`${v.name} ${v.sku} ${v.barcode} ${v.color} ${v.size ?? ''} ${v.storage ?? ''} ${v.ram ?? ''}`),
  );

  const combinedText = [nameNorm, brandNorm, refNorm, skuNorm, barcodeNorm, catNorm, storeNorm, ...variantFields].join(
    ' ',
  );
  const allWords = combinedText.split(/\s+/).filter(Boolean);

  let score = 0;

  if (
    nameNorm === fullQueryNormalized ||
    skuNorm === fullQueryNormalized ||
    refNorm === fullQueryNormalized ||
    barcodeNorm === fullQueryNormalized ||
    variants.some(
      (v) =>
        normalizeSearchText(v.sku) === fullQueryNormalized ||
        normalizeSearchText(v.barcode) === fullQueryNormalized,
    )
  ) {
    score += 140;
  } else if (nameNorm.startsWith(fullQueryNormalized)) {
    score += 80;
  } else if (nameNorm.includes(fullQueryNormalized)) {
    score += 45;
  }

  for (const token of tokens) {
    let tokenScore = 0;

    if (
      nameNorm === token ||
      skuNorm === token ||
      refNorm === token ||
      barcodeNorm === token ||
      brandNorm === token
    ) {
      tokenScore = 65;
    } else if (
      nameNorm.split(' ').some((w) => w.startsWith(token)) ||
      brandNorm.split(' ').some((w) => w.startsWith(token)) ||
      catNorm.split(' ').some((w) => w.startsWith(token)) ||
      storeNorm.split(' ').some((w) => w.startsWith(token))
    ) {
      tokenScore = 40;
    } else if (
      skuNorm.startsWith(token) ||
      refNorm.startsWith(token) ||
      barcodeNorm.startsWith(token) ||
      variantFields.some((vf) => vf.includes(token))
    ) {
      tokenScore = 35;
    } else if (combinedText.includes(token)) {
      tokenScore = 22;
    } else if (token.length >= 4) {
      const maxDistance = token.length >= 7 ? 2 : 1;
      const fuzzyHit = allWords.some(
        (word) => Math.abs(word.length - token.length) <= maxDistance && levenshtein(word, token) <= maxDistance,
      );
      if (fuzzyHit) {
        tokenScore = 10;
      }
    }

    if (tokenScore === 0) {
      return 0; // Multi-word queries require every meaningful token to match
    }
    score += tokenScore;
  }

  return score;
}

export function searchCatalog(
  data: {
    stores: Store[];
    categories: Category[];
    products: Product[];
    variants: ProductVariant[];
    stock: StockRecord[];
  },
  params: SearchQueryParams,
): {
  items: EnrichedProduct[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableBrands: string[];
  availableColors: string[];
  availableSizes: string[];
  availableStorages: string[];
  availableRams: string[];
} {
  const storeMap = new Map(data.stores.map((s) => [s.id, s]));
  const categoryMap = new Map(data.categories.map((c) => [c.id, c]));
  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const v of data.variants) {
    const list = variantsByProduct.get(v.productId) ?? [];
    list.push(v);
    variantsByProduct.set(v.productId, list);
  }
  const stockByVariant = new Map(data.stock.map((st) => [st.variantId, st]));

  const hideOutOfStock = params.hideOutOfStock ?? false;

  let allowedCategoryIds: Set<string> | null = null;
  if (params.categorySlug) {
    const targetCat = data.categories.find((c) => c.slug === params.categorySlug);
    if (targetCat) {
      allowedCategoryIds = getCategoryDescendantIds(targetCat.id, data.categories);
    } else {
      allowedCategoryIds = new Set();
    }
  }

  const targetStore = params.storeSlug ? data.stores.find((s) => s.slug === params.storeSlug) : undefined;
  const fullQueryNorm = normalizeSearchText(params.query ?? '');
  const tokens = fullQueryNorm ? fullQueryNorm.split(' ').filter(Boolean) : [];

  const matched: EnrichedProduct[] = [];
  const brandSet = new Set<string>();
  const colorSet = new Set<string>();
  const sizeSet = new Set<string>();
  const storageSet = new Set<string>();
  const ramSet = new Set<string>();

  for (const product of data.products) {
    const store = storeMap.get(product.storeId);
    const category = categoryMap.get(product.categoryId);
    const productVariants = (variantsByProduct.get(product.id) ?? []).filter((v) => v.status === 'active');

    if (!store || !category) continue;
    if (!isProductPubliclyVisible(product, store, categoryMap, productVariants, stockByVariant, hideOutOfStock)) {
      continue;
    }
    if (allowedCategoryIds && !allowedCategoryIds.has(product.categoryId)) continue;
    if (params.storeSlug && (!targetStore || product.storeId !== targetStore.id)) continue;
    if (params.city && !normalizeSearchText(store.city).includes(normalizeSearchText(params.city))) continue;
    if (params.fastDeliveryOnly) {
      const fastDispatch = (store.avgDispatchHours ?? 24) <= 6 || product.type !== 'physical';
      if (!fastDispatch) continue;
    }
    if (params.seasonalTag && product.seasonalTag !== params.seasonalTag) continue;
    if (params.productType && product.type !== params.productType) continue;

    const totalAvailableStock =
      product.type === 'digital' || product.type === 'service'
        ? 9999
        : productVariants.reduce((sum, v) => sum + getVariantAvailableStock(v, product, stockByVariant), 0);

    if (params.inStockOnly && totalAvailableStock <= 0) continue;

    const effectivePrices = productVariants.map((v) => getEffectiveVariantPrice(v));
    const originalPrices = productVariants.map((v) => v.price);
    const minPrice = Math.min(...effectivePrices);
    const maxPrice = Math.max(...effectivePrices);
    const originalMinPrice = Math.min(...originalPrices);

    const discountPercent =
      product.discountPercent ??
      (originalMinPrice > minPrice ? Math.round(((originalMinPrice - minPrice) / originalMinPrice) * 100) : 0);

    if (params.promoOnly && discountPercent <= 0) continue;
    if (params.newOnly && !product.isNew) continue;

    const rating = product.rating ?? 4.5;
    const reviewCount = product.reviewCount ?? 4;
    const salesCount = product.salesCount ?? 10;

    if (params.minRating !== undefined && rating < params.minRating) continue;

    if (params.minPrice !== undefined && maxPrice < params.minPrice) continue;
    if (params.maxPrice !== undefined && minPrice > params.maxPrice) continue;

    if (params.attributeKey && params.attributeValue) {
      const pAttr = product.attributes[params.attributeKey];
      const vAttr = productVariants.some((v) => v.attributes[params.attributeKey!] === params.attributeValue);
      if (pAttr !== params.attributeValue && !vAttr) continue;
    }

    const catPathName = getCategoryAncestors(category.id, categoryMap)
      .map((c) => c.name)
      .join(' ');
    const score = scoreProductMatch(tokens, fullQueryNorm, product, productVariants, catPathName, store.name);
    if (score <= 0) continue;

    brandSet.add(product.brand);
    for (const v of productVariants) {
      if (v.color) colorSet.add(v.color);
      if (v.size) sizeSet.add(v.size);
      if (v.storage) storageSet.add(v.storage);
      if (v.ram) ramSet.add(v.ram);
    }

    if (params.brand && normalizeSearchText(product.brand) !== normalizeSearchText(params.brand)) continue;
    if (
      params.color &&
      !productVariants.some((v) => normalizeSearchText(v.color) === normalizeSearchText(params.color!))
    ) {
      continue;
    }
    if (
      params.size &&
      !productVariants.some((v) => v.size && normalizeSearchText(v.size) === normalizeSearchText(params.size!))
    ) {
      continue;
    }
    if (
      params.storage &&
      !productVariants.some((v) => (v.storage || v.attributes.stockage) === params.storage)
    ) {
      continue;
    }
    if (
      params.ram &&
      !productVariants.some((v) => (v.ram || v.attributes.ram) === params.ram)
    ) {
      continue;
    }

    matched.push({
      product,
      store,
      category,
      variants: productVariants,
      totalAvailableStock,
      minPrice,
      maxPrice,
      originalMinPrice,
      discountPercent,
      rating,
      reviewCount,
      salesCount,
      score,
    });
  }

  const sort = params.sort ?? 'relevance';
  matched.sort((a, b) => {
    if (sort === 'price_asc') return a.minPrice - b.minPrice || b.score - a.score;
    if (sort === 'price_desc') return b.minPrice - a.minPrice || b.score - a.score;
    if (sort === 'newest') return b.product.createdAt.localeCompare(a.product.createdAt);
    if (sort === 'best_selling') return b.salesCount - a.salesCount || b.score - a.score;
    if (sort === 'top_rated') return b.rating - a.rating || b.reviewCount - a.reviewCount;
    return b.score - a.score || a.product.name.localeCompare(b.product.name);
  });

  const pageSize = Math.max(1, params.pageSize ?? 12);
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, params.page ?? 1), totalPages);
  const start = (page - 1) * pageSize;

  return {
    items: matched.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages,
    availableBrands: Array.from(brandSet).sort((a, b) => a.localeCompare(b)),
    availableColors: Array.from(colorSet).sort((a, b) => a.localeCompare(b)),
    availableSizes: Array.from(sizeSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    availableStorages: Array.from(storageSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    availableRams: Array.from(ramSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
  };
}

/**
 * Critical synchronization fix:
 * Even if metadata claims local SQLite/IndexedDB cache is synced,
 * force a snapshot sync whenever products, variants, or categories are empty.
 */
/** Catalogue data may be read offline briefly, but must never become a permanent browser snapshot. */
export const SNAPSHOT_CACHE_MAX_AGE_MS = 5 * 60 * 1000;

export function shouldForceSnapshotSync(localCounts: {
  lastSyncedAt: string | null;
  productsCount: number;
  variantsCount: number;
  categoriesCount: number;
  remoteVersion?: string;
  localVersion?: string | null;
  now?: number;
}): boolean {
  if (!localCounts.lastSyncedAt) return true;
  const syncedAt = Date.parse(localCounts.lastSyncedAt);
  const now = localCounts.now ?? Date.now();
  if (!Number.isFinite(syncedAt) || now - syncedAt >= SNAPSHOT_CACHE_MAX_AGE_MS) return true;
  if (localCounts.productsCount === 0) return true;
  if (localCounts.variantsCount === 0) return true;
  if (localCounts.categoriesCount === 0) return true;
  if (localCounts.remoteVersion && localCounts.localVersion !== localCounts.remoteVersion) return true;
  return false;
}

export function calculateVolumeUnitPrice(
  baseUnitPrice: number,
  quantity: number,
  tiers?: VolumeTier[],
): { unitPrice: number; appliedTier?: VolumeTier } {
  if (!tiers || tiers.length === 0 || quantity <= 0) {
    return { unitPrice: baseUnitPrice };
  }
  const sorted = [...tiers].sort((a, b) => b.minQty - a.minQty);
  const matched = sorted.find((t) => quantity >= t.minQty);
  if (!matched || matched.unitPrice >= baseUnitPrice) {
    return { unitPrice: baseUnitPrice };
  }
  return { unitPrice: matched.unitPrice, appliedTier: matched };
}

export function validateClothingShoeVariantSelection(
  categoryId: string,
  categories: Category[],
  selectedColor?: string,
  selectedSize?: string,
): { valid: boolean; requiresSize: boolean; reason?: string } {
  const requiresSize = categorySupportsSizes(categoryId, categories);
  if (!requiresSize) {
    return { valid: true, requiresSize: false };
  }
  if (!selectedColor?.trim() || !selectedSize?.trim()) {
    return {
      valid: false,
      requiresSize: true,
      reason: 'Veuillez sélectionner obligatoirement une couleur et une taille/pointure avant l’ajout au panier.',
    };
  }
  return { valid: true, requiresSize: true };
}

export const LOYALTY_RATE_AR_PER_POINT = 1000;

export function calculateLoyaltyPointsForAmount(totalAmount: number): number {
  const clean = Number(totalAmount);
  if (!Number.isFinite(clean) || clean <= 0) return 0;
  return Math.max(0, Math.floor(clean / LOYALTY_RATE_AR_PER_POINT));
}

export type LoyaltyTierName = 'Bronze' | 'Argent' | 'Or' | 'Platine';

export function getLoyaltyTierInfo(points: number): {
  tier: LoyaltyTierName;
  nextTier: LoyaltyTierName | null;
  nextThreshold: number | null;
  progressPercent: number;
} {
  const pts = Math.max(0, Math.round(points));
  if (pts >= 5000) {
    return { tier: 'Platine', nextTier: null, nextThreshold: null, progressPercent: 100 };
  }
  if (pts >= 2000) {
    return {
      tier: 'Or',
      nextTier: 'Platine',
      nextThreshold: 5000,
      progressPercent: Math.min(100, Math.round(((pts - 2000) / 3000) * 100)),
    };
  }
  if (pts >= 500) {
    return {
      tier: 'Argent',
      nextTier: 'Or',
      nextThreshold: 2000,
      progressPercent: Math.min(100, Math.round(((pts - 500) / 1500) * 100)),
    };
  }
  return {
    tier: 'Bronze',
    nextTier: 'Argent',
    nextThreshold: 500,
    progressPercent: Math.min(100, Math.round((pts / 500) * 100)),
  };
}

export function formatAriary(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} Ar`;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validatePromoCampaignDates(
  startDate: string,
  endDate: string,
): { valid: boolean; reason?: string } {
  const start = startDate.trim();
  const end = endDate.trim();
  if (!ISO_DATE_RE.test(start) || !ISO_DATE_RE.test(end)) {
    return { valid: false, reason: 'Les dates de début et de fin doivent suivre le format AAAA-MM-JJ.' };
  }
  const startParsed = new Date(`${start}T00:00:00Z`);
  const endParsed = new Date(`${end}T00:00:00Z`);
  if (
    Number.isNaN(startParsed.getTime()) ||
    Number.isNaN(endParsed.getTime()) ||
    startParsed.toISOString().slice(0, 10) !== start ||
    endParsed.toISOString().slice(0, 10) !== end
  ) {
    return { valid: false, reason: 'Date calendaire invalide.' };
  }
  if (end < start) {
    return { valid: false, reason: 'La date de fin doit être postérieure ou égale à la date de début.' };
  }
  return { valid: true };
}

export function getPromoCampaignStatus(
  promo: Pick<PromoCampaign, 'startDate' | 'endDate' | 'active'>,
  referenceDate = new Date().toISOString().slice(0, 10),
): PromoCampaignLifecycle {
  if (!promo.active) return 'paused';
  if (promo.endDate < referenceDate) return 'ended';
  if (promo.startDate > referenceDate) return 'scheduled';
  return 'active';
}

// ============================================================================
// Product completeness validation (CDC-PRODUCT — Step 15)
// ============================================================================

export interface CompletenessIssue {
  level: 'error' | 'warning' | 'info';
  message: string;
  step?: number;
  field?: string;
}

export interface ProductCompletenessResult {
  canPublish: boolean;
  issues: CompletenessIssue[];
  errorsCount: number;
  warningsCount: number;
  infosCount: number;
  stepsCompleted: number[];
  stepsMissing: number[];
}

export function validateProductCompleteness(
  product: Pick<Product, 'type' | 'name' | 'reference' | 'categoryId' | 'price' | 'sku' | 'status' | 'published' | 'images' | 'attributes' | 'channels' | 'manageStock' | 'costPrice' | 'promoPrice' | 'promoStartAt' | 'promoEndAt' | 'description' | 'shortDescription' | 'slug' | 'seoTitle' | 'seoDescription' | 'metaKeywords' | 'condition' | 'marketplaceVisible' | 'marketplaceOwner' | 'marketplaceCommissionRate' | 'marketplaceSellerId' | 'moderationStatus' | 'weight'>,
  category?: Pick<Category, 'id' | 'status' | 'attributes'>,
  variants?: Pick<ProductVariant, 'id' | 'sku' | 'barcode' | 'price' | 'status' | 'attributes' | 'size'>[],
): ProductCompletenessResult {
  const issues: CompletenessIssue[] = [];
  const stepsCompleted = new Set<number>();
  const stepsMissing = new Set<number>();

  const addIssue = (level: 'error' | 'warning' | 'info', message: string, step?: number, field?: string) => {
    issues.push({ level, message, step, field });
    if (step !== undefined) {
      if (level === 'error') stepsMissing.add(step);
      else stepsCompleted.add(step);
    }
  };

  // Step 0: Type (always required, default physical)
  if (!product.type) {
    addIssue('error', 'Veuillez sélectionner un type de produit.', 0, 'type');
  } else {
    stepsCompleted.add(0);
  }

  // Step 1: Informations générales
  if (!product.name?.trim()) {
    addIssue('error', 'Le nom du produit est obligatoire.', 1, 'name');
  }
  if (!product.reference?.trim()) {
    addIssue('error', 'La référence interne est obligatoire.', 1, 'reference');
  }
  if (!product.categoryId) {
    addIssue('error', 'La catégorie est obligatoire.', 1, 'categoryId');
  } else if (category && category.status !== 'active') {
    addIssue('error', 'La catégorie sélectionnée n’est plus active.', 1, 'categoryId');
  }
  if (product.name?.trim() && (product.name.length < 2 || product.name.length > 150)) {
    addIssue('warning', 'Le nom du produit est trop court ou trop long (recommandé : 2 à 150 caractères).', 1, 'name');
  }
  if (product.shortDescription && product.shortDescription.length > 300) {
    addIssue('warning', 'La description courte est trop longue (recommandé : 300 caractères max).', 1, 'shortDescription');
  }
  if (stepsCompleted.size > 0 && issues.filter((i) => i.step === 1).every((i) => i.level !== 'error')) {
    stepsCompleted.add(1);
  }

  // Step 2: Médias (warning si aucune image)
  if (!product.images || product.images.length === 0) {
    addIssue('warning', 'Aucune image n’a été ajoutée. Ajoutez au moins une image principale.', 2, 'images');
  } else {
    stepsCompleted.add(2);
  }

  // Step 3: Caractéristiques
  const requiredAttrs = category?.attributes?.filter((a) => a.required) ?? [];
  const missingAttrs = requiredAttrs.filter((a) => !product.attributes?.[a.key]?.trim());
  if (missingAttrs.length > 0) {
    addIssue(
      'error',
      `Attributs obligatoires manquants : ${missingAttrs.map((a) => a.label).join(', ')}.`,
      3,
      'attributes',
    );
  } else if (requiredAttrs.length > 0) {
    stepsCompleted.add(3);
  } else {
    stepsCompleted.add(3); // pas d'attributs requis = OK
  }

  // Step 4: Prix et fiscalité
  if (product.price === undefined || product.price === null || product.price < 0) {
    addIssue('error', 'Le prix de vente est obligatoire pour un produit publiable.', 4, 'price');
  }
  if (product.promoPrice !== undefined && product.promoPrice !== null && product.price !== undefined && product.promoPrice > product.price) {
    addIssue('warning', 'Le prix promotionnel est supérieur au prix de vente standard.', 4, 'promoPrice');
  }
  if (product.promoStartAt && product.promoEndAt) {
    const start = new Date(product.promoStartAt);
    const end = new Date(product.promoEndAt);
    if (end < start) {
      addIssue('error', 'La date de fin de promotion est antérieure à la date de début.', 4, 'promoEndAt');
    }
  }
  if (product.costPrice !== undefined && product.costPrice > 0 && product.price !== undefined && product.price > 0) {
    const margin = ((product.price - product.costPrice) / product.costPrice) * 100;
    if (margin < 0) {
      addIssue('warning', `Marge négative détectée (${margin.toFixed(1)}%). Vérifiez vos prix.`, 4, 'costPrice');
    }
  }
  if (product.price !== undefined && product.price > 0) {
    stepsCompleted.add(4);
  }

  // Step 5: Variantes
  if (product.type === 'variant' || (variants && variants.length > 1)) {
    const activeVariants = (variants ?? []).filter((v) => v.status === 'active');
    if (activeVariants.length === 0) {
      addIssue('error', 'Au moins une variante active est requise pour un produit avec variantes.', 5, 'variants');
    } else {
      const incompleteVariants = activeVariants.filter((v) => !v.sku?.trim() || v.price === undefined || v.price < 0);
      if (incompleteVariants.length > 0) {
        addIssue('error', `${incompleteVariants.length} variante(s) active(s) incomplète(s) (SKU ou prix manquant).`, 5, 'variants');
      } else {
        stepsCompleted.add(5);
      }
    }
  } else {
    stepsCompleted.add(5); // pas de variantes = OK
  }

  // Step 6: Stock
  if (product.manageStock) {
    stepsCompleted.add(6);
  } else {
    stepsCompleted.add(6); // pas de gestion stock = OK
  }

  // Step 7: Traçabilité (optionnel)
  stepsCompleted.add(7);

  // Step 8: Fournisseur (optionnel)
  stepsCompleted.add(8);

  // Step 9: Garantie (optionnel)
  stepsCompleted.add(9);

  // Step 10: Logistique (conditionnel)
  if (product.type === 'physical' || product.type === 'variant' || product.type === 'bundle' || product.type === 'rental' || product.type === 'on_demand') {
    if (product.weight !== undefined && product.weight > 0) {
      stepsCompleted.add(10);
    } else {
      addIssue('info', 'Poids non renseigné. La livraison peut nécessiter un poids pour le calcul des frais.', 10, 'weight');
      stepsCompleted.add(10);
    }
  } else {
    stepsCompleted.add(10); // non applicable
  }

  // Step 11: Paramètres spécifiques (conditionnel)
  stepsCompleted.add(11);

  // Step 12: Boutique en ligne
  if (product.slug && !/^[a-z0-9-]+$/.test(product.slug)) {
    addIssue('warning', 'Le slug boutique en ligne contient des caractères non autorisés (lettres minuscules, chiffres, tirets).', 12, 'slug');
  }
  if (product.seoTitle && product.seoTitle.length > 60) {
    addIssue('warning', 'Le méta-titre SEO est trop long (recommandé : 60 caractères max).', 12, 'seoTitle');
  }
  if (product.seoDescription && product.seoDescription.length > 160) {
    addIssue('warning', 'La méta-description SEO est trop longue (recommandé : 160 caractères max).', 12, 'seoDescription');
  }
  stepsCompleted.add(12);

  // Step 13: Marketplace
  if (product.marketplaceVisible) {
    if (product.marketplaceOwner === 'SELLER' && !product.marketplaceSellerId) {
      addIssue('warning', 'Le produit est visible sur la marketplace mais le vendeur n’est pas renseigné.', 13, 'marketplaceSellerId');
    }
    if (product.marketplaceCommissionRate !== undefined && (product.marketplaceCommissionRate < 0 || product.marketplaceCommissionRate > 100)) {
      addIssue('warning', 'Le taux de commission marketplace est invalide (0-100%).', 13, 'marketplaceCommissionRate');
    }
  }
  stepsCompleted.add(13);

  // Step 14: Canaux
  if (!product.channels || product.channels.length === 0) {
    addIssue('warning', 'Aucun canal de vente sélectionné.', 14, 'channels');
  } else {
    stepsCompleted.add(14);
  }

  // Step 15: Résumé / publication — check overall completeness
  const hasErrors = issues.some((i) => i.level === 'error');
  const hasWarnings = issues.some((i) => i.level === 'warning');

  // Determine if product can be published
  // Minimal requirements: type, name, reference, categoryId, price > 0, status compatible
  const canPublish =
    !!product.type &&
    !!product.name?.trim() &&
    !!product.reference?.trim() &&
    !!product.categoryId &&
    category?.status === 'active' &&
    product.price !== undefined &&
    product.price > 0 &&
    !hasErrors;

  // Step 15: add to completed or missing based on canPublish
  if (canPublish) {
    stepsCompleted.add(15);
  } else {
    stepsMissing.add(15);
  }

  // Filter out info-level from errors count
  const errorsCount = issues.filter((i) => i.level === 'error').length;
  const warningsCount = issues.filter((i) => i.level === 'warning').length;
  const infosCount = issues.filter((i) => i.level === 'info').length;

  return {
    canPublish,
    issues,
    errorsCount,
    warningsCount,
    infosCount,
    stepsCompleted: Array.from(stepsCompleted).sort((a, b) => a - b),
    stepsMissing: Array.from(stepsMissing).sort((a, b) => a - b),
  };
}

// ============================================================================
// Variant generation helper (CDC-PRODUCT — Step 5)
// ============================================================================

export interface VariantAxis {
  key: string;
  label: string;
  values: string[];
}

export interface GeneratedVariant {
  sku: string;
  barcode?: string;
  name: string;
  color: string;
  size?: string;
  storage?: string;
  ram?: string;
  price: number;
  attributes: Record<string, string>;
}

/**
 * Generates all combinations of variant axes.
 * Example: color=[rouge, bleu], size=[S, M] => 4 variants
 */
export function generateVariantCombinations(
  axes: VariantAxis[],
  baseSku: string,
  basePrice: number,
): GeneratedVariant[] {
  if (axes.length === 0) {
    return [
      {
        sku: `${baseSku}-V1`,
        name: 'Standard',
        color: 'Standard',
        price: basePrice,
        attributes: {},
      },
    ];
  }

  const combinations: GeneratedVariant[] = [];

  function cartesianProduct(index: number, current: string[], currentAttrs: Record<string, string>) {
    if (index === axes.length) {
      const parts = current.map((v, i) => `${axes[i].key}:${v}`);
      const skuSuffix = parts.map((p) => p.split(':')[1].substring(0, 3).toUpperCase()).join('');
      const variantSku = `${baseSku}-${skuSuffix}`;
      const color = axes.find((a) => a.key === 'color')?.values[current.indexOf(current[current.length - 1])] ?? 'Standard';
      const size = axes.find((a) => a.key === 'size')?.values[current.indexOf(current[current.length - 1])] ?? undefined;
      const storage = axes.find((a) => a.key === 'storage')?.values[current.indexOf(current[current.length - 1])] ?? undefined;
      const ram = axes.find((a) => a.key === 'ram')?.values[current.indexOf(current[current.length - 1])] ?? undefined;

      combinations.push({
        sku: variantSku,
        name: parts.join(' · '),
        color,
        size,
        storage,
        ram,
        price: basePrice,
        attributes: { ...currentAttrs },
      });
      return;
    }

    for (const val of axes[index].values) {
      current.push(val);
      currentAttrs[axes[index].key] = val;
      cartesianProduct(index + 1, current, currentAttrs);
      current.pop();
    }
  }

  cartesianProduct(0, [], {});
  return combinations;
}

/**
 * Generates a unique SKU from a base SKU and variant index/attributes.
 */
export function generateVariantSku(baseSku: string, variantAttributes: Record<string, string>): string {
  const parts = Object.entries(variantAttributes)
    .map(([k, v]) => `${k}:${v}`.substring(0, 3).toUpperCase())
    .join('');
  return `${baseSku}-${parts || 'V1'}`;
}

// ============================================================================
// Workflow Produit — validation des transitions de statut (§10-17)
// ============================================================================

const ALLOWED_PRODUCT_TRANSITIONS: Record<string, string[]> = {
  draft: ['active', 'pending_approval', 'archived'],
  ready: ['active', 'pending_approval', 'archived'],
  active: ['published', 'pending_approval', 'inactive', 'archived'],
  inactive: ['active', 'archived'],
  pending_approval: ['published', 'active', 'suspended'],
  published: ['active', 'suspended', 'archived'],
  suspended: ['active', 'published', 'archived'],
  archived: ['active'],
};

export function validateProductTransition(params: {
  fromStatus: string;
  toStatus: string;
  actorRole: string;
  actorId: string;
}): { ok: true } | { ok: false; reason: string } {
  const { fromStatus, toStatus, actorRole } = params;

  if (fromStatus === toStatus) {
    return { ok: false, reason: `Le produit est déjà dans le statut ${toStatus}.` };
  }

  const allowed = ALLOWED_PRODUCT_TRANSITIONS[fromStatus];
  if (!allowed || !allowed.includes(toStatus)) {
    return { ok: false, reason: `Transition interdite : ${fromStatus} → ${toStatus}.` };
  }

  if (toStatus === 'published' && actorRole === 'SELLER') {
    return {
      ok: false,
      reason: 'Un vendeur marketplace ne peut pas publier directement.',
    };
  }

  if (toStatus === 'archived' && actorRole === 'SELLER') {
    return {
      ok: false,
      reason: 'Un vendeur ne peut pas archiver un produit.',
    };
  }

  return { ok: true };
}

// ============================================================================
// Workflow Marketplace (§18-19)
// ============================================================================

export type MarketplaceStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CHANGES_REQUIRED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PUBLISHED'
  | 'SUSPENDED'
  | 'ARCHIVED';

const ALLOWED_MARKETPLACE_TRANSITIONS: Record<MarketplaceStatus, MarketplaceStatus[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['CHANGES_REQUIRED', 'APPROVED', 'REJECTED'],
  CHANGES_REQUIRED: ['SUBMITTED'],
  APPROVED: ['PUBLISHED'],
  REJECTED: [],
  PUBLISHED: ['SUSPENDED', 'ARCHIVED'],
  SUSPENDED: ['PUBLISHED', 'ARCHIVED'],
  ARCHIVED: [],
};

export function validateMarketplaceTransition(params: {
  fromStatus: MarketplaceStatus;
  toStatus: MarketplaceStatus;
  actorRole: string;
  actorId: string;
  productSellerId?: string | null;
  currentSellerId?: string | null;
  reason?: string;
}): { ok: true } | { ok: false; reason: string } {
  const { fromStatus, toStatus, actorRole, productSellerId, currentSellerId, reason } = params;

  if (fromStatus === toStatus) {
    return { ok: false, reason: `Le produit est déjà dans le statut ${toStatus}.` };
  }

  const allowed = ALLOWED_MARKETPLACE_TRANSITIONS[fromStatus];
  if (!allowed || !allowed.includes(toStatus)) {
    return { ok: false, reason: `Transition marketplace interdite : ${fromStatus} → ${toStatus}.` };
  }

  if (toStatus === 'APPROVED' && actorRole === 'SELLER') {
    return { ok: false, reason: 'Un vendeur ne peut pas approuver son propre produit.' };
  }

  if (toStatus === 'UNDER_REVIEW' && actorRole === 'SELLER') {
    return { ok: false, reason: 'Un vendeur ne peut pas passer directement en UNDER_REVIEW.' };
  }

  if ((toStatus === 'REJECTED' || toStatus === 'CHANGES_REQUIRED') && !reason) {
    return { ok: false, reason: 'Un motif est obligatoire pour un rejet ou une demande de modification.' };
  }

  if (productSellerId && currentSellerId && actorRole === 'SELLER') {
    if (currentSellerId !== productSellerId) {
      return { ok: false, reason: 'Vous ne pouvez agir que sur vos propres produits.' };
    }
  }

  return { ok: true };
}

// ============================================================================
// Workflow Prix (§20)
// ============================================================================

export function validatePriceChange(params: {
  newPrice: number;
  minPrice?: number | null;
  actorRole: string;
  hasOverrideMinimumPermission: boolean;
  reason?: string;
}): { ok: true } | { ok: false; reason: string } {
  const { newPrice, minPrice, actorRole, hasOverrideMinimumPermission, reason } = params;

  if (minPrice !== undefined && minPrice !== null && newPrice < minPrice) {
    if (!hasOverrideMinimumPermission) {
      return {
        ok: false,
        reason: `Le prix de vente (${newPrice}) est inférieur au prix minimal autorisé (${minPrice}).`,
      };
    }
    if (!reason) {
      return { ok: false, reason: 'Un motif est obligatoire pour vendre sous le prix minimal.' };
    }
  }

  return { ok: true };
}

// ============================================================================
// Workflow Stock (§21)
// ============================================================================

export function validateStockAdjustment(params: {
  adjustmentQuantity: number;
  approvalThreshold: number;
  actorRole: string;
  actorId: string;
  requesterId?: string;
  reason?: string;
}): { ok: true } | { ok: false; reason: string } {
  const { adjustmentQuantity, approvalThreshold, actorRole, actorId, requesterId, reason } = params;

  if (!reason) {
    return { ok: false, reason: 'Un motif est obligatoire pour tout ajustement de stock.' };
  }

  const absAdjustment = Math.abs(adjustmentQuantity);

  if (absAdjustment > approvalThreshold) {
    if (requesterId && actorId === requesterId) {
      return {
        ok: false,
        reason: 'Séparation des responsabilités : un autre validateur doit approuver cet ajustement.',
      };
    }
    if (actorRole === 'SELLER') {
      return {
        ok: false,
        reason: 'Un vendeur ne peut pas valider un ajustement de stock au-dessus du seuil.',
      };
    }
  }

  return { ok: true };
}

// ============================================================================
// Audit — actions sensibles produit (§8-9)
// ============================================================================

export type ProductAuditAction =
  | 'PRODUCT_CREATED'
  | 'PRODUCT_UPDATED'
  | 'PRODUCT_TYPE_CHANGED'
  | 'PRODUCT_CATEGORY_CHANGED'
  | 'PRODUCT_PRICE_CHANGED'
  | 'PRODUCT_VARIANT_CREATED'
  | 'PRODUCT_VARIANT_DISABLED'
  | 'PRODUCT_STOCK_ADJUSTED'
  | 'PRODUCT_SERIAL_UPDATED'
  | 'PRODUCT_SUPPLIER_CHANGED'
  | 'PRODUCT_WARRANTY_CHANGED'
  | 'PRODUCT_CHANNEL_CHANGED'
  | 'PRODUCT_PUBLISHED'
  | 'PRODUCT_UNPUBLISHED'
  | 'PRODUCT_SUSPENDED'
  | 'PRODUCT_ARCHIVED'
  | 'PRODUCT_RESTORED'
  | 'MARKETPLACE_SUBMITTED'
  | 'MARKETPLACE_APPROVED'
  | 'MARKETPLACE_REJECTED'
  | 'MARKETPLACE_CHANGES_REQUESTED';

export interface ProductAuditEntry {
  tenantId: string;
  shopId: string;
  userId: string;
  userRole: string;
  action: ProductAuditAction;
  entityType: 'product' | 'variant' | 'stock' | 'price';
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  origin: 'backend';
  ip?: string;
  traceId?: string;
}

export function buildProductAuditEntry(params: {
  tenantId: string;
  shopId: string;
  userId: string;
  userRole: string;
  action: ProductAuditAction;
  entityType: ProductAuditEntry['entityType'];
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  ip?: string;
  traceId?: string;
}): ProductAuditEntry {
  const {
    tenantId,
    shopId,
    userId,
    userRole,
    action,
    entityType,
    entityId,
    oldValue,
    newValue,
    reason,
    ip,
    traceId,
  } = params;

  return {
    tenantId,
    shopId,
    userId,
    userRole,
    action,
    entityType,
    entityId,
    ...(oldValue !== undefined ? { oldValue } : {}),
    ...(newValue !== undefined ? { newValue } : {}),
    ...(reason ? { reason } : {}),
    origin: 'backend',
    ...(ip ? { ip } : {}),
    ...(traceId ? { traceId } : {}),
  };
}

export const SENSITIVE_PRODUCT_ACTIONS: ProductAuditAction[] = [
  'PRODUCT_PRICE_CHANGED',
  'PRODUCT_VARIANT_DISABLED',
  'PRODUCT_STOCK_ADJUSTED',
  'PRODUCT_SERIAL_UPDATED',
  'PRODUCT_SUPPLIER_CHANGED',
  'PRODUCT_PUBLISHED',
  'PRODUCT_UNPUBLISHED',
  'PRODUCT_SUSPENDED',
  'PRODUCT_ARCHIVED',
  'PRODUCT_RESTORED',
  'MARKETPLACE_SUBMITTED',
  'MARKETPLACE_APPROVED',
  'MARKETPLACE_REJECTED',
  'MARKETPLACE_CHANGES_REQUESTED',
];

export function isSensitiveProductAction(action: string): action is ProductAuditAction {
  return SENSITIVE_PRODUCT_ACTIONS.includes(action as ProductAuditAction);
}

// ============================================================================
// Concurrence optimiste — versioning et conflit 409 (§30)
// ============================================================================

export interface ProductVersionConflict {
  code: 'PRODUCT_VERSION_CONFLICT';
  currentVersion: number;
  providedVersion: number | undefined;
  message: string;
}

export function validateProductVersion(params: {
  currentVersion: number | undefined;
  providedVersion: number | undefined;
  requireVersion: boolean;
}): { ok: true; currentVersion: number } | { ok: false; conflict: ProductVersionConflict } {
  const { currentVersion, providedVersion, requireVersion } = params;

  if (requireVersion && currentVersion === undefined) {
    return {
      ok: false,
      conflict: {
        code: 'PRODUCT_VERSION_CONFLICT',
        currentVersion: 0,
        providedVersion,
        message: 'Ce produit ne possède pas de version. Veuillez recharger les données.',
      },
    };
  }

  if (providedVersion !== undefined && currentVersion !== undefined && providedVersion !== currentVersion) {
    return {
      ok: false,
      conflict: {
        code: 'PRODUCT_VERSION_CONFLICT',
        currentVersion,
        providedVersion,
        message: `Conflit de version : le produit a été modifié (version ${currentVersion}, vous avez la version ${providedVersion}).`,
      },
    };
  }

  return { ok: true, currentVersion: currentVersion ?? 0 };
}

// ============================================================================
// Idempotence (§31)
// ============================================================================

export type IdempotentAction =
  | 'product.publish'
  | 'product.unpublish'
  | 'product.archive'
  | 'product.restore'
  | 'product.stock.adjust'
  | 'marketplace.submit';

export interface IdempotencyCheckResult {
  isDuplicate: boolean;
  existingKey?: string;
}

/**
 * Vérifie si une clé d'idempotence a déjà été utilisée pour une action donnée.
 * L'implémentation réelle doit stocker les clés dans le store (Redis/DB).
 * Cette fonction retourne le résultat de vérification ; l'appelant persiste la clé en cas de succès.
 */
export function checkIdempotency(params: {
  idempotencyKey: string | undefined;
  action: IdempotentAction;
  actorId: string;
  entityId: string;
}): { ok: true } | { ok: false; reason: string } {
  if (!params.idempotencyKey) {
    return { ok: false, reason: 'Clé d\'idempotence requise pour cette action.' };
  }
  return { ok: true };
}

// ============================================================================
// Codes d'erreur d'autorisation spécifiques (§32)
// ============================================================================

export type ProductAuthErrorCode =
  | 'PRODUCT_FORBIDDEN'
  | 'PRODUCT_SCOPE_FORBIDDEN'
  | 'PRODUCT_SELLER_SCOPE_FORBIDDEN'
  | 'PRODUCT_PRICE_PERMISSION_REQUIRED'
  | 'PRODUCT_STOCK_PERMISSION_REQUIRED'
  | 'PRODUCT_PUBLICATION_PERMISSION_REQUIRED'
  | 'PRODUCT_MARKETPLACE_REVIEW_PERMISSION_REQUIRED'
  | 'PRODUCT_SEPARATION_OF_DUTY_VIOLATION';

export interface ProductAuthError {
  code: ProductAuthErrorCode;
  httpStatus: 401 | 403 | 404 | 409;
  message: string;
}

export function productAuthError(code: ProductAuthErrorCode, details?: Record<string, unknown>): ProductAuthError {
  const base: Record<ProductAuthErrorCode, { httpStatus: ProductAuthError['httpStatus']; message: string }> = {
    PRODUCT_FORBIDDEN: { httpStatus: 403, message: 'Accès interdit à ce produit.' },
    PRODUCT_SCOPE_FORBIDDEN: { httpStatus: 403, message: 'Ce produit ne appartient pas à votre boutique.' },
    PRODUCT_SELLER_SCOPE_FORBIDDEN: {
      httpStatus: 403,
      message: 'Vous ne pouvez agir que sur vos propres produits.',
    },
    PRODUCT_PRICE_PERMISSION_REQUIRED: {
      httpStatus: 403,
      message: 'Permission requise pour modifier les prix de ce produit.',
    },
    PRODUCT_STOCK_PERMISSION_REQUIRED: {
      httpStatus: 403,
      message: 'Permission requise pour ajuster le stock.',
    },
    PRODUCT_PUBLICATION_PERMISSION_REQUIRED: {
      httpStatus: 403,
      message: 'Permission requise pour publier ce produit.',
    },
    PRODUCT_MARKETPLACE_REVIEW_PERMISSION_REQUIRED: {
      httpStatus: 403,
      message: 'Permission requise pour réviser un produit marketplace.',
    },
    PRODUCT_SEPARATION_OF_DUTY_VIOLATION: {
      httpStatus: 403,
      message: 'Séparation des responsabilités : vous ne pouvez pas valider votre propre demande.',
    },
  };

  const info = base[code];
  return {
    code,
    httpStatus: info.httpStatus,
    message: details ? `${info.message} ${JSON.stringify(details)}` : info.message,
  };
}

// ============================================================================
// B2B Pricing — résolution de prix client (§20)
// ============================================================================

export function resolveCustomerPrice(params: {
  customerId: string;
  productId: string;
  variantId?: string | null;
  quantity: number;
  agreements: CustomerPriceAgreement[];
  product?: Pick<Product, 'id' | 'price' | 'volumeTiers'> | null;
  defaultCurrency?: string;
}): B2bPriceResolution {
  const {
    customerId,
    productId,
    variantId,
    quantity,
    agreements,
    product,
    defaultCurrency = 'default',
  } = params;

  const now = new Date().toISOString().slice(0, 10);

  const matchingAgreement = agreements.find((a) => {
    if (a.customerId !== customerId) return false;
    if (a.productId !== productId) return false;
    if (variantId !== undefined && a.variantId !== null && a.variantId !== variantId) return false;
    if (new Date(a.validFrom) > new Date(now)) return false;
    if (a.validUntil !== null && new Date(a.validUntil) < new Date(now)) return false;
    if (quantity < a.minOrderQty) return false;
    return true;
  });

  if (matchingAgreement) {
    const basePrice = matchingAgreement.price;
    const publicPrice = product?.price ?? basePrice;
    const discountPercent = publicPrice > 0 ? Math.round(((publicPrice - basePrice) / publicPrice) * 100) : 0;
    return {
      unitPrice: basePrice,
      currency: matchingAgreement.currency,
      source: 'customer_agreement',
      agreementId: matchingAgreement.id,
      discountPercent: discountPercent > 0 ? discountPercent : null,
      appliedToQuantity: quantity,
    };
  }

  if (product?.volumeTiers && product.volumeTiers.length > 0) {
    const sortedTiers = [...product.volumeTiers].sort((a, b) => b.minQty - a.minQty);
    const tier = sortedTiers.find((t) => quantity >= t.minQty);
    if (tier) {
      const publicPrice = product.price ?? tier.unitPrice;
      const discountPercent = publicPrice > 0 ? Math.round(((publicPrice - tier.unitPrice) / publicPrice) * 100) : 0;
      return {
        unitPrice: tier.unitPrice,
        currency: defaultCurrency,
        source: 'volume_tier',
        agreementId: null,
        discountPercent: discountPercent > 0 ? discountPercent : null,
        appliedToQuantity: quantity,
      };
    }
  }

  return {
    unitPrice: product?.price ?? 0,
    currency: defaultCurrency,
    source: 'public',
    agreementId: null,
    discountPercent: null,
    appliedToQuantity: quantity,
  };
}

// ============================================================================
// B2B Approbation — éligibilité et décision (§7, §21)
// ============================================================================

export function checkApprovalEligibility(params: {
  entityType: ApprovalRule['entityType'];
  conditionValue: number;
  requesterId: string;
  requesterRole: StaffRole;
  rules: ApprovalRule[];
  existingApprovers: Approval[];
}): ApprovalEligibility {
  const { entityType, conditionValue, requesterId, requesterRole, rules, existingApprovers } = params;

  const matchingRules = rules.filter(
    (r) => r.active && r.entityType === entityType && r.conditionValue <= conditionValue
  );

  if (matchingRules.length === 0) {
    return {
      requiresApproval: false,
      requiredRoles: [],
      minApprovers: 0,
      currentApprovers: existingApprovers.map((a) => a.approverId),
      canRequesterApprove: false,
      separationOfDutyViolation: false,
    };
  }

  const mostRestrictive = matchingRules.reduce((prev, curr) =>
    curr.minApprovers > prev.minApprovers ? curr : prev
  );

  const currentApprovers = existingApprovers.map((a) => a.approverId);
  const hasRequesterApproved = existingApprovers.some(
    (a) => a.approverId === requesterId && a.decision === 'APPROVED'
  );

  let canRequesterApprove = false;
  let separationOfDutyViolation = false;

  if (mostRestrictive.excludesSameUser) {
    canRequesterApprove = false;
    if (hasRequesterApproved) {
      separationOfDutyViolation = true;
    }
  } else {
    canRequesterApprove = mostRestrictive.requiredRoles.includes(requesterRole) && !hasRequesterApproved;
  }

  return {
    requiresApproval: true,
    requiredRoles: mostRestrictive.requiredRoles,
    minApprovers: mostRestrictive.minApprovers,
    currentApprovers,
    canRequesterApprove,
    separationOfDutyViolation,
  };
}

export function processApprovalDecision(params: {
  request: ApprovalRequest;
  approverId: string;
  approverRole: StaffRole;
  decision: 'APPROVED' | 'REJECTED';
  comment?: string | null;
  rules: ApprovalRule[];
}): { request: ApprovalRequest; isFinal: boolean; reason?: string } {
  const { request, approverId, approverRole, decision, comment, rules } = params;

  if (request.status !== 'PENDING') {
    return { request, isFinal: false, reason: `La demande est déjà ${request.status.toLowerCase()}.` };
  }

  const matchingRules = rules.filter(
    (r) => r.active && r.entityType === request.entityType && r.requiredRoles.includes(approverRole)
  );

  if (matchingRules.length === 0) {
    return { request, isFinal: false, reason: 'Votre rôle n\'est pas autorisé à approuver ce type de demande.' };
  }

  const rule = matchingRules.reduce((prev, curr) => (curr.minApprovers > prev.minApprovers ? curr : prev));
  if (rule.excludesSameUser && approverId === request.requestedBy) {
    return { request, isFinal: false, reason: 'Séparation des responsabilités : vous ne pouvez pas approuver votre propre demande.' };
  }

  const alreadyApproved = request.approvers.some(
    (a) => a.approverId === approverId && a.decision === decision
  );
  if (alreadyApproved) {
    return { request, isFinal: false, reason: 'Vous avez déjà enregistré cette décision sur cette demande.' };
  }

  const newApproval: Approval = {
    id: `appr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    requestId: request.id,
    approverId,
    approverRole,
    decision,
    comment: comment ?? null,
    decidedAt: new Date().toISOString(),
  };

  const updatedApprovers = [...request.approvers, newApproval];
  const approvedCount = updatedApprovers.filter((a) => a.decision === 'APPROVED').length;
  const rejectedCount = updatedApprovers.filter((a) => a.decision === 'REJECTED').length;

  let newStatus: ApprovalRequest['status'] = 'PENDING';
  let isFinal = false;

  if (decision === 'REJECTED') {
    newStatus = 'REJECTED';
    isFinal = true;
  } else if (approvedCount >= rule.minApprovers) {
    newStatus = 'APPROVED';
    isFinal = true;
  }

  return {
    request: {
      ...request,
      status: newStatus,
      approvers: updatedApprovers,
      ...(isFinal ? { decidedAt: new Date().toISOString() } : {}),
      ...(isFinal && decision === 'REJECTED' ? { decisionNote: comment } : {}),
    },
    isFinal,
  };
}

export const INVOICE_ACCEPTED_ORDER_STATUSES: ReadonlyArray<Order['status']> = [
  'confirmed',
  'preparing',
  'ready',
  'completed',
];

export const INVOICE_ACCEPTED_PAYMENT_STATUSES: ReadonlyArray<Order['paymentStatus']> = [
  'paid',
  'partial',
];

export interface InvoicePrintEligibility {
  allowed: boolean;
  reason?: string;
}

/**
 * Determines whether a customer or staff member is allowed to print/download
 * the official invoice for an order: BOTH the order and the payment must be accepted.
 */
export function getInvoicePrintEligibility(
  order?: Pick<Order, 'status' | 'paymentStatus'> | null,
): InvoicePrintEligibility {
  if (!order) {
    return { allowed: false, reason: 'Commande introuvable.' };
  }
  if (order.status === 'cancelled' || order.status === 'refunded') {
    return {
      allowed: false,
      reason: 'La facture n’est pas imprimable pour une commande annulée ou remboursée.',
    };
  }
  if (order.paymentStatus === 'refunded') {
    return {
      allowed: false,
      reason: 'La facture n’est plus imprimable après remboursement du paiement.',
    };
  }
  const orderAccepted = INVOICE_ACCEPTED_ORDER_STATUSES.includes(order.status);
  const paymentAccepted = INVOICE_ACCEPTED_PAYMENT_STATUSES.includes(order.paymentStatus);

  if (!orderAccepted && !paymentAccepted) {
    return {
      allowed: false,
      reason: 'La facture sera imprimable dès que la commande et le paiement seront acceptés.',
    };
  }
  if (!orderAccepted) {
    return {
      allowed: false,
      reason: 'La commande doit être acceptée par la boutique avant de pouvoir imprimer la facture.',
    };
  }
  if (!paymentAccepted) {
    return {
      allowed: false,
      reason: 'Le paiement doit être accepté et confirmé avant de pouvoir imprimer la facture.',
    };
  }
  return { allowed: true };
}

export function canPrintOrderInvoice(
  order?: Pick<Order, 'status' | 'paymentStatus'> | null,
): boolean {
  return getInvoicePrintEligibility(order).allowed;
}

