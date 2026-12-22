import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateCheckoutTotals,
  calculateLoyaltyPointsForAmount,
  calculateVolumeUnitPrice,
  categorySupportsSizes,
  getDeliveryVehicleShippingFee,
  getEffectiveCategoryAttributes,
  getLoyaltyTierInfo,
  getPromoCampaignStatus,
  isProductPubliclyVisible,
  searchCatalog,
  shouldForceSnapshotSync,
  validateCategoryDeletion,
  validateClothingShoeVariantSelection,
  validatePromoCampaignDates,
  wouldCreateCategoryCycle,
} from '../shared/rules.ts';
import {
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_STOCK,
  INITIAL_STORES,
  INITIAL_VARIANTS,
} from '../shared/catalog.seed.ts';
import { normalizeCatalogSnapshot, syncCatalogWithLocalCache } from '../frontend/src/lib/localDb.ts';
import { buildSearchUrl, canAccessStaffPortal, parseRoute, staffPortalPath } from '../frontend/src/lib/router.ts';
import { getStoreTheme } from '../frontend/src/lib/storeTheme.ts';
import { getCategoryThemeVariables, resolvePrimaryCategoryForStore } from '../frontend/src/hooks/useStoreTheme.ts';
import { buildStoreManagerReply, getStoreManagerProfile } from '../frontend/src/components/StoreManagerChatWidget.tsx';
import { buildSmartAssistantReply } from '../frontend/src/components/SmartAssistantWidget.tsx';

test('Seed dataset includes the seven published TechBoutique stores', () => {
  assert.equal(INITIAL_STORES.length, 7);
  const techzone = INITIAL_STORES.find((store) => store.id === 'store-techzone-it-solution');
  assert.ok(techzone);
  assert.equal(techzone.name, 'Techzone IT Solution');
  assert.equal(techzone.slug, 'techzone-it-solution');
  assert.equal(techzone.city, 'Fianarantsoa');
  assert.equal(techzone.specialty, 'Informatique et solutions numériques');
  assert.equal(techzone.published, true);
  assert.equal(techzone.status, 'active');
  assert.equal(INITIAL_CATEGORIES.length, 68);
  assert.equal(INITIAL_PRODUCTS.length, 140);
  assert.equal(INITIAL_VARIANTS.length, 196);
});

test('smart assistant answers prices, stores and client-account requirements', () => {
  const snapshot = {
    version: 'test',
    generatedAt: '2026-12-22T00:00:00.000Z',
    stores: INITIAL_STORES,
    categories: INITIAL_CATEGORIES,
    products: INITIAL_PRODUCTS,
    variants: INITIAL_VARIANTS,
    stock: INITIAL_STOCK,
    settings: { hideOutOfStock: false },
  };

  const priceReply = buildSmartAssistantReply(
    'Quel est le prix du Routeur Wi-Fi 6E AX5400 ?',
    snapshot,
  );
  assert.match(priceReply, /Routeur Wi-Fi 6E AX5400/);
  assert.match(priceReply, /Ar/);

  const storeReply = buildSmartAssistantReply('Où trouver la boutique TechNova ?', snapshot);
  assert.match(storeReply, /TechNova Informatique/);
  assert.match(storeReply, /Antananarivo/);

  const accountReply = buildSmartAssistantReply('Dois-je créer un compte client ?', snapshot);
  assert.match(accountReply, /n’est pas obligatoire/);
  assert.match(accountReply, /requis pour valider une commande/);
});

test('Critical sync fix: forces snapshot sync when local metadata exists but products, variants, or categories are empty', async () => {
  assert.equal(
    shouldForceSnapshotSync({
      lastSyncedAt: '2026-11-16T10:00:00.000Z',
      productsCount: 0,
      variantsCount: 196,
      categoriesCount: 68,
    }),
    true,
  );
  assert.equal(
    shouldForceSnapshotSync({
      lastSyncedAt: '2026-11-16T10:00:00.000Z',
      productsCount: 140,
      variantsCount: 0,
      categoriesCount: 68,
    }),
    true,
  );
  assert.equal(
    shouldForceSnapshotSync({
      lastSyncedAt: '2026-11-16T10:00:00.000Z',
      productsCount: 140,
      variantsCount: 196,
      categoriesCount: 0,
    }),
    true,
  );
  assert.equal(
    shouldForceSnapshotSync({
      lastSyncedAt: '2026-11-16T10:00:00.000Z',
      productsCount: 140,
      variantsCount: 196,
      categoriesCount: 68,
      now: Date.parse('2026-11-16T10:04:59.999Z'),
    }),
    false,
  );
  assert.equal(
    shouldForceSnapshotSync({
      lastSyncedAt: '2026-11-16T10:00:00.000Z',
      productsCount: 140,
      variantsCount: 196,
      categoriesCount: 68,
      now: Date.parse('2026-11-16T10:05:00.000Z'),
    }),
    true,
  );

  let remoteFetchCalled = 0;
  const result = await syncCatalogWithLocalCache(async () => {
    remoteFetchCalled += 1;
    return {
      version: 'v1-test',
      generatedAt: new Date().toISOString(),
      stores: INITIAL_STORES,
      categories: INITIAL_CATEGORIES,
      products: INITIAL_PRODUCTS,
      variants: INITIAL_VARIANTS,
      stock: INITIAL_STOCK,
      settings: { hideOutOfStock: false },
    };
  });

  assert.equal(remoteFetchCalled, 1);
  assert.equal(result.source, 'remote');
  assert.equal(result.snapshot.products.length, 140);
});

test('Catalog recovery normalizes an incomplete browser snapshot before any component can call filter()', () => {
  const normalized = normalizeCatalogSnapshot({
    version: 'legacy-cache',
    generatedAt: '2026-11-30T22:00:00.000Z',
    stores: undefined,
    categories: undefined,
    products: undefined,
    variants: undefined,
    stock: undefined,
    settings: undefined,
  } as never);

  assert.deepEqual(normalized.categories, []);
  assert.deepEqual(normalized.products, []);
  assert.deepEqual(normalized.variants, []);
  assert.deepEqual(normalized.stores, []);
  assert.deepEqual(normalized.stock, []);
  assert.equal(normalized.settings.hideOutOfStock, false);
});

test('Marketplace search supports accent-insensitive, multi-word, exact SKU/barcode priority, and typo tolerance', () => {
  const dataset = {
    stores: INITIAL_STORES,
    categories: INITIAL_CATEGORIES,
    products: INITIAL_PRODUCTS,
    variants: INITIAL_VARIANTS,
    stock: INITIAL_STOCK,
  };

  // Accent-insensitive multi-word search
  const res1 = searchCatalog(dataset, { query: 'vetements femme chemisier', pageSize: 20 });
  assert.ok(res1.total > 0);

  // Exact SKU priority
  const targetProd = INITIAL_PRODUCTS[50];
  const skuRes = searchCatalog(dataset, { query: targetProd.sku });
  assert.equal(skuRes.items[0].product.id, targetProd.id);

  // Typo tolerance ("ordinater portable" -> matches "Ordinateur Portable")
  const typoRes = searchCatalog(dataset, { query: 'ordinater portable' });
  assert.ok(typoRes.total > 0);
});

test('Marketplace visibility rules hide inactive stores, inactive categories, unpublished items, and zero-stock physical items when configured', () => {
  const catMap = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c]));
  const stockByVar = new Map(INITIAL_STOCK.map((s) => [s.variantId, s]));

  const physicalProd = INITIAL_PRODUCTS.find((p) => p.type === 'physical')!;
  const physicalVars = INITIAL_VARIANTS.filter((v) => v.productId === physicalProd.id);
  const store = INITIAL_STORES.find((s) => s.id === physicalProd.storeId)!;

  assert.equal(isProductPubliclyVisible(physicalProd, store, catMap, physicalVars, stockByVar, true), true);
  assert.equal(
    isProductPubliclyVisible({ ...physicalProd, published: false }, store, catMap, physicalVars, stockByVar, false),
    false,
  );
  assert.equal(
    isProductPubliclyVisible(physicalProd, { ...store, status: 'inactive' }, catMap, physicalVars, stockByVar, false),
    false,
  );

  // Digital products remain visible even without physical stock records
  const digitalProd = INITIAL_PRODUCTS.find((p) => p.type === 'digital')!;
  const digitalVars = INITIAL_VARIANTS.filter((v) => v.productId === digitalProd.id);
  const digitalStore = INITIAL_STORES.find((s) => s.id === digitalProd.storeId)!;
  assert.equal(isProductPubliclyVisible(digitalProd, digitalStore, catMap, digitalVars, stockByVar, true), true);
});

test('Category hierarchy: cycle detection, attribute inheritance, dependency check, and size restriction', () => {
  const rootCat = INITIAL_CATEGORIES.find((c) => c.slug === 'vetements-mode')!;
  const childCat = INITIAL_CATEGORIES.find((c) => c.parentId === rootCat.id)!;
  const leafCat = INITIAL_CATEGORIES.find((c) => c.parentId === childCat.id)!;

  assert.equal(wouldCreateCategoryCycle(rootCat.id, leafCat.id, INITIAL_CATEGORIES), true);
  assert.equal(wouldCreateCategoryCycle(leafCat.id, rootCat.id, INITIAL_CATEGORIES), false);

  const attrs = getEffectiveCategoryAttributes(leafCat.id, INITIAL_CATEGORIES);
  assert.ok(attrs.inherited.some((a) => a.key === 'matiere'));

  const delCheck = validateCategoryDeletion(leafCat.id, INITIAL_CATEGORIES, INITIAL_PRODUCTS);
  assert.equal(delCheck.allowed, false);

  // Sizes allowed ONLY for clothing & shoes, NOT hardware or bags
  const bagCat = INITIAL_CATEGORIES.find((c) => c.slug === 'sacs-cabas-tote')!;
  const laptopCat = INITIAL_CATEGORIES.find((c) => c.slug === 'ultrabooks-professionnels')!;
  const shoeCat = INITIAL_CATEGORIES.find((c) => c.slug === 'sneakers-cuir-basse')!;
  assert.equal(categorySupportsSizes(shoeCat.id, INITIAL_CATEGORIES), true);
  assert.equal(categorySupportsSizes(bagCat.id, INITIAL_CATEGORIES), false);
  assert.equal(categorySupportsSizes(laptopCat.id, INITIAL_CATEGORIES), false);
});

test('SEO-friendly /recherche/ URL builder & parser', () => {
  const url = buildSearchUrl({ query: 'Ordinateurs Portables', storeSlug: 'technova-informatique' });
  assert.equal(url, '/recherche/ordinateurs-portables?boutique=technova-informatique');
  const parsed = parseRoute('/recherche/ordinateurs-portables', '?boutique=technova-informatique');
  assert.equal(parsed.view, 'search');
  if (parsed.view === 'search') {
    assert.equal(parsed.slug, 'ordinateurs-portables');
    assert.equal(parsed.storeSlug, 'technova-informatique');
  }
});

test('staff portals have role-specific URLs and preserve their requested section', () => {
  const portals = [
    ['SUPERADMIN', '/superadmin'],
    ['ADMIN', '/admin'],
    ['MANAGER', '/manager'],
    ['STOCK_KEEPER', '/stock'],
    ['ACCOUNTANT', '/comptabilite'],
    ['SUPPORT', '/support'],
    ['SELLER', '/vendeur'],
    ['CASHIER', '/caissier'],
    ['LIVREUR', '/livreur'],
  ] as const;

  for (const [role, path] of portals) {
    assert.equal(staffPortalPath(role), path);
    assert.deepEqual(parseRoute(path, ''), { view: 'staff_portal', role, section: 'dashboard' });
    assert.deepEqual(parseRoute(`${path}/orders`, ''), { view: 'staff_portal', role, section: 'orders' });
    assert.equal(canAccessStaffPortal(role, role), true);
    for (const [otherRole] of portals) {
      if (otherRole !== role) assert.equal(canAccessStaffPortal(otherRole, role), false);
    }
  }
});

test('Advanced catalog facets (promoOnly, size, storage, sorting) and checkout totals calculation', () => {
  const dataset = {
    stores: INITIAL_STORES,
    categories: INITIAL_CATEGORIES,
    products: INITIAL_PRODUCTS,
    variants: INITIAL_VARIANTS,
    stock: INITIAL_STOCK,
  };

  const promos = searchCatalog(dataset, { promoOnly: true, sort: 'top_rated', pageSize: 20 });
  assert.ok(promos.total > 0);
  assert.ok(promos.items.every((i) => i.discountPercent > 0));

  const sizedShoes = searchCatalog(dataset, { categorySlug: 'chaussures-baskets', size: '41' });
  assert.ok(sizedShoes.total > 0);
  assert.ok(sizedShoes.items.every((i) => i.variants.some((v) => v.size === '41')));

  const techStorage = searchCatalog(dataset, { storeSlug: 'technova-informatique', storage: '512 Go SSD' });
  assert.ok(techStorage.total > 0);

  const totals = calculateCheckoutTotals({
    subtotal: 100000,
    hasPhysicalItems: true,
    storeCount: 2,
    deliveryMethod: 'delivery',
    promoCode: 'BIENVENUE10',
  });
  assert.equal(totals.discountAmount, 10000);
  assert.equal(totals.shippingFee, 10500);
  assert.equal(totals.totalAmount, 100500);
});

test('Hybrid rules: mandatory color+size selection for clothing/shoes, B2B volume pricing tiers, and local/seasonal filters without organic sort distortion', () => {
  const shoeCat = INITIAL_CATEGORIES.find((c) => c.slug === 'sneakers-cuir-basse')!;
  const laptopCat = INITIAL_CATEGORIES.find((c) => c.slug === 'ultrabooks-professionnels')!;
  const bagCat = INITIAL_CATEGORIES.find((c) => c.slug === 'sacs-cabas-tote')!;

  // Missing size or color blocks clothing/shoes
  assert.equal(validateClothingShoeVariantSelection(shoeCat.id, INITIAL_CATEGORIES, 'Noir', '').valid, false);
  assert.equal(validateClothingShoeVariantSelection(shoeCat.id, INITIAL_CATEGORIES, '', '42').valid, false);
  assert.equal(validateClothingShoeVariantSelection(shoeCat.id, INITIAL_CATEGORIES, 'Noir', '42').valid, true);

  // Bags & laptops do not require shoe/clothing sizes
  assert.equal(validateClothingShoeVariantSelection(laptopCat.id, INITIAL_CATEGORIES, 'Argent', undefined).valid, true);
  assert.equal(validateClothingShoeVariantSelection(bagCat.id, INITIAL_CATEGORIES, 'Marron', undefined).valid, true);

  // Volume tiers pricing
  const tiers = [
    { minQty: 5, unitPrice: 90000, label: 'Lot 5+' },
    { minQty: 20, unitPrice: 80000, label: 'Lot 20+' },
  ];
  assert.equal(calculateVolumeUnitPrice(100000, 2, tiers).unitPrice, 100000);
  assert.equal(calculateVolumeUnitPrice(100000, 7, tiers).unitPrice, 90000);
  assert.equal(calculateVolumeUnitPrice(100000, 25, tiers).unitPrice, 80000);

  // City & seasonal filters + organic sort does NOT rank sponsored items over exact SKU match
  const dataset = {
    stores: INITIAL_STORES,
    categories: INITIAL_CATEGORIES,
    products: INITIAL_PRODUCTS,
    variants: INITIAL_VARIANTS,
    stock: INITIAL_STOCK,
  };
  const fianarRes = searchCatalog(dataset, { city: 'Fianarantsoa', pageSize: 50 });
  assert.ok(fianarRes.total > 0);
  assert.ok(fianarRes.items.every((i) => i.store.city === 'Fianarantsoa'));

  const seasonalRes = searchCatalog(dataset, { seasonalTag: 'rentree', pageSize: 20 });
  assert.ok(seasonalRes.total > 0);
  assert.ok(seasonalRes.items.every((i) => i.product.seasonalTag === 'rentree'));

  const nonSponsored = INITIAL_PRODUCTS.find((p) => !p.isSponsored)!;
  const exactRes = searchCatalog(dataset, { query: nonSponsored.sku });
  assert.equal(exactRes.items[0].product.id, nonSponsored.id);
});

test('Boutique themes distinguish Tech, Fashion (vêtements/pantalons/casquettes), and Footwear stores', () => {
  const byId = new Map(INITIAL_STORES.map((s) => [s.id, s]));

  const techTheme = getStoreTheme(byId.get('store-technova'));
  const fashionTheme = getStoreTheme(byId.get('store-modastyle'));
  const shoesTheme = getStoreTheme(byId.get('store-urbanshoes'));

  assert.equal(techTheme.kind, 'tech');
  assert.equal(getStoreTheme(byId.get('store-infoconnect')).kind, 'tech');
  assert.equal(getStoreTheme(byId.get('store-digimedia')).kind, 'tech');
  assert.equal(getStoreTheme(byId.get('store-medialearn')).kind, 'tech');
  assert.equal(fashionTheme.kind, 'fashion');
  assert.equal(shoesTheme.kind, 'shoes');

  // Verify dynamic CSS variables returned for each theme (Bleu Nuit/Tech, Violet/Doux, Orange/Sport)
  assert.equal(techTheme.cssVars['--store-accent'], '#2563EB');
  assert.equal(techTheme.cssVars['--store-accent-dark'], '#0A2540');
  assert.equal(fashionTheme.cssVars['--store-accent'], '#6D28D9');
  assert.equal(fashionTheme.cssVars['--store-border'], '#DDD6FE');
  assert.equal(shoesTheme.cssVars['--store-accent'], '#EA580C');
  assert.equal(shoesTheme.cssVars['--store-border'], '#FED7AA');

  // Verify primary category resolution from store products
  const modaPrimary = resolvePrimaryCategoryForStore(
    byId.get('store-modastyle'),
    INITIAL_CATEGORIES,
    INITIAL_PRODUCTS,
  );
  assert.equal(modaPrimary?.slug, 'vetements-mode');

  const shoesPrimary = resolvePrimaryCategoryForStore(
    byId.get('store-urbanshoes'),
    INITIAL_CATEGORIES,
    INITIAL_PRODUCTS,
  );
  assert.equal(shoesPrimary?.slug, 'chaussures-baskets');

  // Verify ModaStyle stocks clothing, pants (chino/pantalon), and caps (casquette)
  const modaProducts = INITIAL_PRODUCTS.filter((p) => p.storeId === 'store-modastyle');
  assert.ok(modaProducts.some((p) => /pantalon|chino/i.test(p.name)));
  assert.ok(modaProducts.some((p) => /casquette/i.test(p.name)));
  assert.ok(modaProducts.some((p) => /blazer|chemise/i.test(p.name)));

  // Verify explicit category CSS variable mappings from useStoreTheme
  const infoTechVars = getCategoryThemeVariables('Informatique/Tech');
  assert.equal(infoTechVars['store-accent'], '#2563EB');
  assert.equal(infoTechVars['store-accent-soft'], '#EFF6FF');
  assert.equal(infoTechVars['store-border'], '#BFDBFE');
  assert.equal(infoTechVars['store-border-strong'], '#1D4ED8');

  const modeVars = getCategoryThemeVariables('Mode/Vêtements');
  assert.equal(modeVars['store-accent'], '#6D28D9');
  assert.equal(modeVars['store-accent-soft'], '#F5F3FF');
  assert.equal(modeVars['store-border'], '#DDD6FE');
  assert.equal(modeVars['store-border-strong'], '#7C3AED');

  const shoeVars = getCategoryThemeVariables('Chaussures');
  assert.equal(shoeVars['store-accent'], '#EA580C');
  assert.equal(shoeVars['store-accent-soft'], '#FFF7ED');
  assert.equal(shoeVars['store-border'], '#FED7AA');
  assert.equal(shoeVars['store-border-strong'], '#C2410C');
});

test('Loyalty points calculation and tier progression work deterministically', () => {
  assert.equal(calculateLoyaltyPointsForAmount(0), 0);
  assert.equal(calculateLoyaltyPointsForAmount(999), 0);
  assert.equal(calculateLoyaltyPointsForAmount(1000), 1);
  assert.equal(calculateLoyaltyPointsForAmount(154999), 154);

  assert.deepEqual(getLoyaltyTierInfo(0), {
    tier: 'Bronze',
    nextTier: 'Argent',
    nextThreshold: 500,
    progressPercent: 0,
  });
  assert.deepEqual(getLoyaltyTierInfo(250), {
    tier: 'Bronze',
    nextTier: 'Argent',
    nextThreshold: 500,
    progressPercent: 50,
  });
  assert.equal(getLoyaltyTierInfo(500).tier, 'Argent');
  assert.equal(getLoyaltyTierInfo(2000).tier, 'Or');
  assert.deepEqual(getLoyaltyTierInfo(5200), {
    tier: 'Platine',
    nextTier: null,
    nextThreshold: null,
    progressPercent: 100,
  });
});

test('Delivery vehicle choice (Moto vs Voiture) calculates distinct shipping fees and thresholds', () => {
  assert.equal(
    getDeliveryVehicleShippingFee({
      subtotalAmount: 200000,
      hasPhysicalItems: true,
      storeCount: 1,
      deliveryMethod: 'delivery',
      deliveryVehicle: 'moto',
    }),
    8000,
  );
  assert.equal(
    getDeliveryVehicleShippingFee({
      subtotalAmount: 200000,
      hasPhysicalItems: true,
      storeCount: 1,
      deliveryMethod: 'delivery',
      deliveryVehicle: 'voiture',
    }),
    14000,
  );
  // Multi-store voiture surcharge (+3 500 Ar per extra store)
  assert.equal(
    getDeliveryVehicleShippingFee({
      subtotalAmount: 200000,
      hasPhysicalItems: true,
      storeCount: 2,
      deliveryMethod: 'delivery',
      deliveryVehicle: 'voiture',
    }),
    17500,
  );
  // 500 000 Ar is free for Moto (>= 450 000) but paid for Voiture (< 750 000)
  assert.equal(
    calculateCheckoutTotals({
      subtotal: 500000,
      hasPhysicalItems: true,
      storeCount: 1,
      deliveryMethod: 'delivery',
      deliveryVehicle: 'moto',
    }).shippingFee,
    0,
  );
  assert.equal(
    calculateCheckoutTotals({
      subtotal: 500000,
      hasPhysicalItems: true,
      storeCount: 1,
      deliveryMethod: 'delivery',
      deliveryVehicle: 'voiture',
    }).shippingFee,
    14000,
  );
  // >= 750 000 Ar is free for Voiture too
  assert.equal(
    calculateCheckoutTotals({
      subtotal: 750000,
      hasPhysicalItems: true,
      storeCount: 2,
      deliveryMethod: 'delivery',
      deliveryVehicle: 'voiture',
    }).shippingFee,
    0,
  );
});

test('Promo campaign date validation and lifecycle status evaluation work deterministically', () => {
  assert.equal(validatePromoCampaignDates('2026-11-01', '2026-11-10').valid, true);
  assert.equal(validatePromoCampaignDates('2026-11-10', '2026-11-10').valid, true);
  assert.equal(validatePromoCampaignDates('2026-11-15', '2026-11-10').valid, false);
  assert.equal(validatePromoCampaignDates('2026-13-01', '2026-11-10').valid, false);
  assert.equal(validatePromoCampaignDates('invalid', '2026-11-10').valid, false);

  const basePromo = {
    id: 'promo-test-1',
    title: 'Vente Flash Audio',
    kind: 'flash_sale' as const,
    discountLabel: '-20%',
    storeIds: ['store-technova'],
    channel: 'all' as const,
    startDate: '2026-11-10',
    endDate: '2026-11-15',
    active: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };

  assert.equal(getPromoCampaignStatus(basePromo, '2026-11-09'), 'scheduled');
  assert.equal(getPromoCampaignStatus(basePromo, '2026-11-10'), 'active');
  assert.equal(getPromoCampaignStatus(basePromo, '2026-11-15'), 'active');
  assert.equal(getPromoCampaignStatus(basePromo, '2026-11-16'), 'ended');
  assert.equal(getPromoCampaignStatus({ ...basePromo, active: false }, '2026-11-12'), 'paused');
});

test('Store manager floating chat resolves store manager profile and generates contextual simulated replies', () => {
  const store = INITIAL_STORES.find((s) => s.id === 'store-technova')!;
  const product = INITIAL_PRODUCTS.find((p) => p.storeId === store.id && p.type === 'physical')!;
  const variant = INITIAL_VARIANTS.find((v) => v.productId === product.id)!;

  const manager = getStoreManagerProfile(store);
  assert.equal(manager.roleTitle, 'Responsable TechNova');
  assert.ok(manager.name.length > 0);

  const stockReply = buildStoreManagerReply({
    question: 'Est-ce que ce modèle est en stock ?',
    store,
    product,
    variant,
    effectivePrice: variant.promoPrice ?? variant.price,
    availableStock: 7,
    isDigital: false,
  });
  assert.ok(stockReply.includes('7 unité(s)'));
  assert.ok(stockReply.includes(store.name));

  const deliveryReply = buildStoreManagerReply({
    question: 'Quel délai pour une livraison ?',
    store,
    product,
    variant,
    effectivePrice: variant.promoPrice ?? variant.price,
    availableStock: 7,
    isDigital: false,
  });
  assert.ok(deliveryReply.includes(store.name));

  const warrantyReply = buildStoreManagerReply({
    question: 'Quelles conditions de garantie ?',
    store,
    product,
    variant,
    effectivePrice: variant.promoPrice ?? variant.price,
    availableStock: 7,
    isDigital: false,
  });
  assert.ok(warrantyReply.includes(store.name) || warrantyReply.toLowerCase().includes('garantie'));
});
