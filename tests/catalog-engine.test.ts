import assert from 'node:assert/strict';
import test from 'node:test';
import { getCatalogProductCover, INITIAL_PRODUCTS, STORE_IMAGES } from '../shared/catalog.seed.ts';
import type { PublicStaffUser } from '../shared/types.ts';
import { TechBoutiqueStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';

function superadmin(store: TechBoutiqueStore): PublicStaffUser {
  const u = store.staffUsers.find((s) => s.role === 'SUPERADMIN' && s.active)!;
  const { passwordHash: _omit, ...pub } = u;
  return pub;
}

function baseProductInput(store: TechBoutiqueStore, overrides: Record<string, unknown> = {}) {
  return {
    storeId: store.stores[0]!.id,
    categoryId: store.categories.find((c) => c.status === 'active')!.id,
    name: 'Produit Test',
    sku: 'SKU-TEST',
    reference: 'REF-TEST',
    type: 'physical' as const,
    price: 1000,
    ...overrides,
  };
}

test('catalogue covers are product photography, never random placeholders', () => {
  assert.equal(INITIAL_PRODUCTS.length, 140);
  const covers = new Set<string>();
  for (const product of INITIAL_PRODUCTS) {
    const cover = product.images[0] ?? '';
    assert.match(cover, /^(data:image\/svg\+xml|\/products\/)/, product.name);
    assert.equal(cover.includes('picsum.photos'), false, product.name);
    assert.equal(covers.has(cover), false, `Couverture répétée pour ${product.name}`);
    covers.add(cover);
  }
  assert.equal(covers.size, INITIAL_PRODUCTS.length);
});

test('home-page product cards use their verified product packshots', () => {
  assert.equal(getCatalogProductCover('store-technova', 'Mini-PC Workstation Ryzen Série 3'), '/products/mini-pc-workstation.webp');
  assert.equal(getCatalogProductCover('store-urbanshoes', 'Mocassin Souple Tanné Série 3'), '/products/mocassin-cuir-cognac.webp');
  assert.equal(getCatalogProductCover('store-modastyle', 'Portefeuille Cuir Grainé Série 2'), '/products/portefeuille-cuir-cognac.webp');
  assert.equal(getCatalogProductCover('store-infoconnect', 'Switch PoE+ 8 Ports Métal Série 3'), '/products/switch-poe-8-ports.webp');
  const learningCover = getCatalogProductCover('store-medialearn', 'Abonnement Campus Apprenant 12 Mois');
  assert.match(learningCover, /^data:image\/svg\+xml/);
  assert.notEqual(learningCover, STORE_IMAGES.medialearn);
});

test('products without a cover receive a generated cover', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);
  const category = store.categories.find((c) => c.status === 'active')!;
  const targetStore = store.stores.find((s) => s.id === 'store-modastyle')!;

  const created = store.createProduct(actor, {
    product: baseProductInput(store, {
      storeId: targetStore.id,
      categoryId: category.id,
      name: 'Produit sans couverture',
      sku: 'NO-COVER-SKU',
      reference: 'NO-COVER-REF',
      images: [''],
      status: 'active',
      published: true,
    }),
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.match(created.product.images[0] ?? '', /^data:image\/svg\+xml/);

  const existing = store.products.find((p) => p.id === created.product.id)!;
  existing.images = [];
  const snapshot = store.getPublicSnapshot();
  const publicProduct = snapshot.products.find((p) => p.id === existing.id);
  assert.match(publicProduct?.images[0] ?? '', /^data:image\/svg\+xml/);
});

test('catalogue cover repair replaces only known demo placeholders', () => {
  const store = new TechBoutiqueStore(':memory:');
  const versionBeforeRepair = store.catalogVersion;
  const uploadedCover = 'https://merchant.example/uploads/sac-cuir.jpg';
  store.products[0]!.images = [uploadedCover];
  store.products[1]!.images = ['https://picsum.photos/seed/incorrect/600/400'];
  store.products[2]!.images = ['https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&q=70'];
  const blockedLearningProduct = store.products.find(
    (p) => p.storeId === 'store-medialearn' && p.name.includes('Abonnement'),
  )!;
  blockedLearningProduct.images = [
    'https://images.unsplash.com/photo-1516321310764-8d7c20b6b3d7?auto=format&fit=crop&w=1200&q=85',
  ];
  const legacyGeneratedProduct = store.products.find((p) => p.storeId === 'store-medialearn')!;
  legacyGeneratedProduct.images = [
    `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`<text>${legacyGeneratedProduct.id}|${legacyGeneratedProduct.name}</text>`)}`,
  ];

  store.ensureCatalogImages();

  assert.equal(store.products[0]!.images[0], uploadedCover);
  assert.match(store.products[1]!.images[0] ?? '', /^data:image\/svg\+xml/);
  assert.notEqual(store.products[2]!.images[0], 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&q=70');
  assert.equal(
    blockedLearningProduct.images[0],
    getCatalogProductCover(blockedLearningProduct.storeId, blockedLearningProduct.name, blockedLearningProduct.id),
  );
  assert.equal(
    legacyGeneratedProduct.images[0],
    getCatalogProductCover(legacyGeneratedProduct.storeId, legacyGeneratedProduct.name, legacyGeneratedProduct.id),
  );
  assert.notEqual(store.catalogVersion, versionBeforeRepair);
});

test('rejects duplicate SKU / reference / barcode', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);

  const first = store.createProduct(actor, {
    product: baseProductInput(store, { sku: 'DUP-1', reference: 'REF-DUP-1', barcode: 'BAR-DUP-1' }),
  });
  assert.equal(first.ok, true);

  const dupSku = store.createProduct(actor, {
    product: baseProductInput(store, { sku: 'DUP-1', reference: 'REF-OTHER', barcode: 'BAR-OTHER' }),
  });
  assert.equal(dupSku.ok, false);
  if (!dupSku.ok) assert.match(dupSku.error, /SKU déjà utilisé/);

  const dupRef = store.createProduct(actor, {
    product: baseProductInput(store, { sku: 'SKU-OTHER', reference: 'REF-DUP-1', barcode: 'BAR-OTHER2' }),
  });
  assert.equal(dupRef.ok, false);

  const dupBarcode = store.createProduct(actor, {
    product: baseProductInput(store, { sku: 'SKU-OTHER2', reference: 'REF-OTHER2', barcode: 'BAR-DUP-1' }),
  });
  assert.equal(dupBarcode.ok, false);
  if (!dupBarcode.ok) assert.match(dupBarcode.error, /Code-barres déjà utilisé/);
});

test('rejects inactive category', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);
  const category = store.categories[0]!;
  // Deactivate the category directly in the store state.
  category.status = 'inactive';

  const result = store.createProduct(actor, {
    product: baseProductInput(store, { categoryId: category.id }),
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /catégorie.*inactive/i);
});

test('state machine: draft cannot publish, ready requires completeness, active requires price', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);

  const created = store.createProduct(actor, {
    product: baseProductInput(store, { sku: 'SM-1', reference: 'REF-SM-1', description: '' }),
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const id = created.product.id;
  assert.equal(created.product.status, 'draft');
  assert.equal(created.product.published, false);

  // draft → active forbidden.
  const direct = store.setProductStatus(actor, id, 'active');
  assert.equal(direct.ok, false);

  // draft → ready requires description.
  const toReady = store.setProductStatus(actor, id, 'ready');
  assert.equal(toReady.ok, false);
  if (!toReady.ok) assert.match(toReady.error, /description/);
});

test('state machine: ready → active publishes and derives published=true', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);

  const created = store.createProduct(actor, {
    product: baseProductInput(store, {
      sku: 'SM-2',
      reference: 'REF-SM-2',
      description: 'Description complète',
      price: 5000,
    }),
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const id = created.product.id;

  const ready = store.setProductStatus(actor, id, 'ready');
  assert.equal(ready.ok, true);
  if (!ready.ok) return;
  assert.equal(ready.product.status, 'ready');
  assert.equal(ready.product.published, false);

  const active = store.setProductStatus(actor, id, 'active');
  assert.equal(active.ok, true);
  if (!active.ok) return;
  assert.equal(active.product.status, 'active');
  assert.equal(active.product.published, true);
});

test('price update records history and audit', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);

  const created = store.createProduct(actor, {
    product: baseProductInput(store, { sku: 'PH-1', reference: 'REF-PH-1', price: 1000 }),
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const updated = store.updateProductPrice(actor, created.product.id, 'price', 1500, 'Augmentation');
  assert.equal(updated.ok, true);

  const history = store.listPriceHistory(actor, created.product.id);
  assert.equal(history.length, 1);
  assert.equal(history[0]!.field, 'price');
  assert.equal(history[0]!.oldValue, 1000);
  assert.equal(history[0]!.newValue, 1500);
  assert.equal(history[0]!.reason, 'Augmentation');
});

test('media, suppliers, locations, lots, publications CRUD with access control', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);

  const created = store.createProduct(actor, {
    product: baseProductInput(store, { sku: 'ENT-1', reference: 'REF-ENT-1' }),
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const productId = created.product.id;
  const variantId = created.variants[0]!.id;
  const storeId = created.product.storeId;

  const media = store.addProductMedia(actor, { productId, kind: 'image', url: 'https://x/img.png', isPrimary: true });
  assert.equal(media.ok, true);
  assert.equal(store.listProductMedia(actor, productId).length, 1);

  const supplier = store.upsertSupplierProduct(actor, { productId, supplierName: 'Fournisseur A', purchasePrice: 600, isPrimary: true });
  assert.equal(supplier.ok, true);

  const loc = store.addInventoryLocation(actor, { storeId, name: 'Entrepôt A', code: 'WH-A', kind: 'warehouse' });
  assert.equal(loc.ok, true);
  const dupLoc = store.addInventoryLocation(actor, { storeId, name: 'Entrepôt A2', code: 'WH-A', kind: 'warehouse' });
  assert.equal(dupLoc.ok, false);

  const lot = store.addStockLot(actor, { productId, variantId, kind: 'serial', code: 'IMEI-123' });
  assert.equal(lot.ok, true);
  const dupLot = store.addStockLot(actor, { productId, variantId, kind: 'serial', code: 'IMEI-123' });
  assert.equal(dupLot.ok, false);

  const pub = store.upsertPublication(actor, { productId, channel: 'web', storeId, published: true });
  assert.equal(pub.ok, true);
  assert.equal(pub.ok && pub.publication.published, true);
});

test('8 product types are accepted by the type system', () => {
  const store = new TechBoutiqueStore(':memory:');
  const actor = superadmin(store);
  const types = ['physical', 'variant', 'digital', 'service', 'bundle', 'on_demand', 'subscription', 'rental'] as const;
  for (const type of types) {
    const result = store.createProduct(actor, {
      product: baseProductInput(store, { type, sku: `TYPE-${type}`, reference: `REF-${type}` }),
    });
    assert.equal(result.ok, true, `type ${type} should be accepted`);
  }
});
